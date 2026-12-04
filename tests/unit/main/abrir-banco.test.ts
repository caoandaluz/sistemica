import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vitest';
import { abrirBanco, backupPara, copiaInstantanea, type Banco } from '../../../src/main/db/abrir';
import { limparTemporarias, temporaria } from '../../temporarias';

afterAll(limparTemporarias);

let base = '';
const tmp = (rel: string) => join(base, rel);
beforeEach(() => {
  base = temporaria(join(tmpdir(), 'sistemica-banco-'));
});

const novo = (): Banco => {
  const b = abrirBanco(tmp("João D'Ávila/Área de Trabalho – teste/projeto.sqlite")); // Review Focus 2
  b.exec("CREATE TABLE t (a TEXT NOT NULL); INSERT INTO t VALUES ('olá 🇧🇷 \"x\"')");
  return b;
};

test('pragmas de durabilidade', () => {
  const b = novo();
  expect(b.pragma('journal_mode')).toBe('delete');
  expect(b.pragma('synchronous')).toBe(2); // FULL
  expect(b.pragma('foreign_keys')).toBe(1);
  expect(b.pragma('trusted_schema')).toBe(0);
  expect(b.pragma('busy_timeout')).toBe(5000);
  if (process.platform === 'darwin') expect(b.pragma('fullfsync')).toBe(1);
  b.fechar();
});

test('pragma com nome inválido é recusado', () => {
  const b = novo();
  expect(() => b.pragma('journal_mode; DROP TABLE t')).toThrow();
  b.fechar();
});

test('transação desfaz tudo em erro', () => {
  const b = novo();
  expect(() =>
    b.transacao(() => {
      b.prepare('INSERT INTO t VALUES (?)').run('a');
      b.prepare('INSERT INTO t VALUES (?)').run('b');
      throw new Error('falha no meio');
    }),
  ).toThrow('falha no meio');
  expect(b.prepare('SELECT count(*) n FROM t').get()).toEqual({ n: 1 });
  b.fechar();
});

test('transação aninhada desfaz só a interna', () => {
  const b = novo();
  b.transacao(() => {
    b.prepare('INSERT INTO t VALUES (?)').run('fora');
    expect(() =>
      b.transacao(() => {
        b.prepare('INSERT INTO t VALUES (?)').run('dentro');
        throw new Error('x');
      }),
    ).toThrow();
  });
  expect(b.prepare('SELECT a FROM t ORDER BY rowid').all().map((r) => r.a)).toEqual(['olá 🇧🇷 "x"', 'fora']);
  b.fechar();
});

test('BEGIN que falha não deixa o nível de transação preso (revisão 1)', () => {
  const caminho = tmp("João D'Ávila/Área de Trabalho – teste/projeto.sqlite");
  const b = novo();
  const outro = abrirBanco(caminho);
  outro.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE');
  b.exec('PRAGMA busy_timeout=0');
  expect(() => b.transacao(() => 1)).toThrow(/locked|busy/i);
  outro.exec('ROLLBACK');
  // a próxima transação de nível 0 tem de ser IMMEDIATE: segura a escrita contra a outra conexão
  b.transacao(() => {
    expect(() => outro.exec('BEGIN IMMEDIATE')).toThrow(/locked|busy/i);
  });
  outro.fechar();
  b.fechar();
});

test('erro original aparece mesmo quando o SQLite já desfez a transação (revisão 2)', () => {
  const b = novo();
  b.exec('CREATE TABLE u (id INTEGER PRIMARY KEY ON CONFLICT ROLLBACK)');
  b.exec('INSERT INTO u VALUES (1)');
  expect(() => b.transacao(() => b.exec('INSERT INTO u VALUES (1)'))).toThrow(/UNIQUE/);
  expect(() => b.transacao(() => b.transacao(() => b.exec('INSERT INTO u VALUES (1)')))).toThrow(/UNIQUE/);
  expect(b.transacao(() => 7)).toBe(7); // continua utilizável
  b.fechar();
});

test('função assíncrona é recusada e nada é gravado', () => {
  const b = novo();
  expect(() => b.transacao((async () => b.exec("INSERT INTO t VALUES ('z')")) as unknown as () => void)).toThrow(/assíncrona/);
  expect(b.prepare("SELECT count(*) n FROM t WHERE a = 'z'").get()).toEqual({ n: 0 });
  b.fechar();
});

test('transação devolve o valor', () => {
  const b = novo();
  expect(b.transacao(() => 42)).toBe(42);
  b.fechar();
});

test('chaves estrangeiras valem', () => {
  const b = novo();
  b.exec('CREATE TABLE pai (id INTEGER PRIMARY KEY); CREATE TABLE filho (p INTEGER NOT NULL REFERENCES pai(id))');
  expect(() => b.exec('INSERT INTO filho VALUES (7)')).toThrow(/FOREIGN KEY/);
  b.fechar();
});

