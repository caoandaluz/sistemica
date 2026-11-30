import { describe, expect, test } from 'vitest';
import { indexar } from '../../../../src/renderer/analise/indice';
import { contagemPorComentario, cruzar, linhasComNCategorias, linhasDaCelula } from '../../../../src/renderer/analise/cruzamentos';
import { linhasDaInterseccao, matriz, paresMaisFrequentes } from '../../../../src/renderer/analise/coocorrencia';
import { esquema, LIVRO, linhasBase, recorte } from './apoio';

const ix = (p = {}) => indexar(linhasBase(), LIVRO, recorte(p));
const valores = (t: { linhas: { id: string; valores: number[] }[] }) => Object.fromEntries(t.linhas.map((l) => [l.id, l.valores]));

describe('cruzar', () => {
  test('categoria × vídeo: colunas dos vídeos do recorte e os dois', () => {
    const t = cruzar(ix(), 'categoria', 'video');
    expect(t.colunas).toEqual(['Laje', 'Eduardo', 'Os dois']);
    expect(t.titulo).toBe('Categoria × vídeo');
    expect(t.linhas[0]).toEqual({ id: 'cat:A1', rotulo: 'Apoio', valores: [2, 1, 3] });
    expect(cruzar(ix({ video: 'E' }), 'categoria', 'video').colunas).toEqual(['Eduardo']);
    expect(valores(cruzar(ix({ video: 'E' }), 'categoria', 'video'))['cat:A1']).toEqual([1]);
  });

  test('categoria × posição e × ironia: entre os comentários da categoria, com o total', () => {
    const p = cruzar(ix(), 'categoria', 'posicao');
    expect(p.colunas).toEqual(['Alinhado', 'Contrário', 'Indeterminado', 'Total']);
    expect(valores(p)['cat:A1']).toEqual([3, 0, 0, 3]);
    expect(valores(p)['cat:B1']).toEqual([1, 1, 0, 2]);
    const i = cruzar(ix(), 'categoria', 'ironia');
    expect(i.colunas).toEqual(['A favor', 'Contra', 'Sem ironia', 'Total']);
    expect(valores(i)['cat:A2']).toEqual([1, 1, 0, 2]);
  });

  test('categoria × camada: literal, R17 e total (união); sem R17 a coluna R17 zera', () => {
    const c = cruzar(ix(), 'categoria', 'camada');
    expect(c.colunas).toEqual(['Literal', 'R17', 'Total']);
    expect(valores(c)['cat:A1']).toEqual([3, 1, 3]);
    expect(valores(c)['cat:B1']).toEqual([1, 1, 2]);
    expect(valores(cruzar(ix({ comR17: false }), 'categoria', 'camada'))['cat:B1']).toEqual([1, 0, 1]);
  });

  test('supercategoria × vídeo pela união; com esquema, os grupos', () => {
    expect(valores(cruzar(ix(), 'supercategoria', 'video'))['super:Apoio e ataque']).toEqual([2, 2, 4]);
    const g = cruzar(ix({ esquema: esquema([{ id: 'g', nome: 'Campo', modo: 'agrupar', codigos: ['A2', 'B1'] }]) }), 'supercategoria', 'posicao');
    expect(g.linhas.find((l) => l.id === 'grupo:g')).toEqual({ id: 'grupo:g', rotulo: 'Campo', valores: [2, 1, 0, 3] });
  });

  test('contagemPorComentario: nº de categorias do recorte por comentário', () => {
    const t = contagemPorComentario(ix());
    expect(t.colunas).toEqual(['Laje', 'Eduardo', 'Os dois']);
    expect(t.linhas).toEqual([
      { id: '0', rotulo: '0', valores: [2, 1, 3] },
      { id: '1', rotulo: '1', valores: [2, 2, 4] },
      { id: '2', rotulo: '2', valores: [1, 0, 1] },
      { id: '3', rotulo: '3', valores: [0, 1, 1] },
    ]);
    // fundir A1 e A2: L1 passa a ter 1 categoria; as linhas vão de 0 ao máximo, sem buraco
    const f = contagemPorComentario(ix({ esquema: esquema([{ id: 'f', nome: 'F', modo: 'fundir', codigos: ['A1', 'A2'] }]) }));
    expect(f.linhas.map((l) => l.id)).toEqual(['0', '1', '2', '3']);
    expect(valores(f)['2']).toEqual([0, 0, 0]);
    expect(valores(f)['1']).toEqual([3, 2, 5]);
  });
});

describe('coocorrência', () => {
  test('matriz simétrica; diagonal = comentários da categoria', () => {
    const m = matriz(ix());
    expect(m.ids).toEqual(['cat:A1', 'cat:A2', 'cat:B1', 'cat:B2', 'cat:C1']);
    expect(m.nomes).toEqual(['Apoio', 'Ataque', 'Eleição', 'Voto', 'Fé']);
    expect(m.valores).toEqual([
      [3, 1, 0, 0, 0],
      [1, 2, 1, 0, 1],
      [0, 1, 2, 0, 1],
      [0, 0, 0, 1, 0],
      [0, 1, 1, 0, 1],
    ]);
    for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) expect(m.valores[a]![b]).toBe(m.valores[b]![a]);
  });

  test('pares mais frequentes: juntos, depois % do menor; limite', () => {
    expect(paresMaisFrequentes(ix(), 10)).toEqual([
      { a: 'cat:A2', b: 'cat:C1', nomeA: 'Ataque', nomeB: 'Fé', juntos: 1, percentualDoMenor: 100 },
      { a: 'cat:B1', b: 'cat:C1', nomeA: 'Eleição', nomeB: 'Fé', juntos: 1, percentualDoMenor: 100 },
      { a: 'cat:A1', b: 'cat:A2', nomeA: 'Apoio', nomeB: 'Ataque', juntos: 1, percentualDoMenor: 50 },
      { a: 'cat:A2', b: 'cat:B1', nomeA: 'Ataque', nomeB: 'Eleição', juntos: 1, percentualDoMenor: 50 },
    ]);
    expect(paresMaisFrequentes(ix(), 2)).toHaveLength(2);
    expect(paresMaisFrequentes(ix({ video: 'L' }), 10).map((p) => `${p.a}+${p.b}`)).toEqual(['cat:A1+cat:A2']);
  });

  test('interseção: os comentários com as duas categorias', () => {
    expect(linhasDaInterseccao(ix(), 'cat:A2', 'cat:B1').map((l) => l.id)).toEqual(['E1']);
    expect(linhasDaInterseccao(ix(), 'cat:A1', 'cat:C1')).toEqual([]);
  });
});

