import { createHash } from 'node:crypto';

/** Campos de um evento que entram no hash (contrato 3.1), na ordem fixa. */
export type CamposEvento = {
  n: number;
  lote: number;
  autor: string; // autor do lote
  criado_em: string; // do lote
  desfaz_lote: number | null; // do lote
  classe: 'dados' | 'registro';
  tipo: string;
  versao: number;
  alvo: string;
  antes: string; // JSON já serializado, como guardado
  depois: string;
  motivo: string;
};

export const HASH_INICIAL = '0'.repeat(64);

const ORDEM: (keyof CamposEvento)[] = ['n', 'lote', 'autor', 'criado_em', 'desfaz_lote', 'classe', 'tipo', 'versao', 'alvo', 'antes', 'depois', 'motivo'];

/**
 * `sha256(hash_anterior ‖ campos)`: cada campo vira seus bytes UTF-8 guardados, precedidos do tamanho
 * em bytes (decimal) e `:`; nulo entra como `0:`. Números em decimal. Nada é serializado de novo.
 */
export function hashEvento(anterior: string, campos: CamposEvento): string {
  if (!/^[0-9a-f]{64}$/.test(anterior)) throw new Error('hash anterior inválido');
  const h = createHash('sha256');
  h.update(anterior, 'ascii');
  for (const k of ORDEM) {
    const v = campos[k];
    if (v === null) {
      h.update('0:', 'ascii');
      continue;
    }
    if (typeof v === 'number' && !Number.isSafeInteger(v)) throw new Error(`campo ${k} não é inteiro`);
    const bytes = Buffer.from(String(v), 'utf8');
    h.update(`${bytes.length}:`, 'ascii');
    h.update(bytes);
  }
  return h.digest('hex');
}
