import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { contraste } from '../../../../src/renderer/graficos/apoio';
import { Bolhas, calcularBolhas, nosValidos, type GrupoBolha } from '../../../../src/renderer/graficos/Bolhas';

/** 33 categorias em 8 supercategorias, valores variados (de 1 a 1.171), mais alguns zeros e uma supercategoria vazia. */
function trinta3(): GrupoBolha[] {
  const valores = [1171, 596, 445, 413, 406, 387, 262, 262, 225, 193, 187, 156, 152, 116, 106, 95, 54, 53, 45, 37, 25, 15, 12, 9, 7, 5, 4, 3, 3, 2, 2, 1, 1];
  expect(valores).toHaveLength(33);
  const grupos: GrupoBolha[] = Array.from({ length: 8 }, (_, g) => ({ id: `super:${g + 1}`, nome: `Supercategoria ${g + 1}`, uniao: 0, filhos: [] }));
  const filhos = grupos.map(() => [] as GrupoBolha['filhos'][number][]);
  valores.forEach((v, i) => filhos[i % 8]!.push({ id: `cat:${i + 1}`, nome: `Categoria ${i + 1}`, valor: v, L: Math.floor(v / 2), E: v - Math.floor(v / 2) }));
  return grupos.map((g, i) => ({ ...g, uniao: Math.max(1, Math.floor(filhos[i]!.reduce((s, f) => s + f.valor, 0) * 0.8)), filhos: filhos[i]! }));
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('Bolhas: geometria (d3-hierarchy pack)', () => {
  it('33 categorias: nenhuma bolha se sobrepõe a outra e todas ficam dentro da sua supercategoria', () => {
    const { circulos } = calcularBolhas(trinta3());
    const folhas = circulos.filter((c) => c.tipo === 'categoria');
    const grupos = circulos.filter((c) => c.tipo === 'grupo');
    expect(folhas).toHaveLength(33);
    expect(grupos).toHaveLength(8);
    const folga = 0.05; // os raios saem arredondados a 2 casas
    for (let i = 0; i < folhas.length; i++)
      for (let j = i + 1; j < folhas.length; j++) expect(dist(folhas[i]!, folhas[j]!)).toBeGreaterThanOrEqual(folhas[i]!.r + folhas[j]!.r - folga);
    for (let i = 0; i < grupos.length; i++)
      for (let j = i + 1; j < grupos.length; j++) expect(dist(grupos[i]!, grupos[j]!)).toBeGreaterThanOrEqual(grupos[i]!.r + grupos[j]!.r - folga);
    for (const f of folhas) {
      const g = grupos.find((x) => x.id === f.grupoId)!;
      expect(dist(f, g) + f.r).toBeLessThanOrEqual(g.r + folga);
    }
  });

  it('sem os círculos, mas com coresDeGrupo, as categorias ficam na cor do grupo (a cor dada); sem ele, neutras', () => {
    const grupos: GrupoBolha[] = [{ id: 'g', nome: 'G', uniao: 5, cor: '#123456', filhos: [{ id: 'a', nome: 'A', valor: 3 }, { id: 'b', nome: 'B', valor: 2 }] }];
    expect(calcularBolhas(grupos, { mostrarGrupos: false, coresDeGrupo: true }).circulos.map((c) => c.cor)).toEqual(['#123456', '#123456']);
    expect(calcularBolhas(grupos, { mostrarGrupos: false }).circulos.every((c) => c.cor !== '#123456')).toBe(true);
    expect(calcularBolhas(grupos).circulos.every((c) => c.cor === '#123456')).toBe(true);
  });

  it('também sem supercategorias (só as 33 categorias) não há sobreposição, e tudo cabe na área', () => {
    const { circulos, largura, altura } = calcularBolhas(trinta3(), { mostrarGrupos: false });
    expect(circulos).toHaveLength(33);
    expect(circulos.every((c) => c.tipo === 'categoria')).toBe(true);
    for (let i = 0; i < circulos.length; i++)
      for (let j = i + 1; j < circulos.length; j++) expect(dist(circulos[i]!, circulos[j]!)).toBeGreaterThanOrEqual(circulos[i]!.r + circulos[j]!.r - 0.05);
    for (const c of circulos) {
      expect(c.x - c.r).toBeGreaterThanOrEqual(-0.05);
      expect(c.x + c.r).toBeLessThanOrEqual(largura + 0.05);
      expect(c.y - c.r).toBeGreaterThanOrEqual(-0.05);
      expect(c.y + c.r).toBeLessThanOrEqual(altura + 0.05);
    }
  });

  it('a área da bolha segue o número de comentários (raio ~ raiz do valor)', () => {
    const { circulos } = calcularBolhas([{ id: 'g', nome: 'G', uniao: 500, filhos: [{ id: 'a', nome: 'A', valor: 400 }, { id: 'b', nome: 'B', valor: 100 }] }]);
    const a = circulos.find((c) => c.id === 'a')!;
    const b = circulos.find((c) => c.id === 'b')!;
    expect(a.r / b.r).toBeCloseTo(2, 1);
  });

  it('nós de valor zero (ou quebrado) não entram no pack; supercategoria sem filho válido sai', () => {
    const grupos: GrupoBolha[] = [
      { id: 'super:1', nome: 'Com zero', uniao: 7, filhos: [{ id: 'cat:1', nome: 'Um', valor: 7 }, { id: 'cat:2', nome: 'Zero', valor: 0 }, { id: 'cat:3', nome: 'NaN', valor: NaN }, { id: 'cat:4', nome: 'Neg', valor: -2 }] },
      { id: 'super:2', nome: 'Só zeros', uniao: 0, filhos: [{ id: 'cat:5', nome: 'Zero', valor: 0 }] },
    ];
    expect(nosValidos(grupos)).toHaveLength(1);
    const { circulos } = calcularBolhas(grupos);
    expect(circulos.map((c) => c.id).sort()).toEqual(['cat:1', 'super:1']);
    expect(circulos.every((c) => c.r > 0 && Number.isFinite(c.x) && Number.isFinite(c.y))).toBe(true);
  });

  it('o valor do círculo da supercategoria é a união passada, não a soma dos filhos', () => {
    const grupos = trinta3();
    const { circulos } = calcularBolhas(grupos);
    for (const g of grupos) {
      const c = circulos.find((x) => x.tipo === 'grupo' && x.id === g.id)!;
      const soma = g.filhos.reduce((s, f) => s + f.valor, 0);
      expect(c.valor).toBe(g.uniao);
      expect(c.valor).not.toBe(soma);
    }
  });
});

describe('Bolhas: desenho', () => {
  const titulo = 'Categorias em bolhas';
  const html = (grupos: GrupoBolha[], extra: Partial<Parameters<typeof Bolhas>[0]> = {}) => renderToStaticMarkup(createElement(Bolhas, { titulo, grupos, ...extra }));

  it('o rótulo da supercategoria mostra a união; o nome inteiro vai no title e no aria-label', () => {
    const grupos: GrupoBolha[] = [{ id: 'super:1', nome: 'Ódio à esquerda', uniao: 1171, filhos: [{ id: 'cat:1', nome: 'Esquerda como inimiga', valor: 596 }, { id: 'cat:2', nome: 'Outra', valor: 900 }] }];
    const h = html(grupos, { aoEscolher: () => {} });
    expect(h).toContain('>Ódio à esquerda · 1.171<');
    expect(h).not.toContain('1.496'); // a soma (596 + 900) não aparece
    expect(h).toContain('aria-label="Supercategoria Ódio à esquerda: 1.171 comentários"');
    expect(h).toContain('<title>Categoria Esquerda como inimiga: 596 comentários</title>');
    expect(h).toContain('role="group"');
  });

  it('marcas de teclado: uma por supercategoria e uma por categoria; sem aoEscolher não há botões', () => {
    const grupos = trinta3();
    const h = html(grupos, { aoEscolher: () => {} });
    expect(h.match(/role="button"/g)).toHaveLength(33 + 8);
    expect(h.match(/tabindex="0"/g)).toHaveLength(33 + 8);
    expect(html(grupos)).not.toContain('role="button"');
  });

  it('o texto branco sobre as bolhas tem contraste legível (cores das supercategorias)', () => {
    const h = html(trinta3());
    const cores = new Set([...h.matchAll(/<circle[^>]*g-contorno[^>]*fill="(#[0-9a-f]{6})"/g)].map((m) => m[1]!));
    expect(cores.size).toBe(8);
    for (const c of cores) expect(contraste(c, '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });

  it('os rótulos das supercategorias vêm depois de todos os círculos (nenhum vizinho os cobre)', () => {
    const h = html(trinta3());
    const ultimoCirculo = h.lastIndexOf('<circle');
    const rotulos = [...h.matchAll(/<text[^>]*class="g-halo"[^>]*>([^<]*)<\/text>/g)];
    expect(rotulos).toHaveLength(8);
    for (const m of rotulos) expect(m.index!).toBeGreaterThan(ultimoCirculo);
    expect(rotulos[0]![1]).toMatch(/^Supercategoria \d+ · [\d.]+$/);
    expect(h).toContain('<g aria-hidden="true" pointer-events="none">');
  });

  it('texto perigoso (categoria e supercategoria) sai como texto', () => {
    const perigo = '<img src=x onerror=alert(1)>';
    const h = html([{ id: 'super:1', nome: perigo, uniao: 5, filhos: [{ id: 'cat:1', nome: perigo, valor: 300 }, { id: 'cat:2', nome: 'B', valor: 200 }] }], { aoEscolher: () => {} });
    expect(h).not.toContain('<img');
    expect(h).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('nome de bolha comprido é cortado dentro da bolha e fica inteiro no title', () => {
    const nome = 'Categoria com um nome bem comprido que não cabe dentro da bolha';
    const h = html([{ id: 'super:1', nome: 'S', uniao: 100, filhos: [{ id: 'cat:1', nome, valor: 30 }, { id: 'cat:2', nome: 'Grande', valor: 3000 }] }]);
    expect(h).toContain(`<title>Categoria ${nome}: 30 comentários</title>`);
    expect(h).toContain('…');
  });

  it('sem dados: nada, só zeros ou números quebrados nunca viram NaN', () => {
    expect(html([])).toContain('sem dados');
    const zeros = html([{ id: 'g', nome: 'G', uniao: 0, filhos: [{ id: 'a', nome: 'A', valor: 0 }] }]);
    expect(zeros).toContain('sem dados');
    expect(zeros).not.toMatch(/NaN|Infinity|undefined/);
    const q = html([{ id: 'g', nome: 'G', uniao: NaN, filhos: [{ id: 'a', nome: 'A', valor: 10 }] }]);
    expect(q).not.toMatch(/NaN|Infinity|undefined/);
  });
});
