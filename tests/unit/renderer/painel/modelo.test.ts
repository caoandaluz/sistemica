import { describe, expect, test } from 'vitest';
import type { GrupoResumo } from '../../../../src/compartilhado/tipos';
import { indexar } from '../../../../src/renderer/analise/indice';
import {
  atoresDoPainel,
  barrasPosicao,
  cartoesDoPainel,
  comoAlvos,
  estadoDosGrupos,
  itensVerificar,
  linhasCategorias,
  linhasDaPosicao,
  linhasEstado,
  linhasSupercategorias,
  listaDaSelecao,
  perguntasAbertas,
  tabelaAtores,
  tabelaDuplas,
  tabelaEstado,
  tabelaPosicao,
  textosDosCartoes,
} from '../../../../src/renderer/painel/modelo';
import { linha } from '../linhas-teste';
import { esquema, LIVRO, linhasBase, recorte } from '../analise/apoio';

const ix = (p = {}) => indexar(linhasBase(), LIVRO, recorte(p));

function grupo(id: string, membros: number, conferido = false): GrupoResumo {
  return { id, titulo: `Grupo ${id}`, explicacao: '', membros, temResposta: false, conferido, respostaAtual: null, operacoesNao: 0 };
}
const GRUPOS = [grupo('duvidas', 472), grupo('r10-h4', 24), grupo('r17', 216)];

describe('cartões', () => {
  test('números do recorte, dúvidas dos grupos e perguntas abertas', () => {
    const c = cartoesDoPainel(ix(), GRUPOS);
    expect(c).toEqual({
      comentarios: 9,
      porVideo: { L: 5, E: 4 },
      comTema: { n: 6, pct: (6 / 9) * 100 },
      temasNasDuas: { n: 3, de: 5 },
      comMomento: { n: 2, pct: (2 / 9) * 100 },
      revisao: { pct: (2 / 3) * 100, revisados: 2, de: 3, duvidas: 472, perguntasAbertas: 9, grupos: 'pronto' },
    });
  });

  test('perguntas abertas: nove menos as conferidas; nunca negativo', () => {
    expect(perguntasAbertas([])).toBe(9);
    expect(perguntasAbertas([grupo('pergunta-1', 3, true), grupo('pergunta-2', 3, false)])).toBe(8);
    expect(perguntasAbertas(Array.from({ length: 12 }, (_, i) => grupo(`pergunta-${i}`, 1, true)))).toBe(0);
  });

  test('temas nas duas audiências usa os dois vídeos mesmo com o recorte de um e segue o R17', () => {
    expect(cartoesDoPainel(ix({ video: 'L' }), GRUPOS).temasNasDuas).toEqual({ n: 3, de: 5 });
    expect(cartoesDoPainel(ix({ video: 'E' }), GRUPOS).temasNasDuas).toEqual({ n: 3, de: 5 });
    expect(cartoesDoPainel(ix({ comR17: false }), GRUPOS).temasNasDuas).toEqual({ n: 2, de: 5 });
  });

  test('textos: legenda do tema sem "apoio"; "i" das duas audiências explica a regra e o R17', () => {
    const t = textosDosCartoes(cartoesDoPainel(ix(), GRUPOS));
    expect(t.map((x) => x.id)).toEqual(['comentarios', 'tema', 'duas', 'momento', 'revisao']);
    const por = Object.fromEntries(t.map((x) => [x.id, x]));
    expect(por.comentarios).toMatchObject({ valor: '9', legenda: 'Laje 5 · Eduardo 4' });
    expect(por.tema).toMatchObject({ valor: '67%', legenda: 'os demais não têm categoria do livro' });
    expect(por.tema!.legenda).not.toMatch(/apoio/i);
    expect(por.duas).toMatchObject({ valor: '3 de 5' });
    expect(por.duas!.info).toMatch(/2%/);
    expect(por.duas!.info).toMatch(/R17/);
    expect(por.duas!.info).toMatch(/dois vídeos/);
    expect(por.duas!.info).toMatch(/categorias do recorte/);
    expect(por.revisao).toMatchObject({ valor: '67%', legenda: '472 dúvidas e 9 perguntas abertas' });
    for (const x of t) expect(x.info.length).toBeGreaterThan(20);
  });

  test('grupos ainda não lidos ou com falha: a legenda não mostra "0 dúvidas", nem número nenhum de grupos', () => {
    expect(estadoDosGrupos(false, false)).toBe('carregando');
    expect(estadoDosGrupos(false, true)).toBe('falhou');
    expect(estadoDosGrupos(true, true)).toBe('pronto');
    const legenda = (e: 'carregando' | 'falhou' | 'pronto') => textosDosCartoes(cartoesDoPainel(ix(), [], e)).find((x) => x.id === 'revisao')!.legenda;
    expect(legenda('carregando')).toBe('dúvidas e perguntas abertas: carregando…');
    expect(legenda('falhou')).toBe('dúvidas e perguntas abertas indisponíveis');
    expect(legenda('carregando')).not.toMatch(/[0-9]/);
    expect(legenda('falhou')).not.toMatch(/[0-9]/);
    // a porcentagem não depende dos grupos lidos
    expect(textosDosCartoes(cartoesDoPainel(ix(), [], 'carregando')).find((x) => x.id === 'revisao')!.valor).toBe('67%');
  });

  test('singular e recorte vazio: "1 dúvida", "sem dados", nunca NaN', () => {
    const vazio = indexar([], LIVRO, recorte());
    const t = textosDosCartoes(cartoesDoPainel(vazio, [grupo('duvidas', 1), ...Array.from({ length: 8 }, (_, i) => grupo(`pergunta-${i}`, 1, true))]));
    const por = Object.fromEntries(t.map((x) => [x.id, x]));
    expect(por.revisao!.legenda).toBe('1 dúvida e 1 pergunta aberta');
    expect(por.revisao!.valor).toBe('sem dados');
    expect(por.tema!.valor).toBe('sem dados');
    expect(por.duas!.valor).toBe('0 de 5');
    expect(JSON.stringify(t)).not.toMatch(/NaN|undefined|Infinity/);
  });
});

