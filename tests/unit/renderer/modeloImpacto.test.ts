import { describe, expect, test } from 'vitest';
import { indexar } from '../../../src/renderer/analise/indice';
import {
  categoriasQueMudam,
  concentracao,
  impactoDoGrupo,
  ladoComparado,
  numerosDoPainel,
  resumoDoEsquema,
  sugestoes,
} from '../../../src/renderer/agrupar/modeloImpacto';
import { uniaoDeCategorias } from '../../../src/renderer/analise/contagens';
import { esquema, LIVRO, linhasBase, recorte } from './analise/apoio';

// Laje: L1 (A1, A2), L2 (A1 literal e R17), L3 (só B1 R17), L4 (SEM), L5 (nada) — 5 elegíveis.
// Eduardo: E1 (A2, B1, C1), E2 (B2 e X9 desativado), E3 (SEM), E4 (A1 duas vezes) — 4 elegíveis.
// Comentários por categoria (com R17, os dois vídeos): A1 3, A2 2, B1 2, B2 1, C1 1.
const ix = (p = {}) => indexar(linhasBase(), LIVRO, recorte(p));
const grupo = (codigos: string[], modo: 'agrupar' | 'fundir' = 'agrupar') => ({ id: 'g', nome: 'Grupo', modo, codigos });

describe('impacto de um grupo (códigos originais, recorte do usuário)', () => {
  test('total pela união, marcações somadas, quem tem mais de uma, peso de cada categoria e a dominante acima de 60%', () => {
    const i = impactoDoGrupo(ix(), LIVRO, grupo(['A1', 'A2']));
    expect(i.uniao).toMatchObject({ comentarios: 4, marcacoes: 5, comMaisDeUma: 1, L: 2, E: 2, pctL: 40, pctE: 50 });
    expect(i.pesos.map((p) => [p.codigo, p.total, p.pctDoGrupo])).toEqual([
      ['A1', 3, 75],
      ['A2', 2, 50],
    ]);
    expect(i.dominante?.codigo).toBe('A1');
    expect(i.concentracao).toEqual({ tipo: 'equilibrado' });
  });

  test('sem dominante: grupo de uma categoria só, ou nenhuma acima de 60%', () => {
    expect(impactoDoGrupo(ix(), LIVRO, grupo(['C1'])).dominante).toBeNull();
    // A1 + B2 + B1: união L1, L2, L3, E1, E2, E4 = 6; A1 com 3 = 50%
    const i = impactoDoGrupo(ix(), LIVRO, grupo(['A1', 'B1', 'B2']));
    expect(i.uniao.comentarios).toBe(6);
    expect(i.pesos[0]).toMatchObject({ codigo: 'A1', pctDoGrupo: 50 });
    expect(i.dominante).toBeNull();
  });

  test('exatamente 60% não é "acima de 60%"', () => {
    // um índice em que a maior responde por 3 de 5: A1 (L1, L2, E4) + B2 (E2) + C1 (E1) = 5 comentários
    const i = impactoDoGrupo(ix(), LIVRO, grupo(['A1', 'B2', 'C1']));
    expect(i.uniao.comentarios).toBe(5);
    expect(i.pesos[0]).toMatchObject({ codigo: 'A1', pctDoGrupo: 60 });
    expect(i.dominante).toBeNull();
  });

  test('concentração por vídeo: o dobro da porcentagem do outro; um vídeo só no recorte; sem dados', () => {
    // B2 + C1: E1, E2 = 2/4 no Eduardo, 0 no Laje
    expect(impactoDoGrupo(ix(), LIVRO, grupo(['B2', 'C1'])).concentracao).toEqual({ tipo: 'concentrado', video: 'E' });
    // A1 + A2 + B1 sem R17 no Laje: L1, L2 = 40%; Eduardo: E1, E4 = 50% → parecidas
    expect(impactoDoGrupo(ix({ comR17: false }), LIVRO, grupo(['A1', 'A2', 'B1'])).concentracao).toEqual({ tipo: 'equilibrado' });
    expect(impactoDoGrupo(ix({ video: 'L' }), LIVRO, grupo(['A1'])).concentracao).toEqual({ tipo: 'um-video' });
    const x = ix();
    expect(concentracao(x, uniaoDeCategorias(x, []))).toEqual({ tipo: 'sem-dados' });
    // Laje concentrado: forçando a união
    expect(concentracao(x, { comentarios: 3, marcacoes: 3, comMaisDeUma: 0, L: 3, E: 0, pctL: 60, pctE: 0 })).toEqual({ tipo: 'concentrado', video: 'L' });
  });

  test('o recorte muda os números (sem R17: B1 perde L3)', () => {
    const i = impactoDoGrupo(ix({ comR17: false }), LIVRO, grupo(['B1']));
    expect(i.uniao.comentarios).toBe(1);
    expect(i.uniao.pctL).toBe(0);
    expect(i.uniao.pctE).toBe(25);
  });
});

