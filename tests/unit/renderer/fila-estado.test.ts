import { beforeEach, describe, expect, it } from 'vitest';
import type { Alvo } from '../../../src/compartilhado/tipos';
import { definirFila, lojaFila, reiniciarFila } from '../../../src/renderer/estado/fila';

const a = (id: string): Alvo => ({ video: 'L', id });

describe('fila da Ficha', () => {
  beforeEach(reiniciarFila);

  it('começa vazia, da Tabela', () => {
    expect(lojaFila.obter()).toEqual({ origem: 'tabela', alvos: [] });
  });

  it('definirFila guarda a origem e uma cópia dos alvos', () => {
    const lista = [a('C0002'), a('C0001')];
    definirFila('revisao', lista);
    lista.push(a('C0009'));
    expect(lojaFila.obter()).toEqual({ origem: 'revisao', alvos: [a('C0002'), a('C0001')] });
  });

  it('uma fila nova substitui a anterior e reiniciar esvazia', () => {
    definirFila('revisao', [a('C0001')]);
    definirFila('tabela', [a('C0003')]);
    expect(lojaFila.obter()).toEqual({ origem: 'tabela', alvos: [a('C0003')] });
    reiniciarFila();
    expect(lojaFila.obter().alvos).toEqual([]);
  });
});
