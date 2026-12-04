// Leitura isolada num processo à parte (revisão da Tarefa 7, Critical): uma falta de memória fatal do V8 numa thread
// derruba o processo inteiro; num processo à parte, só ele cai. `rodarIsolado` (o lado do principal) e `servirIsolado` (o
// lado do processo), com o `child_process.fork` que os testes usam no lugar do `utilityProcess` do Electron: resultado,
// progresso, erro só com a classe e o código, queda (abort), falta de memória, prazo de inatividade, cancelamento e o
// limite de memória passado ao processo. Em todos os casos, este processo (o do vitest) segue.
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { ErroCancelado } from '../../../src/main/trabalho/erros';
import { configurarIsolado, ErroIsolado, iniciarPorFork, MENSAGEM_ISOLADO, rodarIsolado } from '../../../src/main/trabalho/isolado';
import { limparTemporarias, temporaria } from '../../temporarias';
import { bootDoTrabalhador } from './boot-trabalhador';

const AQUI = dirname(fileURLToPath(import.meta.url));
let iniciar: ReturnType<typeof iniciarPorFork>;
beforeAll(() => {
  iniciar = iniciarPorFork(bootDoTrabalhador(temporaria(join(tmpdir(), 'sis-isolado-boot-')), join(AQUI, 'isolado-filho-teste.ts')));
  configurarIsolado({ iniciar, heapMb: 1024, prazoMs: 120_000 });
});
afterEach(() => configurarIsolado({ iniciar, heapMb: 1024, prazoMs: 120_000 }));
afterAll(() => {
  configurarIsolado({ iniciar: null });
  limparTemporarias();
});

async function falha(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error('não falhou');
}

describe('rodarIsolado', { timeout: 60_000 }, () => {
  test('o resultado volta (com Map, pela serialização do V8) e o progresso chega na ordem', async () => {
    expect(await rodarIsolado('eco', { a: 1, m: new Map([[1, 'um']]) })).toEqual({ a: 1, m: new Map([[1, 'um']]) });
    const passos: [number, number | null][] = [];
    expect(await rodarIsolado('progresso', { n: 3 }, { progresso: (f, t) => void passos.push([f, t]) })).toEqual({ feito: 3 });
    expect(passos).toEqual([[1, 3], [2, 3], [3, 3]]);
  });

  test('erro da tarefa: só a classe e o código atravessam (a mensagem pode citar o arquivo)', async () => {
    const e = await falha(rodarIsolado('erro', null));
    expect(e).toMatchObject({ name: 'ErroLeituraXml', code: 'EXML' });
    expect(String((e as Error).message)).not.toContain('CADEIA');
    expect(String((e as Error).stack)).not.toContain('CADEIA');
    expect(await falha(rodarIsolado('nao-existe', null))).toMatchObject({ code: 'ETIPO' });
  });

  test('o processo cai (abort) → ErroIsolado "queda"; este processo segue e o próximo roda', async () => {
    const e = await falha(rodarIsolado('abortar', null));
    expect(e).toBeInstanceOf(ErroIsolado);
    expect(e).toMatchObject({ name: 'ErroIsolado', code: 'EISOLADO', motivo: 'queda', message: MENSAGEM_ISOLADO });
    expect(await rodarIsolado('eco', 'depois')).toBe('depois');
  });

  test('o limite de memória chega ao processo; estourado, ele cai sozinho (ErroIsolado), e este segue', async () => {
    const MiB = 1024 * 1024;
    expect(await rodarIsolado<number>('heap', null)).toBeGreaterThan(1024 * MiB);
    configurarIsolado({ heapMb: 96 });
    // o limite do V8 soma a geração jovem e outros espaços aos 96 MiB da antiga
    expect(await rodarIsolado<number>('heap', null)).toBeLessThan(400 * MiB);
    const e = await falha(rodarIsolado('estourar', null));
    expect(e).toMatchObject({ code: 'EISOLADO', motivo: 'queda' });
    configurarIsolado({ heapMb: 1024 });
    expect(await rodarIsolado('eco', 'depois')).toBe('depois');
  });

  test('sem progresso pelo prazo → o processo é terminado, ErroIsolado "prazo"', async () => {
    configurarIsolado({ prazoMs: 1_500 });
    const t0 = Date.now();
    expect(await falha(rodarIsolado('pendurar', null))).toMatchObject({ code: 'EISOLADO', motivo: 'prazo' });
    expect(Date.now() - t0).toBeLessThan(10_000);
  });

  test('cancelar termina o processo: ErroCancelado; a função de cancelar sai no fim', async () => {
    const registradas: ((() => void) | null)[] = [];
    const p = rodarIsolado('pendurar', null, { aoCancelar: (fn) => void registradas.push(fn) });
    await new Promise((r) => setTimeout(r, 300));
    registradas[0]!();
    expect(await falha(p)).toBeInstanceOf(ErroCancelado);
    expect(registradas.at(-1)).toBeNull();
  });

  test('sem quem inicie o processo (não configurado, ou o início falha) → ErroIsolado "inicio"', async () => {
    configurarIsolado({ iniciar: null });
    expect(await falha(rodarIsolado('eco', 1))).toMatchObject({ code: 'EISOLADO', motivo: 'inicio' });
    configurarIsolado({
      iniciar: () => {
        throw new Error('sem processo');
      },
    });
    expect(await falha(rodarIsolado('eco', 1))).toMatchObject({ code: 'EISOLADO', motivo: 'inicio' });
  });
});

describe('provaIsolado (a fumaça do instalador)', { timeout: 60_000 }, () => {
  test('o processo começa, roda a leitura e responde: um arquivo que não é zip → EZIP; o processo que cai → EISOLADO', async () => {
    const { provaIsolado } = await import('../../../src/main/importar/prova-isolado');
    expect(await provaIsolado()).toBe('EZIP');
    configurarIsolado({ iniciar: iniciarPorFork(bootDoTrabalhador(temporaria(join(tmpdir(), 'sis-isolado-boot-')), join(AQUI, 'isolado-filho-aborta.ts'))) });
    expect(await provaIsolado()).toBe('EISOLADO');
    configurarIsolado({ iniciar: null });
    expect(await provaIsolado()).toBe('EISOLADO');
  });
});
