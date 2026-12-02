// Uma thread dos trabalhos presa numa chamada nativa (revisão final do Fable, I2; correção mínima, decisão do
// Alexandre): um pacote com um banco de trabalho feito para travar a leitura do esquema (`tests/apoio/banco-hostil.ts`)
// prende a thread dentro do SQLite, onde `Worker.terminate()` não chega. Antes, a fila esperava o `'exit'` dessa thread
// para sempre: o "Abrir pacote" não respondia, cancelar não respondia e todo trabalho seguinte ficava na fila. Agora,
// depois do `terminate()` pedido pelo prazo ou pelo cancelar, a resposta vem (prazo ou cancelado), a thread fica
// marcada como presa (e é ignorada quando sair) e a fila segue. A saída do programa consulta `esperarThreadsPresas` para
// sair à força em vez de ficar viva segurando a instância única.
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { MENSAGEM_TRAZIDO_INTERROMPIDO, ROTULO_BANCO_TRAZIDO, TRABALHO_BANCO_TRAZIDO, type EntradaBancoTrazido } from '../../../src/main/projeto/bancoTrazido-entrada';
import { montarTrazidoNaThread } from '../../../src/main/projeto/bancoTrazido-na-thread';
import {
  cancelarTrabalho, configurarTrabalhos, ErroCancelado, ErroPrazo, esperarThreadsPresas, rodarTrabalho, threadsPresas,
} from '../../../src/main/trabalho/fila';
import { montarBancoHostil } from '../../apoio/banco-hostil';
import { limparTemporarias, temporaria } from '../../temporarias';
import { bootDoTrabalhador } from './boot-trabalhador';

const AQUI = dirname(fileURLToPath(import.meta.url));
const base = temporaria(join(tmpdir(), 'sis-thread-presa-'));

beforeAll(() => {
  configurarTrabalhos({ script: bootDoTrabalhador(base, join(AQUI, 'trabalhos-de-teste.ts')) });
});
afterEach(() => configurarTrabalhos({ prazoMs: 120_000, esperaCancelarMs: 2000 }));
afterAll(() => {
  configurarTrabalhos({ script: null });
  limparTemporarias();
});

let n = 0;
/** A entrada do trabalho `banco-trazido` com um banco hostil novo (680 ponteiros em 6 níveis: a leitura não termina). */
function entradaHostil(): EntradaBancoTrazido {
  const pasta = join(base, `caso-${++n}`);
  mkdirSync(pasta, { recursive: true });
  const trazido = join(pasta, 'trazido.sqlite');
  montarBancoHostil(trazido);
  const idProjeto = 'projeto-hostil';
  return {
    pastaProjeto: pasta,
    trazido,
    destino: join(pasta, 'montado.sqlite'),
    idProjeto,
    info: { formato: 1, versaoPrograma: '1.0.0', exportadoEm: '2026-12-02T12:00:00.000Z', comVideos: false, idProjeto, ultimoEvento: 1, hashUltimoEvento: 'a'.repeat(64) },
  };
}

const SEM_RESPOSTA = 'sem resposta';
/** O desfecho de `p` (valor ou erro), ou `SEM_RESPOSTA` passados `ms`. */
function desfechoEm(p: Promise<unknown>, ms: number): Promise<unknown> {
  return Promise.race([p.then((v) => v, (e: unknown) => e), new Promise((r) => setTimeout(() => r(SEM_RESPOSTA), ms))]);
}

/**
 * Conta os avisos de progresso de um trabalho: o 1º é do principal, ao começar; o 2º é da thread, ao partir (a
 * partida com o tsx leva de 1 a mais de 5 s com a suíte inteira rodando), logo antes de abrir o banco e entrar na
 * leitura nativa. `partiu()` espera o 2º e mais meio segundo.
 */
function avisos() {
  let n = 0;
  let partida = 0;
  return {
    aoProgresso: () => {
      n++;
      if (n === 2) partida = Date.now();
    },
    get n() {
      return n;
    },
    get partida() {
      return partida;
    },
    async partiu(): Promise<void> {
      const t0 = Date.now();
      while (n < 2) {
        if (Date.now() - t0 > 50_000) throw new Error('a thread não partiu em 50 s');
        await new Promise((r) => setTimeout(r, 20));
      }
      await new Promise((r) => setTimeout(r, 500));
    },
  };
}

