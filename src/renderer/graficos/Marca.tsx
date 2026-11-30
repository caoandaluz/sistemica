// Peças comuns dos gráficos SVG: a marca clicável (alcançável pelo teclado, com o nome inteiro no `<title>` e no
// aria-label) e o quadro "sem dados". Os textos (categoria, grupo, ator) só entram como nó de texto ou atributo escapado
// pelo React: nada aqui interpreta marcação.
import type { KeyboardEvent, ReactNode, Ref } from 'react';
import { SEM_DADOS } from '../analise/bases';
import { ehTeclaDeAtivar } from './apoio';

export type PropsMarca = {
  /** Nome completo da marca: vai no `<title>` (dica) e no aria-label (nunca o texto cortado do desenho). */
  rotulo: string;
  /** Sem ele a marca só mostra a dica; com ele vira botão (Tab, Enter e espaço). */
  aoEscolher?: () => void;
  /** 0 (padrão) ou -1 (tabindex móvel: só uma marca do conjunto fica na ordem do Tab). */
  tabIndex?: number;
  refMarca?: Ref<SVGGElement>;
  /** Teclas extras (setas); se chamar `preventDefault`, Enter e espaço não disparam. */
  aoTeclar?: (e: KeyboardEvent<SVGGElement>) => void;
  aoFocar?: () => void;
  children: ReactNode;
};

export function Marca({ rotulo, aoEscolher, tabIndex = 0, refMarca, aoTeclar, aoFocar, children }: PropsMarca) {
  if (!aoEscolher) {
    return (
      <g>
        <title>{rotulo}</title>
        {children}
      </g>
    );
  }
  return (
    <g
      className="g-marca"
      role="button"
      tabIndex={tabIndex}
      aria-label={rotulo}
      ref={refMarca}
      onClick={() => aoEscolher()}
      onFocus={aoFocar}
      onKeyDown={(e) => {
        aoTeclar?.(e);
        if (e.defaultPrevented) return;
        if (ehTeclaDeAtivar(e.key)) {
          e.preventDefault();
          aoEscolher();
        }
      }}
    >
      <title>{rotulo}</title>
      {children}
    </g>
  );
}

/** O gráfico sem nada para mostrar: "sem dados" (nunca NaN nem um eixo vazio). */
export function GraficoSemDados({ rotulo, largura = 480, altura = 120 }: { rotulo: string; largura?: number; altura?: number }) {
  return (
    <svg {...atributosSvg(false)} aria-label={`${rotulo}: ${SEM_DADOS}`} width={largura} height={altura} viewBox={`0 0 ${largura} ${altura}`}>
      <text x={largura / 2} y={altura / 2 + 5} textAnchor="middle" fontSize={14} className="g-suave">
        {SEM_DADOS}
      </text>
    </svg>
  );
}

/** Seletor do SVG de um gráfico (o que o `Quadro` exporta em PNG): tanto o `role="img"` quanto o `role="group"`. */
export const SELETOR_GRAFICO = 'svg.grafico-svg';

/**
 * Atributos comuns do `<svg>` de um gráfico. Com marcas clicáveis, `role="group"`: o Chromium trata `role="img"` como
 * folha e esconderia os botões dos leitores de tela. Sem elas (e no "sem dados"), `role="img"`. O `aria-label` vai ao
 * lado, em cada gráfico.
 */
export function atributosSvg(interativo: boolean): { role: 'group' | 'img'; className: string } {
  return { role: interativo ? 'group' : 'img', className: 'grafico-svg' };
}
