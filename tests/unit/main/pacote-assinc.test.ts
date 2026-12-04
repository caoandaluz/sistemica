// Abrir um pacote não segura o laço do principal (pendência da Tarefa 4: 25 a 173 ms de atraso ao reabrir o pacote
// grande): o fsync de cada arquivo extraído, a remoção de `trabalho/` e da provisória, o rename final e o fsync da pasta
// são assíncronos, e o banco trazido provisório (apagado antes do rename) não leva fsync. O teste conta as chamadas
// síncronas de `node:fs` que esperam o disco (fsyncSync, rmSync, renameSync) durante `instalarPacote`.
import { mkdtempSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test, vi } from 'vitest';
import { comEntrada, entradasDoProjeto, limparAjuda, manifestoDe, montarZip, pacoteFicticio } from './ajuda-pacote';

const conta = vi.hoisted(() => ({ ligado: false, chamadas: [] as string[] }));

vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>();
  const espiar = <F extends (...a: never[]) => unknown>(nome: string, fn: F): F =>
    ((...a: Parameters<F>) => {
      if (conta.ligado) conta.chamadas.push(nome);
      return fn(...a);
    }) as F;
  const fsyncSync = espiar('fsyncSync', real.fsyncSync);
  const rmSync = espiar('rmSync', real.rmSync);
  const renameSync = espiar('renameSync', real.renameSync);
  return { ...real, default: { ...real, fsyncSync, rmSync, renameSync }, fsyncSync, rmSync, renameSync };
});

const { instalarPacote } = await import('../../../src/main/projeto/pacote');

const base = mkdtempSync(join(tmpdir(), 'sis-pacote-assinc-'));
afterAll(() => limparAjuda());

/** Roda `fn` contando as chamadas síncronas que esperam o disco. */
async function contando<T>(fn: () => Promise<T>): Promise<{ r: T; chamadas: string[] }> {
  conta.chamadas = [];
  conta.ligado = true;
  try {
    return { r: await fn(), chamadas: [...conta.chamadas] };
  } finally {
    conta.ligado = false;
  }
}

describe('instalarPacote não segura o laço do principal', { timeout: 60_000 }, () => {
  test('sem trabalho/ (o banco criado pela origem): nenhuma espera síncrona do disco', async () => {
    const zip = await pacoteFicticio(join(base, 'sem-trabalho', 'pacote.zip'));
    // o banco é criado à parte (no app, pela origem): aqui um arquivo qualquer, gravado sem esperar
    const { r, chamadas } = await contando(() => instalarPacote(zip, join(base, 'sem-trabalho', 'projetos'), { criarBanco: (p) => writeFile(join(p, 'projeto.sqlite'), 'x') }));
    expect(r).toMatchObject({ idProjeto: expect.any(String) });
    expect(chamadas).toEqual([]);
  });

  test('com trabalho/ (o banco trazido, montado na thread): nenhuma espera síncrona do disco, nem fsync do trazido', async () => {
    const es = entradasDoProjeto();
    const m = manifestoDe(es);
    const info = { formato: 1, versaoPrograma: '0.4.0', exportadoEm: '2026-12-01T12:00:00.000Z', comVideos: false, idProjeto: m.idProjeto, ultimoEvento: 1, hashUltimoEvento: 'a'.repeat(64) };
    let entradas = es.filter((e) => !e.nome.startsWith('midia/'));
    entradas = comEntrada(entradas, { nome: 'trabalho/info.json', dados: Buffer.from(JSON.stringify(info)) });
    entradas = comEntrada(entradas, { nome: 'trabalho/projeto.sqlite', dados: Buffer.alloc(64 * 1024, 1) });
    const zip = await montarZip(join(base, 'com-trabalho', 'pacote.zip'), entradas);
    const { r, chamadas } = await contando(() =>
      instalarPacote(zip, join(base, 'com-trabalho', 'projetos'), { montarTrazido: async (e) => (await writeFile(e.destino, 'x'), { ok: true }) }),
    );
    expect(r).toMatchObject({ idProjeto: m.idProjeto });
    expect(chamadas).toEqual([]);
  });
});
