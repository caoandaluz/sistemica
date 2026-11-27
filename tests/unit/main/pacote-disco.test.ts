import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { limparAjuda, pacoteFicticio } from './ajuda-pacote';

// Erro ao criar o banco: só a origem ruim é pacote recusado (`invalido`); erro do disco sobe (o canal o mostra como `falha`).

const falha = vi.hoisted(() => ({ erro: null as Error | null }));
vi.mock('../../../src/main/db/criar', async (original) => {
  const real = await original<typeof import('../../../src/main/db/criar')>();
  return {
    ...real,
    criarBancoDaOrigem: (...args: Parameters<typeof real.criarBancoDaOrigem>) => {
      if (falha.erro) throw falha.erro;
      return real.criarBancoDaOrigem(...args);
    },
  };
});

const { instalarPacote } = await import('../../../src/main/projeto/pacote');

const temporarias: string[] = [];
const novaBase = () => {
  const p = mkdtempSync(join(tmpdir(), 'sis-pacote-disco-'));
  temporarias.push(p);
  return p;
};
let zip = '';

beforeAll(async () => {
  zip = await pacoteFicticio(join(novaBase(), 'Sistemica-pacote.zip'));
}, 60_000);

afterAll(() => {
  for (const p of temporarias) rmSync(p, { recursive: true, force: true });
  limparAjuda();
});

const comCodigo = (mensagem: string, campos: Record<string, unknown>) => Object.assign(new Error(mensagem), campos);

describe('instalarPacote: erro ao criar o banco', { timeout: 60_000 }, () => {
  const disco: [string, Error][] = [
    ['disco cheio (ENOSPC)', comCodigo('ENOSPC: no space left on device', { code: 'ENOSPC' })],
    ['sem permissão (EPERM)', comCodigo('EPERM: operation not permitted', { code: 'EPERM' })],
    ['SQLite sem espaço (FULL)', comCodigo('database or disk is full', { code: 'ERR_SQLITE_ERROR', errcode: 13 })],
    ['SQLite sem ler ou gravar (IOERR estendido)', comCodigo('disk I/O error', { code: 'ERR_SQLITE_ERROR', errcode: 10 | (3 << 8) })],
    ['SQLite sem abrir o arquivo (CANTOPEN)', comCodigo('unable to open database file', { code: 'ERR_SQLITE_ERROR', errcode: 14 })],
  ];
  for (const [caso, erro] of disco)
    test(`${caso}: sobe como erro (falha), não vira pacote inválido`, async () => {
      const raiz = join(novaBase(), 'projetos');
      falha.erro = erro;
      try {
        await expect(instalarPacote(zip, raiz)).rejects.toBe(erro);
      } finally {
        falha.erro = null;
      }
      expect(readdirSync(raiz)).toEqual([]); // a provisória foi apagada
    });

  test('origem ruim (erro do SQLite que não é de disco, ou erro de leitura da origem): pacote inválido, detalhe em português', async () => {
    for (const erro of [comCodigo('UNIQUE constraint failed: comentario.id', { code: 'ERR_SQLITE_ERROR', errcode: 19 }), new Error('mestre.jsonl, linha 3: JSON inválido')]) {
      falha.erro = erro;
      try {
        const r = await instalarPacote(zip, join(novaBase(), 'projetos'));
        expect(r).toEqual({ erro: 'invalido', detalhe: 'A origem do pacote não cria o banco do projeto. Peça um pacote novo a quem o enviou.' });
      } finally {
        falha.erro = null;
      }
    }
  });
});
