// Arrastar categorias na janela Agrupar: da lista para um grupo ou para "Novo grupo", de um grupo para outro, e de um
// grupo de volta para a lista (sai do grupo). O que viaja no arraste são só ids de código e o id do grupo de origem,
// num tipo próprio (nunca texto); quem solta confere a forma antes de usar.

export const TIPO_ARRASTE = 'application/x-sistemica-categorias';
/** Marca a mais de um arraste que sai de um grupo: só ele acende a lista (soltar ali tira do grupo). */
export const TIPO_DE_GRUPO = 'application/x-sistemica-de-grupo';

/** As categorias arrastadas e o grupo de onde saíram (`null`: da lista). */
export type Arraste = { codigos: string[]; de: string | null };

export function escreverArraste(dt: DataTransfer | null, a: Arraste): void {
  if (!dt) return;
  dt.setData(TIPO_ARRASTE, JSON.stringify(a));
  if (a.de !== null) dt.setData(TIPO_DE_GRUPO, '1');
  dt.effectAllowed = 'move';
}

/** O arraste é de categorias (durante `dragover` só os tipos podem ser lidos, não os dados). */
export function ehArraste(dt: DataTransfer | null): boolean {
  return dt !== null && Array.from(dt.types).includes(TIPO_ARRASTE);
}

/** O arraste é de categorias que saem de um grupo (só os tipos podem ser lidos no `dragover`). */
export function ehArrasteDeGrupo(dt: DataTransfer | null): boolean {
  return ehArraste(dt) && Array.from(dt!.types).includes(TIPO_DE_GRUPO);
}

/** Lê o arraste no `drop`; qualquer coisa fora da forma vale `null`. */
export function lerArraste(dt: DataTransfer | null): Arraste | null {
  if (!dt) return null;
  let v: unknown;
  try {
    v = JSON.parse(dt.getData(TIPO_ARRASTE));
  } catch {
    return null;
  }
  if (typeof v !== 'object' || v === null) return null;
  const { codigos, de } = v as Record<string, unknown>;
  if (!Array.isArray(codigos) || codigos.length === 0 || codigos.length > 1000 || !codigos.every((c) => typeof c === 'string' && c.length > 0 && c.length <= 100)) return null;
  if (de !== null && typeof de !== 'string') return null;
  return { codigos: [...new Set(codigos as string[])], de: de as string | null };
}
