import { describe, expect, it } from 'vitest';
import type { Alvo } from '../../../src/compartilhado/tipos';
import { vizinhos } from '../../../src/renderer/ficha/fila';

const a = (id: string): Alvo => ({ video: 'L', id });
const vista = [a('C0001'), a('C0002'), a('C0003')];

describe('vizinhos da fila', () => {
  it('no começo, no meio e no fim da vista', () => {
    expect(vizinhos(vista, a('C0001'))).toEqual({ anterior: null, proximo: a('C0002') });
    expect(vizinhos(vista, a('C0002'))).toEqual({ anterior: a('C0001'), proximo: a('C0003') });
    expect(vizinhos(vista, a('C0003'))).toEqual({ anterior: a('C0002'), proximo: null });
  });

  it('fora da vista: anterior e próximo nulos', () => {
    expect(vizinhos(vista, a('C0009'))).toEqual({ anterior: null, proximo: null });
    expect(vizinhos([], a('C0001'))).toEqual({ anterior: null, proximo: null });
  });

  it('o vídeo conta: o mesmo id em outro vídeo não é o mesmo alvo', () => {
    expect(vizinhos(vista, { video: 'E', id: 'C0002' })).toEqual({ anterior: null, proximo: null });
  });

  it('vista de um só alvo', () => {
    expect(vizinhos([a('C0001')], a('C0001'))).toEqual({ anterior: null, proximo: null });
  });
});
