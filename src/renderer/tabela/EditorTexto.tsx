import { useEffect, useRef, useState } from 'react';

type Props = {
  valor: string;
  rotulo: string;
  /** `devolverFoco`: foi Enter (o foco volta à grade); falso quando o usuário saiu do campo clicando em outro lugar. */
  aoConfirmar: (texto: string, devolverFoco: boolean) => void;
  aoCancelar: (devolverFoco: boolean) => void;
};

/**
 * Caixa de texto dentro da célula. Enter confirma, Esc cancela e sair do campo também confirma (o que foi digitado não
 * se perde). Ctrl+Z aqui desfaz o texto, que é do próprio campo; fora dele, desfaz o lote (casca).
 */
export function EditorTexto({ valor, rotulo, aoConfirmar, aoCancelar }: Props) {
  const [texto, setTexto] = useState(valor);
  const campo = useRef<HTMLInputElement>(null);
  const terminado = useRef(false);

  useEffect(() => {
    const c = campo.current;
    if (!c) return;
    c.focus();
    c.setSelectionRange(c.value.length, c.value.length);
  }, []);

  const terminar = (confirmar: boolean, devolverFoco: boolean) => {
    if (terminado.current) return;
    terminado.current = true;
    if (confirmar && texto !== valor) aoConfirmar(texto, devolverFoco);
    else aoCancelar(devolverFoco);
  };

  return (
    <input
      ref={campo}
      type="text"
      className="editor-texto"
      data-testid="editor-texto"
      aria-label={rotulo}
      maxLength={10_000}
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          terminar(true, true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          terminar(false, true);
        }
      }}
      onBlur={() => terminar(true, false)}
    />
  );
}
