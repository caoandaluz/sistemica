import { isAbsolute } from 'node:path';

export const ID_MIDIA = /^[A-Za-z0-9_-]{1,32}$/;

const registro = new Map<string, string>();
let abertos = 0;

/** Registra um arquivo de mídia pelo id. Só o principal chama; a interface nunca envia caminhos. */
export function registrarMidia(id: string, caminhoAbsoluto: string): void {
  if (!ID_MIDIA.test(id)) throw new Error(`id de mídia inválido: ${id}`);
  if (!isAbsolute(caminhoAbsoluto)) throw new Error('caminho de mídia precisa ser absoluto');
  registro.set(id, caminhoAbsoluto);
}

export function caminhoDaMidia(id: string): string | undefined {
  return ID_MIDIA.test(id) ? registro.get(id) : undefined;
}

/** Tira `id` do registro, só se ele ainda aponta para `caminhoAbsoluto` (outro projeto pode ter registrado o mesmo id). */
export function removerMidia(id: string, caminhoAbsoluto: string): void {
  if (registro.get(id) === caminhoAbsoluto) registro.delete(id);
}

export function limparRegistro(): void {
  registro.clear();
}

export function fluxoAberto(): void {
  abertos++;
}
export function fluxoFechado(): void {
  abertos--;
}
/** Fluxos de leitura de mídia ainda abertos (para os testes de vazamento). */
export function fluxosAbertos(): number {
  return abertos;
}
