import { describe, expect, it } from 'vitest';
import type { CodigoInfo, LinhaTabela, RegraLivro } from '../../../../src/compartilhado/tipos';
import {
  agruparPorSupercategoria,
  alvosDoCodigo,
  filtrarCodigos,
  filtrarRegras,
  limparMarcas,
  MAXIMO_NOME,
  nomeDoCodigoValido,
  rotuloComentarios,
  rotuloRegra,
} from '../../../../src/renderer/livro/modelo';

const cod = (id: string, supercategoria: string, ordem: number, extra: Partial<CodigoInfo> = {}): CodigoInfo => ({
  id,
  nome: `Nome de ${id}`,
  supercategoria,
  ordem,
  definicao: '',
  inclui: '',
  naoInclui: '',
  ativo: true,
  criadoPor: 'origem',
  comentarios: 0,
  ...extra,
});

describe('limparMarcas', () => {
  it('tira o negrito e o itálico e mantém o conteúdo', () => {
    expect(limparMarcas('Vale **sempre** que o *autor* escrever')).toBe('Vale sempre que o autor escrever');
    expect(limparMarcas('**Atenção:** leia')).toBe('Atenção: leia');
  });
  it('marcas soltas ou desbalanceadas também saem; o resto do texto fica como está', () => {
    expect(limparMarcas('a ** b * c')).toBe('a b c');
    expect(limparMarcas('<b>x</b> & "y"')).toBe('<b>x</b> & "y"');
  });
  it('sem marca, o texto não muda', () => {
    expect(limparMarcas('Um código só entra quando o comentário diz.')).toBe('Um código só entra quando o comentário diz.');
  });
});

describe('rotuloRegra', () => {
  it('título vazio: só o id, sem separador', () => {
    expect(rotuloRegra({ id: 'R1', titulo: '', texto: 'x' })).toBe('R1');
    expect(rotuloRegra({ id: 'R2', titulo: '   ', texto: 'x' })).toBe('R2');
  });
  it('título só de marcas conta como vazio', () => {
    expect(rotuloRegra({ id: 'R3', titulo: '****', texto: 'x' })).toBe('R3');
  });
  it('com título: "R1 — título", sem marcas', () => {
    expect(rotuloRegra({ id: 'R1', titulo: 'Literal **primeiro**', texto: 'x' })).toBe('R1 — Literal primeiro');
  });
});

describe('agruparPorSupercategoria', () => {
  it('só códigos ativos, supercategorias na ordem do livro e códigos por ordem', () => {
    const grupos = agruparPorSupercategoria([
      cod('B2', 'Dados', 3),
      cod('A1', 'Posição', 1),
      cod('A2', 'Posição', 2),
      cod('X', 'Posição', 2, { ativo: false }),
      cod('B1', 'Dados', 4),
      cod('Z', 'Vazia', 9, { ativo: false }),
    ]);
    expect(grupos.map((g) => [g.supercategoria, g.codigos.map((c) => c.id)])).toEqual([
      ['Posição', ['A1', 'A2']],
      ['Dados', ['B2', 'B1']],
    ]);
  });
  it('desempata pela ordem e depois pelo id', () => {
    const grupos = agruparPorSupercategoria([cod('B', 'S', 1), cod('A', 'S', 1)]);
    expect(grupos[0]!.codigos.map((c) => c.id)).toEqual(['A', 'B']);
  });
});

