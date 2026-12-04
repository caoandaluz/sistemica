// O fim do backup (contrato 3.5; revisão final da Etapa 4, A-M2): depois da cópia (`VACUUM INTO`), o rename, o `.json`
// (com o sync do arquivo), a rotação e o espelho são assíncronos. Um rename que dá `EBUSY` (antivírus segurando o
// `.sqlite` recém-escrito no Windows) espera com `setTimeout`, sem `Atomics.wait` segurando o laço do principal. O
// `renameSync` e o `rename` de `node:fs/promises` são trocados aqui por versões que falham quando o teste pede.
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';

/** Quantos renames (síncronos ou não) ainda falham com `EBUSY`, e só os que têm o destino dentro de `pasta`. */
const falhas = vi.hoisted(() => ({ n: 0, pasta: '', vistas: 0 }));
const falhar = (para: unknown) => {
  if (falhas.n > 0 && typeof para === 'string' && falhas.pasta && para.startsWith(falhas.pasta)) {
    falhas.n--;
    falhas.vistas++;
    throw Object.assign(new Error('EBUSY: simulado'), { code: 'EBUSY' });
  }
};

vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>();
  const renameSync = (...a: Parameters<typeof real.renameSync>) => {
    falhar(a[1]);
    return real.renameSync(...a);
  };
  return { ...real, default: { ...real, renameSync }, renameSync };
});
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  const rename = async (...a: Parameters<typeof real.rename>) => {
    falhar(a[1]);
    return real.rename(...a);
  };
  return { ...real, default: { ...real, rename }, rename };
});

const { criarBackup, listarBackups, usarTrabalhadorBackup } = await import('../../../src/main/backup/backups');
const { limparProjetos, novoProjeto } = await import('./projeto-teste');

const AQUI = dirname(fileURLToPath(import.meta.url));
const exigir = createRequire(import.meta.url);
const base = mkdtempSync(join(tmpdir(), 'sis-backups-laco-'));

beforeAll(() => {
  const boot = join(base, 'trabalhador.cjs');
  writeFileSync(
    boot,
    `require(${JSON.stringify(exigir.resolve('tsx/cjs'))});\nrequire(${JSON.stringify(join(AQUI, '../../../src/main/backup/trabalhador-backup.ts'))});\n`,
  );
  usarTrabalhadorBackup(boot);
});
afterEach(() => {
  falhas.n = 0;
  falhas.pasta = '';
  falhas.vistas = 0;
});
afterAll(() => {
  usarTrabalhadorBackup(null);
  limparProjetos();
  rmSync(base, { recursive: true, force: true });
});

/** Roda `fn` com um `setInterval` de 10 ms e devolve o maior intervalo entre duas batidas (e entre a última e o fim). */
async function comRelogio<T>(fn: () => Promise<T>): Promise<{ r: T; maiorIntervalo: number }> {
  let ultima = performance.now();
  let maiorIntervalo = 0;
  const relogio = setInterval(() => {
    const agora = performance.now();
    maiorIntervalo = Math.max(maiorIntervalo, agora - ultima);
    ultima = agora;
  }, 10);
  try {
    // a primeira batida marca o começo: a cópia (síncrona de propósito) vem logo depois
    await new Promise((r) => setTimeout(r, 30));
    ultima = performance.now();
    maiorIntervalo = 0;
    const r = await fn();
    maiorIntervalo = Math.max(maiorIntervalo, performance.now() - ultima);
    return { r, maiorIntervalo };
  } finally {
    clearInterval(relogio);
  }
}

describe('fim do backup sem segurar o laço do principal', () => {
  test('rename com EBUSY duas vezes: o backup sai, e um setInterval de 10 ms nunca fica 200 ms sem bater', async () => {
    const { pasta, banco } = novoProjeto();
    const pastaBackups = join(pasta, 'backups');
    mkdirSync(pastaBackups, { recursive: true });
    falhas.pasta = pastaBackups;
    falhas.n = 2;
    const { r, maiorIntervalo } = await comRelogio(() => criarBackup(banco, pasta, 'manual'));
    expect(falhas.vistas).toBe(2);
    expect(maiorIntervalo).toBeLessThan(200);
    expect(listarBackups(pasta)).toEqual([r.info]);
    expect(readdirSync(pastaBackups).sort()).toEqual([`${r.info.id}.json`, `${r.info.id}.sqlite`]);
    expect(JSON.parse(readFileSync(join(pastaBackups, `${r.info.id}.json`), 'utf8'))).toMatchObject({ id: r.info.id, motivo: 'manual' });
  });

  test('o mesmo no espelho da pasta de cópias: EBUSY duas vezes, o espelho sai e o laço continua batendo', async () => {
    const { pasta, banco } = novoProjeto();
    const pastaCopias = join(base, 'copias');
    mkdirSync(pastaCopias, { recursive: true });
    const espelho = join(pastaCopias, 'projeto-laco');
    falhas.pasta = espelho;
    falhas.n = 2;
    const { r, maiorIntervalo } = await comRelogio(() => criarBackup(banco, pasta, 'manual', { pastaCopias, idProjeto: 'projeto-laco' }));
    expect(r.avisoEspelho).toBeUndefined();
    expect(falhas.vistas).toBe(2);
    expect(maiorIntervalo).toBeLessThan(200);
    expect(readdirSync(espelho).sort()).toEqual([`${r.info.id}.json`, `${r.info.id}.sqlite`]);
  });
});
