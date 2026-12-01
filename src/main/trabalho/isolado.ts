// Leitura isolada num processo à parte (revisão da Tarefa 7, Critical; contrato 2.9 e 4). Ler um arquivo hostil (o
// xlsx importado; na Tarefa 9, o QDPX) pode levar a uma falta de memória fatal do V8: numa thread (`worker_threads`), ela
// derruba o processo inteiro (o Node só dá ~16 MiB de folga à thread no limite, e uma alocação grande passa disso). Num
// processo à parte, só ele cai. Este é o lado do principal: `rodarIsolado` inicia um processo novo para cada pedido (no
// app, um `utilityProcess` do Electron; nos testes, `child_process.fork`), manda o pedido, repassa o progresso, e resolve
// com o resultado ou rejeita: o erro da tarefa (só a classe e o código atravessam), `ErroIsolado` (o processo caiu, não
// começou ou parou de avançar pelo prazo) ou `ErroCancelado`. O processo é terminado em todos os casos. Sem import do
// Electron: o app passa quem inicia o processo (`configurarIsolado`).
import { fork, type Serializable } from 'node:child_process';
import { ErroCancelado } from './erros';
import { MENSAGEM_FALHA_TRABALHO } from './fila';

/** O que o processo isolado manda ao principal (`isolado-servir.ts`). */
export type MensagemIsolado =
  | { tipo: 'progresso'; feito: number; total: number | null }
  | { tipo: 'ok'; resultado: unknown }
  | { tipo: 'erro'; nome: string; code?: string };

/** Um processo isolado já iniciado, do ponto de vista do principal. */
export type ProcessoIsolado = {
  /**
   * O arquivo de entrada do processo: ele roda a tarefa numa thread desse mesmo arquivo, com o limite de memória
   * (`resourceLimits`), porque o `utilityProcess` não aceita `--max-old-space-size`.
   */
  script: string;
  enviar(m: unknown): void;
  aoMensagem(fn: (m: unknown) => void): void;
  /** Chamado uma vez, quando o processo sai (ou não chegou a começar). */
  aoSair(fn: () => void): void;
  matar(): void;
};
/** Inicia um processo isolado (o app passa o `utilityProcess`; os testes, o fork). */
export type IniciarIsolado = () => ProcessoIsolado;

type Config = { iniciar: IniciarIsolado | null; heapMb: number; prazoMs: number };
const config: Config = { iniciar: null, heapMb: 1024, prazoMs: 120_000 };

/** O app (na partida) e os testes dizem quem inicia o processo e os limites (memória, prazo de inatividade). */
export function configurarIsolado(c: Partial<Config>): void {
  Object.assign(config, c);
}

/** A mensagem fixa de `ErroIsolado` (nenhum detalhe do arquivo). */
export const MENSAGEM_ISOLADO = 'A leitura isolada do arquivo não terminou.';

/** O processo isolado caiu (falta de memória, abort), não começou, ou parou de avançar pelo prazo. */
export class ErroIsolado extends Error {
  override name = 'ErroIsolado';
  readonly code = 'EISOLADO';
  constructor(readonly motivo: 'inicio' | 'queda' | 'prazo') {
    super(MENSAGEM_ISOLADO);
  }
}

export type OpcoesIsolado = {
  /** O progresso que o processo manda (cada um zera o prazo de inatividade). */
  progresso?(feito: number, total: number | null): void;
  /** Recebe a função que cancela este pedido (termina o processo), e `null` quando ele acaba. */
  aoCancelar?(fn: (() => void) | null): void;
};

const numero = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/**
 * Roda a tarefa `tipo` num processo isolado novo. Resolve com o resultado; rejeita com o erro da tarefa (a classe e o
 * código, com o texto fixo `MENSAGEM_FALHA_TRABALHO`), `ErroCancelado` ou `ErroIsolado`. O processo sempre termina.
 */
