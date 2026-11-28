import { describe, expect, it } from 'vitest';
import type { Alvo, AplicacaoFicha, Ficha, LinhaTabela } from '../../../src/compartilhado/tipos';
import { codigosMarcados, comCodigosMarcados, descricaoDoRascunho, operacoesDoRascunho, rascunhoInicial, type Rascunho } from '../../../src/renderer/revisao/rascunhoRevisao';

const alvo: Alvo = { video: 'L', id: 'C0001' };

const aplicacao = (aplicacaoId: number, codigo: string, camada: 'literal' | 'r17' = 'literal'): AplicacaoFicha => ({
  aplicacaoId,
  codigo,
  citacao: '',
  fonte: 'comentario',
  regra: '',
  trechoVideo: '',
  camada,
  faixas: [],
  citacaoLocalizada: false,
});

function fichaDe(aplicacoes: AplicacaoFicha[], parte: Partial<LinhaTabela> = {}): Ficha {
  return {
    linha: { video: 'L', id: 'C0001', posicao: 'A', estado: 'nao_revisado', ...parte } as LinhaTabela,
    pai: null,
    aplicacoes,
    atores: [],
    detalhe: { origemDeclarada: '', regraPosicao: '', trechoVideoPosicao: '', notaCodificador: '', tempoEscrito: '' },
    momentos: [],
    anotacoes: [],
  };
}

const inicial = fichaDe([aplicacao(10, 'A1'), aplicacao(11, 'B2'), aplicacao(12, 'SEM'), aplicacao(13, 'T9', 'r17')]);

describe('rascunhoInicial', () => {
  it('começa igual à ficha, sem comentário', () => {
    expect(rascunhoInicial(inicial)).toEqual({ remover: [], adicionar: [], posicao: 'A', estado: 'nao_revisado', comentario: '' });
  });
});

describe('operacoesDoRascunho', () => {
  const base = (): Rascunho => rascunhoInicial(inicial);

  it('rascunho igual ao inicial: nenhuma operação', () => {
    expect(operacoesDoRascunho(alvo, inicial, base())).toEqual([]);
  });

  it('posição, estado e comentário mudados: três operações, nesta ordem', () => {
    const r: Rascunho = { ...base(), posicao: 'C', estado: 'confiavel', comentario: 'conferido na fala do vídeo' };
    expect(operacoesDoRascunho(alvo, inicial, r)).toEqual([
      { tipo: 'posicao.mudar', alvo, valor: 'C' },
      { tipo: 'estado.mudar', alvo, valor: 'confiavel' },
      { tipo: 'anotacao.criar', alvo, texto: 'conferido na fala do vídeo' },
    ]);
  });

  it('remover duas aplicações: dois codigo.remover', () => {
    const r: Rascunho = { ...base(), remover: [10, 11] };
    expect(operacoesDoRascunho(alvo, inicial, r)).toEqual([
      { tipo: 'codigo.remover', alvo, aplicacaoId: 10 },
      { tipo: 'codigo.remover', alvo, aplicacaoId: 11 },
    ]);
  });

  it('comentário só com espaços (ou quebras de linha) não vira anotação', () => {
    expect(operacoesDoRascunho(alvo, inicial, { ...base(), comentario: '  \n\t ' })).toEqual([]);
  });

  it('o texto da anotação vai sem as bordas em branco, e o miolo fica como foi escrito', () => {
    const [op] = operacoesDoRascunho(alvo, inicial, { ...base(), comentario: '  linha 1\nlinha 2 \n' });
    expect(op).toEqual({ tipo: 'anotacao.criar', alvo, texto: 'linha 1\nlinha 2' });
  });

  it('código adicionado: codigo.adicionar com citação vazia e fonte especialista', () => {
    expect(operacoesDoRascunho(alvo, inicial, { ...base(), adicionar: ['C3'] })).toEqual([
      { tipo: 'codigo.adicionar', alvo, codigo: 'C3', citacao: '', fonte: 'especialista', camada: 'literal' },
    ]);
  });

  it('só o que mudou: posição e estado iguais aos de partida não geram operação', () => {
    const f = fichaDe([], { posicao: 'I', estado: 'analisar' });
    expect(operacoesDoRascunho(alvo, f, { ...rascunhoInicial(f), comentario: 'x' })).toEqual([{ tipo: 'anotacao.criar', alvo, texto: 'x' }]);
  });

  it('ignora o que não se edita: SEM, tema R17, aplicação que não é do comentário, código já presente e repetido', () => {
    const r: Rascunho = { ...base(), remover: [12, 13, 999, 10, 10], adicionar: ['A1', 'SEM', 'C3', 'C3'] };
    expect(operacoesDoRascunho(alvo, inicial, r)).toEqual([
      { tipo: 'codigo.remover', alvo, aplicacaoId: 10 },
      { tipo: 'codigo.adicionar', alvo, codigo: 'C3', citacao: '', fonte: 'especialista', camada: 'literal' },
    ]);
  });

  it('o alvo das operações é uma cópia só com vídeo e id', () => {
    const [op] = operacoesDoRascunho({ ...alvo, extra: 1 } as Alvo, inicial, { ...base(), posicao: 'I' });
    expect((op as { alvo: object }).alvo).toEqual(alvo);
  });
});

