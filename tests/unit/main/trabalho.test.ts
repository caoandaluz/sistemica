// Trabalhos fora da janela (contrato 4, v1.9): uma thread à parte (`worker_threads`) por trabalho, um de cada vez, com
// progresso (o primeiro com `feito: 0` assim que começa), prazo de inatividade contado desde o começo e zerado a cada
// progresso, cancelamento cooperativo e, sem resposta em 2 s, a thread terminada. A thread que cai (inclusive sem
// memória) não leva o principal. Depois de cancelar, falhar ou terminar, a pasta do trabalho não existe e o destino
// não tem `.parcial`. A saída espera as operações longas por até 10 s e então as cancela. A thread roda o trabalhador
// de verdade (`servir` com `TRABALHOS`) mais os trabalhos de `trabalhos-de-teste.ts`, carregados pelo tsx.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import type { Progresso } from '../../../src/compartilhado/tipos';
import { gravarComParcial } from '../../../src/main/exportar/destino';
import {
  cancelarLeituras, cancelarTrabalho, configurarTrabalhos, ErroCancelado, ErroPrazo, rodarTrabalho, type OpcoesTrabalho,
} from '../../../src/main/trabalho/fila';
import { esperarLongas, registrarLonga } from '../../../src/main/trabalho/longas';
import { TRABALHOS } from '../../../src/main/trabalho/registro';
import { TRABALHOS_DE_TESTE_DO_APP } from '../../../src/main/trabalho/teste';
import { PREFIXO_RECONSTRUIR, PREFIXO_TRABALHO, varrerTemporarios } from '../../../src/main/trabalho/temporarios';
import { limparTemporarias, temporaria } from '../../temporarias';
import { bootDoTrabalhador } from './boot-trabalhador';

const AQUI = dirname(fileURLToPath(import.meta.url));
const base = mkdtempSync(join(tmpdir(), 'sis-trabalho-'));

beforeAll(() => {
  configurarTrabalhos({ script: bootDoTrabalhador(base, join(AQUI, 'trabalhos-de-teste.ts')) });
});
afterEach(() => configurarTrabalhos({ heapMb: 1024, prazoMs: 120_000, esperaCancelarMs: 2000 }));
afterAll(() => {
  configurarTrabalhos({ script: null });
  limparTemporarias();
});

/** Roda o trabalho guardando os progressos e a pasta do trabalho (vista no `preparar`). */
function rodar<R = unknown>(tipo: string, entrada: unknown = {}, o: Partial<OpcoesTrabalho> = {}) {
  const progressos: Progresso[] = [];
  let pasta = '';
  const t = rodarTrabalho<R>(tipo, entrada, {
    rotulo: `Teste ${tipo}`,
    leitura: true,
    ...o,
    aoProgresso: (p) => {
      progressos.push(p);
      o.aoProgresso?.(p);
    },
    preparar: async (p, ctx) => {
      pasta = p;
      writeFileSync(join(p, 'copia.sqlite'), 'cópia instantânea');
      await o.preparar?.(p, ctx);
    },
  });
  return { ...t, progressos, pasta: () => pasta };
}

/** Espera até `cond()` valer (sondagem a cada 10 ms), ou falha em `ms`. */
async function ate(cond: () => boolean, ms = 20_000): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('tempo esgotado esperando a condição');
    await new Promise((r) => setTimeout(r, 10));
  }
}

const motivo = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e);

