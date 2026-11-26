import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type StatementSync } from 'node:sqlite';

export type Instrucao = StatementSync;

export interface Banco {
  exec(sql: string): void;
  prepare(sql: string): Instrucao;
  /** Lê um pragma (só nomes simples). */
  pragma(nome: string): unknown;
  /** Executa `fn` numa transação; erro desfaz tudo. Aninhada vira ponto de salvamento do SQLite. */
  transacao<T>(fn: () => T): T;
  fechar(): void;
}

const NOME_PRAGMA = /^[a-z_]{1,40}$/;
const bancos = new WeakMap<Banco, DatabaseSync>();

export function abrirBanco(caminho: string, opcoes: { somenteLeitura?: boolean } = {}): Banco {
  const leitura = opcoes.somenteLeitura === true;
  if (leitura && !existsSync(caminho)) throw new Error(`banco inexistente: ${caminho}`);
  if (!leitura) mkdirSync(dirname(caminho), { recursive: true });
  const db = new DatabaseSync(caminho, { readOnly: leitura, enableForeignKeyConstraints: true, allowExtension: false });
  try {
    if (!leitura) {
      db.exec('PRAGMA journal_mode=DELETE');
      db.exec('PRAGMA synchronous=FULL');
      if (process.platform === 'darwin') db.exec('PRAGMA fullfsync=ON');
    }
    db.exec('PRAGMA foreign_keys=ON');
    db.exec('PRAGMA trusted_schema=OFF');
    db.exec('PRAGMA busy_timeout=5000');
  } catch (e) {
    db.close();
    throw e;
  }

  let profundidade = 0;
  const banco: Banco = {
    exec: (sql) => db.exec(sql),
    prepare: (sql) => db.prepare(sql),
    pragma(nome) {
      if (!NOME_PRAGMA.test(nome)) throw new Error(`pragma inválido: ${nome}`);
      const linha = db.prepare(`PRAGMA ${nome}`).get() as Record<string, unknown> | undefined;
      return linha ? Object.values(linha)[0] : undefined;
    },
    transacao<T>(fn: () => T): T {
      const nivel = profundidade++;
      const ponto = `sp${nivel}`;
      db.exec(nivel === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${ponto}`);
      try {
        const r = fn();
        db.exec(nivel === 0 ? 'COMMIT' : `RELEASE ${ponto}`);
        return r;
      } catch (e) {
        if (nivel === 0) db.exec('ROLLBACK');
        else db.exec(`ROLLBACK TO ${ponto}; RELEASE ${ponto}`);
        throw e;
      } finally {
        profundidade--;
      }
    },
    fechar: () => db.close(),
  };
  bancos.set(banco, db);
  return banco;
}

/** Cópia consistente do banco aberto (`VACUUM INTO ?`, caminho como parâmetro). Recusa destino existente. */
export function copiaInstantanea(banco: Banco, destino: string): void {
  const db = bancos.get(banco);
  if (!db) throw new Error('banco desconhecido');
  if (existsSync(destino)) throw new Error(`destino já existe: ${destino}`);
  mkdirSync(dirname(destino), { recursive: true });
  db.prepare('VACUUM INTO ?').run(destino);
}

function sha256DoArquivo(caminho: string): Promise<string> {
  return new Promise((res, rej) => {
    const h = createHash('sha256');
    createReadStream(caminho)
      .on('data', (c) => h.update(c))
      .on('error', rej)
      .on('end', () => res(h.digest('hex')));
  });
}

/**
 * Backup: cópia instantânea para `<destino>.parcial`, `integrity_check` na cópia aberta em leitura,
 * SHA-256, e só então o nome final. Cópia que falha na conferência é apagada.
 */
export async function backupPara(banco: Banco, destino: string): Promise<{ sha256: string; integro: boolean }> {
  if (existsSync(destino)) throw new Error(`backup já existe: ${destino}`);
  const parcial = `${destino}.parcial`;
  rmSync(parcial, { force: true });
  copiaInstantanea(banco, parcial);
  let integro = false;
  const c = abrirBanco(parcial, { somenteLeitura: true });
  try {
    const linhas = c.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[];
    integro = linhas.length === 1 && linhas[0]?.integrity_check === 'ok';
  } finally {
    c.fechar();
  }
  if (!integro) {
    rmSync(parcial, { force: true });
    return { sha256: '', integro: false };
  }
  const sha256 = await sha256DoArquivo(parcial);
  renameSync(parcial, destino);
  return { sha256, integro };
}
