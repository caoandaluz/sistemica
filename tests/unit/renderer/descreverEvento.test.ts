import { describe, expect, it } from 'vitest';
import type { EventoResumo } from '../../../src/compartilhado/tipos';
import { cortarPorGrafemas, descreverEvento, ROTULO_TIPO_EVENTO } from '../../../src/renderer/historico/descreverEvento';

// os 23 tipos da seção 3.2 do contrato
const TIPOS_EVENTO = [
  'projeto.criar', 'projeto.migrar', 'esquema.propor', 'codigo.adicionar', 'codigo.remover', 'posicao.mudar', 'ironia.mudar', 'estado.mudar',
  'origem.mudar', 'comentario_rapido.mudar', 'atores.mudar', 'anotacao.criar', 'anotacao.editar', 'anotacao.remover', 'codigo.criar',
  'categoria.renomear', 'esquema.ativar', 'ator.classificar', 'verificar.responder', 'qdpx.guid', 'importacao.aplicar', 'ponto.criar',
  'ponto.restaurar',
];

// A frase de cada tipo de evento da seção 3.2 do contrato; o que vem dos dados é texto, nunca marcação.

const LIVRO = new Map([
  ['APOIO-OBRA', { nome: 'Apoio à obra' }],
  ['CRITICA-OBRA', { nome: 'Crítica à obra' }],
]);

function ev(tipo: string, alvo: string, antes: unknown, depois: unknown): EventoResumo {
  return {
    n: 7, lote: 3, autor: 'Ana', criadoEm: '2026-11-30T12:00:00.000Z', tipo, alvo,
    antes: antes === undefined ? '' : JSON.stringify(antes), depois: depois === undefined ? '' : JSON.stringify(depois), descricaoLote: 'x',
  };
}
const frase = (e: EventoResumo) => descreverEvento(e, LIVRO);