describe('linhasDaCelula e linhasComNCategorias (a lista aberta de uma célula)', () => {
  const ids = (ls: { id: string }[]) => ls.map((l) => l.id);
  const x = ix();

  test('categoria × vídeo: cada célula abre os comentários do vídeo; "Os dois" abre todos', () => {
    expect(ids(linhasDaCelula(x, 'categoria', 'video', 'cat:A1', 0))).toEqual(['L1', 'L2']);
    expect(ids(linhasDaCelula(x, 'categoria', 'video', 'cat:A1', 1))).toEqual(['E4']);
    expect(ids(linhasDaCelula(x, 'categoria', 'video', 'cat:A1', 2))).toEqual(['L1', 'L2', 'E4']);
    // com um vídeo só no recorte há uma coluna, e ela é a do vídeo
    expect(ids(linhasDaCelula(ix({ video: 'E' }), 'categoria', 'video', 'cat:A1', 0))).toEqual(['E4']);
  });

  test('posição e ironia: a coluna escolhe o valor; "Total" abre todos da linha', () => {
    expect(ids(linhasDaCelula(x, 'categoria', 'posicao', 'cat:B1', 0))).toEqual(['E1']);
    expect(ids(linhasDaCelula(x, 'categoria', 'posicao', 'cat:B1', 1))).toEqual(['L3']);
    expect(ids(linhasDaCelula(x, 'categoria', 'posicao', 'cat:B1', 2))).toEqual([]);
    expect(ids(linhasDaCelula(x, 'categoria', 'posicao', 'cat:B1', 3))).toEqual(['L3', 'E1']);
    expect(ids(linhasDaCelula(x, 'categoria', 'ironia', 'cat:A2', 0))).toEqual(['L1']);
    expect(ids(linhasDaCelula(x, 'categoria', 'ironia', 'cat:A2', 1))).toEqual(['E1']);
  });

  test('camada: literal, R17 e total (o R17 zera sem R17)', () => {
    expect(ids(linhasDaCelula(x, 'categoria', 'camada', 'cat:B1', 0))).toEqual(['E1']);
    expect(ids(linhasDaCelula(x, 'categoria', 'camada', 'cat:B1', 1))).toEqual(['L3']);
    expect(ids(linhasDaCelula(x, 'categoria', 'camada', 'cat:B1', 2))).toEqual(['L3', 'E1']);
    expect(ids(linhasDaCelula(ix({ comR17: false }), 'categoria', 'camada', 'cat:B1', 1))).toEqual([]);
  });

  test('id que não existe no recorte ou coluna fora: lista vazia', () => {
    expect(linhasDaCelula(x, 'categoria', 'video', 'cat:ZZ', 0)).toEqual([]);
    expect(linhasDaCelula(x, 'categoria', 'video', 'cat:A1', 9)).toEqual([]);
    expect(linhasDaCelula(x, 'categoria', 'video', 'cat:A1', -1)).toEqual([]);
  });

  test('paridade: toda célula de toda tabela cruzada abre exatamente o número que mostra', () => {
    const esquemas = [undefined, esquema([{ id: 'g', nome: 'Campo', modo: 'agrupar', codigos: ['A2', 'B1'] }])];
    for (const e of esquemas)
      for (const video of ['ambos', 'L', 'E'] as const)
        for (const comR17 of [true, false])
          for (const eixo of ['categoria', 'supercategoria'] as const)
            for (const colunas of ['video', 'posicao', 'ironia', 'camada'] as const) {
              const i = ix({ video, comR17, esquema: e });
              const t = cruzar(i, eixo, colunas);
              for (const l of t.linhas)
                l.valores.forEach((v, c) => {
                  const lista = linhasDaCelula(i, eixo, colunas, l.id, c);
                  expect([eixo, colunas, video, comR17, l.id, c, lista.length]).toEqual([eixo, colunas, video, comR17, l.id, c, v]);
                });
            }
  });

  test('categorias por comentário: os comentários do recorte com exatamente k categorias, por vídeo', () => {
    expect(ids(linhasComNCategorias(x, 0))).toEqual(['L4', 'L5', 'E3']);
    expect(ids(linhasComNCategorias(x, 1))).toEqual(['L2', 'L3', 'E2', 'E4']);
    expect(ids(linhasComNCategorias(x, 1, 'L'))).toEqual(['L2', 'L3']);
    expect(ids(linhasComNCategorias(x, 3))).toEqual(['E1']);
    expect(linhasComNCategorias(x, 7)).toEqual([]);
    // paridade com a tabela
    const t = contagemPorComentario(x);
    for (const l of t.linhas) {
      expect(linhasComNCategorias(x, Number(l.id), 'L')).toHaveLength(l.valores[0]!);
      expect(linhasComNCategorias(x, Number(l.id), 'E')).toHaveLength(l.valores[1]!);
    }
  });
});
