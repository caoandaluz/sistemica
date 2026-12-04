import { describe, expect, it } from 'vitest';
import { EntradaLoteZ, MAXIMO_ATORES, OperacaoZ } from '../../../src/compartilhado/operacoes';
import { chaveAlvo } from '../../../src/compartilhado/tipos';

const alvo = { video: 'L', id: 'C0001' } as const;

const validas: Record<string, unknown> = {
  'codigo.adicionar': { tipo: 'codigo.adicionar', alvo, codigo: 'X1', citacao: 'trecho', fonte: 'especialista', camada: 'literal' },
  'codigo.remover': { tipo: 'codigo.remover', alvo, aplicacaoId: 3 },
  'codigo.reativar': { tipo: 'codigo.reativar', alvo, aplicacaoId: 3 },
  'posicao.mudar': { tipo: 'posicao.mudar', alvo, valor: 'A' },
  'ironia.mudar': { tipo: 'ironia.mudar', alvo, valor: 'a favor' },
  'ironia.mudar (vazio)': { tipo: 'ironia.mudar', alvo, valor: '' },
  'estado.mudar': { tipo: 'estado.mudar', alvo, valor: 'confiavel' },
  'origem.mudar': { tipo: 'origem.mudar', alvo, valor: 'texto' },
  'comentario_rapido.mudar': { tipo: 'comentario_rapido.mudar', alvo, valor: 'nota' },
  'atores.mudar': { tipo: 'atores.mudar', alvo, valor: [{ ator: 'A', regra: 'r' }] },
  'anotacao.criar': { tipo: 'anotacao.criar', alvo, texto: 'oi' },
  'anotacao.editar': { tipo: 'anotacao.editar', alvo, anotacaoId: 1, texto: 'novo' },
  'anotacao.remover': { tipo: 'anotacao.remover', alvo, anotacaoId: 1 },
  'codigo.criar': { tipo: 'codigo.criar', id: 'K9', nome: 'Nome', supercategoria: 'Sup' },
  'categoria.renomear': { tipo: 'categoria.renomear', codigo: 'K9', nome: 'Outro' },
};

describe('OperacaoZ', () => {
  for (const [nome, op] of Object.entries(validas)) {
    it(`aceita ${nome}`, () => {
      expect(OperacaoZ.safeParse(op).success).toBe(true);
    });
  }

  it('aceita id de resposta', () => {
    expect(OperacaoZ.safeParse({ ...validas['posicao.mudar'] as object, alvo: { video: 'E', id: 'C0012.R03' } }).success).toBe(true);
  });

  it('recusa tipo desconhecido', () => {
    expect(OperacaoZ.safeParse({ tipo: 'tudo.apagar', alvo }).success).toBe(false);
  });

  it('recusa id fora do padrão', () => {
    for (const id of ['C001', 'c0001', 'C0001.R1', 'C0001.R001', 'X0001', 'C0001 ', '']) {
      expect(OperacaoZ.safeParse({ tipo: 'posicao.mudar', alvo: { video: 'L', id }, valor: 'A' }).success, id).toBe(false);
    }
  });

  it("recusa video 'X'", () => {
    expect(OperacaoZ.safeParse({ tipo: 'posicao.mudar', alvo: { video: 'X', id: 'C0001' }, valor: 'A' }).success).toBe(false);
  });

  it('recusa valores fora das enumerações', () => {
    expect(OperacaoZ.safeParse({ tipo: 'posicao.mudar', alvo, valor: 'Z' }).success).toBe(false);
    expect(OperacaoZ.safeParse({ tipo: 'estado.mudar', alvo, valor: 'feito' }).success).toBe(false);
    expect(OperacaoZ.safeParse({ ...(validas['codigo.adicionar'] as object), fonte: 'comentario' }).success).toBe(false);
  });

  it('limita texto e valor a 10.000 caracteres', () => {
    const ok = 'a'.repeat(10_000);
    const demais = 'a'.repeat(10_001);
    expect(OperacaoZ.safeParse({ tipo: 'anotacao.criar', alvo, texto: ok }).success).toBe(true);
    expect(OperacaoZ.safeParse({ tipo: 'anotacao.criar', alvo, texto: demais }).success).toBe(false);
    expect(OperacaoZ.safeParse({ tipo: 'origem.mudar', alvo, valor: demais }).success).toBe(false);
    expect(OperacaoZ.safeParse({ tipo: 'comentario_rapido.mudar', alvo, valor: demais }).success).toBe(false);
  });

  it('limita a lista de atores de atores.mudar a 200 (o real tem no máximo 29 por comentário; o fictício, 3)', () => {
    const lista = (n: number) => Array.from({ length: n }, (_, i) => ({ ator: `Ator ${i}`, regra: '' }));
    expect(MAXIMO_ATORES).toBe(200);
    expect(OperacaoZ.safeParse({ tipo: 'atores.mudar', alvo, valor: [] }).success).toBe(true);
    expect(OperacaoZ.safeParse({ tipo: 'atores.mudar', alvo, valor: lista(200) }).success).toBe(true);
    expect(OperacaoZ.safeParse({ tipo: 'atores.mudar', alvo, valor: lista(201) }).success).toBe(false);
  });

  it('recusa campo a mais (strict), inclusive no alvo', () => {
    expect(OperacaoZ.safeParse({ ...(validas['posicao.mudar'] as object), extra: 1 }).success).toBe(false);
    expect(OperacaoZ.safeParse({ tipo: 'posicao.mudar', alvo: { ...alvo, extra: 1 }, valor: 'A' }).success).toBe(false);
  });

  it('recusa campo faltando', () => {
    expect(OperacaoZ.safeParse({ tipo: 'codigo.remover', alvo }).success).toBe(false);
  });
});

describe('EntradaLoteZ', () => {
  const op = validas['posicao.mudar'];
  it('aceita lote simples', () => {
    expect(EntradaLoteZ.safeParse({ descricao: 'Mudar posição', operacoes: [op] }).success).toBe(true);
  });
  it('recusa descrição vazia ou longa, lote vazio ou grande', () => {
    expect(EntradaLoteZ.safeParse({ descricao: '', operacoes: [op] }).success).toBe(false);
    expect(EntradaLoteZ.safeParse({ descricao: 'a'.repeat(301), operacoes: [op] }).success).toBe(false);
    expect(EntradaLoteZ.safeParse({ descricao: 'x', operacoes: [] }).success).toBe(false);
    expect(EntradaLoteZ.safeParse({ descricao: 'x', operacoes: Array(5001).fill(op) }).success).toBe(false);
    expect(EntradaLoteZ.safeParse({ descricao: 'x', operacoes: Array(5000).fill(op) }).success).toBe(true);
  });
  it('recusa campo a mais', () => {
    expect(EntradaLoteZ.safeParse({ descricao: 'x', operacoes: [op], extra: 1 }).success).toBe(false);
  });
});

describe('chaveAlvo', () => {
  it('junta vídeo e id', () => {
    expect(chaveAlvo({ video: 'L', id: 'C0001' })).toBe('L:C0001');
    expect(chaveAlvo({ video: 'E', id: 'C0002.R01' })).toBe('E:C0002.R01');
  });
});
