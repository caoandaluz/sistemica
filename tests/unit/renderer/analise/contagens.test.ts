import { describe, expect, test } from 'vitest';
import { indexar } from '../../../../src/renderer/analise/indice';
import {
  linhasDaCategoria,
  numerosChave,
  porCategoria,
  porEstado,
  porSupercategoria,
  posicaoPorVideo,
  uniaoDeCategorias,
} from '../../../../src/renderer/analise/contagens';
import { aplic, linha } from '../linhas-teste';
import { esquema, LIVRO, linhasBase, recorte } from './apoio';

const ix = (p = {}) => indexar(linhasBase(), LIVRO, recorte(p));
const porId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));

describe('porCategoria e porSupercategoria (união, sem SEM, sem código desativado)', () => {
  test('cada categoria conta comentários distintos por vídeo; bases = elegíveis do próprio vídeo', () => {
    const c = porId(porCategoria(ix()));
    expect(c.get('cat:A1')).toEqual({ id: 'cat:A1', nome: 'Apoio', supercategoria: 'super:Apoio e ataque', L: 2, E: 1, total: 3, pctL: 40, pctE: 25, pctTotal: (3 / 9) * 100 });
    expect(c.get('cat:B2')).toMatchObject({ L: 0, E: 1, total: 1 });
    expect([...c.keys()]).toEqual(['cat:A1', 'cat:A2', 'cat:B1', 'cat:B2', 'cat:C1']);
    // soma = pares (comentário, código) distintos sem SEM e sem o desativado
    expect([...c.values()].reduce((s, x) => s + x.total, 0)).toBe(9);
  });

  test('Review Focus 1: dois códigos da mesma supercategoria contam uma vez', () => {
    const s = porId(porSupercategoria(ix()));
    // L1 tem A1 e A2: conta 1 na supercategoria (L1, L2 = 2, não 3)
    expect(s.get('super:Apoio e ataque')).toMatchObject({ nome: 'Apoio e ataque', L: 2, E: 2, total: 4, pctL: 40, pctE: 50, categorias: ['cat:A1', 'cat:A2'] });
    expect(s.get('super:Eleição')).toMatchObject({ L: 1, E: 2, total: 3 });
    expect(s.get('super:Religião')).toMatchObject({ L: 0, E: 1, total: 1 });
  });

  test('Review Focus 1: dois códigos do mesmo grupo (agrupar) contam uma vez; uniaoDeCategorias mostra marcações e quem tem mais de uma', () => {
    const x = ix({ esquema: esquema([{ id: 'g', nome: 'Campo', modo: 'agrupar', codigos: ['A2', 'B1'] }]) });
    // E1 tem A2 e B1: conta 1 no grupo
    expect(porId(porSupercategoria(x)).get('grupo:g')).toMatchObject({ nome: 'Campo', L: 2, E: 1, total: 3, categorias: ['cat:A2', 'cat:B1'] });
    expect(uniaoDeCategorias(x, ['cat:A2', 'cat:B1'])).toEqual({ comentarios: 3, marcacoes: 4, comMaisDeUma: 1, L: 2, E: 1, pctL: 40, pctE: 25 });
    // ids desconhecidos são ignorados; lista vazia não quebra
    expect(uniaoDeCategorias(x, ['cat:NADA'])).toEqual({ comentarios: 0, marcacoes: 0, comMaisDeUma: 0, L: 0, E: 0, pctL: 0, pctE: 0 });
  });

  test('fundir: o comentário com dois códigos fundidos conta uma vez na categoria nova', () => {
    const x = ix({ esquema: esquema([{ id: 'at', nome: 'Apoio total', modo: 'fundir', codigos: ['A1', 'A2'] }]) });
    const c = porId(porCategoria(x));
    expect(c.get('grupo:at')).toMatchObject({ nome: 'Apoio total', supercategoria: 'super:Apoio e ataque', L: 2, E: 2, total: 4 });
    expect(c.has('cat:A1')).toBe(false);
    expect(linhasDaCategoria(x, 'grupo:at').map((l) => l.id)).toEqual(['L1', 'L2', 'E1', 'E4']);
  });

  test('fundir cruzando supercategorias: conta na supercategoria do código de menor ordem', () => {
    const x = ix({ esquema: esquema([{ id: 'fv', nome: 'Fé e voto', modo: 'fundir', codigos: ['C1', 'B2'] }]) });
    expect(porId(porCategoria(x)).get('grupo:fv')).toMatchObject({ supercategoria: 'super:Eleição', L: 0, E: 2 });
    // Eleição: L3 (B1), E1 (B1 e C1: uma vez), E2 (B2)
    expect(porId(porSupercategoria(x)).get('super:Eleição')).toMatchObject({ L: 1, E: 2, total: 3 });
    expect(porId(porSupercategoria(x)).has('super:Religião')).toBe(false);
  });

  test('recorte de um vídeo: o outro fica 0 e a porcentagem dele é null ("sem dados")', () => {
    const c = porId(porCategoria(ix({ video: 'L' })));
    expect(c.get('cat:A1')).toMatchObject({ L: 2, E: 0, total: 2, pctL: 40, pctE: null, pctTotal: 40 });
  });

  test('projeto sem nenhuma linha: tudo 0 e porcentagens null, nunca NaN', () => {
    const x = indexar([], LIVRO, recorte());
    for (const c of porCategoria(x)) expect(c).toMatchObject({ L: 0, E: 0, total: 0, pctL: null, pctE: null, pctTotal: null });
    expect(numerosChave(x)).toEqual({
      comentarios: 0,
      porVideo: { L: 0, E: 0 },
      comTema: { n: 0, pct: null },
      temasNasDuas: { n: 0, de: 5 },
      comMomento: { n: 0, pct: null },
      revisados: { n: 0, de: 0, pct: null },
    });
  });
});