describe('filtrarCodigos', () => {
  const grupos = agruparPorSupercategoria([
    cod('APOIO', 'Posição', 1, { nome: 'Apoio à obra', definicao: 'defende a ponte' }),
    cod('CRITICA', 'Posição', 2, { nome: 'Crítica', inclui: 'goteiras' }),
    cod('DADOS', 'Dados', 3, { nome: 'Dados', naoInclui: 'Ação' }),
  ]);
  it('termo vazio: tudo', () => {
    expect(filtrarCodigos(grupos, '  ')).toEqual(grupos);
  });
  it('sem diferenciar acento nem caixa, no nome, no id, nas definições e na supercategoria', () => {
    expect(filtrarCodigos(grupos, 'CRITICA').map((g) => g.codigos.map((c) => c.id))).toEqual([['CRITICA']]);
    expect(filtrarCodigos(grupos, 'critica').map((g) => g.codigos.map((c) => c.id))).toEqual([['CRITICA']]);
    expect(filtrarCodigos(grupos, 'ponte').map((g) => g.codigos.map((c) => c.id))).toEqual([['APOIO']]);
    expect(filtrarCodigos(grupos, 'acao').map((g) => g.codigos.map((c) => c.id))).toEqual([['DADOS']]);
    expect(filtrarCodigos(grupos, 'posicao').map((g) => g.codigos.map((c) => c.id))).toEqual([['APOIO', 'CRITICA']]);
  });
  it('grupo sem código que passa some', () => {
    expect(filtrarCodigos(grupos, 'zzz')).toEqual([]);
  });
});

describe('filtrarRegras', () => {
  const regras: RegraLivro[] = [
    { id: 'R1', titulo: '', texto: 'Literal **primeiro**' },
    { id: 'R2', titulo: 'Contexto', texto: 'pai' },
  ];
  it('busca no id, no título e no texto sem marcas', () => {
    expect(filtrarRegras(regras, 'r2')).toEqual([regras[1]]);
    expect(filtrarRegras(regras, 'contexto')).toEqual([regras[1]]);
    expect(filtrarRegras(regras, 'primeiro')).toEqual([regras[0]]);
    expect(filtrarRegras(regras, '**')).toEqual([]);
    expect(filtrarRegras(regras, '')).toEqual(regras);
  });
});

describe('rotuloComentarios', () => {
  it('singular e plural, com milhar em português', () => {
    expect(rotuloComentarios(0)).toBe('0 comentários');
    expect(rotuloComentarios(1)).toBe('1 comentário');
    expect(rotuloComentarios(1234)).toBe('1.234 comentários');
  });
});

describe('alvosDoCodigo', () => {
  const linha = (video: 'L' | 'E', id: string, codigos: string[]) =>
    ({ video, id, codigos: codigos.map((c, i) => ({ aplicacaoId: i, codigo: c, camada: i === 1 ? 'r17' : 'literal' })) }) as unknown as LinhaTabela;
  it('os comentários com o código em qualquer camada, na ordem das linhas', () => {
    const linhas = [linha('L', 'C1', ['A']), linha('L', 'C2', ['B']), linha('E', 'C1', ['B', 'A']), linha('E', 'C3', [])];
    expect(alvosDoCodigo(linhas, 'A')).toEqual([
      { video: 'L', id: 'C1' },
      { video: 'E', id: 'C1' },
    ]);
    expect(alvosDoCodigo(linhas, 'Q')).toEqual([]);
  });
});

describe('nomeDoCodigoValido', () => {
  it('1 a 80 grafemas depois de aparar', () => {
    expect(nomeDoCodigoValido('')).toEqual({ valido: false, tamanho: 0 });
    expect(nomeDoCodigoValido('   ')).toEqual({ valido: false, tamanho: 0 });
    expect(nomeDoCodigoValido(' a ')).toEqual({ valido: true, tamanho: 1 });
    expect(nomeDoCodigoValido('é'.repeat(MAXIMO_NOME)).valido).toBe(true);
    expect(nomeDoCodigoValido('é'.repeat(MAXIMO_NOME + 1))).toEqual({ valido: false, tamanho: MAXIMO_NOME + 1 });
  });
  it('conta grafemas, não unidades: emoji com tom de pele vale um', () => {
    expect(nomeDoCodigoValido('👍🏽'.repeat(MAXIMO_NOME))).toEqual({ valido: true, tamanho: MAXIMO_NOME });
    expect(nomeDoCodigoValido('é'.repeat(3)).tamanho).toBe(3);
  });
});