describe('thread presa numa chamada nativa', { timeout: 120_000 }, () => {
  test('o banco hostil prende mesmo a leitura do esquema (a prova da prova)', async () => {
    // sem prazo nem cancelamento, o trabalho não termina em 6 s depois de a thread partir (a leitura normal do esquema
    // leva milissegundos)
    configurarTrabalhos({ prazoMs: 120_000, esperaCancelarMs: 500 });
    const a = avisos();
    const t = rodarTrabalho(TRABALHO_BANCO_TRAZIDO, entradaHostil(), { rotulo: ROTULO_BANCO_TRAZIDO, leitura: false, aoProgresso: a.aoProgresso });
    await a.partiu();
    expect(await desfechoEm(t.resultado, 6000)).toBe(SEM_RESPOSTA);
    // cancela para os próximos casos (com a correção, a resposta vem logo; a thread fica presa)
    expect(cancelarTrabalho(t.id)).toBe(true);
    expect(await desfechoEm(t.resultado, 10_000)).toBeInstanceOf(ErroCancelado);
  });

  test('prazo: o pacote é recusado em menos de 10 s, a thread fica marcada como presa e o trabalho seguinte roda', async () => {
    // O prazo é rearmado a cada aviso, com o valor da configuração naquele momento. Começa longo (o prazo armado ao
    // começar não pode estourar durante a partida da thread) e cai para 2 s logo depois: o aviso da thread, ao partir,
    // rearma o prazo com 2 s, contados de quando ela entra na leitura nativa.
    configurarTrabalhos({ prazoMs: 60_000, esperaCancelarMs: 500 });
    const antes = threadsPresas();
    const a = avisos();
    const primeiro = montarTrazidoNaThread(entradaHostil(), {
      aoProgresso: () => {
        a.aoProgresso();
        // depois do rearme que segue o 1º aviso (o principal avisa e então arma o prazo)
        if (a.n === 1) setTimeout(() => configurarTrabalhos({ prazoMs: 2000 }), 0);
        // o aviso da thread já rearmou o prazo com 2 s (o principal rearma e então avisa); o trabalho seguinte, cuja
        // partida também passa de 2 s com a suíte inteira rodando, volta a ter o prazo longo
        if (a.n === 2) configurarTrabalhos({ prazoMs: 120_000 });
      },
    });
    const seguinte = rodarTrabalho<{ n: number }>('contar', { n: 2 }, { rotulo: 'Seguinte', leitura: true }).resultado;
    expect(await desfechoEm(primeiro, 90_000)).toEqual({ recusa: MENSAGEM_TRAZIDO_INTERROMPIDO });
    const ms = Date.now() - a.partida;
    expect(a.n).toBeGreaterThanOrEqual(2);
    // 2 s de prazo e 1 s esperando o 'exit' que não vem
    expect(ms).toBeLessThan(10_000);
    expect(threadsPresas()).toBe(antes + 1);
    expect(await desfechoEm(seguinte, 60_000)).toEqual({ n: 2 });
    console.log(`thread presa, prazo de 2 s: resposta ${ms} ms depois de a thread partir`);
  });

  test('cancelar: responde em menos de 10 s com ErroCancelado e o trabalho seguinte roda', async () => {
    configurarTrabalhos({ prazoMs: 120_000, esperaCancelarMs: 500 });
    const antes = threadsPresas();
    const a = avisos();
    const t = rodarTrabalho(TRABALHO_BANCO_TRAZIDO, entradaHostil(), { rotulo: ROTULO_BANCO_TRAZIDO, leitura: false, aoProgresso: a.aoProgresso });
    const seguinte = rodarTrabalho<{ n: number }>('contar', { n: 2 }, { rotulo: 'Seguinte', leitura: true }).resultado;
    await a.partiu();
    const t0 = Date.now();
    expect(cancelarTrabalho(t.id)).toBe(true);
    expect(await desfechoEm(t.resultado, 15_000)).toBeInstanceOf(ErroCancelado);
    expect(Date.now() - t0).toBeLessThan(10_000);
    expect(threadsPresas()).toBe(antes + 1);
    expect(await desfechoEm(seguinte, 60_000)).toEqual({ n: 2 });
  });

  test('esperarThreadsPresas: com as presas, devolve quantas sobram depois da espera (a saída sai à força)', async () => {
    expect(threadsPresas()).toBeGreaterThanOrEqual(1);
    const t0 = Date.now();
    expect(await esperarThreadsPresas(300)).toBe(threadsPresas());
    expect(Date.now() - t0).toBeGreaterThanOrEqual(250);
  });

  test('uma thread presa num laço de JavaScript sai com o terminate(): não fica marcada como presa', async () => {
    configurarTrabalhos({ prazoMs: 400 });
    const antes = threadsPresas();
    const e = await desfechoEm(rodarTrabalho('preso', {}, { rotulo: 'Preso', leitura: true }).resultado, 30_000);
    expect(e).toBeInstanceOf(ErroPrazo);
    expect(await esperarThreadsPresas(2000)).toBe(antes);
  });
});
