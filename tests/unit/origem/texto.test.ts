import { describe, expect, test } from 'vitest';
import { limitesDeGrafema, localizarCitacao, pontosDeCodigo } from '../../../src/origem/texto';

describe('texto em pontos de código', () => {
  test('bandeira são dois pontos de código', () => expect(pontosDeCodigo('a🇧🇷b')).toHaveLength(4));
  test('tom de pele são dois pontos de código', () => expect(pontosDeCodigo('👍🏽')).toHaveLength(2));
  test('citação com reticências vira duas faixas', () =>
    expect(localizarCitacao('x AAA y BBB z', 'AAA ... BBB')).toEqual([
      { inicio: 2, fim: 5 },
      { inicio: 8, fim: 11 },
    ]));
  test('partes fora de ordem: primeira ocorrência de cada uma', () =>
    expect(localizarCitacao('x BBB y AAA z', 'AAA ... BBB')).toEqual([
      { inicio: 8, fim: 11 },
      { inicio: 2, fim: 5 },
    ]));
  test('citação depois de bandeira conta em pontos de código', () =>
    expect(localizarCitacao('🇧🇷 viva', 'viva')).toEqual([{ inicio: 3, fim: 7 }]));
  test('citação repetida: só a primeira ocorrência', () =>
    expect(localizarCitacao('ab ab ab', 'ab')).toEqual([{ inicio: 0, fim: 2 }]));
  test('citação vazia não localiza nada', () => expect(localizarCitacao('abc', '')).toEqual([]));
  test('parte ausente: devolve lista vazia (não casa)', () =>
    expect(localizarCitacao('x AAA y', 'AAA ... BBB')).toEqual([]));
  test('limites de grafema não partem bandeira', () =>
    expect(limitesDeGrafema('a🇧🇷b')).toEqual([0, 1, 3, 4]));
  test('limites de grafema não partem tom de pele nem seletor de variação', () => {
    expect(limitesDeGrafema('👍🏽x')).toEqual([0, 2, 3]);
    expect(limitesDeGrafema('❤️x')).toEqual([0, 2, 3]);
  });
});