describe('descricaoDoRascunho', () => {
  it('Revisão rápida de <vídeo> <id>', () => {
    expect(descricaoDoRascunho(alvo, [])).toBe('Revisão rápida de L C0001');
    expect(descricaoDoRascunho({ video: 'E', id: 'C0025.R02' }, [{ tipo: 'posicao.mudar', alvo, valor: 'C' }])).toBe('Revisão rápida de E C0025.R02');
  });
});

describe('códigos do rascunho', () => {
  const duplo = fichaDe([aplicacao(10, 'A1'), aplicacao(11, 'B2'), aplicacao(14, 'B2'), aplicacao(12, 'SEM'), aplicacao(13, 'T9', 'r17')]);

  it('mostra os códigos editáveis, sem repetir, sem SEM nem tema, e depois os acrescentados', () => {
    expect(codigosMarcados(duplo, rascunhoInicial(duplo))).toEqual(['A1', 'B2']);
    expect(codigosMarcados(duplo, { ...rascunhoInicial(duplo), adicionar: ['C3'] })).toEqual(['A1', 'B2', 'C3']);
  });

  it('tirar um código tira todas as aplicações dele', () => {
    const r = comCodigosMarcados(duplo, rascunhoInicial(duplo), new Set(['A1']));
    expect(r.remover.sort()).toEqual([11, 14]);
    expect(r.adicionar).toEqual([]);
    expect(codigosMarcados(duplo, r)).toEqual(['A1']);
  });

  it('acrescentar um código e tirá-lo de novo volta ao inicial; pôr de volta um código tirado também', () => {
    const base = rascunhoInicial(duplo);
    const com = comCodigosMarcados(duplo, base, new Set(['A1', 'B2', 'C3']));
    expect(com.adicionar).toEqual(['C3']);
    expect(comCodigosMarcados(duplo, com, new Set(['A1', 'B2']))).toEqual(base);
    const sem = comCodigosMarcados(duplo, base, new Set(['A1']));
    expect(comCodigosMarcados(duplo, sem, new Set(['A1', 'B2']))).toEqual(base);
  });

  it('não mexe em posição, estado e comentário, e o SEM marcado não vira código', () => {
    const r = comCodigosMarcados(duplo, { ...rascunhoInicial(duplo), posicao: 'C', comentario: 'x' }, new Set(['A1', 'B2', 'SEM']));
    expect(r).toMatchObject({ posicao: 'C', comentario: 'x', remover: [], adicionar: [] });
  });
});
