import { useEffect, useId, useRef, useState } from 'react';

/** Botão "i" com explicação curta. Abre por clique, Enter ou espaço; fecha com Esc ou ao clicar fora. */
export function Info({ texto }: { texto: string }) {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  const raiz = useRef<HTMLSpanElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAberto(false);
        botao.current?.focus();
      }
    };
    const aoClicar = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener('keydown', aoTeclar);
    document.addEventListener('mousedown', aoClicar);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      document.removeEventListener('mousedown', aoClicar);
    };
  }, [aberto]);

  return (
    <span className="info" ref={raiz}>
      <button
        ref={botao}
        type="button"
        className="info-botao"
        aria-label="Explicação"
        aria-expanded={aberto}
        aria-controls={aberto ? id : undefined}
        onClick={() => setAberto((a) => !a)}
      >
        i
      </button>
      {aberto && (
        <span id={id} role="tooltip" className="info-balao">
          {texto}
        </span>
      )}
    </span>
  );
}
