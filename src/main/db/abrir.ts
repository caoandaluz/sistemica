import { createHash } from 'node:crypto';
import { closeSync, createReadStream, existsSync, fsyncSync, mkdirSync, openSync, renameSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { dirname } from 'node:path';
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { removerAssinc, removerComTentativas } from '../tentativas';

export type Instrucao = StatementSync;

export interface Banco {
  exec(sql: string): void;
  prepare(sql: string): Instrucao;
  /** Lê um pragma (só nomes simples). */
  pragma(nome: string): unknown;
  /** Executa `fn` numa transação; erro desfaz tudo. Aninhada vira ponto de salvamento do SQLite. */
  transacao<T>(fn: () => T): T;
  /** Há uma transação aberta na conexão (a de `transacao` ou outra). */
  readonly isTransaction: boolean;
  fechar(): void;
}

const NOME_PRAGMA = /^[a-z_]{1,40}$/;
/** `busy_timeout` da conexão (contrato 2). */
export const ESPERA_OCUPADO_MS = 5000;
const bancos = new WeakMap<Banco, DatabaseSync>();

/**
 * Abre o banco com os pragmas do contrato 2. `esperaMs` troca o `busy_timeout` (padrão 5000): a abertura do projeto
 * usa uma espera menor enquanto confere o banco, porque no Windows a espera real do SQLite passa ~1,5× do pedido, e
 * volta para 5000 depois (`PRAGMA busy_timeout`). `desconfiado` (v1.9, banco que pode vir de fora: o trazido num pacote,
 * ou a cópia de onde `montarEstado` monta) liga também `cell_size_check` e desliga o `mmap` (contrato 1.5).
 */
export function abrirBanco(caminho: string, opcoes: { somenteLeitura?: boolean; esperaMs?: number; desconfiado?: boolean } = {}): Banco {
  const leitura = opcoes.somenteLeitura === true;
  if (leitura && !existsSync(caminho)) throw new Error(`banco inexistente: ${caminho}`);
  if (!leitura) mkdirSync(dirname(caminho), { recursive: true });
  const db = new DatabaseSync(caminho, { readOnly: leitura, enableForeignKeyConstraints: true, allowExtension: false });
  try {
    // a espera vale já para o journal_mode, que lê o banco: outro processo no meio de uma transação não faz a abertura
    // falhar na hora (contrato 1.8, d: só depois da espera vira em-uso)
    const espera = opcoes.esperaMs ?? ESPERA_OCUPADO_MS;
    if (!Number.isSafeInteger(espera) || espera < 0) throw new Error('espera inválida');
    db.exec(`PRAGMA busy_timeout=${espera}`);
    if (!leitura) {
      db.exec('PRAGMA journal_mode=DELETE');
      db.exec('PRAGMA synchronous=FULL');
      if (process.platform === 'darwin') db.exec('PRAGMA fullfsync=ON');
    }
    db.exec('PRAGMA foreign_keys=ON');
    db.exec('PRAGMA trusted_schema=OFF');
    if (opcoes.desconfiado) {
      db.exec('PRAGMA cell_size_check=ON');
      db.exec('PRAGMA mmap_size=0');
    }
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
      const nivel = profundidade;
      const ponto = `sp${nivel}`;
      // só conta o nível depois que o BEGIN/SAVEPOINT deu certo (revisão, achado 1)
      db.exec(nivel === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${ponto}`);
      profundidade++;
      try {
        const r = fn();
        if (r instanceof Promise) throw new Error('transacao não aceita função assíncrona');
        db.exec(nivel === 0 ? 'COMMIT' : `RELEASE ${ponto}`);
        return r;
      } catch (e) {
        // o SQLite pode já ter desfeito tudo sozinho (ON CONFLICT ROLLBACK, IOERR, FULL): não esconder o erro original
        try {
          if (db.isTransaction) {
            if (nivel === 0) db.exec('ROLLBACK');
            else db.exec(`ROLLBACK TO ${ponto}; RELEASE ${ponto}`);
          }
        } catch {
          /* o erro que importa é `e` */
        }
        throw e;
      } finally {
        profundidade--;
      }
    },
    fechar: () => db.close(),
    get isTransaction() {
      return db.isTransaction;
    },
  };
  bancos.set(banco, db);
  return banco;
}

/**
 * Cópia consistente do banco aberto (`VACUUM INTO ?`, caminho como parâmetro). Recusa destino existente. O `VACUUM INTO`
 * herda o `synchronous` da conexão (FULL, e `fullfsync` no macOS) e faria o flush da cópia no laço do principal: a cópia
 * roda com `synchronous=OFF`, que volta ao valor de antes no mesmo bloco síncrono, também quando o VACUUM lança (nenhum
 * lote entra no meio). Quem precisa da cópia no disco (o backup) a sincroniza depois, explicitamente.
 */
export function copiaInstantanea(banco: Banco, destino: string): void {
  const db = bancos.get(banco);
  if (!db) throw new Error('banco desconhecido');
  if (existsSync(destino)) throw new Error(`destino já existe: ${destino}`);
  mkdirSync(dirname(destino), { recursive: true });
  const antes = Number((db.prepare('PRAGMA synchronous').get() as { synchronous: number }).synchronous);
  if (!Number.isInteger(antes) || antes < 0 || antes > 3) throw new Error('synchronous inválido');
  db.exec('PRAGMA synchronous=OFF');
  try {
    db.prepare('VACUUM INTO ?').run(destino);
  } finally {
    db.exec(`PRAGMA synchronous=${antes}`);
  }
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
 * Conferência de uma cópia: `integrity_check` (aberta só para leitura) e SHA-256 do arquivo; a dos backups do projeto
 * devolve também o último evento que está na cópia.
 */
export type ConferirCopia = (caminho: string) => Promise<{ integro: boolean; sha256: string; evento?: number | null }>;

/** Conferência no próprio processo (o padrão de `backupPara`). */
async function conferirAqui(caminho: string): Promise<{ integro: boolean; sha256: string }> {
  let integro = false;
  const c = abrirBanco(caminho, { somenteLeitura: true });
  try {
    const linhas = c.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[];
    integro = linhas.length === 1 && linhas[0]?.integrity_check === 'ok';
  } finally {
    c.fechar();
  }
  return integro ? { integro, sha256: await sha256DoArquivo(caminho) } : { integro, sha256: '' };
}

export type OpcoesBackupPara = {
  conferir?: ConferirCopia;
  renomear?: (de: string, para: string) => void | Promise<void>;
  /**
   * O nome final, tirado da conferência da própria cópia (o último evento que está nela), em vez de `destino`: o nome
   * nunca fala de um evento que a cópia não tem. `destino` fica só para o `.parcial`.
   */
  nomeFinal?: (c: { sha256: string; evento?: number | null }) => string;
};

/**
 * Backup: cópia instantânea para `<destino>.parcial`, `integrity_check` na cópia aberta em leitura, SHA-256, e só então
 * o nome final (`destino`, ou o que `nomeFinal` tirar da cópia). Do começo até a cópia, tudo é síncrono: nenhum lote
 * gravado pelo IPC entra entre quem chama ler o estado do banco e a cópia sair. A remoção de um `.parcial` que sobrou
 * de antes tem novas tentativas síncronas; a limpeza depois de uma falha, assíncronas. Cópia que falha na conferência é
 * apagada. `conferir` troca a conferência (os backups do projeto a fazem numa thread à parte) e `renomear` troca o
 * rename (com novas tentativas no Windows).
 */
export async function backupPara(
  banco: Banco,
  destino: string,
  opcoes: OpcoesBackupPara = {},
): Promise<{ sha256: string; integro: boolean; evento?: number | null; destino: string }> {
  if (!opcoes.nomeFinal && existsSync(destino)) throw new Error(`backup já existe: ${destino}`);
  const parcial = `${destino}.parcial`;
  // síncrono de propósito (revisão da Tarefa 2, I1): uma espera aqui deixaria um lote entrar antes da cópia
  removerComTentativas(parcial);
  let pronto = false;
  try {
    copiaInstantanea(banco, parcial);
    sincronizarArquivo(parcial);
    const c: Awaited<ReturnType<ConferirCopia>> = await (opcoes.conferir ?? conferirAqui)(parcial);
    if (!c.integro) return { sha256: '', integro: false, destino };
    const final = opcoes.nomeFinal ? opcoes.nomeFinal(c) : destino;
    if (existsSync(final)) throw new Error(`backup já existe: ${final}`);
    // depois da cópia nada mais precisa ser síncrono: o rename (com as novas tentativas de quem chama) e o sync da pasta
    // esperam sem segurar o laço do principal
    await (opcoes.renomear ?? renameSync)(parcial, final);
    await sincronizarPastaAssinc(dirname(final));
    pronto = true;
    return { sha256: c.sha256, integro: true, ...(c.evento !== undefined ? { evento: c.evento } : {}), destino: final };
  } finally {
    // qualquer falha (cópia, conferência, leitura) não deixa .parcial para trás; se nem apagar der (arquivo preso), a
    // limpeza da próxima abertura apaga, e o erro que sobe é o original
    if (!pronto) {
      try {
        await removerAssinc(parcial);
      } catch {
        /* limparSobras, na próxima abertura */
      }
    }
  }
}

/** Força a gravação do arquivo no disco antes de dar o nome final. */
export function sincronizarArquivo(caminho: string): void {
  const fd = openSync(caminho, 'r+');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** Como `sincronizarArquivo`, sem segurar o laço do principal (o fsync roda no pool do libuv). */
export async function sincronizarArquivoAssinc(caminho: string): Promise<void> {
  const f = await open(caminho, 'r+');
  try {
    await f.sync();
  } finally {
    await f.close();
  }
}

/** fsync da pasta depois do rename (no Windows abrir pasta não é permitido; o NTFS registra o rename no diário). */
export function sincronizarPasta(pasta: string): void {
  if (process.platform === 'win32') return;
  const fd = openSync(pasta, 'r');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** Como `sincronizarPasta`, sem segurar o laço do principal. */
export async function sincronizarPastaAssinc(pasta: string): Promise<void> {
  if (process.platform === 'win32') return;
  const f = await open(pasta, 'r');
  try {
    await f.sync();
  } finally {
    await f.close();
  }
}
