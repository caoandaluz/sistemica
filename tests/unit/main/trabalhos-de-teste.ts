// Trabalhos só dos testes de unidade da fila (tests/unit/main/trabalho.test.ts), servidos pela mesma `servir` do
// trabalhador de verdade, junto com os de `TRABALHOS`. Este arquivo roda dentro da thread, carregado pelo tsx.
import { readdirSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { parentPort, workerData } from 'node:worker_threads';
import { ErroCancelado, TRABALHOS, type Trabalho } from '../../../src/main/trabalho/registro';
import { servir } from '../../../src/main/trabalho/servir';
import { TRABALHOS_DE_TESTE_DO_APP } from '../../../src/main/trabalho/teste';

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const numero = (x: unknown, chave: string): number => Number((x as Record<string, unknown>)[chave]);

const TRABALHOS_DE_TESTE: Record<string, Trabalho> = {
  /** Progresso de 1 a n, com `espera` ms entre eles. */
  async contar(entrada, ctx) {
    const n = numero(entrada, 'n');
    const espera = numero(entrada, 'espera') || 5;
    for (let i = 1; i <= n; i++) {
      await esperar(espera);
      ctx.progresso(i, n);
    }
    return { n };
  },
  async bytes() {
    return new Uint8Array([7, 8, 9]);
  },
  /** Bytes de um `Buffer` pequeno, que o Node tira de um bloco compartilhado (não pode ser transferido como está). */
  async bytesDoBloco() {
    return Buffer.from('abc');
  },
  async falhar() {
    throw Object.assign(new Error('falhou de propósito'), { name: 'ErroDeTeste', code: 'EXYZ' });
  },
  /** Um erro do SQLite de disco cheio (SQLITE_FULL), com o código numérico. */
  async falharSqlite() {
    throw Object.assign(new Error('database or disk is full: texto de dentro'), { code: 'ERR_SQLITE_ERROR', errcode: 13 });
  },
  async morrer(_e, ctx) {
    ctx.progresso(1, 2);
    await esperar(20);
    process.exit(3);
  },
  async estourar() {
    const lista: number[][] = [];
    for (;;) lista.push(new Array<number>(1_000_000).fill(1));
  },
  /** Nunca avança e nunca termina (um relógio mantém a thread viva). */
  async parado() {
    setInterval(() => undefined, 1000);
    await new Promise(() => undefined);
    return {};
  },
  /** Avança a cada 20 ms e para quando pedem. */
  async cooperativo(_e, ctx) {
    for (let i = 1; ; i++) {
      if (ctx.cancelado()) throw new ErroCancelado();
      ctx.progresso(i, null);
      await esperar(20);
    }
  },
  /** Laço síncrono que nunca olha o pedido de cancelar: só terminar a thread o para. */
  async preso(_e, ctx) {
    ctx.progresso(1, null);
    for (;;) {
      /* preso */
    }
  },
  /** Grava pedaços no `.parcial` que o principal passa; com `falhar`, lança depois do terceiro. */
  async escreverParcial(entrada, ctx) {
    const { parcial, pedacos, falhar } = entrada as { parcial: string; pedacos: number; falhar?: boolean };
    const fd = await open(parcial, 'w');
    try {
      for (let i = 1; i <= pedacos; i++) {
        if (ctx.cancelado()) throw new ErroCancelado();
        await fd.write(`pedaço ${i}\n`);
        ctx.progresso(i, pedacos);
        if (falhar && i === 3) throw Object.assign(new Error('falhou gravando'), { code: 'EGRAVAR' });
        await esperar(20);
      }
    } finally {
      await fd.close();
    }
    return { ok: true };
  },
  /** O que a thread vê na pasta do trabalho (a cópia que o principal pôs lá). */
  async verPasta(_e, ctx) {
    return { pasta: ctx.pastaTemp, arquivos: readdirSync(ctx.pastaTemp).sort() };
  },
};

if (parentPort) servir(parentPort, workerData, { ...TRABALHOS, ...TRABALHOS_DE_TESTE_DO_APP, ...TRABALHOS_DE_TESTE });
