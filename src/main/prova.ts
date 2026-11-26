import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirBanco } from './db/abrir';

export type ProvaBanco = { motor: 'node:sqlite'; versaoSqlite: string; pragmas: Record<string, unknown>; ok: boolean; erro?: string };

const ESPERADO: Record<string, unknown> = { journal_mode: 'delete', synchronous: 2, foreign_keys: 1, trusted_schema: 0, busy_timeout: 5000 };

/** Canal de prova da Etapa 0 (e do `--fumaca`): cria um banco temporário, grava, lê, confere os pragmas e apaga. */
export function provaBanco(): ProvaBanco {
  const pasta = mkdtempSync(join(tmpdir(), "sistemica-prova D'Ávila "));
  try {
    const b = abrirBanco(join(pasta, 'prova.sqlite'));
    try {
      b.exec('CREATE TABLE t (a TEXT NOT NULL)');
      b.transacao(() => b.prepare('INSERT INTO t VALUES (?)').run('olá 🇧🇷'));
      const lido = (b.prepare('SELECT a FROM t').get() as { a: string }).a;
      const esperado = process.platform === 'darwin' ? { ...ESPERADO, fullfsync: 1 } : ESPERADO;
      const pragmas: Record<string, unknown> = {};
      for (const p of Object.keys(esperado)) pragmas[p] = b.pragma(p);
      const versaoSqlite = String((b.prepare('SELECT sqlite_version() v').get() as { v: string }).v);
      const ok = lido === 'olá 🇧🇷' && Object.entries(esperado).every(([k, v]) => pragmas[k] === v);
      return { motor: 'node:sqlite', versaoSqlite, pragmas, ok };
    } finally {
      b.fechar();
    }
  } catch (e) {
    return { motor: 'node:sqlite', versaoSqlite: '', pragmas: {}, ok: false, erro: String(e) };
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
}
