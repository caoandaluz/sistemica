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

describe('Ficha aberta por outro caminho que não a Tabela nem a Revisão', () => {
  it('o "Abrir" do aviso de desfazer esquece a fila guardada (nunca usa uma fila velha da Revisão)', async () => {
    const { abrirDestino } = await import('../../../src/renderer/estado/app');
    definirFila('revisao', [a('C0001'), a('C0002')]);
    abrirDestino({ aba: 'ficha', alvo: a('C0001') });
    expect(lojaFila.obter()).toEqual({ origem: 'tabela', alvos: [] });
    // outros destinos não mexem na fila
    definirFila('revisao', [a('C0001')]);
    abrirDestino({ aba: 'revisao' });
    expect(lojaFila.obter().alvos).toEqual([a('C0001')]);
  });
});

describe("fila do livro de códigos (origem 'livro')", () => {
  beforeEach(reiniciarFila);
  it('a lista "N comentários" de um código guarda a origem e os alvos na ordem da lista', () => {
    definirFila('livro', [a('C0003'), a('C0001')]);
    expect(lojaFila.obter()).toEqual({ origem: 'livro', alvos: [a('C0003'), a('C0001')] });
  });
});
