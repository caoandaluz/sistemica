import { useEffect, useRef, type RefObject } from 'react';

const FOCAVEIS = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Comportamento de diálogo modal, como o da janela "Sobre": o foco vai para `foco` (ou o primeiro item), fica preso
 * dentro da caixa, Esc fecha e, ao fechar, o foco volta a quem abriu. Devolve a referência da caixa.
 */
export function useDialogo(aoFechar: () => void, foco?: RefObject<HTMLElement | null>): RefObject<HTMLDivElement | null> {
  const caixa = useRef<HTMLDivElement>(null);
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    (foco?.current ?? caixa.current?.querySelector<HTMLElement>(FOCAVEIS))?.focus();
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        fechar.current();
        return;
      }
      if (e.key !== 'Tab' || !caixa.current) return;
      const itens = Array.from(caixa.current.querySelectorAll<HTMLElement>(FOCAVEIS)).filter((el) => !el.hasAttribute('disabled'));
      const primeiro = itens[0];
      const ultimo = itens[itens.length - 1];
      if (!primeiro || !ultimo) return;
      const ativo = document.activeElement;
      if (!caixa.current.contains(ativo)) {
        e.preventDefault();
        primeiro.focus();
      } else if (e.shiftKey && ativo === primeiro) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && ativo === ultimo) {
        e.preventDefault();
        primeiro.focus();
      }
    };
    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      anterior?.focus();
    };
    // roda uma vez, ao abrir
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return caixa;
}