describe('rodarTrabalho', { timeout: 60_000 }, () => {
  test('progresso em ordem, o primeiro com feito 0 e total null assim que começa; o resultado volta; a pasta sai', async () => {
    const t = rodar<{ n: number }>('contar', { n: 5 });
    expect(await t.resultado).toEqual({ n: 5 });
    expect(t.progressos.map((p) => p.feito)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(t.progressos[0]).toEqual({ id: t.id, rotulo: 'Teste contar', feito: 0, total: null });
    expect(t.progressos.slice(1).every((p) => p.total === 5 && p.id === t.id && p.rotulo === 'Teste contar')).toBe(true);
    expect(existsSync(t.pasta())).toBe(false);
  });

  test('o preparo (no principal) manda progresso, que zera o prazo, e registra quem o cancela (revisão da Tarefa 7)', async () => {
    configurarTrabalhos({ prazoMs: 1_500 });
    // um preparo de 2 s, com progresso a cada 250 ms: não estoura o prazo de 1,5 s
    const t = rodarTrabalho<{ n: number }>('contar', { n: 1 }, {
      rotulo: 'Teste preparo',
      leitura: true,
      preparar: async (_pasta, ctx) => {
        for (let i = 1; i <= 8; i++) {
          await new Promise((r) => setTimeout(r, 250));
          ctx.progresso(i, null);
        }
        // a thread, depois, tem o prazo normal: sob carga, só iniciar a thread do teste (tsx) passa de 1,5 s
        configurarTrabalhos({ prazoMs: 120_000 });
        ctx.progresso(8, 8);
      },
    });
    expect(await t.resultado).toEqual({ n: 1 });
    // cancelar no meio do preparo chama a função que o preparo registrou, e o trabalho termina cancelado
    let cancelou = false;
    const u = rodarTrabalho('contar', { n: 1 }, {
      rotulo: 'Teste preparo',
      leitura: true,
      preparar: (_pasta, ctx) =>
        new Promise<void>((_res, rej) => {
          ctx.aoCancelar(() => {
            cancelou = true;
            rej(new ErroCancelado());
          });
        }),
    });
    await new Promise((r) => setTimeout(r, 100));
    expect(cancelarTrabalho(u.id)).toBe(true);
    await expect(u.resultado).rejects.toBeInstanceOf(ErroCancelado);
    expect(cancelou).toBe(true);
  });

  test('a thread vê a pasta do trabalho com o que o principal preparou nela', async () => {
    const t = rodar<{ pasta: string; arquivos: string[] }>('verPasta');
    const r = await t.resultado;
    expect(r).toEqual({ pasta: t.pasta(), arquivos: ['copia.sqlite'] });
    expect(r.pasta.startsWith(join(tmpdir(), PREFIXO_TRABALHO))).toBe(true);
    expect(existsSync(t.pasta())).toBe(false);
  });

  test('saída em bytes volta como Uint8Array, também a de um Buffer pequeno do bloco compartilhado', async () => {
    expect([...(await rodar<Uint8Array>('bytes').resultado)]).toEqual([7, 8, 9]);
    const doBloco = await rodar<Uint8Array>('bytesDoBloco').resultado;
    expect(Buffer.from(doBloco).toString()).toBe('abc');
  });

  test('erro do trabalho volta com a classe e o code, e com um texto fixo no lugar da mensagem da thread; a pasta sai', async () => {
    const t = rodar('falhar');
    const e = (await motivo(t.resultado)) as Error;
    expect(e).toMatchObject({ name: 'ErroDeTeste', code: 'EXYZ', message: 'O trabalho falhou.' });
    // a mensagem de um leitor (xlsx, XML) pode citar o conteúdo lido: ela nunca atravessa a fronteira da thread
    expect(JSON.stringify({ ...e, m: e.message, s: e.stack })).not.toContain('de propósito');
    expect(existsSync(t.pasta())).toBe(false);
  });

  test('tipo desconhecido e entrada que o zod recusa: erro, sem derrubar nada', async () => {
    expect(await motivo(rodar('naoExiste').resultado)).toMatchObject({ code: 'ETIPO' });
    expect(await motivo(rodar('teste-lento', { ms: -1, parcial: null }).resultado)).toMatchObject({ name: expect.stringMatching(/ZodError/) });
  });

  test('thread que morre no meio → ETRABALHADOR (iniciou: falou com o principal antes); a pasta sai', async () => {
    const t = rodar('morrer');
    expect(await motivo(t.resultado)).toMatchObject({ code: 'ETRABALHADOR', iniciou: true });
    expect(existsSync(t.pasta())).toBe(false);
  });

  test('o código numérico do SQLite (errcode) atravessa a thread, sem a mensagem (revisão dos Steps 4 a 6)', async () => {
    const e = (await motivo(rodar('falharSqlite').resultado)) as Error;
    expect(e).toMatchObject({ code: 'ERR_SQLITE_ERROR', errcode: 13, message: 'O trabalho falhou.' });
    expect(JSON.stringify({ ...e, m: e.message, s: e.stack })).not.toContain('texto de dentro');
  });

  test('thread que nem começa (sem trabalhador, ou que cai ao carregar) → ETRABALHADOR com iniciou: false', async () => {
    const cai = join(base, 'cai-ao-carregar.cjs');
    writeFileSync(cai, 'process.exit(5);\n');
    const script = bootDoTrabalhador(base, join(AQUI, 'trabalhos-de-teste.ts'));
    try {
      configurarTrabalhos({ script: null });
      expect(await motivo(rodar('contar', { n: 1 }).resultado)).toMatchObject({ code: 'ETRABALHADOR', iniciou: false });
      configurarTrabalhos({ script: cai });
      expect(await motivo(rodar('contar', { n: 1 }).resultado)).toMatchObject({ code: 'ETRABALHADOR', iniciou: false });
    } finally {
      configurarTrabalhos({ script });
    }
  });

  test('heap estourado: só a thread cai (ETRABALHADOR, por memória); o principal segue e roda o próximo', async () => {
    configurarTrabalhos({ heapMb: 64 });
    const t = rodar('estourar');
    expect(await motivo(t.resultado)).toMatchObject({ code: 'ETRABALHADOR', memoria: true });
    expect(existsSync(t.pasta())).toBe(false);
    expect(await rodar('contar', { n: 2 }).resultado).toEqual({ n: 2 });
  });

  test('sem progresso pelo prazo → ErroPrazo e a thread terminada; a pasta sai', async () => {
    configurarTrabalhos({ prazoMs: 400 });
    const t0 = Date.now();
    const t = rodar('parado');
    const e = await motivo(t.resultado);
    expect(e).toBeInstanceOf(ErroPrazo);
    expect(e).toMatchObject({ code: 'EPRAZO' });
    expect(Date.now() - t0).toBeLessThan(10_000);
    expect(existsSync(t.pasta())).toBe(false);
  });

  test('o prazo zera a cada progresso e conta desde o começo (não desde o pedido na fila)', async () => {
    // O relógio do prazo (o `setTimeout` do principal) é de mentira: o tempo do prazo só passa quando o teste o avança,
    // e a partida da thread com o tsx (de 1 a mais de 5 s com a máquina carregada) não conta. A thread roda de verdade,
    // com os seus próprios relógios. Nada mais do principal usa o relógio neste caminho: os trabalhos não gravam na
    // pasta do trabalho (a remoção dela não precisa de novas tentativas).
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      configurarTrabalhos({ prazoMs: 1000 });
      const passo = 900;
      let avancado = 0;
      const andar = () => {
        vi.advanceTimersByTime(passo);
        avancado += passo;
      };
      // a cada progresso (cada um rearma o prazo antes de avisar), o relógio anda 900 ms: abaixo do prazo desde o
      // último progresso, mas 6 × 900 ms no total, mais que o quíntuplo do prazo
      const primeiro = rodarTrabalho<{ n: number }>('contar', { n: 5, espera: 5 }, { rotulo: 'primeiro', leitura: true, aoProgresso: andar });
      // na fila atrás do primeiro enquanto o relógio anda tudo isso: o prazo dele só é armado quando ele começa
      const segundo = rodarTrabalho<{ n: number }>('contar', { n: 2, espera: 5 }, { rotulo: 'segundo', leitura: true });
      expect(await primeiro.resultado).toEqual({ n: 5 });
      expect(avancado).toBe(6 * passo);
      expect(await segundo.resultado).toEqual({ n: 2 });
      // a prova de que o relógio de mentira é o do prazo: sem progresso, ele estoura quando o teste o avança
      const parado = rodarTrabalho('parado', {}, { rotulo: 'parado', leitura: true });
      // ele começa quando a fila solta o segundo (o prazo é armado ao começar); a espera é por setImmediate, que é real
      for (let i = 0; vi.getTimerCount() === 0; i++) {
        if (i > 10_000) throw new Error('o prazo do trabalho parado não foi armado');
        await new Promise((r) => setImmediate(r));
      }
      vi.advanceTimersByTime(1000);
      expect(await motivo(parado.resultado)).toBeInstanceOf(ErroPrazo);
    } finally {
      vi.useRealTimers();
    }
  });

  test('um de cada vez: o segundo só começa depois que o primeiro terminou e a pasta dele saiu', async () => {
    const ordem: string[] = [];
    const a = rodar('contar', { n: 3, espera: 30 }, { aoProgresso: (p) => ordem.push(`a${p.feito}`) });
    const b = rodar('contar', { n: 1 }, { aoProgresso: (p) => ordem.push(`b${p.feito}`) });
    void a.resultado.then(() => ordem.push(`a-fim:${existsSync(a.pasta())}`));
    await Promise.all([a.resultado, b.resultado]);
    expect(ordem).toEqual(['a0', 'a1', 'a2', 'a3', 'a-fim:false', 'b0', 'b1']);
  });

  test('cancelar cooperativo: a thread para logo, a promessa rejeita com ErroCancelado e a pasta sai', async () => {
    const t = rodar('cooperativo');
    await ate(() => t.progressos.length >= 3);
    const t0 = Date.now();
    expect(cancelarTrabalho(t.id)).toBe(true);
    const e = await motivo(t.resultado);
    expect(e).toBeInstanceOf(ErroCancelado);
    expect(Date.now() - t0).toBeLessThan(1500);
    expect(existsSync(t.pasta())).toBe(false);
    expect(cancelarTrabalho(t.id)).toBe(false);
  });

  test('cancelar sem resposta: depois de 2 s a thread é terminada; ErroCancelado e a pasta sai', async () => {
    const t = rodar('preso');
    await ate(() => t.progressos.length >= 2);
    const t0 = Date.now();
    cancelarTrabalho(t.id);
    expect(await motivo(t.resultado)).toBeInstanceOf(ErroCancelado);
    const ms = Date.now() - t0;
    expect(ms).toBeGreaterThanOrEqual(1900);
    expect(ms).toBeLessThan(5000);
    expect(existsSync(t.pasta())).toBe(false);
  });

  test('cancelar um trabalho ainda na fila: rejeita na hora, sem criar pasta; o da frente segue', async () => {
    const a = rodar('contar', { n: 3, espera: 50 });
    const b = rodar('contar', { n: 1 });
    expect(cancelarTrabalho(b.id)).toBe(true);
    expect(await motivo(b.resultado)).toBeInstanceOf(ErroCancelado);
    expect(b.progressos).toEqual([]);
    expect(b.pasta()).toBe('');
    expect(await a.resultado).toEqual({ n: 3 });
    expect(cancelarTrabalho('nao-existe')).toBe(false);
  });

  test('cancelarLeituras: cancela as leituras (a que roda e a da fila) e espera só as escritas', async () => {
    const leitura = rodar('cooperativo');
    const escrita = rodar<{ n: number }>('contar', { n: 4, espera: 50 }, { leitura: false });
    const outraLeitura = rodar('contar', { n: 1 });
    await ate(() => leitura.progressos.length >= 2);
    let escritaTerminou = false;
    void escrita.resultado.then(() => (escritaTerminou = true));
    await cancelarLeituras();
    expect(escritaTerminou).toBe(true);
    expect(await motivo(leitura.resultado)).toBeInstanceOf(ErroCancelado);
    expect(await motivo(outraLeitura.resultado)).toBeInstanceOf(ErroCancelado);
    expect(outraLeitura.progressos).toEqual([]);
    expect(await escrita.resultado).toEqual({ n: 4 });
    for (const t of [leitura, escrita]) expect(existsSync(t.pasta())).toBe(false);
  });

  test('o trabalho de teste (teste-lento) fica fora do registro do app; espera, avança e para quando pedem', async () => {
    expect(Object.keys(TRABALHOS)).not.toContain('teste-lento');
    expect(Object.keys(TRABALHOS_DE_TESTE_DO_APP)).toEqual(['teste-lento']);
    const pronto = rodar('teste-lento', { ms: 250, parcial: null });
    expect(await pronto.resultado).toEqual({ ms: 250 });
    expect(pronto.progressos.at(-1)).toMatchObject({ feito: 250, total: 250 });
    const longo = rodar('teste-lento', { ms: 600_000, parcial: null });
    await ate(() => longo.progressos.length >= 2);
    cancelarTrabalho(longo.id);
    expect(await motivo(longo.resultado)).toBeInstanceOf(ErroCancelado);
  });
});