describe('quadros', () => {
  test('supercategorias: da maior para a menor, em % de cada vídeo (união)', () => {
    const l = linhasSupercategorias(ix());
    expect(l.map((x) => x.nome)).toEqual(['Apoio e ataque', 'Eleição', 'Religião']);
    expect(l[0]).toEqual({ id: 'super:Apoio e ataque', nome: 'Apoio e ataque', L: 2, E: 2, pctL: 40, pctE: 50 });
  });

  test('um vídeo no recorte: o outro tem base 0 e pct null', () => {
    const l = linhasSupercategorias(ix({ video: 'L' }));
    expect(l[0]).toMatchObject({ L: 2, E: 0, pctL: 40, pctE: null });
  });

  test('categorias: as mais comentadas primeiro, empate na ordem do livro, corte no limite', () => {
    const todas = linhasCategorias(ix(), 12);
    expect(todas.map((x) => x.id)).toEqual(['cat:A1', 'cat:A2', 'cat:B1', 'cat:B2', 'cat:C1']);
    expect(linhasCategorias(ix(), 2).map((x) => x.id)).toEqual(['cat:A1', 'cat:A2']);
    expect(linhasCategorias(ix(), 0)).toEqual([]);
    expect(linhasCategorias(ix(), -3)).toEqual([]);
  });

  test('com esquema: os ids levam o prefixo do esquema', () => {
    const x = ix({ esquema: esquema([{ id: 'g', nome: 'Campo', modo: 'agrupar', codigos: ['A2', 'B1'] }]) });
    expect(linhasSupercategorias(x).map((s) => s.id)).toContain('grupo:g');
    expect(linhasCategorias(x).map((s) => s.id)).toContain('cat:A2');
  });

  test('posição: uma barra por vídeo do recorte, com a base dos elegíveis', () => {
    expect(barrasPosicao(ix())).toEqual([
      { id: 'L', nome: 'Laje', A: 2, C: 1, I: 2, base: 5, video: 'L' },
      { id: 'E', nome: 'Eduardo', A: 2, C: 1, I: 1, base: 4, video: 'E' },
    ]);
    expect(barrasPosicao(ix({ video: 'E' })).map((b) => b.id)).toEqual(['E']);
  });

  test('estado: cinco estados com rótulo, na ordem', () => {
    const e = linhasEstado(ix());
    expect(e.map((x) => x.rotulo)).toEqual(['Não revisado', 'Analisar', 'Não confiável', 'Confiável', 'Analisado']);
    expect(e.reduce((s, x) => s + x.n, 0)).toBe(9);
  });

  test('atores e Verificar', () => {
    const linhas = [
      linha({ video: 'L', id: 'L1', atores: ['Ator A', 'Ator B'] }),
      linha({ video: 'E', id: 'E1', atores: ['Ator A', 'Ator A'] }),
      linha({ video: 'E', id: 'E2', atores: ['Ator C'] }),
    ];
    const x = indexar(linhas, LIVRO, recorte());
    expect(atoresDoPainel(x, 2)).toEqual([
      { ator: 'Ator A', n: 2 },
      { ator: 'Ator B', n: 1 },
    ]);
    expect(atoresDoPainel(x)).toHaveLength(3);
    expect(itensVerificar(GRUPOS)).toEqual([
      { id: 'duvidas', titulo: 'Grupo duvidas', membros: 472 },
      { id: 'r10-h4', titulo: 'Grupo r10-h4', membros: 24 },
      { id: 'r17', titulo: 'Grupo r17', membros: 216 },
    ]);
  });
});

