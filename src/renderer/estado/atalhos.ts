/** Ctrl+Z e Ctrl+Y só valem fora de campos de texto (ali o desfazer é do próprio campo). */
export function alvoEhCampoDeTexto(el: { closest(seletor: string): unknown } | null): boolean {
  if (!el) return false;
  return el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !== null;
}
