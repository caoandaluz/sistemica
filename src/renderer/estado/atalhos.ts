/** Ctrl+Z e Ctrl+Y só valem fora de campos de texto (ali o desfazer é do próprio campo). */
export function alvoEhCampoDeTexto(el: { closest(seletor: string): unknown } | null): boolean {
  if (!el) return false;
  return el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !== null;
}

/**
 * Ctrl+Z e Ctrl+Y globais também não valem dentro de uma confirmação (`role="alertdialog"`: DialogoConfirmar, a
 * pergunta de descartar da Revisão rápida, a confirmação de recusa) nem de um diálogo marcado com `data-sem-desfazer`
 * (criar ponto, Sobre): desfazer por trás de um diálogo muda o que ele descreve sem o usuário ver. Uma janela só
 * `aria-modal` (a Revisão rápida) continua com o Ctrl+Z, de que ela depende.
 */
export function alvoEmConfirmacao(el: { closest(seletor: string): unknown } | null): boolean {
  if (!el) return false;
  return el.closest('[role="alertdialog"], [data-sem-desfazer]') !== null;
}