describe('antes e depois, no painel', () => {
  test('supercategorias, categorias e temas nas duas audiências com e sem esquema', () => {
    expect(numerosDoPainel(ix())).toEqual({ supercategorias: 3, categorias: 5, temasNasDuas: { n: 3, de: 5 }, comTema: 6 });
    const agrupar = esquema([{ id: 'g', nome: 'Campo', modo: 'agrupar', codigos: ['A1', 'A2'] }]);
    expect(numerosDoPainel(ix({ esquema: agrupar, simulacao: true }))).toMatchObject({ supercategorias: 3, categorias: 5 });
    const fundir = esquema([{ id: 'g', nome: 'Campo', modo: 'fundir', codigos: ['A1', 'A2'] }]);
    expect(numerosDoPainel(ix({ esquema: fundir, simulacao: true }))).toEqual({ supercategorias: 3, categorias: 4, temasNasDuas: { n: 2, de: 4 }, comTema: 6 });
  });

  test('resumo do esquema: grupos por modo e categorias fora de grupo (códigos desativados não contam)', () => {
    const e = esquema([
      { id: 'g', nome: 'Campo', modo: 'agrupar', codigos: ['A1', 'A2'] },
      { id: 'h', nome: 'Fé e velho', modo: 'fundir', codigos: ['C1', 'X9'] },
      { id: 'v', nome: 'Só velho', modo: 'fundir', codigos: ['X9'] },
    ]);
    expect(resumoDoEsquema(e, LIVRO)).toEqual({ agrupar: 1, fundir: 1, emGrupo: 3, foraDeGrupo: 2 });
    expect(resumoDoEsquema(null, LIVRO)).toEqual({ agrupar: 0, fundir: 0, emGrupo: 0, foraDeGrupo: 5 });
  });
});

describe('sugestões', () => {
  test('pares mais frequentes, com o % do menor; empate pelo % e pela ordem do livro', () => {
    const s = sugestoes(ix(), null, 10);
    expect(s.map((x) => [x.a, x.b, x.juntos, x.pctDoMenor, x.nomeMenor])).toEqual([
      ['A2', 'C1', 1, 100, 'Fé'],
      ['B1', 'C1', 1, 100, 'Fé'],
      ['A1', 'A2', 1, 50, 'Ataque'],
      ['A2', 'B1', 1, 50, 'Ataque'],
    ]);
  });

  test('um par já inteiro num grupo do rascunho não é sugerido; o limite vale', () => {
    const r = esquema([{ id: 'g', nome: 'Campo', modo: 'agrupar', codigos: ['A2', 'C1'] }]);
    expect(sugestoes(ix(), r, 10).map((x) => `${x.a}+${x.b}`)).toEqual(['B1+C1', 'A1+A2', 'A2+B1']);
    expect(sugestoes(ix(), null, 2)).toHaveLength(2);
  });

  test('sem nenhum par junto no recorte: lista vazia', () => {
    const semPares = linhasBase().filter((l) => l.id !== 'L1' && l.id !== 'E1');
    expect(sugestoes(indexar(semPares, LIVRO, recorte()), null)).toEqual([]);
  });
});

describe('comparar dois esquemas', () => {
  test('categorias em lugares diferentes, na ordem do livro', () => {
    const a = esquema([{ id: 'g', nome: 'Campo', modo: 'agrupar', codigos: ['A1', 'A2'] }]);
    const b = esquema([{ id: 'g', nome: 'Campo', modo: 'agrupar', codigos: ['A1'] }, { id: 'h', nome: 'Outro', modo: 'fundir', codigos: ['A2', 'C1'] }]);
    expect(categoriasQueMudam(a, b, LIVRO)).toEqual([
      { codigo: 'A2', nome: 'Ataque', a: 'Campo (Agrupar)', b: 'Outro (Fundir)' },
      { codigo: 'C1', nome: 'Fé', a: 'fora de grupo', b: 'Outro (Fundir)' },
    ]);
    expect(categoriasQueMudam(a, a, LIVRO)).toEqual([]);
    expect(categoriasQueMudam(null, a, LIVRO).map((m) => m.codigo)).toEqual(['A1', 'A2']);
  });

  test('cada lado: números do Painel com o esquema e os grupos com os comentários pela união', () => {
    const e = esquema([{ id: 'g', nome: 'Campo', modo: 'fundir', codigos: ['A1', 'A2'] }]);
    const original = ix();
    const lado = ladoComparado(ix({ esquema: e }), original, e, LIVRO);
    expect(lado.numeros.categorias).toBe(4);
    expect(lado.resumo).toEqual({ agrupar: 0, fundir: 1, emGrupo: 2, foraDeGrupo: 3 });
    expect(lado.grupos).toEqual([{ nome: 'Campo', modo: 'fundir', categorias: 2, comentarios: 4 }]);
    expect(ladoComparado(original, original, null, LIVRO).grupos).toEqual([]);
  });
});
