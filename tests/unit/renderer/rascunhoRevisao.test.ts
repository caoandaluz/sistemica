import { describe, expect, it } from 'vitest';
import type { Alvo, AplicacaoFicha, Ficha, LinhaTabela } from '../../../src/compartilhado/tipos';
import { codigosMarcados, comCodigosMarcados, comEstado, comPosicao, descricaoDoRascunho, operacoesDoRascunho, rascunhoInicial, rebasear, type Rascunho } from '../../../src/renderer/revisao/rascunhoRevisao';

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
    expect(rascunhoInicial(inicial)).toEqual({ remover: [], adicionar: [], posicao: 'A', estado: 'nao_revisado', comentario: '', tocados: { posicao: false, estado: false, codigos: false } });
  });
});

describe('operacoesDoRascunho', () => {
  const base = (): Rascunho => rascunhoInicial(inicial);

  it('rascunho igual ao inicial: nenhuma operação', () => {
    expect(operacoesDoRascunho(alvo, inicial, base())).toEqual([]);
  });

  it('posição, estado e comentário mudados: três operações, nesta ordem', () => {
    const r: Rascunho = { ...comEstado(comPosicao(base(), 'C'), 'confiavel'), comentario: 'conferido na fala do vídeo' };
    expect(operacoesDoRascunho(alvo, inicial, r)).toEqual([
      { tipo: 'posicao.mudar', alvo, valor: 'C' },
      { tipo: 'estado.mudar', alvo, valor: 'confiavel' },
      { tipo: 'anotacao.criar', alvo, texto: 'conferido na fala do vídeo' },
    ]);
  });

  it('remover duas aplicações: dois codigo.remover', () => {
    const r: Rascunho = { ...base(), remover: [10, 11], tocados: { ...base().tocados, codigos: true } };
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
    expect(operacoesDoRascunho(alvo, inicial, { ...base(), adicionar: ['C3'], tocados: { ...base().tocados, codigos: true } })).toEqual([
      { tipo: 'codigo.adicionar', alvo, codigo: 'C3', citacao: '', fonte: 'especialista', camada: 'literal' },
    ]);
  });

  it('só o que mudou: posição e estado iguais aos de partida não geram operação', () => {
    const f = fichaDe([], { posicao: 'I', estado: 'analisar' });
    expect(operacoesDoRascunho(alvo, f, comEstado(comPosicao({ ...rascunhoInicial(f), comentario: 'x' }, 'I'), 'analisar'))).toEqual([{ tipo: 'anotacao.criar', alvo, texto: 'x' }]);
  });

  it('ignora o que não se edita: SEM, tema R17, aplicação que não é do comentário, código já presente e repetido', () => {
    const r: Rascunho = { ...base(), remover: [12, 13, 999, 10, 10], adicionar: ['A1', 'SEM', 'C3', 'C3'], tocados: { ...base().tocados, codigos: true } };
    expect(operacoesDoRascunho(alvo, inicial, r)).toEqual([
      { tipo: 'codigo.remover', alvo, aplicacaoId: 10 },
      { tipo: 'codigo.adicionar', alvo, codigo: 'C3', citacao: '', fonte: 'especialista', camada: 'literal' },
    ]);
  });

  it('o alvo das operações é uma cópia só com vídeo e id', () => {
    const [op] = operacoesDoRascunho({ ...alvo, extra: 1 } as Alvo, inicial, comPosicao(base(), 'I'));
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
    expect(comCodigosMarcados(duplo, com, new Set(['A1', 'B2']))).toMatchObject({ remover: [], adicionar: [] });
    expect(operacoesDoRascunho(alvo, duplo, comCodigosMarcados(duplo, com, new Set(['A1', 'B2'])))).toEqual([]);
    const sem = comCodigosMarcados(duplo, base, new Set(['A1']));
    expect(comCodigosMarcados(duplo, sem, new Set(['A1', 'B2']))).toMatchObject({ remover: [], adicionar: [] });
  });

  it('não mexe em posição, estado e comentário, e o SEM marcado não vira código', () => {
    const r = comCodigosMarcados(duplo, { ...comPosicao(rascunhoInicial(duplo), 'C'), comentario: 'x' }, new Set(['A1', 'B2', 'SEM']));
    expect(r).toMatchObject({ posicao: 'C', comentario: 'x', remover: [], adicionar: [] });
  });
});

