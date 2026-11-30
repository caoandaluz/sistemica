import { describe, expect, test } from 'vitest';
import { categoriasDoRecorte, RECORTE_PADRAO, videosDoRecorte } from '../../../../src/renderer/analise/recorte';
import { cod, esquema, LIVRO } from './apoio';

describe('categoriasDoRecorte', () => {
  test('sem esquema: uma categoria por código ativo, sem SEM nem desativado; ids com prefixo; ordem do livro', () => {
    const r = categoriasDoRecorte(LIVRO, null);
    expect(r.categorias).toEqual([
      { id: 'cat:A1', nome: 'Apoio', supercategoria: 'super:Apoio e ataque', codigos: ['A1'] },
      { id: 'cat:A2', nome: 'Ataque', supercategoria: 'super:Apoio e ataque', codigos: ['A2'] },
      { id: 'cat:B1', nome: 'Eleição', supercategoria: 'super:Eleição', codigos: ['B1'] },
      { id: 'cat:B2', nome: 'Voto', supercategoria: 'super:Eleição', codigos: ['B2'] },
      { id: 'cat:C1', nome: 'Fé', supercategoria: 'super:Religião', codigos: ['C1'] },
    ]);
    expect(r.supercategorias).toEqual([
      { id: 'super:Apoio e ataque', nome: 'Apoio e ataque' },
      { id: 'super:Eleição', nome: 'Eleição' },
      { id: 'super:Religião', nome: 'Religião' },
    ]);
  });

  test('agrupar: o grupo vira supercategoria com as suas categorias; a supercategoria do livro que esvazia some', () => {
    const r = categoriasDoRecorte(LIVRO, esquema([{ id: 'g1', nome: 'Campo', modo: 'agrupar', codigos: ['A2', 'C1'] }]));
    expect(r.categorias.map((c) => [c.id, c.supercategoria])).toEqual([
      ['cat:A1', 'super:Apoio e ataque'],
      ['cat:A2', 'grupo:g1'],
      ['cat:B1', 'super:Eleição'],
      ['cat:B2', 'super:Eleição'],
      ['cat:C1', 'grupo:g1'],
    ]);
    expect(r.supercategorias).toEqual([
      { id: 'super:Apoio e ataque', nome: 'Apoio e ataque' },
      { id: 'grupo:g1', nome: 'Campo' },
      { id: 'super:Eleição', nome: 'Eleição' },
    ]);
  });

  test('fundir: as categorias viram uma, com o nome do grupo, na supercategoria do código de menor ordem (cruzando supercategorias)', () => {
    // C1 (Religião, ordem 5) e B2 (Eleição, ordem 4): a fusão fica em Eleição, e Religião some
    const r = categoriasDoRecorte(LIVRO, esquema([{ id: 'fv', nome: 'Fé e voto', modo: 'fundir', codigos: ['C1', 'B2'] }]));
    expect(r.categorias).toEqual([
      { id: 'cat:A1', nome: 'Apoio', supercategoria: 'super:Apoio e ataque', codigos: ['A1'] },
      { id: 'cat:A2', nome: 'Ataque', supercategoria: 'super:Apoio e ataque', codigos: ['A2'] },
      { id: 'cat:B1', nome: 'Eleição', supercategoria: 'super:Eleição', codigos: ['B1'] },
      { id: 'grupo:fv', nome: 'Fé e voto', supercategoria: 'super:Eleição', codigos: ['B2', 'C1'] },
    ]);
    expect(r.supercategorias.map((s) => s.id)).toEqual(['super:Apoio e ataque', 'super:Eleição']);
  });

  test('modo por grupo: um agrupa e outro funde no mesmo esquema', () => {
    const r = categoriasDoRecorte(
      LIVRO,
      esquema([
        { id: 'ag', nome: 'Agrupado', modo: 'agrupar', codigos: ['A1', 'B1'] },
        { id: 'fu', nome: 'Fundido', modo: 'fundir', codigos: ['A2', 'B2'] },
      ]),
    );
    expect(r.categorias.map((c) => `${c.id}>${c.supercategoria}`)).toEqual([
      'cat:A1>grupo:ag',
      'grupo:fu>super:Apoio e ataque',
      'cat:B1>grupo:ag',
      'cat:C1>super:Religião',
    ]);
    expect(r.supercategorias.map((s) => s.id)).toEqual(['grupo:ag', 'super:Apoio e ataque', 'super:Religião']);
  });

  test('esquema velho nunca é recusado: código desativado ou inexistente sai, grupo vazio some, nome igual a supercategoria ganha " (grupo)"', () => {
    const r = categoriasDoRecorte(
      LIVRO,
      esquema([
        { id: 'velho', nome: 'Só velhos', modo: 'agrupar', codigos: ['X9', 'NAO-EXISTE'] },
        { id: 'rel', nome: 'religiao', modo: 'agrupar', codigos: ['C1', 'X9'] },
        { id: 'fx', nome: 'Fundo', modo: 'fundir', codigos: ['X9', 'B2'] },
      ]),
    );
    expect(r.supercategorias).toContainEqual({ id: 'grupo:rel', nome: 'religiao (grupo)' });
    expect(r.supercategorias.some((s) => s.id === 'grupo:velho')).toBe(false);
    expect(r.categorias.find((c) => c.id === 'grupo:fx')).toEqual({ id: 'grupo:fx', nome: 'Fundo', supercategoria: 'super:Eleição', codigos: ['B2'] });
    expect(r.categorias.flatMap((c) => c.codigos)).not.toContain('X9');
  });

  test('livro sem códigos ativos: nada', () => {
    expect(categoriasDoRecorte([cod('SEM', 'Sem tema', 'Sem tema', 1), cod('Z', 'Z', 'Z', 2, false)], null)).toEqual({ categorias: [], supercategorias: [] });
  });
});

test('videosDoRecorte e recorte padrão (os dois vídeos, com R17, sem esquema)', () => {
  expect(RECORTE_PADRAO).toEqual({ video: 'ambos', comR17: true, esquema: null, simulacao: false });
  expect(videosDoRecorte(RECORTE_PADRAO)).toEqual(['L', 'E']);
  expect(videosDoRecorte({ ...RECORTE_PADRAO, video: 'E' })).toEqual(['E']);
});
