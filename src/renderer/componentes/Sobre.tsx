import { useEffect, useId, useRef } from 'react';
import { Versao } from './Versao';

export const TEXTO_CREDITO = 'Desenvolvido por Alexandre Prados - alexandreprados@live.com';

const FOCAVEIS = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** Janela "Sobre o Sistemica": diálogo modal com foco preso; Esc e "Fechar" fecham e o foco volta a quem abriu. */
export function Sobre({ aoFechar }: { aoFechar: () => void }) {
  const idTitulo = useId();
  const caixa = useRef<HTMLDivElement>(null);
  const botaoFechar = useRef<HTMLButtonElement>(null);
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    botaoFechar.current?.focus();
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
  }, []);

  return (
    <div className="sobre-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className="sobre-caixa cartao" role="dialog" aria-modal="true" aria-labelledby={idTitulo} ref={caixa} data-sem-desfazer>
        <h2 id={idTitulo}>Sobre o Sistemica</h2>
        <p>
          <strong>Sistemica</strong>
        </p>
        <p>
          Versão <Versao testid="sobre-versao" />
        </p>
        <p>{TEXTO_CREDITO}</p>
        <p className="suave">Revisão e exploração da codificação dos comentários (Laje e Eduardo)</p>
        <div className="linha sobre-acoes">
          <button type="button" className="botao botao-principal" ref={botaoFechar} onClick={aoFechar}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
