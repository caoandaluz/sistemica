// Abertura no ramo de corrida (revisão da Etapa 2, "reabertura do ramo de corrida fora do `try`"): a trava foi gravada
// por outra máquina no meio da abertura, e o banco é reaberto só para leitura. Uma falha nessa reabertura é classificada
// como as da abertura (`em-uso`, `banco-danificado` com os backups, `sem-acesso`), nunca como falha da trava.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { limparRegistro } from '../../../src/main/midia-registro';
import { instalarPacote } from '../../../src/main/projeto/pacote';
import { abrirProjeto, fecharProjeto } from '../../../src/main/projeto/projetos';
import { limparAjuda, pacoteFicticio } from './ajuda-pacote';

const estado = vi.hoisted(() => ({ corrida: false, falhaNaReabertura: null as unknown, aberturas: 0 }));

vi.mock('../../../src/main/projeto/trava', async (original) => {
  const real = await original<typeof import('../../../src/main/projeto/trava')>();
  return {
    ...real,
    adquirirTrava: (...args: Parameters<typeof real.adquirirTrava>) =>
      estado.corrida ? { ok: false, situacao: 'outra-maquina', motivo: real.MENSAGEM_OUTRA_MAQUINA } : real.adquirirTrava(...args),
  };
});

vi.mock('../../../src/main/db/abrir', async (original) => {
  const real = await original<typeof import('../../../src/main/db/abrir')>();
  return {
    ...real,
    abrirBanco: (...args: Parameters<typeof real.abrirBanco>) => {
      if (estado.corrida) estado.aberturas++;
      // a primeira abertura (para escrita) passa; a reabertura só para leitura, depois da corrida, falha
      if (estado.corrida && estado.aberturas === 2 && estado.falhaNaReabertura) throw estado.falhaNaReabertura;
      return real.abrirBanco(...args);
    },
  };
});

const base = mkdtempSync(join(tmpdir(), 'sis-projetos-corrida-'));
const raiz = join(base, 'projetos');
let id = '';

beforeAll(async () => {
  const zip = await pacoteFicticio(join(base, 'pacote.zip'));
  const r = await instalarPacote(zip, raiz);
  if (!('idProjeto' in r)) throw new Error(r.detalhe);
  id = r.idProjeto;
}, 60_000);

afterEach(() => {
  estado.corrida = false;
  estado.falhaNaReabertura = null;
  estado.aberturas = 0;
  limparRegistro();
});

afterAll(() => {
  rmSync(base, { recursive: true, force: true });
  limparAjuda();
});

const erroSqlite = (errcode: number) => Object.assign(new Error('falha simulada'), { code: 'ERR_SQLITE_ERROR', errcode });

describe('abrirProjeto: corrida com a trava de outra máquina', { timeout: 30_000 }, () => {
  test('sem falha: reabre só para leitura com o motivo da outra máquina', () => {
    estado.corrida = true;
    const p = abrirProjeto(raiz, id);
    if ('erro' in p) throw new Error(p.erro);
    try {
      expect(p.somenteLeitura).toBe(true);
      expect(p.motivo).toMatch(/outro computador/i);
      expect(estado.aberturas).toBe(2);
    } finally {
      fecharProjeto(p);
    }
  });

  test('banco em uso na reabertura: em-uso, como na abertura (não sem-acesso da trava)', () => {
    estado.corrida = true;
    estado.falhaNaReabertura = erroSqlite(5);
    const r = abrirProjeto(raiz, id);
    expect(r).toMatchObject({ erro: 'em-uso' });
    expect('detalhe' in r ? r.detalhe : '').not.toMatch(/trava/);
  });

  test('banco danificado na reabertura: banco-danificado, com os backups', () => {
    estado.corrida = true;
    estado.falhaNaReabertura = erroSqlite(11);
    const r = abrirProjeto(raiz, id);
    expect(r).toMatchObject({ erro: 'banco-danificado' });
    expect('backups' in r && Array.isArray(r.backups)).toBe(true);
  });
});
