import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { COR_VIDEO } from '../../../../src/compartilhado/rotulos';
import { COR_POSICAO } from '../../../../src/renderer/graficos/apoio';
import { BarraEmpilhada, calcularBarraEmpilhada, type BarraPosicao } from '../../../../src/renderer/graficos/BarraEmpilhada';

const barras: BarraPosicao[] = [
  { id: 'L', nome: 'Laje', A: 1645, C: 100, I: 482, video: 'L' },
  { id: 'E', nome: 'Eduardo', A: 1500, C: 30, I: 578, video: 'E' },
];

function html(p: Partial<Parameters<typeof BarraEmpilhada>[0]> = {}): string {
  return renderToStaticMarkup(createElement(BarraEmpilhada, { titulo: 'Posição em relação ao vídeo', barras, ...p }));
}

describe('BarraEmpilhada', () => {
  it('posição nunca só por cor: legenda, porcentagem dentro do segmento e linha de texto embaixo', () => {
    const h = html();
    expect(h).toContain('role="img"');
    for (const rotulo of ['alinhado', 'contrário', 'indeterminado']) expect(h).toContain(`>${rotulo}<`);
    for (const cor of Object.values(COR_POSICAO)) expect(h).toContain(`fill="${cor}"`);
    // dentro do segmento largo (alinhado 73,9%), com o rótulo
    expect(h).toContain('>73,9% alinhado<');
    // a linha de baixo traz os três
    expect(h).toContain('alinhado 73,9% (1.645) · contrário 4,5% (100) · indeterminado 21,6% (482)');
  });

  it('segmento estreito sem espaço para o texto fica sem número dentro, mas o valor segue na linha de baixo', () => {
    const g = calcularBarraEmpilhada([{ id: 'x', nome: 'X', A: 990, C: 4, I: 6 }]);
    const [a, c, i] = g.barras[0]!.segmentos;
    expect(a!.dentro).not.toBe('');
    expect(c!.dentro).toBe('');
    expect(i!.dentro).toBe('');
    expect(g.barras[0]!.legenda).toContain('contrário 0,4%');
  });

  it('nota opcional (a ironia): escrita na linha de baixo, com os três valores; sem nota nada muda', () => {
    const g = calcularBarraEmpilhada([{ id: 'x', nome: 'X', A: 5, C: 3, I: 2, nota: 'ironia 4 (a favor 3, contra 1)' }], 900);
    expect(g.barras[0]!.legenda).toBe('alinhado 50% (5) · contrário 30% (3) · indeterminado 20% (2) · ironia 4 (a favor 3, contra 1)');
    expect(calcularBarraEmpilhada([{ id: 'x', nome: 'X', A: 5, C: 3, I: 2 }], 900).barras[0]!.legenda).not.toContain('ironia');
    // base 0: "sem dados", sem nota solta
    expect(calcularBarraEmpilhada([{ id: 'x', nome: 'X', A: 0, C: 0, I: 0, nota: 'sem ironia' }], 900).barras[0]!.legenda).toBe('sem dados');
  });

  it('as larguras somam a barra e ficam proporcionais', () => {
    const g = calcularBarraEmpilhada(barras, 640);
    const b = g.barras[0]!;
    const soma = b.segmentos.reduce((s, x) => s + x.w, 0);
    expect(soma).toBeCloseTo(g.larguraBarra, 0);
    expect(b.segmentos[0]!.w / b.segmentos[1]!.w).toBeCloseTo(1645 / 100, 0);
  });

  it('base própria: segmentos sobre a base, sem passar da barra', () => {
    const g = calcularBarraEmpilhada([{ id: 'x', nome: 'X', A: 50, C: 25, I: 25, base: 200 }], 640);
    expect(g.barras[0]!.segmentos.reduce((s, x) => s + x.w, 0)).toBeCloseTo(g.larguraBarra / 2, 0);
  });

  it('a cor do vídeo marca o rótulo da barra de Laje ou de Eduardo (junto do nome)', () => {
    const h = html();
    expect(h).toContain(`fill="${COR_VIDEO.L}"`);
    expect(h).toContain(`fill="${COR_VIDEO.E}"`);
    expect(h).toContain('>Laje');
    expect(h).toContain('>Eduardo');
  });

  it('texto perigoso sai como texto', () => {
    const h = html({ barras: [{ id: 'x', nome: '<script>alert(1)</script>', A: 1, C: 1, I: 1 }], aoEscolher: () => {} });
    expect(h).not.toContain('<script');
    expect(h).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('cada segmento é uma marca de teclado, com nome e porcentagem', () => {
    const h = html({ aoEscolher: () => {} });
    expect(h.match(/role="button"/g)).toHaveLength(6);
    expect(h).toContain('aria-label="Laje, alinhado: 73,9% (1.645 comentários)"');
  });

  it('sem dados: lista vazia, base 0 e números quebrados nunca viram NaN', () => {
    expect(html({ barras: [] })).toContain('sem dados');
    const h = html({ barras: [{ id: 'x', nome: 'Vazia', A: 0, C: 0, I: 0 }, { id: 'y', nome: 'Quebrada', A: NaN, C: Infinity, I: -4 }] });
    expect(h).toContain('sem dados');
    expect(h).not.toMatch(/NaN|Infinity|undefined/);
    expect(h).not.toContain('role="button"');
  });
});