describe('depois de cancelar, falhar ou terminar: sem pasta do trabalho e sem .parcial no destino', { timeout: 60_000 }, () => {
  /** Exporta pelo `.parcial` do destino, gravado em fluxo pela thread (como o pacote do projeto). */
  function exportar(destino: string, entrada: { pedacos: number; falhar?: boolean }) {
    let t: ReturnType<typeof rodar> | null = null;
    const fim = gravarComParcial(destino, async (parcial) => {
      t = rodar('escreverParcial', { ...entrada, parcial });
      await t.resultado;
    });
    return { fim, t: () => t };
  }

  test('terminar: o destino tem o novo, nada de .parcial, a pasta saiu', async () => {
    const p = temporaria(join(tmpdir(), 'sis-destino-trabalho-'));
    const destino = join(p, 'pacote.zip');
    writeFileSync(destino, 'anterior');
    const e = exportar(destino, { pedacos: 3 });
    await e.fim;
    expect(readFileSync(destino, 'utf8')).toBe('pedaço 1\npedaço 2\npedaço 3\n');
    expect(readdirSync(p)).toEqual(['pacote.zip']);
    expect(existsSync(e.t()!.pasta())).toBe(false);
  });

  test('falhar no meio: o destino anterior fica intacto, nada de .parcial, a pasta saiu', async () => {
    const p = temporaria(join(tmpdir(), 'sis-destino-trabalho-'));
    const destino = join(p, 'pacote.zip');
    writeFileSync(destino, 'anterior');
    const e = exportar(destino, { pedacos: 10, falhar: true });
    expect(await motivo(e.fim)).toMatchObject({ code: 'EGRAVAR' });
    expect(readFileSync(destino, 'utf8')).toBe('anterior');
    expect(readdirSync(p)).toEqual(['pacote.zip']);
    expect(existsSync(e.t()!.pasta())).toBe(false);
  });

  test('cancelar no meio: o destino anterior fica intacto, nada de .parcial, a pasta saiu', async () => {
    const p = temporaria(join(tmpdir(), 'sis-destino-trabalho-'));
    const destino = join(p, 'pacote.zip');
    writeFileSync(destino, 'anterior');
    const e = exportar(destino, { pedacos: 1000 });
    await ate(() => (e.t()?.progressos.length ?? 0) >= 3);
    expect(existsSync(`${destino}.parcial`)).toBe(true);
    cancelarTrabalho(e.t()!.id);
    expect(await motivo(e.fim)).toBeInstanceOf(ErroCancelado);
    expect(readFileSync(destino, 'utf8')).toBe('anterior');
    expect(readdirSync(p)).toEqual(['pacote.zip']);
    expect(existsSync(e.t()!.pasta())).toBe(false);
  });
});

