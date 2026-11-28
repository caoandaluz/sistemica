// Conferência de uma cópia do banco (contrato 3.5): `PRAGMA integrity_check` numa conexão só de leitura, último evento
// e SHA-256 do arquivo. Síncrona: roda no trabalhador (`trabalhador-backup.ts`) ou, sem ele, no próprio processo.
// Sem import de Electron.
import { createHash } from 'node:crypto';
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { abrirBanco } from '../db/abrir';

export type Conferencia = {
  /** `integrity_check` deu exatamente `ok` e a cópia tem a tabela de eventos. */
  integro: boolean;
  /** SHA-256 do arquivo (vazio quando não é íntegro). */
  sha256: string;
  bytes: number;
  /** Maior `n` de `evento` (0 sem eventos); `null` quando não é íntegro. */
  evento: number | null;
};

/** SHA-256 e tamanho do arquivo, lido em blocos de 1 MiB. */
export function sha256DoArquivoSync(caminho: string): { sha256: string; bytes: number } {
  const h = createHash('sha256');
  const fd = openSync(caminho, 'r');
  try {
    const bloco = Buffer.allocUnsafe(1 << 20);
    let bytes = 0;
    for (;;) {
      const n = readSync(fd, bloco, 0, bloco.length, null);
      if (n === 0) break;
      h.update(bloco.subarray(0, n));
      bytes += n;
    }
    if (bytes !== fstatSync(fd).size) throw Object.assign(new Error('o arquivo mudou durante a leitura'), { code: 'EMUDOU' });
    return { sha256: h.digest('hex'), bytes };
  } finally {
    closeSync(fd);
  }
}

/** Erro do próprio SQLite (arquivo que não é banco, corrompido, diário quente que só leitura não desfaz). */
export function erroDoSqlite(e: unknown): boolean {
  return (e as { code?: unknown } | null)?.code === 'ERR_SQLITE_ERROR';
}

/**
 * Confere o arquivo: abre só para leitura, roda `integrity_check` e lê o último evento; erro do SQLite vale como
 * "não íntegro" (sem exceção). Erro de disco (arquivo sumiu, sem permissão) sobe.
 */
export function conferirArquivo(caminho: string): Conferencia {
  let integro = false;
  let evento: number | null = null;
  try {
    const b = abrirBanco(caminho, { somenteLeitura: true });
    try {
      const linhas = b.prepare('PRAGMA integrity_check').all() as { integrity_check?: unknown }[];
      if (linhas.length === 1 && linhas[0]?.integrity_check === 'ok') {
        const n = (b.prepare('SELECT coalesce(max(n), 0) AS n FROM evento').get() as { n: number }).n;
        evento = Number(n);
        integro = Number.isSafeInteger(evento) && evento >= 0;
      }
    } finally {
      b.fechar();
    }
  } catch (e) {
    if (!erroDoSqlite(e)) throw e;
    integro = false;
  }
  if (!integro) return { integro: false, sha256: '', bytes: 0, evento: null };
  return { integro, ...sha256DoArquivoSync(caminho), evento };
}
