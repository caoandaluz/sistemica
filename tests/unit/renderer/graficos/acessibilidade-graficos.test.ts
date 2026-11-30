import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { COR_POSICAO, contraste } from '../../../../src/renderer/graficos/apoio';
import { BarraEmpilhada } from '../../../../src/renderer/graficos/BarraEmpilhada';
import { BarrasDuplas } from '../../../../src/renderer/graficos/BarrasDuplas';
import { Bolhas } from '../../../../src/renderer/graficos/Bolhas';
import { LinhaDoTempo } from '../../../../src/renderer/graficos/LinhaDoTempo';
import { SELETOR_GRAFICO } from '../../../../src/renderer/graficos/Marca';
import { Matriz } from '../../../../src/renderer/graficos/Matriz';

const nada = () => {};
const base = { titulo: 'Gráfico' };

function cada(aoEscolher?: () => void): Record<string, string> {
  // `any`: um só ajudante para componentes de props diferentes (os testes só leem o HTML)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const h = (c: any, p: Record<string, unknown>) => renderToStaticMarkup(createElement(c, { ...base, ...(aoEscolher ? { aoEscolher } : {}), ...p }));
  return {
    BarrasDuplas: h(BarrasDuplas, { linhas: [{ id: 'a', nome: 'A', L: 1, E: 2, pctL: 10, pctE: 20 }] }),
    BarraEmpilhada: h(BarraEmpilhada, { barras: [{ id: 'a', nome: 'A', A: 1, C: 2, I: 3 }] }),
    Matriz: h(Matriz, { ids: ['a', 'b'], nomes: ['A', 'B'], valores: [[2, 1], [1, 3]] }),
    LinhaDoTempo: h(LinhaDoTempo, { pontos: [{ id: '1', rotulo: '1 min', L: 2, E: 0 }] }),
    Bolhas: h(Bolhas, { grupos: [{ id: 's', nome: 'S', uniao: 3, filhos: [{ id: 'c', nome: 'C', valor: 3 }] }] }),
  };
}

const abertura = (html: string) => /<svg[^>]*>/.exec(html)![0];

describe('papel do SVG dos gráficos', () => {
  it('com aoEscolher, role="group" (os botões ficam visíveis aos leitores de tela) e o mesmo aria-label', () => {
    for (const [nome, html] of Object.entries(cada(nada))) {
      const svg = abertura(html);
      expect(svg, nome).toContain('role="group"');
      expect(svg, nome).not.toContain('role="img"');
      expect(svg, nome).toMatch(/aria-label="Gráfico: /);
      expect(html, nome).toContain('role="button"');
    }
  });

  it('sem aoEscolher, role="img" com aria-label', () => {
    for (const [nome, html] of Object.entries(cada())) {
      const svg = abertura(html);
      expect(svg, nome).toContain('role="img"');
      expect(svg, nome).not.toContain('role="group"');
      expect(svg, nome).toMatch(/aria-label="Gráfico: /);
    }
  });

  it('o "sem dados" é role="img"', () => {
    const h = renderToStaticMarkup(createElement(BarrasDuplas, { titulo: 'G', linhas: [], aoEscolher: nada }));
    expect(abertura(h)).toContain('role="img"');
    expect(abertura(h)).toContain('grafico-svg');
  });

  it('todos têm a classe grafico-svg, que é o que o Quadro usa para achar o SVG a exportar (os dois papéis)', () => {
    expect(SELETOR_GRAFICO).toBe('svg.grafico-svg');
    for (const aoEscolher of [undefined, nada]) for (const [nome, html] of Object.entries(cada(aoEscolher))) expect(abertura(html), nome).toMatch(/class="grafico-svg"/);
  });
});

describe('contraste das cores de posição no tema escuro', () => {
  // tokens do tema escuro de src/renderer/estilo.css (conferidos contra o arquivo em tests/unit/graficos-fonte.test.ts)
  const superficieEscura = '#1b2129';
  const textoEscuro = '#e9edf2';

  it('o contorno na cor do texto passa de 4,5:1 (logo de 3:1) sobre a superfície escura', () => {
    expect(contraste(textoEscuro, superficieEscura)).toBeGreaterThanOrEqual(4.5);
  });

  it('cada segmento e cada item da legenda de posição leva o contorno (as cores sozinhas não chegam a 3:1 no escuro)', () => {
    const h = renderToStaticMarkup(createElement(BarraEmpilhada, { titulo: 'P', barras: [{ id: 'a', nome: 'A', A: 50, C: 30, I: 20 }] }));
    for (const cor of Object.values(COR_POSICAO)) {
      const rects = [...h.matchAll(new RegExp(`<rect[^>]*fill="${cor}"[^>]*>`, 'g'))].map((m) => m[0]);
      expect(rects).toHaveLength(2); // legenda + segmento
      for (const r of rects) expect(r).toContain('g-contorno');
    }
    // sem o contorno, alguma cor ficaria abaixo de 3:1: é o que justifica o contorno
    expect(Object.values(COR_POSICAO).some((c) => contraste(c, superficieEscura) < 3)).toBe(true);
  });

  it('as bolhas de categoria levam o mesmo contorno', () => {
    const h = renderToStaticMarkup(createElement(Bolhas, { titulo: 'B', grupos: [{ id: 's', nome: 'S', uniao: 3, filhos: [{ id: 'c', nome: 'C', valor: 3 }] }] }));
    expect(h).toMatch(/<circle class="g-realce g-contorno"/);
  });
});