describe('rascunho velho diante de uma ficha que mudou (Ctrl+Z, outra tela)', () => {
  const velha = fichaDe([aplicacao(10, 'A1'), aplicacao(11, 'B2')], { estado: 'analisar', posicao: 'A' });
  const nova = fichaDe([aplicacao(10, 'A1'), aplicacao(11, 'B2')], { estado: 'nao_revisado', posicao: 'I' });

  it('rascunho que ninguém tocou, com a ficha mudada: nenhuma operação, e o rebase leva os valores novos', () => {
    const r = rebasear(velha, nova, rascunhoInicial(velha));
    expect(r).toMatchObject({ estado: 'nao_revisado', posicao: 'I', remover: [], adicionar: [] });
    expect(operacoesDoRascunho(alvo, nova, r)).toEqual([]);
    // mesmo sem o rebase, campo não tocado nunca gera operação
    expect(operacoesDoRascunho(alvo, nova, rascunhoInicial(velha))).toEqual([]);
  });

  it('estado tocado continua valendo diante da ficha mudada; o que não foi tocado acompanha a ficha', () => {
    const r = rebasear(velha, nova, comEstado(rascunhoInicial(velha), 'confiavel'));
    expect(r).toMatchObject({ estado: 'confiavel', posicao: 'I' });
    expect(operacoesDoRascunho(alvo, nova, r)).toEqual([{ tipo: 'estado.mudar', alvo, valor: 'confiavel' }]);
  });

  it('tocar um campo e pôr de volta o valor da ficha nova não gera operação', () => {
    expect(operacoesDoRascunho(alvo, nova, comEstado(rascunhoInicial(nova), 'nao_revisado'))).toEqual([]);
  });

  it('o comentário é sempre o do usuário', () => {
    expect(rebasear(velha, nova, { ...rascunhoInicial(velha), comentario: 'escrito' }).comentario).toBe('escrito');
  });

  it('códigos tocados: o conjunto escolhido vale, refeito sobre as aplicações da ficha nova; não tocados acompanham a ficha', () => {
    const v = fichaDe([aplicacao(10, 'A1'), aplicacao(11, 'B2')]);
    const n = fichaDe([aplicacao(20, 'A1'), aplicacao(21, 'B2'), aplicacao(22, 'C3')]);
    const tocado = comCodigosMarcados(v, rascunhoInicial(v), new Set(['A1', 'D4']));
    const r = rebasear(v, n, tocado);
    expect(codigosMarcados(n, r)).toEqual(['A1', 'D4']);
    expect(operacoesDoRascunho(alvo, n, r)).toEqual([
      { tipo: 'codigo.remover', alvo, aplicacaoId: 21 },
      { tipo: 'codigo.remover', alvo, aplicacaoId: 22 },
      { tipo: 'codigo.adicionar', alvo, codigo: 'D4', citacao: '', fonte: 'especialista', camada: 'literal' },
    ]);
    const livre = rebasear(v, n, rascunhoInicial(v));
    expect(codigosMarcados(n, livre)).toEqual(['A1', 'B2', 'C3']);
    expect(operacoesDoRascunho(alvo, n, livre)).toEqual([]);
  });

  it('sem poder editar códigos (sem modo administrador), as operações de código ficam de fora', () => {
    const r: Rascunho = { ...comCodigosMarcados(velha, rascunhoInicial(velha), new Set(['A1'])), comentario: 'x' };
    const todas = operacoesDoRascunho(alvo, velha, comEstado(r, 'confiavel'));
    expect(todas.map((o) => o.tipo)).toEqual(['codigo.remover', 'estado.mudar', 'anotacao.criar']);
    const sem = operacoesDoRascunho(alvo, velha, comEstado(r, 'confiavel'), { codigos: false });
    expect(sem.map((o) => o.tipo)).toEqual(['estado.mudar', 'anotacao.criar']);
  });
});