describe('longas: a saída espera até o prazo e então cancela', { timeout: 60_000 }, () => {
  test('registrarLonga devolve a mesma promessa; esperarLongas sem nada pendente: terminaram', async () => {
    const p = Promise.resolve(3);
    expect(registrarLonga('x', p)).toBe(p);
    expect(await esperarLongas(1000)).toBe('terminaram');
  });

  test('esperarLongas espera as que terminam antes do prazo, inclusive as que entram enquanto espera', async () => {
    let fim = 0;
    registrarLonga('a', new Promise((r) => setTimeout(r, 150)).then(() => {
      registrarLonga('b', new Promise((r) => setTimeout(r, 150)).then(() => (fim = Date.now())));
    }));
    const t0 = Date.now();
    expect(await esperarLongas(5000)).toBe('terminaram');
    expect(fim).toBeGreaterThan(0);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(280);
  });

  test('sem prazo (null): espera a que rejeita também', async () => {
    registrarLonga('falha', new Promise((_r, rej) => setTimeout(() => rej(new Error('x')), 100))).catch(() => undefined);
    expect(await esperarLongas(null)).toBe('terminaram');
  });

  test('uma gravação no principal que começa pouco antes do prazo: a espera vai até ela terminar e nada de .parcial fica', async () => {
    const p = temporaria(join(tmpdir(), 'sis-longas-'));
    const destino = join(p, 'tabela.csv');
    writeFileSync(destino, 'anterior');
    // algo que não se cancela segura a espera até depois do prazo
    registrarLonga('backup', new Promise((r) => setTimeout(r, 900)));
    let gravacao: Promise<void> | null = null;
    setTimeout(() => {
      gravacao = gravarComParcial(destino, async (parcial) => {
        writeFileSync(parcial, 'metade');
        await new Promise((r) => setTimeout(r, 600));
        writeFileSync(parcial, 'novo');
      });
    }, 250);
    expect(await esperarLongas(300)).toBe('canceladas');
    expect(gravacao).not.toBeNull();
    expect(readdirSync(p)).toEqual(['tabela.csv']);
    expect(readFileSync(destino, 'utf8')).toBe('novo');
  });

  test('exportação com trabalho no prazo: a gravação inteira é uma operação longa; cancelada, sem .parcial e com o anterior intacto logo que a espera termina', async () => {
    const p = temporaria(join(tmpdir(), 'sis-longas-'));
    const destino = join(p, 'pacote.zip');
    writeFileSync(destino, 'anterior');
    const h: { t: ReturnType<typeof rodar> | null } = { t: null };
    const fim = motivo(
      gravarComParcial(
        destino,
        async (parcial) => {
          h.t = rodar('escreverParcial', { parcial, pedacos: 10_000 });
          await h.t.resultado;
        },
        { cancelar: () => void (h.t && cancelarTrabalho(h.t.id)) },
      ),
    );
    await ate(() => (h.t?.progressos.length ?? 0) >= 3);
    expect(await esperarLongas(200)).toBe('canceladas');
    expect(readdirSync(p)).toEqual(['pacote.zip']);
    expect(readFileSync(destino, 'utf8')).toBe('anterior');
    expect(existsSync(h.t!.pasta())).toBe(false);
    expect(await fim).toBeInstanceOf(ErroCancelado);
  });

  test('esperarLongas(10_000) com um trabalho preso: cancela em ~10 s, a thread é terminada e a pasta sai', async () => {
    const t = rodar('preso');
    const fim = motivo(t.resultado);
    await ate(() => t.progressos.length >= 2);
    const t0 = Date.now();
    expect(await esperarLongas(10_000)).toBe('canceladas');
    const ms = Date.now() - t0;
    // 10 s de espera, e então o pedido de cancelar, que o preso não ouve: mais 2 s até a thread ser terminada
    expect(ms).toBeGreaterThanOrEqual(9_900);
    expect(ms).toBeLessThan(13_500);
    expect(await fim).toBeInstanceOf(ErroCancelado);
    expect(existsSync(t.pasta())).toBe(false);
    console.log(`esperarLongas com trabalho preso: ${ms} ms`);
  });
});