export function rodarIsolado<R>(tipo: string, entrada: unknown, o: OpcoesIsolado = {}): Promise<R> {
  return new Promise<R>((resolver, rejeitar) => {
    const iniciar = config.iniciar;
    if (!iniciar) {
      rejeitar(new ErroIsolado('inicio'));
      return;
    }
    let proc: ProcessoIsolado;
    try {
      proc = iniciar();
    } catch {
      rejeitar(new ErroIsolado('inicio'));
      return;
    }
    let desfecho: { ok: true; valor: unknown } | { ok: false; erro: Error } | null = null;
    let cancelado = false;
    let estourou = false;
    let saiu = false;
    let relogio: ReturnType<typeof setTimeout> | null = null;
    const rearmar = () => {
      if (relogio) clearTimeout(relogio);
      relogio = setTimeout(() => {
        estourou = true;
        proc.matar();
      }, config.prazoMs);
    };
    rearmar();
    o.aoCancelar?.(() => {
      if (saiu || desfecho) return;
      cancelado = true;
      proc.matar();
    });
    proc.aoMensagem((m) => {
      if (desfecho || saiu) return;
      const x = m as Partial<MensagemIsolado> | null;
      if (x?.tipo === 'progresso') {
        const p = x as { feito: unknown; total: unknown };
        if (!numero(p.feito) || !(p.total === null || numero(p.total))) return;
        rearmar();
        try {
          o.progresso?.(p.feito, p.total);
        } catch {
          /* quem acompanha o progresso nunca derruba a leitura */
        }
        return;
      }
      if (x?.tipo === 'ok') desfecho = { ok: true, valor: (x as { resultado: unknown }).resultado };
      else {
        const e = x as { nome?: unknown; code?: unknown } | null;
        desfecho = {
          ok: false,
          erro: Object.assign(new Error(MENSAGEM_FALHA_TRABALHO), {
            name: typeof e?.nome === 'string' ? e.nome : 'Error',
            ...(typeof e?.code === 'string' ? { code: e.code } : {}),
          }),
        };
      }
      // a resposta chegou: o processo não tem mais o que fazer
      proc.matar();
    });
    proc.aoSair(() => {
      if (saiu) return;
      saiu = true;
      if (relogio) clearTimeout(relogio);
      o.aoCancelar?.(null);
      const d = desfecho as typeof desfecho;
      if (d?.ok) resolver(d.valor as R);
      else if (d) rejeitar(d.erro);
      else if (cancelado) rejeitar(new ErroCancelado());
      else if (estourou) rejeitar(new ErroIsolado('prazo'));
      else rejeitar(new ErroIsolado('queda'));
    });
    try {
      // o limite de memória vai no pedido: o processo roda a tarefa numa thread com ele
      proc.enviar({ tipo, entrada, heapMb: config.heapMb, script: proc.script });
    } catch {
      proc.matar();
    }
  });
}

/**
 * Quem inicia o processo isolado fora do Electron (os testes e os scripts): `child_process.fork` do `script` (um .cjs ou
 * .js que chama `servirIsolado`), com a serialização do V8 (que leva `Map`) e sem a saída do processo (nada do arquivo
 * vai para o console). O limite de memória é o da thread em que o processo roda a tarefa (`servirIsolado`).
 */
export function iniciarPorFork(script: string): IniciarIsolado {
  return () => {
    const filho = fork(script, [], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    const saidas: (() => void)[] = [];
    let saiu = false;
    const sair = () => {
      if (saiu) return;
      saiu = true;
      for (const fn of saidas) fn();
    };
    filho.on('exit', sair);
    filho.on('error', sair); // não começou (ou o canal caiu): sem ouvinte, o 'error' derrubaria o principal
    return {
      script,
      enviar: (m) => void filho.send(m as Serializable, (erro) => erro && filho.kill()),
      aoMensagem: (fn) => void filho.on('message', fn),
      aoSair: (fn) => void (saiu ? fn() : saidas.push(fn)),
      matar: () => void filho.kill(),
    };
  };
}
