import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { COR_VIDEO } from '../../../../src/compartilhado/rotulos';
import { BarrasDuplas, calcularBarrasDuplas, type LinhaDupla } from '../../../../src/renderer/graficos/BarrasDuplas';

const PERIGOSO = '<img src=x onerror=alert(1)> "aspas" & \'apóstrofo\'';

const linhas: LinhaDupla[] = [
  { id: 'cat:a', nome: 'Apoio ao discurso', L: 734, E: 437, pctL: 33, pctE: 20.7 },
  { id: 'cat:b', nome: 'Europa', L: 45, E: 361, pctL: 2, pctE: 17.1 },
];

function html(p: Partial<Parameters<typeof BarrasDuplas>[0]> = {}): string {
  return renderToStaticMarkup(createElement(BarrasDuplas, { titulo: 'Supercategorias', linhas, ...p }));
}

describe('BarrasDuplas', () => {
  it('Laje e Eduardo por cor e por rótulo, com role img e aria-label', () => {
    const h = html();
    expect(h).toContain('role="img"');
    expect(h).toContain('aria-label="Supercategorias: Laje e Eduardo lado a lado, 2 itens"');
    expect(h).toContain(`fill="${COR_VIDEO.L}"`);
    expect(h).toContain(`fill="${COR_VIDEO.E}"`);
    expect(h).toContain('>Laje<');
    expect(h).toContain('>Eduardo<');
    expect(h).toContain('>L 33%<');
    expect(h).toContain('>E 20,7%<');
  });

  it('o nome inteiro vai no title e no aria-label da barra', () => {
    const h = html({ aoEscolher: () => {} });
    expect(h).toContain('aria-label="Apoio ao discurso, Laje: 33% (734 comentários)"');
    expect(h).toContain('<title>Apoio ao discurso, Eduardo: 20,7% (437 comentários)</title>');
  });

  it('texto perigoso sai como texto, em nós, title e aria-label', () => {
    const h = html({ linhas: [{ id: 'x', nome: PERIGOSO, L: 1, E: 1, pctL: 1, pctE: 1 }], aoEscolher: () => {} });
    expect(h).not.toContain('<img');
    expect(h).not.toMatch(/onerror=alert\(1\)>/);
    expect(h).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('nome comprido é cortado no desenho e fica inteiro no title', () => {
    const nome = 'Palavra '.repeat(30).trim();
    const h = html({ linhas: [{ id: 'x', nome, L: 1, E: 1, pctL: 1, pctE: 1 }] });
    expect(h).toContain(`<title>${nome}</title>`);
    expect(h).toContain('…');
  });

  it('cada barra é uma marca alcançável pelo teclado', () => {
    const h = html({ aoEscolher: () => {} });
    expect(h.match(/role="button"/g)).toHaveLength(4);
    expect(h.match(/tabindex="0"/g)).toHaveLength(4);
    expect(html()).not.toContain('role="button"');
  });

  it('sem dados: lista vazia e base 0 (null) nunca viram NaN', () => {
    const vazio = html({ linhas: [] });
    expect(vazio).toContain('sem dados');
    expect(vazio).toContain('role="img"');
    const base0 = html({ linhas: [{ id: 'x', nome: 'Sem base', L: 0, E: 0, pctL: null, pctE: null }] });
    expect(base0).toContain('L sem dados');
    expect(base0).toContain('E sem dados');
    expect(base0).not.toMatch(/NaN|Infinity|undefined/);
    const quebrado = html({ linhas: [{ id: 'x', nome: 'Q', L: NaN, E: -1, pctL: NaN, pctE: Infinity }] });
    expect(quebrado).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('base 0 com a métrica n: o aria-label diz "sem dados", não 0%', () => {
    const h = html({ metrica: 'n', aoEscolher: () => {}, linhas: [{ id: 'x', nome: 'Sem base', L: 0, E: 0, pctL: null, pctE: null }] });
    expect(h).toContain('aria-label="Sem base, Laje: sem dados (0 comentários)"');
    expect(h).toContain('aria-label="Sem base, Eduardo: sem dados (0 comentários)"');
    expect(h).not.toContain('0%');
  });

  it('a metrica n escreve a contagem em vez da porcentagem', () => {
    const h = html({ metrica: 'n' });
    expect(h).toContain('>L 734<');
    expect(h).toContain('>E 437<');
  });

  it('geometria: a maior barra ocupa a área, as outras são proporcionais; espelhado abre para os dois lados do eixo', () => {
    const lado = calcularBarrasDuplas(linhas, { metrica: 'n' });
    const maior = lado.linhas[0]!.barras[0]!;
    const menor = lado.linhas[0]!.barras[1]!;
    expect(menor.w / maior.w).toBeCloseTo(437 / 734, 1);
    const esp = calcularBarrasDuplas(linhas, { modo: 'espelhado', metrica: 'n' });
    const [L, E] = esp.linhas[0]!.barras;
    expect(L!.x + L!.w).toBeCloseTo(esp.xEixo, 1);
    expect(E!.x).toBeCloseTo(esp.xEixo, 1);
    expect(L!.ancora).toBe('end');
    expect(E!.ancora).toBe('start');
    expect(html({ modo: 'espelhado' })).toContain('espelhados');
  });
});
