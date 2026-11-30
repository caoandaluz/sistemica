import { describe, expect, test } from 'vitest';
import { chaveEsquema, codigosNaOrdemDoLivro, contarGrafemas, esquemaNaOrdemDoLivro, esquemaVigente, EsquemaZ, type CodigoLivro, type Esquema } from '../../../src/compartilhado/esquema';

// Sufixo " (grupo)" de um esquema velho (contrato 2.5; esclarecido na Tarefa 9a): a base é cortada para o nome caber em
// 80 grafemas, e um nome com sufixo que já existe no esquema vira " (grupo 2)", " (grupo 3)"…

const livro: CodigoLivro[] = [
  { id: 'A1', nome: 'Um', supercategoria: 'Religião', ordem: 1, ativo: true },
  { id: 'A2', nome: 'Dois', supercategoria: 'Eleição', ordem: 2, ativo: true },
  { id: 'A3', nome: 'Três', supercategoria: 'Eleição', ordem: 3, ativo: true },
  { id: 'A4', nome: 'Quatro', supercategoria: 'Eleição', ordem: 4, ativo: true },
];
const g = (id: string, nome: string, codigos: string[]) => ({ id, nome, modo: 'agrupar' as const, codigos });
const vigente = (grupos: Esquema['grupos'], l: CodigoLivro[] = livro) => esquemaVigente({ formato: 1, nome: 'E', grupos }, l).esquema;

describe('sufixo " (grupo)"', () => {
  test('nome longo: a base é cortada a 72 grafemas e o nome cabe em 80', () => {
    const longo = `Religião${'👍🏽'.repeat(70)}`; // 78 grafemas, igual a uma supercategoria
    const livroLongo = [...livro, { id: 'A5', nome: 'Cinco', supercategoria: longo, ordem: 5, ativo: true }];
    const e = vigente([g('x', longo, ['A1'])], livroLongo);
    const nome = e.grupos[0]!.nome;
    expect(nome.endsWith(' (grupo)')).toBe(true);
    expect(contarGrafemas(nome)).toBeLessThanOrEqual(80);
    expect(contarGrafemas(nome.slice(0, -' (grupo)'.length))).toBe(72);
    expect(EsquemaZ.safeParse(e).success).toBe(true);
  });

  test('80 grafemas exatos que colidem: o resultado tem 80', () => {
    const nome80 = 'x'.repeat(80);
    const e = vigente([g('x', nome80, ['A1'])], [...livro, { id: 'A5', nome: 'C', supercategoria: nome80, ordem: 5, ativo: true }]);
    expect(e.grupos[0]!.nome).toBe(`${'x'.repeat(72)} (grupo)`);
    expect(EsquemaZ.safeParse(e).success).toBe(true);
  });

  test('o nome com sufixo já existe no esquema: " (grupo 2)", " (grupo 3)"', () => {
    const e = vigente([g('a', 'Religião (grupo)', ['A1']), g('b', 'religiao', ['A2']), g('c', 'RELIGIÃO', ['A3']), g('d', 'Outro', ['A4'])]);
    expect(e.grupos.map((x) => x.nome)).toEqual(['Religião (grupo)', 'religiao (grupo 2)', 'RELIGIÃO (grupo 3)', 'Outro']);
    expect(EsquemaZ.safeParse(e).success).toBe(true);
  });

  test('o caso comum continua " (grupo)"', () => {
    expect(vigente([g('a', 'Eleição', ['A2'])]).grupos[0]!.nome).toBe('Eleição (grupo)');
  });
});

describe('ordem dos códigos e chave de comparação (revisão final da Etapa 3)', () => {
  test('esquemaNaOrdemDoLivro põe os códigos de cada grupo na ordem do livro; já nela, o mesmo objeto', () => {
    const fora: Esquema = { formato: 1, nome: 'E', grupos: [g('x', 'X', ['A4', 'A2', 'FALTA', 'A3'])] };
    expect(esquemaNaOrdemDoLivro(fora, livro).grupos[0]!.codigos).toEqual(['A2', 'A3', 'A4', 'FALTA']);
    const dentro: Esquema = { formato: 1, nome: 'E', grupos: [g('x', 'X', ['A2', 'A3'])] };
    expect(esquemaNaOrdemDoLivro(dentro, livro)).toBe(dentro);
    expect(codigosNaOrdemDoLivro(['A3', 'A1'], livro)).toEqual(['A1', 'A3']);
  });

  test('chaveEsquema ignora a ordem dos códigos, mas não o nome, o modo, os ids nem a ordem dos grupos', () => {
    const e: Esquema = { formato: 1, nome: 'E', grupos: [g('x', 'X', ['A2', 'A3']), g('y', 'Y', ['A1'])] };
    const chave = chaveEsquema(e);
    expect(chaveEsquema({ ...e, grupos: [g('x', 'X', ['A3', 'A2']), g('y', 'Y', ['A1'])] })).toBe(chave);
    expect(chaveEsquema({ ...e, nome: 'F' })).not.toBe(chave);
    expect(chaveEsquema({ ...e, grupos: [{ ...g('x', 'X', ['A2', 'A3']), modo: 'fundir' }, g('y', 'Y', ['A1'])] })).not.toBe(chave);
    expect(chaveEsquema({ ...e, grupos: [g('y', 'Y', ['A1']), g('x', 'X', ['A2', 'A3'])] })).not.toBe(chave);
    expect(chaveEsquema({ ...e, grupos: [g('x', 'X', ['A2']), g('y', 'Y', ['A1', 'A3'])] })).not.toBe(chave);
    expect(chaveEsquema(null)).toBe('');
  });
});
