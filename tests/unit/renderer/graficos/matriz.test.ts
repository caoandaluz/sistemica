import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { contraste, corLegivel, proximaCelula, type Celula } from '../../../../src/renderer/graficos/apoio';
import { CELULA_MIN, FONTE_MIN, Matriz, calcularMatriz, corDaRampa, fonteDaCelula } from '../../../../src/renderer/graficos/Matriz';
import { larguraEstimada } from '../../../../src/renderer/graficos/texto';

function dados(n: number, nome = (i: number) => `Categoria ${i + 1}`, maior = 4335) {
  const ids = Array.from({ length: n }, (_, i) => `cat:${i + 1}`);
  const nomes = ids.map((_, i) => nome(i));
  const valores = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? maior - i : ((i * 7 + j * 13) % 40) + (i === 0 && j === 1 ? 1000 : 0))));
  return { ids, nomes, valores };
}

function html(n: number, extra: Partial<Parameters<typeof Matriz>[0]> = {}, nome?: (i: number) => string): string {
  return renderToStaticMarkup(createElement(Matriz, { titulo: 'Juntos', ...dados(n, nome), ...extra }));
}

describe('Matriz: tamanho e legibilidade', () => {
  it('33 × 33: célula no mínimo, número com fonte legível e contêiner que rola', () => {
    const d = dados(33);
    const g = calcularMatriz(d.valores, 33, 800);
    expect(g.celula).toBeGreaterThanOrEqual(CELULA_MIN);
    expect(g.celulas).toHaveLength(33 * 33);
    for (const c of g.celulas) {
      expect(c.fonte).toBeGreaterThanOrEqual(FONTE_MIN);
      expect(larguraEstimada(c.texto, c.fonte)).toBeLessThanOrEqual(g.celula - 1);
    }
    expect(g.largura).toBeGreaterThan(800); // passa da largura disponível: rola
    const h = html(33);
    expect(h).toContain('class="g-rolagem g-matriz"');
    expect(h).toContain(`width="${g.largura}"`);
  });

  it('o número maior (4.335) cabe na célula: a fonte escala antes de a célula crescer', () => {
    const f = fonteDaCelula('4.335', CELULA_MIN);
    expect(f).toBeLessThan(12);
    expect(f).toBeGreaterThanOrEqual(FONTE_MIN);
    expect(larguraEstimada('4.335', f)).toBeLessThanOrEqual(CELULA_MIN - 4);
  });

  it('números enormes ainda cabem: a célula cresce', () => {
    const g = calcularMatriz([[1234567, 5], [5, 1234567]], 2, 800);
    expect(g.celula).toBeGreaterThan(CELULA_MIN);
    for (const c of g.celulas) expect(larguraEstimada(c.texto, c.fonte)).toBeLessThanOrEqual(g.celula);
  });

  it('matriz pequena usa células maiores, sem passar do máximo', () => {
    const g = calcularMatriz(dados(5).valores, 5, 900);
    expect(g.celula).toBeGreaterThan(CELULA_MIN);
    expect(g.celula).toBeLessThanOrEqual(44);
  });

  it('cada célula mostra o número escrito e o texto tem contraste legível', () => {
    const g = calcularMatriz(dados(6).valores, 6, 800);
    for (const c of g.celulas) expect(contraste(c.fundo, c.cor)).toBeGreaterThanOrEqual(4.5);
    const h = html(4, {}, undefined);
    expect(h).toContain('>4.335<');
    expect(h).toContain('>4.334<');
  });

  it('o texto tem contraste >= 4,5 em toda a rampa de calor, também nos tons do meio', () => {
    for (let t = 0; t <= 1.0001; t += 0.01) {
      const fundo = corDaRampa(t);
      expect(contraste(fundo, corLegivel(fundo))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('a intensidade da cor segue o valor fora da diagonal (a diagonal tem cor própria)', () => {
    const g = calcularMatriz([[10, 2, 0], [2, 10, 8], [0, 8, 10]], 3, 800);
    const cel = (l: number, c: number) => g.celulas.find((x) => x.l === l && x.c === c)!;
    expect(g.maximoFora).toBe(8);
    expect(cel(0, 2).fundo).not.toBe(cel(1, 2).fundo);
    expect(cel(0, 0).fundo).toBe(cel(1, 1).fundo);
    expect(cel(1, 2).fundo).not.toBe(cel(0, 0).fundo);
  });
});

describe('Matriz: teclado', () => {
  it('só uma célula está na ordem do Tab (a primeira), as outras ficam com tabindex -1', () => {
    const h = html(5, { aoEscolher: () => {} });
    expect(h.match(/tabindex="0"/g)).toHaveLength(1);
    expect(h.match(/tabindex="-1"/g)).toHaveLength(24);
    expect(h.match(/role="button"/g)).toHaveLength(25);
  });

  it('sem aoEscolher não há células de teclado; o contêiner que rola vira região focável', () => {
    const h = html(5);
    expect(h).not.toContain('role="button"');
    expect(h).toContain('role="region"');
    expect(h).toContain('tabindex="0"');
  });

  it('uma sequência de setas percorre a matriz inteira sem sair dela', () => {
    let p: Celula = { l: 0, c: 0 };
    const visitadas = new Set<string>();
    for (let l = 0; l < 4; l++) {
      for (let c = 0; c < 3; c++) {
        visitadas.add(`${p.l},${p.c}`);
        p = proximaCelula(p, 'ArrowRight', 4)!;
      }
      p = proximaCelula(proximaCelula(p, 'Home', 4)!, 'ArrowDown', 4)!;
    }
    expect(p).toEqual({ l: 3, c: 0 });
    expect(proximaCelula(proximaCelula({ l: 0, c: 0 }, 'End', 4, true)!, 'ArrowRight', 4)).toEqual({ l: 3, c: 3 });
    expect(visitadas.size).toBe(12);
  });

  it('cada célula tem nome e contagem completos no aria-label e no title', () => {
    const h = html(3, { aoEscolher: () => {} });
    expect(h).toContain('aria-label="Categoria 1 e Categoria 2: 1.013 comentários com as duas"');
    expect(h).toContain('aria-label="Categoria 1: 4.335 comentários"');
    expect(h).toContain('<title>Categoria 1: 4.335 comentários</title>');
  });
});

describe('Matriz: texto e vazio', () => {
  it('nome perigoso sai como texto (rótulos de linha e coluna, title e aria-label)', () => {
    const h = html(3, { aoEscolher: () => {} }, (i) => (i === 0 ? '<svg onload=alert(1)> & "x"' : `Cat ${i}`));
    expect(h).not.toContain('<svg onload');
    expect(h).toContain('&lt;svg onload=alert(1)&gt;');
    expect(h.match(/<svg/g)).toHaveLength(1); // só o do próprio gráfico
  });

  it('nome comprido é cortado nos rótulos e fica inteiro no title', () => {
    const nome = 'Categoria com um nome realmente muito comprido para caber ao lado da matriz inteira';
    const h = html(2, {}, () => nome);
    expect(h).toContain(`<title>${nome}</title>`);
    expect(h).toContain('…');
  });

  it('sem categorias: sem dados; valores ausentes ou quebrados viram 0, nunca NaN', () => {
    expect(html(0)).toContain('sem dados');
    const h = renderToStaticMarkup(createElement(Matriz, { titulo: 'J', ids: ['a', 'b'], nomes: ['A', 'B'], valores: [[NaN, undefined as unknown as number], []] }));
    expect(h).not.toMatch(/NaN|Infinity|undefined/);
    expect(h).toContain('nenhum comentário com duas categorias');
  });
});
