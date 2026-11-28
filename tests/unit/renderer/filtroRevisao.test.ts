import { describe, expect, it } from 'vitest';
import { andamento, ehRevisado, linhasDaRevisao } from '../../../src/renderer/revisao/filtroRevisao';
import { linha } from './linhas-teste';

const TODOS = { grupo: 'todos', busca: '', soPendentes: false } as const;

describe('ehRevisado', () => {
  it('conta confiável, não confiável e analisado; o resto não', () => {
    expect(['confiavel', 'nao_confiavel', 'analisado'].every((e) => ehRevisado(e as never))).toBe(true);
    expect(['nao_revisado', 'analisar'].some((e) => ehRevisado(e as never))).toBe(false);
  });
});

describe('andamento', () => {
  it('comentário em dois grupos conta uma vez; linha sem grupo não entra', () => {
    const linhas = [
      linha({ id: 'C1', grupos: ['r10-h4', 'duvidas'], estado: 'confiavel' }),
      linha({ id: 'C2', grupos: ['duvidas'], estado: 'nao_revisado' }),
      linha({ id: 'C3', grupos: ['r10-h4'], estado: 'analisar' }),
      linha({ id: 'C4', grupos: [], estado: 'confiavel' }),
    ];
    expect(andamento(linhas)).toEqual({ total: 3, revisados: 1 });
  });

  it('sem linhas, zero de zero', () => {
    expect(andamento([])).toEqual({ total: 0, revisados: 0 });
  });
});

describe('linhasDaRevisao', () => {
  const linhas = [
    linha({ id: 'C1', grupos: ['duvidas'], estado: 'nao_revisado', texto: 'O Lácron e o Larápio' }),
    linha({ id: 'C2', grupos: ['duvidas', 'r13-h3'], estado: 'confiavel' }),
    linha({ id: 'C3', grupos: ['r13-h3'], estado: 'nao_confiavel' }),
    linha({ id: 'C4', grupos: ['r10-h4'], estado: 'analisado' }),
    linha({ id: 'C5', grupos: ['r10-h4'], estado: 'analisar' }),
    linha({ id: 'C6', grupos: [], estado: 'nao_revisado', texto: 'Lacron sem grupo' }),
  ];
  const ids = (ls: { id: string }[]) => ls.map((l) => l.id);

  it('linha sem grupo nunca aparece', () => {
    expect(ids(linhasDaRevisao(linhas, TODOS))).toEqual(['C1', 'C2', 'C3', 'C4', 'C5']);
    expect(ids(linhasDaRevisao(linhas, { ...TODOS, busca: 'Lacron' }))).toEqual(['C1']);
  });

  it('o grupo escolhido filtra; comentário em dois grupos aparece nos dois', () => {
    expect(ids(linhasDaRevisao(linhas, { ...TODOS, grupo: 'duvidas' }))).toEqual(['C1', 'C2']);
    expect(ids(linhasDaRevisao(linhas, { ...TODOS, grupo: 'r13-h3' }))).toEqual(['C2', 'C3']);
    expect(ids(linhasDaRevisao(linhas, { ...TODOS, grupo: 'nao-existe' }))).toEqual([]);
  });

  it('soPendentes tira confiável, não confiável e analisado', () => {
    expect(ids(linhasDaRevisao(linhas, { ...TODOS, soPendentes: true }))).toEqual(['C1', 'C5']);
  });

  it('a busca acha "Lacron" em "Lácron", sem diferenciar maiúsculas, e olha também o ID', () => {
    expect(ids(linhasDaRevisao(linhas, { ...TODOS, busca: 'lacron' }))).toEqual(['C1']);
    expect(ids(linhasDaRevisao(linhas, { ...TODOS, busca: 'LÁCRON' }))).toEqual(['C1']);
    expect(ids(linhasDaRevisao(linhas, { ...TODOS, busca: 'c4' }))).toEqual(['C4']);
    expect(ids(linhasDaRevisao(linhas, { ...TODOS, busca: '  ' }))).toHaveLength(5);
  });

  it('combina grupo, busca e pendentes', () => {
    expect(ids(linhasDaRevisao(linhas, { grupo: 'duvidas', busca: 'larapio', soPendentes: true }))).toEqual(['C1']);
    expect(ids(linhasDaRevisao(linhas, { grupo: 'duvidas', busca: 'larapio', soPendentes: false }))).toEqual(['C1']);
    expect(ids(linhasDaRevisao(linhas, { grupo: 'r13-h3', busca: '', soPendentes: true }))).toEqual([]);
  });
});