describe('descreverEvento', () => {
  it('projeto.criar, projeto.migrar e esquema.propor', () => {
    expect(frase(ev('projeto.criar', 'p1', {}, { formato: 2, numeros: {} }))).toBe('Projeto criado');
    expect(frase(ev('projeto.migrar', 'p1', { de: 1 }, { para: 2 }))).toBe('Banco atualizado da versão 1 para a 2');
    expect(frase(ev('esquema.propor', 'p1', {}, { nome: 'Esquema A' }))).toBe('Esquema proposto: Esquema A');
  });

  it('codigo.adicionar e codigo.remover usam o nome do livro, e o id quando o livro não o tem; citação cortada em 80', () => {
    const v = { aplicacaoId: 5, codigo: 'APOIO-OBRA', citacao: 'a obra é necessária', fonte: 'especialista', regra: '', trecho_video: '', camada: 'literal' };
    expect(frase(ev('codigo.adicionar', 'L:C0001', null, v))).toBe('Código “Apoio à obra” adicionado, citação “a obra é necessária”');
    expect(frase(ev('codigo.remover', 'L:C0001', v, null))).toBe('Código “Apoio à obra” removido, citação “a obra é necessária”');
    expect(frase(ev('codigo.adicionar', 'L:C0001', null, { ...v, codigo: 'NOVO-X', citacao: '' }))).toBe('Código “NOVO-X” adicionado');
    const longa = 'a'.repeat(120);
    expect(frase(ev('codigo.adicionar', 'L:C0001', null, { ...v, citacao: longa }))).toBe(`Código “Apoio à obra” adicionado, citação “${'a'.repeat(80)}…”`);
  });

  it('posição, ironia, estado, origem e comentário rápido', () => {
    expect(frase(ev('posicao.mudar', 'L:C0001', 'A', 'C'))).toBe('Posição de alinhado para contrário');
    expect(frase(ev('ironia.mudar', 'L:C0001', '', 'a favor'))).toBe('Ironia de nenhuma para a favor');
    expect(frase(ev('estado.mudar', 'L:C0001', 'nao_revisado', 'confiavel'))).toBe('Estado de Não revisado para Confiável');
    expect(frase(ev('origem.mudar', 'L:C0001', '', 'Brasil'))).toBe('Origem declarada de vazia para “Brasil”');
    expect(frase(ev('comentario_rapido.mudar', 'L:C0001', 'oi', ''))).toBe('Comentário rápido de “oi” para vazio');
  });

  it('atores.mudar lista os nomes', () => {
    expect(frase(ev('atores.mudar', 'L:C0001', [{ ator: 'Ana', regra: 'r' }], [{ ator: 'Ana', regra: 'r' }, { ator: 'Beto', regra: '' }]))).toBe(
      'Atores de Ana para Ana; Beto',
    );
    expect(frase(ev('atores.mudar', 'L:C0001', [], [{ ator: 'Ana', regra: '' }]))).toBe('Atores de nenhum para Ana');
  });

  it('anotações: o texto cortado em 80 grafemas, sem partir emoji', () => {
    expect(frase(ev('anotacao.criar', 'L:C0001', null, { anotacaoId: 1, autor: 'Ana', criada_em: 'x', texto: 'Ver depois' }))).toBe('Anotação criada: “Ver depois”');
    expect(frase(ev('anotacao.editar', 'L:C0001', { anotacaoId: 1, texto: 'a' }, { anotacaoId: 1, texto: 'Ver depois, com calma' }))).toBe(
      'Anotação editada: “Ver depois, com calma”',
    );
    expect(frase(ev('anotacao.remover', 'L:C0001', { anotacaoId: 1, texto: 'Sai' }, null))).toBe('Anotação removida: “Sai”');
    const familia = '👨‍👩‍👧';
    expect(frase(ev('anotacao.criar', 'L:C0001', null, { anotacaoId: 1, texto: familia.repeat(100) }))).toBe(`Anotação criada: “${familia.repeat(80)}…”`);
  });

  it('codigo.criar, categoria.renomear', () => {
    expect(frase(ev('codigo.criar', 'codigo:NOVO', null, { id: 'NOVO', nome: 'Novo tema', supercategoria: 'Posição', ordem: 35, definicao: '' }))).toBe(
      'Código criado: Novo tema (NOVO)',
    );
    expect(frase(ev('categoria.renomear', 'codigo:APOIO-OBRA', 'Apoio à obra', 'Apoio total'))).toBe('Código renomeado de “Apoio à obra” para “Apoio total”');
  });

  it('esquema.ativar, ator.classificar, verificar.responder', () => {
    expect(frase(ev('esquema.ativar', 'projeto:esquema_ativo', null, { id: 1, nome: 'Meu esquema' }))).toBe('Esquema ativado: Meu esquema');
    expect(frase(ev('esquema.ativar', 'projeto:esquema_ativo', { id: 1, nome: 'Meu esquema' }, null))).toBe('Esquema desativado');
    expect(frase(ev('ator.classificar', 'ator:Lula', null, { pais: 'Brasil', tipo: 'pessoa', fonte: 'pesquisador' }))).toBe('Ator Lula classificado: Brasil, Pessoa');
    expect(frase(ev('ator.classificar', 'ator:Lula', { pais: 'Brasil', tipo: 'pessoa', fonte: 'pesquisador' }, null))).toBe('Classificação do ator Lula apagada');
    expect(frase(ev('verificar.responder', 'grupo:g1', null, 'sim'))).toBe('Grupo g1: resposta de nenhuma para sim');
    expect(frase(ev('verificar.responder', 'grupo:g1', 'sim', 'nao'))).toBe('Grupo g1: resposta de sim para não');
  });

  it('qdpx.guid, importacao.aplicar, ponto.criar e ponto.restaurar', () => {
    expect(frase(ev('qdpx.guid', 'qdpx:codigo:APOIO-OBRA', null, 'abc'))).toBe('Vínculo com o ATLAS.ti gravado (codigo)');
    expect(frase(ev('qdpx.guid', 'qdpx:selecao:x', 'abc', null))).toBe('Vínculo com o ATLAS.ti apagado (selecao)');
    expect(
      frase(ev('importacao.aplicar', 'arquivo:abc', {}, { formato: 'xlsx', arquivo: 'mestre.xlsx', linhaDeBase: { idProjeto: 'p', ultimoEvento: 4, hashUltimoEvento: 'h' }, resumo: { itens: 3, operacoes: 5 } })),
    ).toBe('Importação do arquivo mestre.xlsx (xlsx): 3 itens, 5 operações');
    expect(frase(ev('ponto.criar', 'ponto:2', null, { nome: 'Antes da revisão', evento: 9, automatico: false }))).toBe('Ponto de salvamento criado: Antes da revisão');
    expect(frase(ev('ponto.restaurar', 'ponto:2', { eventoAtual: 20 }, { eventoDoPonto: 9 }))).toBe('Ponto de salvamento restaurado (volta ao evento 9)');
  });

  it('o evento inverso de um desfazer (antes e depois trocados) diz o que de fato aconteceu', () => {
    const v = { aplicacaoId: 5, codigo: 'APOIO-OBRA', citacao: 'a obra é necessária', fonte: 'especialista', regra: '', trecho_video: '', camada: 'literal' };
    expect(frase(ev('codigo.adicionar', 'L:C0001', v, null))).toBe('Código “Apoio à obra” removido, citação “a obra é necessária”');
    expect(frase(ev('codigo.remover', 'L:C0001', null, v))).toBe('Código “Apoio à obra” adicionado, citação “a obra é necessária”');
    expect(frase(ev('anotacao.criar', 'L:C0001', { anotacaoId: 1, texto: 'Ver depois' }, null))).toBe('Anotação removida: “Ver depois”');
    expect(frase(ev('anotacao.remover', 'L:C0001', null, { anotacaoId: 1, texto: 'Sai' }))).toBe('Anotação criada: “Sai”');
    expect(frase(ev('codigo.criar', 'codigo:NOVO', { id: 'NOVO', nome: 'Novo tema', supercategoria: 'Posição', ordem: 35, definicao: '' }, null))).toBe(
      'Código tirado do livro: Novo tema (NOVO)',
    );
  });

  it('tipo desconhecido vira "Mudança (<tipo>)" e JSON estragado nunca derruba', () => {
    expect(frase(ev('tipo.novo', 'x', 1, 2))).toBe('Mudança (tipo.novo)');
    const estragado: EventoResumo = { ...ev('codigo.adicionar', 'L:C0001', null, null), antes: '{', depois: '[[' };
    expect(frase(estragado)).toBe('Código adicionado');
    expect(frase({ ...ev('estado.mudar', 'L:C0001', null, null), antes: '', depois: 'null' })).toBe('Estado de — para —');
  });

  it('todo tipo do contrato tem rótulo e frase própria (não cai em "Mudança")', () => {
    expect(TIPOS_EVENTO).toHaveLength(23);
    for (const t of TIPOS_EVENTO) {
      expect(ROTULO_TIPO_EVENTO[t], t).toBeTruthy();
      expect(frase(ev(t, 'x', {}, {})), t).not.toMatch(/^Mudança \(/);
    }
  });
});

describe('cortarPorGrafemas', () => {
  it('não corta o que cabe, junta quebras de linha e termina com reticências ao cortar', () => {
    expect(cortarPorGrafemas('curto', 80)).toBe('curto');
    expect(cortarPorGrafemas('a\nb\r\nc', 80)).toBe('a b c');
    expect(cortarPorGrafemas('x'.repeat(81), 80)).toBe(`${'x'.repeat(80)}…`);
    expect(cortarPorGrafemas('x'.repeat(80), 80)).toBe('x'.repeat(80));
  });
});
