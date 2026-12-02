import { useId, useRef, type ReactNode } from 'react';
import { useDialogo } from './useDialogo';

type Props = {
  titulo: string;
  children: ReactNode;
  /** Texto do botão que confirma. */
  confirmar: string;
  aoConfirmar: () => void;
  aoCancelar: () => void;
  /** O botão de confirmar fica desligado (a ação não vale agora: ocupado, só leitura…). */
  confirmarDesligado?: boolean;
  /** `data-testid` da caixa (padrão `dialogo-confirmar`). */
  testId?: string;
};

/** Confirmação modal de uma ação que desfaz trabalho: o foco começa em "Cancelar"; Esc cancela. */
export function DialogoConfirmar({ titulo, children, confirmar, aoConfirmar, aoCancelar, confirmarDesligado, testId }: Props) {
  const idTitulo = useId();
  const cancelar = useRef<HTMLButtonElement>(null);
  const caixa = useDialogo(aoCancelar, cancelar);
  return (
    <div className="sobre-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoCancelar()}>
      <div className="sobre-caixa cartao" role="alertdialog" aria-modal="true" aria-labelledby={idTitulo} ref={caixa} data-testid={testId ?? 'dialogo-confirmar'}>
        <h2 id={idTitulo}>{titulo}</h2>
        {children}
        <div className="linha sobre-acoes">
          <button type="button" className="botao" ref={cancelar} onClick={aoCancelar}>
            Cancelar
          </button>
          <button type="button" className="botao botao-principal" disabled={confirmarDesligado === true} onClick={aoConfirmar}>
            {confirmar}
          </button>
        </div>
      </div>
    </div>
  );
}