test('cópia instantânea com apóstrofo no destino', () => {
  const b = novo();
  const destino = tmp("D'Ávila/cópia 'x'.sqlite");
  copiaInstantanea(b, destino);
  const c = abrirBanco(destino, { somenteLeitura: true });
  expect(c.prepare('SELECT a FROM t').get()).toEqual({ a: 'olá 🇧🇷 "x"' });
  c.fechar();
  expect(() => copiaInstantanea(b, destino)).toThrow(); // não sobrescreve
  b.fechar();
});

/**
 * Espia o `VACUUM INTO` da conexão: anota o `PRAGMA synchronous` em vigor no momento da cópia e, com `falhar`, faz o
 * VACUUM lançar (disco cheio no meio da cópia).
 */
function espiarVacuum(falhar = false): { durante: unknown[] } {
  const visto = { durante: [] as unknown[] };
  const original = DatabaseSync.prototype.prepare;
  vi.spyOn(DatabaseSync.prototype, 'prepare').mockImplementation(function (this: DatabaseSync, sql: string) {
    if (/^VACUUM INTO/i.test(sql)) {
      visto.durante.push((original.call(this, 'PRAGMA synchronous').get() as { synchronous: number }).synchronous);
      if (falhar) throw Object.assign(new Error('database or disk is full'), { code: 'ERR_SQLITE_ERROR', errcode: 13 });
    }
    return original.call(this, sql);
  });
  return visto;
}
afterEach(() => {
  vi.restoreAllMocks();
});

test('cópia instantânea sem flush: synchronous=OFF só durante o VACUUM INTO, e volta a FULL (2) logo depois', () => {
  const b = novo();
  const visto = espiarVacuum();
  copiaInstantanea(b, tmp('copia/sem-flush.sqlite'));
  expect(visto.durante).toEqual([0]);
  expect(b.pragma('synchronous')).toBe(2);
  b.fechar();
});

test('cópia instantânea: synchronous volta a FULL (2) também quando o VACUUM INTO lança', () => {
  const b = novo();
  const visto = espiarVacuum(true);
  expect(() => copiaInstantanea(b, tmp('copia/falha.sqlite'))).toThrow('database or disk is full');
  expect(visto.durante).toEqual([0]);
  expect(b.pragma('synchronous')).toBe(2);
  b.fechar();
});

test('backupPara: a cópia sem flush do VACUUM (o .parcial ganha o sync explícito depois) e synchronous de volta a FULL (2)', async () => {
  const b = novo();
  const visto = espiarVacuum();
  const r = await backupPara(b, tmp('backups/sem-flush.sqlite'));
  expect(r.integro).toBe(true);
  expect(visto.durante).toEqual([0]);
  expect(b.pragma('synchronous')).toBe(2);
  b.fechar();
});

test('somente leitura recusa escrita', () => {
  const b = novo();
  b.fechar();
  const r = abrirBanco(tmp("João D'Ávila/Área de Trabalho – teste/projeto.sqlite"), { somenteLeitura: true });
  expect(() => r.exec('CREATE TABLE x(a)')).toThrow();
  expect(() => r.exec("INSERT INTO t VALUES ('y')")).toThrow();
  r.fechar();
});

test('somente leitura não cria arquivo', () => {
  expect(() => abrirBanco(tmp('nao-existe/x.sqlite'), { somenteLeitura: true })).toThrow();
  expect(existsSync(tmp('nao-existe/x.sqlite'))).toBe(false);
});

test('backup íntegro com sha256', async () => {
  const b = novo();
  const destino = tmp('backups/b1.sqlite');
  const r = await backupPara(b, destino);
  expect(r.integro).toBe(true);
  expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(r.sha256).toBe(createHash('sha256').update(readFileSync(destino)).digest('hex'));
  expect(existsSync(`${destino}.parcial`)).toBe(false);
  b.fechar();
});

test('backup não sobrescreve um existente', async () => {
  const b = novo();
  await backupPara(b, tmp('backups/b1.sqlite'));
  await expect(backupPara(b, tmp('backups/b1.sqlite'))).rejects.toThrow();
  b.fechar();
});

test('busy_timeout vale já no journal_mode: outro processo com BEGIN EXCLUSIVE por 1,5 s não faz a abertura falhar', async () => {
  const { spawn } = await import('node:child_process');
  const b = novo();
  const caminho = tmp("João D'Ávila/Área de Trabalho – teste/projeto.sqlite");
  b.fechar();
  const script =
    "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(process.argv[1]);db.exec('BEGIN EXCLUSIVE');" +
    "process.stdout.write('ok');setTimeout(()=>{db.exec('COMMIT');db.close();},1500);";
  const filho = spawn(process.execPath, ['-e', script, caminho], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise<void>((res, rej) => {
      filho.stdout!.once('data', () => res());
      filho.once('exit', () => rej(new Error('o filho saiu antes de travar')));
    });
    const t0 = Date.now();
    const c = abrirBanco(caminho);
    expect(Date.now() - t0).toBeGreaterThan(500);
    expect(c.pragma('journal_mode')).toBe('delete');
    c.fechar();
  } finally {
    filho.kill();
  }
});