describe('numerosChave', () => {
  test('com R17, os dois vídeos', () => {
    expect(numerosChave(ix())).toEqual({
      comentarios: 9,
      porVideo: { L: 5, E: 4 },
      comTema: { n: 6, pct: (6 / 9) * 100 },
      temasNasDuas: { n: 3, de: 5 },
      comMomento: { n: 2, pct: (2 / 9) * 100 },
      revisados: { n: 2, de: 3, pct: (2 / 3) * 100 },
    });
  });

  test('Review Focus 2: sem R17, o comentário só com R17 fica sem tema e o % cai; religado, volta', () => {
    const com = numerosChave(ix());
    const sem = numerosChave(ix({ comR17: false }));
    expect(sem.comTema).toEqual({ n: 5, pct: (5 / 9) * 100 });
    // B1 sai do Laje (só tinha R17): deixa de estar nas duas audiências
    expect(sem.temasNasDuas).toEqual({ n: 2, de: 5 });
    expect(linhasDaCategoria(ix({ comR17: false }), 'cat:B1').map((l) => l.id)).toEqual(['E1']);
    // L2 tem A1 também literal: continua com tema
    expect(linhasDaCategoria(ix({ comR17: false }), 'cat:A1').map((l) => l.id)).toEqual(['L1', 'L2', 'E4']);
    expect(numerosChave(ix({ comR17: true }))).toEqual(com);
  });

  test('recorte de um vídeo: temas nas duas audiências continua com os dois vídeos', () => {
    const n = numerosChave(ix({ video: 'L' }));
    expect(n).toMatchObject({ comentarios: 5, porVideo: { L: 5, E: 0 }, comTema: { n: 3, pct: 60 }, temasNasDuas: { n: 3, de: 5 }, comMomento: { n: 1, pct: 20 } });
    expect(n.revisados).toEqual({ n: 1, de: 2, pct: 50 });
  });

  test('temas nas duas audiências: >= 2% dos elegíveis em cada vídeo; M = categorias depois do esquema', () => {
    const linhas = [
      ...Array.from({ length: 100 }, (_, i) =>
        linha({ video: 'L', id: `L${i}`, codigos: i < 2 ? [aplic('A1'), aplic('A2')] : i === 2 ? [aplic('B1')] : [] }),
      ),
      ...Array.from({ length: 50 }, (_, i) => linha({ video: 'E', id: `E${i}`, codigos: i === 0 ? [aplic('A1'), aplic('B1'), aplic('A2')] : [] })),
    ];
    // A1 e A2: 2/100 = 2% e 1/50 = 2% (>=); B1: 1/100 = 1%
    expect(numerosChave(indexar(linhas, LIVRO, recorte())).temasNasDuas).toEqual({ n: 2, de: 5 });
    // fundidos: uma categoria só (2 comentários no Laje, 1 no Eduardo) → 1 de 4
    const f = esquema([{ id: 'f', nome: 'F', modo: 'fundir', codigos: ['A1', 'A2'] }]);
    expect(numerosChave(indexar(linhas, LIVRO, recorte({ esquema: f }))).temasNasDuas).toEqual({ n: 1, de: 4 });
  });
});

test('porEstado e posicaoPorVideo', () => {
  expect(porEstado(ix())).toEqual([
    { estado: 'nao_revisado', n: 6, pct: (6 / 9) * 100 },
    { estado: 'analisar', n: 1, pct: (1 / 9) * 100 },
    { estado: 'nao_confiavel', n: 0, pct: 0 },
    { estado: 'confiavel', n: 1, pct: (1 / 9) * 100 },
    { estado: 'analisado', n: 1, pct: (1 / 9) * 100 },
  ]);
  expect(posicaoPorVideo(ix())).toEqual([
    { video: 'L', comentarios: 5, A: 2, C: 1, I: 2, pctA: 40, pctC: 20, pctI: 40 },
    { video: 'E', comentarios: 4, A: 2, C: 1, I: 1, pctA: 50, pctC: 25, pctI: 25 },
  ]);
  expect(posicaoPorVideo(ix({ video: 'E' })).map((p) => p.video)).toEqual(['E']);
});
