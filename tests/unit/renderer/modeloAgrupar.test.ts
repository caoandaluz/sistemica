import { describe, expect, test } from 'vitest';
import { indexar } from '../../../src/renderer/analise/indice';
import {
  codigosDaLista,
  faixaEntre,
  larguraBarra,
  linhasDaUniao,
  resumosDosGrupos,
  secoesDaLista,
  textoMaisDeUma,
  textoPorcentagem,
  uniaoDosCodigos,
} from '../../../src/renderer/agrupar/modeloAgrupar';
import { esquema, LIVRO, linhasBase, recorte } from './analise/apoio';

// Laje: L1 (A1, A2), L2 (A1 literal e R17), L3 (só B1 R17), L4 (SEM), L5 (nada) — 5 elegíveis.
// Eduardo: E1 (A2, B1, C1), E2 (B2 e X9 desativado), E3 (SEM), E4 (A1 duas vezes) — 4 elegíveis.
const ix = (p = {}) => indexar(linhasBase(), LIVRO, recorte(p));
const ids = (ls: { video: string; id: string }[]) => ls.map((l) => `${l.video}:${l.id}`);

describe('lista de categorias', () => {
  test('só códigos ativos, sem SEM, na ordem do livro, por supercategoria, com o grupo do rascunho', () => {
    expect(codigosDaLista(LIVRO).map((c) => c.id)).toEqual(['A1', 'A2', 'B1', 'B2', 'C1']);
    const r = esquema([{ id: 'g', nome: 'Campo', modo: 'agrupar', codigos: ['A2', 'C1'] }]);
    const s = secoesDaLista(LIVRO, ix(), r);
    expect(s.map((x) => [x.supercategoria, x.categorias.map((c) => [c.codigo, c.total, c.grupo?.nome ?? null])])).toEqual([
      ['Apoio e ataque', [['A1', 3, null], ['A2', 2, 'Campo']]],
      ['Eleição', [['B1', 2, null], ['B2', 1, null]]],
      ['Religião', [['C1', 1, 'Campo']]],
    ]);
  });

  test('a busca ignora acento e caixa, no nome e no id; seção sem nada some', () => {
    expect(secoesDaLista(LIVRO, ix(), null, 'ELEICAO').flatMap((x) => x.categorias.map((c) => c.codigo))).toEqual(['B1']);
    expect(secoesDaLista(LIVRO, ix(), null, 'b2').flatMap((x) => x.categorias.map((c) => c.codigo))).toEqual(['B2']);
    expect(secoesDaLista(LIVRO, ix(), null, 'nada disso')).toEqual([]);
  });

  test('os números seguem o recorte (vídeo e R17)', () => {
    const total = (p: object, codigo: string) =>
      secoesDaLista(LIVRO, ix(p), null)
        .flatMap((x) => x.categorias)
        .find((c) => c.codigo === codigo)!.total;
    expect(total({}, 'B1')).toBe(2);
    expect(total({ comR17: false }, 'B1')).toBe(1);
    expect(total({ video: 'L' }, 'A1')).toBe(2);
    expect(total({ video: 'E' }, 'A1')).toBe(1);
  });
});

describe('números de um grupo: união, Laje e Eduardo, mais de uma', () => {
  test('a união não soma: A1 (3) + A2 (2) = 4 comentários, 1 com as duas', () => {
    const u = uniaoDosCodigos(ix(), ['A1', 'A2']);
    expect(u).toMatchObject({ comentarios: 4, marcacoes: 5, comMaisDeUma: 1, L: 2, E: 2 });
    expect(u.pctL).toBeCloseTo(40);
    expect(u.pctE).toBeCloseTo(50);
  });

  test('recorte só Laje: Eduardo sem dados (base 0), nunca NaN', () => {
    const u = uniaoDosCodigos(ix({ video: 'L' }), ['A1', 'B1']);
    expect(u.E).toBe(0);
    expect(u.pctE).toBeNull();
    expect(textoPorcentagem(u.pctE)).toBe('sem dados');
    expect(larguraBarra(u.pctE)).toBe(0);
  });

  test('resumos na ordem do rascunho, com o nome e o número de cada categoria', () => {
    const r = esquema([
      { id: 'b', nome: 'Eleições', modo: 'fundir', codigos: ['B1', 'B2'] },
      { id: 'a', nome: 'Apoio', modo: 'agrupar', codigos: ['A1'] },
    ]);
    const g = resumosDosGrupos(ix(), LIVRO, r);
    expect(g.map((x) => [x.id, x.modo, x.categorias, x.uniao.comentarios, x.uniao.comMaisDeUma])).toEqual([
      ['b', 'fundir', [{ codigo: 'B1', nome: 'Eleição', total: 2 }, { codigo: 'B2', nome: 'Voto', total: 1 }], 3, 0],
      ['a', 'agrupar', [{ codigo: 'A1', nome: 'Apoio', total: 3 }], 3, 0],
    ]);
    expect(resumosDosGrupos(ix(), LIVRO, null)).toEqual([]);
  });

  test('comentários da união: cada um uma vez, na ordem da Tabela mestre; desconhecido não conta', () => {
    expect(ids(linhasDaUniao(ix(), ['A2', 'A1']))).toEqual(['L:L1', 'L:L2', 'E:E1', 'E:E4']);
    expect(ids(linhasDaUniao(ix({ video: 'E' }), ['A1', 'NADA']))).toEqual(['E:E4']);
    expect(linhasDaUniao(ix(), ['X9', 'SEM'])).toEqual([]);
  });
});

describe('textos e faixa', () => {
  test('porcentagem inteira; abaixo de 1%, uma casa; nada de NaN', () => {
    expect(textoPorcentagem(25.7)).toBe('26%');
    expect(textoPorcentagem(0.44)).toBe('0,4%');
    expect(textoPorcentagem(0)).toBe('0%');
    expect(textoPorcentagem(Number.NaN)).toBe('sem dados');
    expect(larguraBarra(140)).toBe(100);
  });

  test('"mais de uma" no singular e no plural', () => {
    expect(textoMaisDeUma(1)).toBe('1 comentário tem mais de uma destas categorias');
    expect(textoMaisDeUma(1234)).toBe('1.234 comentários têm mais de uma destas categorias');
  });

  test('faixa do Shift nos dois sentidos; âncora escondida vale só o alvo', () => {
    const o = ['a', 'b', 'c', 'd'];
    expect(faixaEntre(o, 'b', 'd')).toEqual(['b', 'c', 'd']);
    expect(faixaEntre(o, 'd', 'b')).toEqual(['b', 'c', 'd']);
    expect(faixaEntre(o, null, 'c')).toEqual(['c']);
    expect(faixaEntre(o, 'z', 'c')).toEqual(['c']);
    expect(faixaEntre(o, 'a', 'z')).toEqual([]);
  });
});
