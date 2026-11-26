import { describe, expect, it } from 'vitest';
import { ordenar } from '../../../src/renderer/tabela/ordenar';
import { CODIGOS, linha } from './linhas-teste';

const ids = (ls: { id: string }[]) => ls.map((l) => l.id);

describe('ordenar', () => {
  it('ordenar por curtidas desc e depois por id asc é estável', () => {
    const ls = [
      linha({ id: 'C0003', curtidas: 5 }),
      linha({ id: 'C0001', curtidas: 9 }),
      linha({ id: 'C0002', curtidas: 5 }),
      linha({ id: 'C0004', curtidas: 100 }),
    ];
    const r = ordenar(ls, [{ coluna: 'curtidas', sentido: 'desc' }, { coluna: 'id', sentido: 'asc' }], CODIGOS);
    expect(ids(r)).toEqual(['C0004', 'C0001', 'C0002', 'C0003']);
    // não altera a entrada
    expect(ids(ls)).toEqual(['C0003', 'C0001', 'C0002', 'C0004']);
  });

  it('empates mantêm a ordem de entrada (estável)', () => {
    const ls = [linha({ id: 'x1', estado: 'analisar' }), linha({ id: 'x2', estado: 'analisar' }), linha({ id: 'x3', estado: 'analisar' })];
    expect(ids(ordenar(ls, [{ coluna: 'estado', sentido: 'asc' }], CODIGOS))).toEqual(['x1', 'x2', 'x3']);
    expect(ids(ordenar(ls, [{ coluna: 'estado', sentido: 'desc' }], CODIGOS))).toEqual(['x1', 'x2', 'x3']);
  });

  it('curtidas são números: 9 vem antes de 100', () => {
    const ls = [linha({ id: 'a', curtidas: 100 }), linha({ id: 'b', curtidas: 9 }), linha({ id: 'c', curtidas: 20 })];
    expect(ids(ordenar(ls, [{ coluna: 'curtidas', sentido: 'asc' }], CODIGOS))).toEqual(['b', 'c', 'a']);
  });

  it('ordenar ids C0005 e C0005.R01 e C0010 em ordem natural', () => {
    const ls = [linha({ id: 'C0010' }), linha({ id: 'C0005.R01' }), linha({ id: 'C0005' }), linha({ id: 'C0002' })];
    expect(ids(ordenar(ls, [{ coluna: 'id', sentido: 'asc' }], CODIGOS))).toEqual(['C0002', 'C0005', 'C0005.R01', 'C0010']);
    expect(ids(ordenar(ls, [{ coluna: 'id', sentido: 'desc' }], CODIGOS))).toEqual(['C0010', 'C0005.R01', 'C0005', 'C0002']);
  });

  it('texto ignora acento e caixa', () => {
    const ls = [linha({ id: 'a', autor: 'Zélia' }), linha({ id: 'b', autor: 'álvaro' }), linha({ id: 'c', autor: 'Bia' })];
    expect(ids(ordenar(ls, [{ coluna: 'autor', sentido: 'asc' }], CODIGOS))).toEqual(['b', 'c', 'a']);
  });

  it('valores vazios ficam no fim nos dois sentidos', () => {
    const ls = [linha({ id: 'a', comentarioRapido: '' }), linha({ id: 'b', comentarioRapido: 'beta' }), linha({ id: 'c', comentarioRapido: 'alfa' })];
    expect(ids(ordenar(ls, [{ coluna: 'comentarioRapido', sentido: 'asc' }], CODIGOS))).toEqual(['c', 'b', 'a']);
    expect(ids(ordenar(ls, [{ coluna: 'comentarioRapido', sentido: 'desc' }], CODIGOS))).toEqual(['b', 'c', 'a']);
  });

  it('sem critérios devolve as linhas como estão', () => {
    const ls = [linha({ id: 'b' }), linha({ id: 'a' })];
    expect(ids(ordenar(ls, [], CODIGOS))).toEqual(['b', 'a']);
  });
});