describe('lista aberta de um clique', () => {
  test('categoria de um vídeo: só os comentários dele, no recorte', () => {
    const l = listaDaSelecao(ix(), { tipo: 'categoria', id: 'cat:A1', video: 'L' })!;
    expect(l.titulo).toBe('Apoio: Laje');
    expect(l.linhas.map((x) => x.id)).toEqual(['L1', 'L2']);
    expect(listaDaSelecao(ix(), { tipo: 'categoria', id: 'cat:A1', video: 'E' })!.linhas.map((x) => x.id)).toEqual(['E4']);
  });

  test('supercategoria de um vídeo conta cada comentário uma vez', () => {
    const l = listaDaSelecao(ix(), { tipo: 'supercategoria', id: 'super:Apoio e ataque', video: 'L' })!;
    expect(l.titulo).toBe('Apoio e ataque: Laje');
    expect(l.linhas.map((x) => x.id)).toEqual(['L1', 'L2']);
  });

  test('posição de um vídeo', () => {
    expect(linhasDaPosicao(ix(), 'E', 'A').map((x) => x.id)).toEqual(['E1', 'E4']);
    const l = listaDaSelecao(ix(), { tipo: 'posicao', video: 'L', posicao: 'I' })!;
    expect(l.titulo).toBe('Laje: indeterminado');
    expect(l.linhas.map((x) => x.id)).toEqual(['L4', 'L5']);
  });

  test('o vídeo fora do recorte dá lista vazia; categoria que sumiu do recorte dá null', () => {
    expect(listaDaSelecao(ix({ video: 'L' }), { tipo: 'categoria', id: 'cat:A1', video: 'E' })!.linhas).toEqual([]);
    expect(listaDaSelecao(ix({ video: 'L' }), { tipo: 'posicao', video: 'E', posicao: 'A' })!.linhas).toEqual([]);
    const fundido = ix({ esquema: esquema([{ id: 'f', nome: 'F', modo: 'fundir', codigos: ['A1', 'A2'] }]) });
    expect(listaDaSelecao(fundido, { tipo: 'categoria', id: 'cat:A1', video: 'L' })).toBeNull();
    expect(listaDaSelecao(fundido, { tipo: 'supercategoria', id: 'super:Nada', video: 'L' })).toBeNull();
  });

  test('alvos: vídeo e id, na ordem', () => {
    expect(comoAlvos(listaDaSelecao(ix(), { tipo: 'posicao', video: 'L', posicao: 'A' })!.linhas)).toEqual([
      { video: 'L', id: 'L1' },
      { video: 'L', id: 'L2' },
    ]);
  });
});

describe('tabelas para exportar', () => {
  test('duplas: nome, comentários e % de cada vídeo; base 0 vira "sem dados"', () => {
    const t = tabelaDuplas(linhasSupercategorias(ix({ video: 'L' })), 'Supercategoria');
    expect(t.colunas).toEqual(['Supercategoria', 'Laje (comentários)', 'Laje (%)', 'Eduardo (comentários)', 'Eduardo (%)']);
    expect(t.linhas[0]).toEqual(['Apoio e ataque', 2, 40, 0, 'sem dados']);
    expect(JSON.stringify(t)).not.toMatch(/NaN/);
  });

  test('posição, estado e atores', () => {
    expect(tabelaPosicao(barrasPosicao(ix())).linhas).toEqual([
      ['Laje', 5, 2, 1, 2],
      ['Eduardo', 4, 2, 1, 1],
    ]);
    expect(tabelaEstado(linhasEstado(ix())).linhas[0]).toEqual(['Não revisado', 6, 66.7]);
    expect(tabelaAtores([{ ator: 'X', n: 3 }])).toEqual({ colunas: ['Ator', 'Comentários'], linhas: [['X', 3]] });
  });
});
