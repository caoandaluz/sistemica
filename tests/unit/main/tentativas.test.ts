// Novas tentativas assíncronas (contrato 3.5; v1.9 para as exportações): a espera entre as tentativas não segura o
// laço; só `EPERM`/`EBUSY` tentam de novo. Também nos dois pontos dos backups que ainda iam sem elas: a limpeza do
// `.parcial` de `backupPara` depois de uma falha (a remoção de antes da cópia é síncrona: revisão da Tarefa 2, I1) e a
// cópia do backup escolhido para `projeto.sqlite.restaurando` na restauração.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, test, vi } from 'vitest';
import { limparTemporarias, temporaria } from '../../temporarias';

const falhas = vi.hoisted(() => ({ rm: [] as string[], copyFile: [] as string[] }));

vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  const falhar = (fila: string[]) => {
    const code = fila.shift();
    if (code) throw Object.assign(new Error(`${code}: simulado`), { code });
  };
  return {
    ...real,
    default: real,
    rm: async (...a: Parameters<typeof real.rm>) => {
      falhar(falhas.rm);
      return real.rm(...a);
    },
    copyFile: async (...a: Parameters<typeof real.copyFile>) => {
      falhar(falhas.copyFile);
      return real.copyFile(...a);
    },
  };
});

const { comTentativasAssinc, removerPastaAssinc } = await import('../../../src/main/tentativas');
const { abrirBanco, backupPara } = await import('../../../src/main/db/abrir');
const { criarBackup, restaurarBackup } = await import('../../../src/main/backup/backups');
const { limparProjetos, novoProjeto } = await import('./projeto-teste');

afterEach(() => {
  falhas.rm.length = 0;
  falhas.copyFile.length = 0;
});
afterAll(() => {
  limparProjetos();
  limparTemporarias();
});

const erro = (code: string) => Object.assign(new Error(code), { code });

describe('comTentativasAssinc', () => {
  test('tenta de novo até dar certo, no máximo 5 vezes, com 200 ms entre elas; outros erros sobem na hora', async () => {
    let n = 0;
    const t0 = Date.now();
    await expect(comTentativasAssinc(async () => (++n < 3 ? Promise.reject(erro('EBUSY')) : 'ok'))).resolves.toBe('ok');
    expect(n).toBe(3);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(390);
    n = 0;
    await expect(comTentativasAssinc(async () => { n++; throw erro('EPERM'); })).rejects.toThrow('EPERM');
    expect(n).toBe(5);
    n = 0;
    await expect(comTentativasAssinc(async () => { n++; throw erro('ENOENT'); })).rejects.toThrow('ENOENT');
    expect(n).toBe(1);
  });

  test('removerPastaAssinc tenta de novo também em ENOTEMPTY, EMFILE e ENFILE (como o rmSync com maxRetries de antes)', async () => {
    for (const code of ['ENOTEMPTY', 'EMFILE', 'ENFILE', 'EPERM', 'EBUSY']) {
      const pasta = temporaria(join(tmpdir(), 'sis-remover-pasta-'));
      writeFileSync(join(pasta, 'a.txt'), 'x');
      falhas.rm.push(code, code);
      await removerPastaAssinc(pasta);
      expect([code, existsSync(pasta)]).toEqual([code, false]);
      expect(falhas.rm).toEqual([]);
    }
    // outro erro sobe na hora
    const pasta = temporaria(join(tmpdir(), 'sis-remover-pasta-'));
    falhas.rm.push('EACCES');
    await expect(removerPastaAssinc(pasta)).rejects.toThrow('EACCES');
  });
});

describe('backups com novas tentativas', () => {
  test('backupPara: o .parcial de antes sai antes da cópia, sem espera; a limpeza depois de uma cópia que não confere tenta de novo em EBUSY', async () => {
    const pasta = temporaria(join(tmpdir(), 'sis-tentativas-'));
    const b = abrirBanco(join(pasta, 'a.sqlite'));
    try {
      b.exec('CREATE TABLE t (x); INSERT INTO t VALUES (1)');
      writeFileSync(join(pasta, 'copia.sqlite.parcial'), 'sobra de uma queda');
      expect((await backupPara(b, join(pasta, 'copia.sqlite'))).integro).toBe(true);
      expect(readdirSync(pasta).sort()).toEqual(['a.sqlite', 'copia.sqlite']);
      falhas.rm.push('EBUSY');
      const r = await backupPara(b, join(pasta, 'ruim.sqlite'), { conferir: async () => ({ integro: false, sha256: '' }) });
      expect(r.integro).toBe(false);
      expect(falhas.rm).toEqual([]);
      expect(readdirSync(pasta).sort()).toEqual(['a.sqlite', 'copia.sqlite']);
    } finally {
      b.fechar();
    }
  });

  test('restaurarBackup: a cópia para projeto.sqlite.restaurando com EPERM nas duas primeiras tentativas restaura', async () => {
    const { pasta, banco } = novoProjeto();
    const { info } = await criarBackup(banco, pasta, 'manual');
    banco.fechar();
    falhas.copyFile.push('EPERM', 'EPERM');
    await restaurarBackup(pasta, info.id, 'Pessoa de teste');
    expect(falhas.copyFile).toEqual([]);
    expect(existsSync(join(pasta, 'projeto.sqlite.restaurando'))).toBe(false);
    expect(readFileSync(join(pasta, 'diario', 'restauracoes.log'), 'utf8')).toContain(info.id);
  });
});
