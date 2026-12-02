// Novas tentativas em `EPERM`/`EBUSY` (contrato 3.5): no Windows, um antivírus ou o indexador seguram um arquivo
// recém-escrito por um instante, e o rename ou a remoção falham. Todo rename e remoção tentam 5 vezes, com 200 ms entre
// as tentativas. As versões síncronas seguram o laço durante a espera (servem a quem já é síncrono: a trava, a abertura,
// a restauração com o projeto fechado); as assíncronas esperam com `setTimeout` e não seguram o laço do principal (v1.9:
// toda gravação de arquivo exportado, a limpeza das pastas dos trabalhos fora da janela e o fim de cada backup, depois
// da cópia: rename, `.json`, rotação e espelho).
import { renameSync, rmSync } from 'node:fs';
import { copyFile, rename, rm } from 'node:fs/promises';

export const TENTATIVAS = 5;
export const ESPERA_MS = 200;

const codigo = (e: unknown) => (e as NodeJS.ErrnoException | null)?.code;
const repetivel = (e: unknown) => {
  const code = codigo(e);
  return code === 'EPERM' || code === 'EBUSY';
};
/**
 * Na remoção de uma pasta inteira, também o que o `maxRetries` do `rmSync` repete: pasta ainda não vazia (um arquivo
 * apagado que o antivírus segura) e descritores esgotados.
 */
const repetivelNaPasta = (e: unknown) => {
  const code = codigo(e);
  return repetivel(e) || code === 'ENOTEMPTY' || code === 'EMFILE' || code === 'ENFILE';
};

/** Espera curta sem devolver o controle (para quem é síncrono). */
function pausa(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * Roda `fn` com novas tentativas em `EPERM`/`EBUSY`: até `tentativas` vezes, com `esperaMs` entre elas, segurando o
 * laço na espera. Outros erros sobem na hora.
 */
export function comTentativas<T>(fn: () => T, tentativas = TENTATIVAS, esperaMs = ESPERA_MS): T {
  for (let i = 1; ; i++) {
    try {
      return fn();
    } catch (e) {
      if (i >= tentativas || !repetivel(e)) throw e;
      pausa(esperaMs);
    }
  }
}

/** Como `comTentativas`, mas a espera é um `setTimeout`: o laço continua livre entre as tentativas. */
export async function comTentativasAssinc<T>(fn: () => Promise<T>, tentativas = TENTATIVAS, esperaMs = ESPERA_MS, repetir: (e: unknown) => boolean = repetivel): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= tentativas || !repetir(e)) throw e;
      await new Promise((r) => setTimeout(r, esperaMs));
    }
  }
}

/** Rename com novas tentativas, síncrono. */
export function renomearComTentativas(de: string, para: string): void {
  comTentativas(() => renameSync(de, para));
}

/** Remoção de arquivo com novas tentativas, síncrona; arquivo ausente não é erro. */
export function removerComTentativas(caminho: string): void {
  comTentativas(() => rmSync(caminho, { force: true }));
}

/** Rename com novas tentativas assíncronas. */
export function renomearAssinc(de: string, para: string): Promise<void> {
  return comTentativasAssinc(() => rename(de, para));
}

/** Remoção de arquivo com novas tentativas assíncronas; arquivo ausente não é erro. */
export function removerAssinc(caminho: string): Promise<void> {
  return comTentativasAssinc(() => rm(caminho, { force: true }));
}

/** Remoção de uma pasta inteira com novas tentativas assíncronas (também em ENOTEMPTY, EMFILE e ENFILE); pasta ausente não é erro. */
export function removerPastaAssinc(caminho: string): Promise<void> {
  return comTentativasAssinc(() => rm(caminho, { recursive: true, force: true }), TENTATIVAS, ESPERA_MS, repetivelNaPasta);
}

/** Cópia de arquivo com novas tentativas assíncronas. */
export function copiarAssinc(de: string, para: string): Promise<void> {
  return comTentativasAssinc(() => copyFile(de, para));
}
