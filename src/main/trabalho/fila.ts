// Fila dos trabalhos fora da janela (contrato 4, v1.9). Um trabalho por vez, numa thread à parte (`worker_threads`,
// até 1.024 MiB de heap: sem memória, só a thread cai). Ao começar, o principal cria a pasta temporária do trabalho,
// avisa o primeiro progresso (`feito: 0`), arma o prazo de inatividade (120 s sem progresso, contados desde o começo,
// não desde o pedido na fila; cada progresso zera o relógio) e prepara o que a thread vai ler (a cópia instantânea do
// banco, na pasta do trabalho). Cancelar pede o fim à thread (memória compartilhada, lida até num laço síncrono),
// espera 2 s e termina a thread. A promessa do resultado só termina depois que a thread saiu e a pasta do trabalho foi
// apagada (com novas tentativas), mesmo em falha ou cancelamento: quem grava um `.parcial` a partir dela nunca o apaga
// com a thread ainda escrevendo. A exceção (revisão final do Fable, I2): uma thread presa numa chamada nativa (o SQLite
// lendo um banco feito para travar) não sai com o `terminate()`; passados `esperaSaidaMs` sem o `'exit'`, a promessa
// responde sem ela (prazo, cancelado ou o que a thread já tinha respondido), a thread fica marcada como presa
// (`threadsPresas`; o `'exit'` dela, se vier, só tira a marca) e a fila segue. Os trabalhos que gravam um `.parcial`
// escrevem em JavaScript, que o `terminate()` interrompe. Fechar o projeto cancela os trabalhos de leitura e espera os
// de escrita; sair do programa espera todos por até 10 s (`longas.ts`) e, com thread presa, sai à força (`index.ts`).
// Sem import do Electron: o app passa o caminho do trabalhador.
import { randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import type { Progresso } from '../../compartilhado/tipos';
import { removerPastaAssinc } from '../tentativas';
import { registrarLonga } from './longas';
import { ErroCancelado, ErroPrazo, ETRABALHADOR } from './erros';
import type { MensagemDaThread, PedidoThread } from './servir';
import { pastaDoTrabalho } from './temporarios';

export { ErroCancelado, ErroPrazo, ETRABALHADOR };

type Config = {
  /** Caminho do trabalhador (no app, o `?modulePath` de `trabalhador.ts`); `null`: nenhum trabalho roda. */
  script: string | null;
  /** `resourceLimits.maxOldGenerationSizeMb` da thread. */
  heapMb: number;
  /** Prazo de inatividade: sem progresso por isto, a thread é terminada. */
  prazoMs: number;
  /** Depois de pedir o fim, quanto esperar antes de terminar a thread. */
  esperaCancelarMs: number;
  /** Depois do `terminate()`, quanto esperar o `'exit'` antes de seguir sem ele (thread presa numa chamada nativa). */
  esperaSaidaMs: number;
};

const config: Config = { script: null, heapMb: 1024, prazoMs: 120_000, esperaCancelarMs: 2000, esperaSaidaMs: 1000 };

/** O app passa o trabalhador na partida; os testes trocam também os limites. */
export function configurarTrabalhos(c: Partial<Config>): void {
  Object.assign(config, c);
}

export type OpcoesTrabalho = {
  /** Rótulo em português do progresso ("Exportando a planilha"). */
  rotulo: string;
  /** Trabalho de leitura: fechar o projeto o cancela (os de escrita são esperados). */
  leitura: boolean;
  aoProgresso?(p: Progresso): void;
  /**
   * Roda no principal quando o trabalho começa, antes da thread: põe na pasta do trabalho o que ela vai ler. O `ctx`
   * (revisão da Tarefa 7) deixa um preparo longo (a leitura isolada de um arquivo, num processo à parte) mandar progresso,
   * que zera o prazo, e registrar a função que o cancela (`tarefa.cancelar`, fechar o projeto, sair).
   */
  preparar?(pastaTemp: string, ctx: CtxPreparo): void | Promise<void>;
};

/** O que o preparo de um trabalho recebe do principal. */
export type CtxPreparo = {
  progresso(feito: number, total: number | null): void;
  /** Registra (ou tira, com `null`) a função que cancela o preparo em andamento. */
  aoCancelar(fn: (() => void) | null): void;
  cancelado(): boolean;
};

type Pedido = {
  id: string;
  tipo: string;
  entrada: unknown;
  o: OpcoesTrabalho;
  cancelado: boolean;
  /** Com a thread rodando: pede o fim a ela (e a termina em 2 s). */
  aoCancelar: (() => void) | null;
  resolver(v: unknown): void;
  rejeitar(e: unknown): void;
  resultado: Promise<unknown>;
};

/** O texto de todo erro que vem da thread: dela, só a classe e o código atravessam (a mensagem pode citar o conteúdo lido). */
export const MENSAGEM_FALHA_TRABALHO = 'O trabalho falhou.';

const fila: Pedido[] = [];
let rodando: Pedido | null = null;

/** Threads cujo fim foi pedido (`terminate()`) e que ainda não saíram: as presas numa chamada nativa ficam aqui. */
const presas = new Set<Worker>();

/** Quantas threads tiveram o fim pedido e ainda não saíram (revisão final do Fable, I2). */
export function threadsPresas(): number {
  return presas.size;
}

/**
 * Espera, por até `ms`, que as threads com o fim pedido saiam; devolve quantas sobram. A saída do programa sai à força
 * quando sobra alguma: uma thread presa numa chamada nativa segura o processo (nem `app.quit()` nem `app.exit()` nem
 * `process.exit()` terminam) e, com ele, a instância única.
 */
export async function esperarThreadsPresas(ms: number): Promise<number> {
  const limite = Date.now() + ms;
  while (presas.size > 0 && Date.now() < limite) {
    await new Promise((r) => setTimeout(r, Math.max(1, Math.min(50, limite - Date.now()))));
  }
  return presas.size;
}

/**
 * A thread caiu (ou nem começou); `memoria` quando foi por falta de memória; `iniciou` quando a thread chegou a falar com
 * o principal (o trabalho começou) antes de cair. Sem `iniciou`, a thread nem começou o trabalho (sem trabalhador, ou
 * caiu ao carregar): quem chama não culpa a entrada (revisão dos Steps 4 a 6, Important 1).
 */
function erroTrabalhador(memoria = false, iniciou = false): Error {
  const msg = memoria ? 'O trabalho ficou sem memória e foi interrompido.' : 'O trabalho parou no meio.';
  return Object.assign(new Error(msg), { name: 'ErroTrabalhador', code: ETRABALHADOR, memoria, iniciou });
}

function avisar(p: Pedido, feito: number, total: number | null): void {
  try {
    p.o.aoProgresso?.({ id: p.id, rotulo: p.o.rotulo, feito, total });
  } catch {
    /* quem acompanha o progresso nunca derruba o trabalho */
  }
}

/** Prazo de inatividade: armado ao começar, zerado a cada progresso. */
class Relogio {
  estourou = false;
  aoEstourar: (() => void) | null = null;
  private t: ReturnType<typeof setTimeout> | null = null;
  rearmar(): void {
    if (this.t) clearTimeout(this.t);
    this.t = setTimeout(() => {
      this.estourou = true;
      this.aoEstourar?.();
    }, config.prazoMs);
  }
  parar(): void {
    if (this.t) clearTimeout(this.t);
    this.t = null;
  }
}

type Desfecho = { ok: true; valor: unknown } | { ok: false; erro: unknown };

/**
 * Roda o pedido na thread; resolve ou rejeita depois que a thread saiu ou, se ela não sai em `esperaSaidaMs` depois do
 * `terminate()` (presa numa chamada nativa), sem ela.
 */
function naThread(p: Pedido, pasta: string, relogio: Relogio): Promise<unknown> {
  return new Promise((resolver, rejeitar) => {
    if (!config.script) {
      rejeitar(erroTrabalhador());
      return;
    }
    const sinal = new Int32Array(new SharedArrayBuffer(4));
    const pedido: PedidoThread = { tipo: p.tipo, entrada: p.entrada, pastaTemp: pasta, sinal };
    let w: Worker;
    try {
      w = new Worker(config.script, { workerData: pedido, resourceLimits: { maxOldGenerationSizeMb: config.heapMb } });
    } catch {
      rejeitar(erroTrabalhador());
      return;
    }
    let saida: Desfecho | null = null;
    let semMemoria = false;
    let falou = false;
    let terminar: ReturnType<typeof setTimeout> | null = null;
    let abandonar: ReturnType<typeof setTimeout> | null = null;
    let respondeu = false;
    const responder = () => {
      if (respondeu) return;
      respondeu = true;
      if (terminar) clearTimeout(terminar);
      if (abandonar) clearTimeout(abandonar);
      p.aoCancelar = null;
      relogio.aoEstourar = null;
      const s = saida as Desfecho | null;
      if (s?.ok) resolver(s.valor);
      else if (relogio.estourou) rejeitar(new ErroPrazo());
      else if (p.cancelado) rejeitar(new ErroCancelado());
      else if (s) rejeitar(s.erro);
      else rejeitar(erroTrabalhador(semMemoria, falou));
    };
    const encerrar = () => {
      if (abandonar) return;
      presas.add(w);
      w.terminate().catch(() => undefined);
      // presa numa chamada nativa, a thread não sai: responde sem ela (e ela não segura o laço de eventos)
      abandonar = setTimeout(() => {
        w.unref();
        responder();
      }, config.esperaSaidaMs);
    };
    p.aoCancelar = () => {
      Atomics.store(sinal, 0, 1);
      terminar ??= setTimeout(encerrar, config.esperaCancelarMs);
    };
    relogio.aoEstourar = encerrar;
    w.on('message', (m: MensagemDaThread) => {
      falou = true;
      if (saida) return;
      if (m.tipo === 'progresso') {
        relogio.rearmar();
        avisar(p, m.feito, m.total);
        return;
      }
      saida =
        m.tipo === 'ok'
          ? { ok: true, valor: m.resultado }
          : {
              ok: false,
              erro: Object.assign(new Error(MENSAGEM_FALHA_TRABALHO), {
                name: m.nome,
                ...(m.code !== undefined ? { code: m.code } : {}),
                ...(typeof m.errcode === 'number' ? { errcode: m.errcode } : {}),
              }),
            };
      // a resposta chegou: a thread não tem mais nada a fazer (um relógio esquecido no trabalho não a segura)
      encerrar();
    });
    w.on('error', (e) => {
      if ((e as { code?: unknown }).code === 'ERR_WORKER_OUT_OF_MEMORY') semMemoria = true;
    });
    w.on('exit', () => {
      presas.delete(w);
      // a thread presa que enfim saiu depois da resposta só sai da lista
      responder();
    });
    if (p.cancelado) p.aoCancelar();
  });
}

/** Roda `p` do começo ao fim: pasta, primeiro progresso, prazo, preparo, thread e a limpeza da pasta. */
async function executar(p: Pedido): Promise<void> {
  let pasta: string | null = null;
  let desfecho: Desfecho;
  const relogio = new Relogio();
  try {
    pasta = pastaDoTrabalho();
    avisar(p, 0, null);
    relogio.rearmar();
    if (p.o.preparar) {
      const ctx: CtxPreparo = {
        progresso: (feito, total) => {
          relogio.rearmar();
          avisar(p, feito, total);
        },
        aoCancelar: (fn) => {
          p.aoCancelar = fn;
        },
        cancelado: () => p.cancelado,
      };
      try {
        await p.o.preparar(pasta, ctx);
      } finally {
        p.aoCancelar = null;
      }
    }
    if (p.cancelado) throw new ErroCancelado();
    if (relogio.estourou) throw new ErroPrazo();
    desfecho = { ok: true, valor: await naThread(p, pasta, relogio) };
  } catch (e) {
    desfecho = { ok: false, erro: e };
  } finally {
    relogio.parar();
  }
  if (pasta) {
    try {
      await removerPastaAssinc(pasta);
    } catch (e) {
      // fica para a varredura da saída ou da próxima partida (varrerTemporarios)
      const code = (e as { code?: unknown }).code;
      console.error(`[trabalho] a pasta temporária não saiu agora${typeof code === 'string' ? ` (${code})` : ''}`);
    }
  }
  if (desfecho.ok) p.resolver(desfecho.valor);
  else p.rejeitar(desfecho.erro);
}

function seguir(): void {
  if (rodando || fila.length === 0) return;
  const p = fila.shift()!;
  rodando = p;
  void executar(p).finally(() => {
    rodando = null;
    seguir();
  });
}

/**
 * Põe o trabalho `tipo` na fila. Devolve o `id` (o do progresso e de `tarefa.cancelar`) e o resultado: a saída do
 * trabalho, ou `ErroCancelado`, `ErroPrazo`, o erro do trabalho (a classe e o `code` dele, com o texto fixo
 * `MENSAGEM_FALHA_TRABALHO`) ou um erro `ETRABALHADOR`
 * (thread que caiu, com `memoria: true` quando foi por falta de memória). Fica anotado entre as operações longas.
 */
export function rodarTrabalho<R>(tipo: string, entrada: unknown, o: OpcoesTrabalho): { id: string; resultado: Promise<R> } {
  const id = randomUUID();
  let resolver!: (v: unknown) => void;
  let rejeitar!: (e: unknown) => void;
  const resultado = new Promise<unknown>((res, rej) => {
    resolver = res;
    rejeitar = rej;
  });
  fila.push({ id, tipo, entrada, o, cancelado: false, aoCancelar: null, resolver, rejeitar, resultado });
  registrarLonga(`trabalho ${tipo}`, resultado, () => cancelarTrabalho(id));
  seguir();
  return { id, resultado: resultado as Promise<R> };
}

/**
 * Cancela o trabalho `id`: na fila, sai dela e rejeita na hora; rodando, pede o fim à thread e a termina em 2 s.
 * `false` se não há trabalho com esse id na fila nem rodando.
 */
export function cancelarTrabalho(id: string): boolean {
  const i = fila.findIndex((p) => p.id === id);
  if (i >= 0) {
    const [p] = fila.splice(i, 1);
    p!.cancelado = true;
    p!.rejeitar(new ErroCancelado());
    return true;
  }
  if (rodando?.id !== id) return false;
  if (!rodando.cancelado) {
    rodando.cancelado = true;
    rodando.aoCancelar?.();
  }
  return true;
}

/** Fechar o projeto: cancela os trabalhos de leitura (o que roda e os da fila) e espera os de escrita terminarem. */
export async function cancelarLeituras(): Promise<void> {
  const todos = [...(rodando ? [rodando] : []), ...fila];
  for (const p of todos) if (p.o.leitura) cancelarTrabalho(p.id);
  await Promise.allSettled(todos.map((p) => p.resultado));
}
