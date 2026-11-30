import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { COR_VIDEO } from '../../../../src/compartilhado/rotulos';
import { LinhaDoTempo, calcularLinhaDoTempo, pontosPorData, pontosPorMinuto, type PontoTempo } from '../../../../src/renderer/graficos/LinhaDoTempo';

const minutos = Array.from({ length: 12 }, (_, i) => ({ minuto: i, n: i % 4 === 0 ? 0 : i * 3 }));

function html(pontos: PontoTempo[], extra: Partial<Parameters<typeof LinhaDoTempo>[0]> = {}): string {
  return renderToStaticMarkup(createElement(LinhaDoTempo, { titulo: 'Comentários por minuto', pontos, ...extra }));
}

describe('LinhaDoTempo', () => {
  it('por minuto: uma série na cor do vídeo, com legenda de nome', () => {
    const h = html(pontosPorMinuto(minutos, 'L'), { series: ['L'] });
    expect(h).toContain('role="img"');
    expect(h).toContain(`fill="${COR_VIDEO.L}"`);
    expect(h).not.toContain(COR_VIDEO.E);
    expect(h).toContain('>Laje<');
    expect(h).not.toContain('>Eduardo<');
    expect(h).toContain('aria-label="Comentários por minuto: 12 pontos no tempo (Laje)"');
  });

  it('por dia: Laje e Eduardo empilhados, cada um por cor e por nome, com o dia por extenso na dica', () => {
    const pts = pontosPorData([
      { inicio: '2026-03-01', L: 5, E: 3, total: 8 },
      { inicio: '2026-03-02', L: 0, E: 0, total: 0 },
      { inicio: '2026-03-03', L: 2, E: 9, total: 11 },
    ]);
    expect(pts[0]!.rotulo).toBe('01/03/2026');
    const h = html(pts, { aoEscolher: () => {} });
    expect(h).toContain(`fill="${COR_VIDEO.L}"`);
    expect(h).toContain(`fill="${COR_VIDEO.E}"`);
    expect(h).toContain('>Laje<');
    expect(h).toContain('>Eduardo<');
    expect(h).toContain('aria-label="03/03/2026: 11 comentários (Laje 2, Eduardo 9)"');
  });

  it('só barras com comentários são marcas; uma só entra na ordem do Tab (tabindex móvel)', () => {
    const h = html(pontosPorMinuto(minutos, 'E'), { series: ['E'], aoEscolher: () => {} });
    const comN = minutos.filter((m) => m.n > 0).length;
    expect(h.match(/role="button"/g)).toHaveLength(comN);
    expect(h.match(/tabindex="0"/g)).toHaveLength(1);
    expect(h.match(/tabindex="-1"/g)).toHaveLength(comN - 1);
    expect(html(pontosPorMinuto(minutos, 'E'), { series: ['E'] })).not.toContain('role="button"');
  });

  it('o rótulo do eixo é espaçado para não se sobrepor', () => {
    const muitos = Array.from({ length: 200 }, (_, i) => ({ id: String(i), rotulo: `${i} min`, L: 1, E: 0 }));
    const g = calcularLinhaDoTempo(muitos, ['L'], 640);
    const rotulados = g.barras.filter((b) => b.textoEixo !== '');
    expect(rotulados.length).toBeLessThan(40);
    expect(rotulados.length).toBeGreaterThan(3);
    expect(g.largura).toBeGreaterThan(640); // 200 pontos pedem rolagem
    expect(html(muitos, { series: ['L'] })).toContain('g-rolagem');
  });

  it('barras empilhadas somam o total e ficam dentro da área', () => {
    const g = calcularLinhaDoTempo([{ id: 'a', rotulo: 'a', L: 4, E: 6 }, { id: 'b', rotulo: 'b', L: 1, E: 0 }]);
    const [a, b] = g.barras;
    expect(a!.total).toBe(10);
    expect(a!.segmentos.map((s) => s.video)).toEqual(['L', 'E']);
    expect(a!.segmentos.reduce((s, x) => s + x.h, 0)).toBeGreaterThan(b!.segmentos[0]!.h);
    for (const s of a!.segmentos) expect(s.y).toBeGreaterThanOrEqual(34);
  });

  it('rótulo perigoso sai como texto', () => {
    const h = html([{ id: 'x', rotulo: '<img src=x onerror=alert(1)>', L: 3, E: 1 }], { aoEscolher: () => {} });
    expect(h).not.toContain('<img');
    expect(h).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('sem dados: vazio, tudo zero ou números quebrados nunca viram NaN', () => {
    expect(html([])).toContain('sem dados');
    const zero = html([{ id: 'a', rotulo: 'a', L: 0, E: 0 }]);
    expect(zero).toContain('sem dados');
    const q = html([{ id: 'a', rotulo: 'a', L: NaN, E: -1 }, { id: 'b', rotulo: 'b', L: 2, E: Infinity }]);
    expect(q).not.toMatch(/NaN|Infinity|undefined/);
  });
});