describe('varrerTemporarios', () => {
  test('apaga só as pastas com o prefixo dos trabalhos ou da reconstrução: deste processo, de processo que já saiu, ou sem pid e com mais de 1 h', () => {
    const pasta = temporaria(join(tmpdir(), 'sis-varrer-'));
    const morto = spawnSync(process.execPath, ['-e', '']).pid!;
    const vivo = process.ppid;
    const agora = Date.now();
    const criar = (nome: string, horasAtras = 0) => {
      const c = join(pasta, nome);
      mkdirSync(c);
      writeFileSync(join(c, 'copia.sqlite'), 'x');
      const t = new Date(agora - horasAtras * 3_600_000);
      utimesSync(c, t, t);
    };
    criar(`${PREFIXO_TRABALHO}${process.pid}-aaa`);
    criar(`${PREFIXO_TRABALHO}${morto}-bbb`);
    criar(`${PREFIXO_TRABALHO}${vivo}-ccc`);
    criar(`${PREFIXO_TRABALHO}${vivo}-velha`, 2);
    criar(`${PREFIXO_RECONSTRUIR}${process.pid}-ddd`);
    criar(`${PREFIXO_RECONSTRUIR}nova`);
    criar(`${PREFIXO_RECONSTRUIR}velha`, 2);
    criar('outra-pasta', 2);
    writeFileSync(join(pasta, `${PREFIXO_TRABALHO}arquivo.txt`), 'não é pasta');
    expect(varrerTemporarios(agora, pasta)).toBe(4);
    // a de um processo vivo nunca sai, nem com mais de 1 h; a regra da idade vale só para nome sem pid
    expect(readdirSync(pasta).sort()).toEqual(
      [`${PREFIXO_RECONSTRUIR}nova`, `${PREFIXO_TRABALHO}${vivo}-ccc`, `${PREFIXO_TRABALHO}${vivo}-velha`, `${PREFIXO_TRABALHO}arquivo.txt`, 'outra-pasta'].sort(),
    );
    expect(varrerTemporarios(agora, join(pasta, 'nao-existe'))).toBe(0);
  });

  test('pid vivo, mas com mais de 24 h: sai também (no Windows o pid de uma instância que caiu pode ser reusado)', () => {
    const pasta = temporaria(join(tmpdir(), 'sis-varrer-24h-'));
    const vivo = process.ppid;
    const agora = Date.now();
    const criar = (nome: string, horasAtras: number) => {
      const c = join(pasta, nome);
      mkdirSync(c);
      writeFileSync(join(c, 'copia.sqlite'), 'x');
      const t = new Date(agora - horasAtras * 3_600_000);
      utimesSync(c, t, t);
    };
    criar(`${PREFIXO_TRABALHO}${vivo}-23h`, 23);
    criar(`${PREFIXO_TRABALHO}${vivo}-25h`, 25);
    criar(`${PREFIXO_RECONSTRUIR}${vivo}-25h`, 25);
    expect(varrerTemporarios(agora, pasta)).toBe(2);
    expect(readdirSync(pasta)).toEqual([`${PREFIXO_TRABALHO}${vivo}-23h`]);
  });
});
