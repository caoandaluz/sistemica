import { describe, expect, it } from 'vitest';
import {
  COR_POSICAO,
  COR_TEXTO_CLARO,
  PALETA_GRUPOS,
  contraste,
  ehTeclaDeAtivar,
  escalaNice,
  misturar,
  num,
  proximaCelula,
  proximoIndice,
} from '../../../../src/renderer/graficos/apoio';

describe('num', () => {
  it('só deixa passar número finito e positivo', () => {
    expect(num(5)).toBe(5);
    expect(num(NaN)).toBe(0);
    expect(num(Infinity)).toBe(0);
    expect(num(-3)).toBe(0);
    expect(num(undefined)).toBe(0);
    expect(num('7')).toBe(0);
  });
});

describe('teclas', () => {
  it('Enter e espaço ativam; o resto não', () => {
    expect(ehTeclaDeAtivar('Enter')).toBe(true);
    expect(ehTeclaDeAtivar(' ')).toBe(true);
    expect(ehTeclaDeAtivar('a')).toBe(false);
    expect(ehTeclaDeAtivar('Tab')).toBe(false);
  });

  it('proximaCelula: setas andam uma célula e ficam na borda', () => {
    expect(proximaCelula({ l: 1, c: 1 }, 'ArrowRight', 3)).toEqual({ l: 1, c: 2 });
    expect(proximaCelula({ l: 1, c: 2 }, 'ArrowRight', 3)).toEqual({ l: 1, c: 2 });
    expect(proximaCelula({ l: 1, c: 1 }, 'ArrowLeft', 3)).toEqual({ l: 1, c: 0 });
    expect(proximaCelula({ l: 0, c: 1 }, 'ArrowUp', 3)).toEqual({ l: 0, c: 1 });
    expect(proximaCelula({ l: 1, c: 1 }, 'ArrowDown', 3)).toEqual({ l: 2, c: 1 });
    expect(proximaCelula({ l: 2, c: 2 }, 'ArrowDown', 3)).toEqual({ l: 2, c: 2 });
  });

  it('proximaCelula: Home/End na linha e Ctrl+Home/End na matriz', () => {
    expect(proximaCelula({ l: 1, c: 1 }, 'Home', 5)).toEqual({ l: 1, c: 0 });
    expect(proximaCelula({ l: 1, c: 1 }, 'End', 5)).toEqual({ l: 1, c: 4 });
    expect(proximaCelula({ l: 2, c: 2 }, 'Home', 5, true)).toEqual({ l: 0, c: 0 });
    expect(proximaCelula({ l: 2, c: 2 }, 'End', 5, true)).toEqual({ l: 4, c: 4 });
  });

  it('proximaCelula: tecla que não navega e matriz vazia dão null', () => {
    expect(proximaCelula({ l: 0, c: 0 }, 'a', 3)).toBeNull();
    expect(proximaCelula({ l: 0, c: 0 }, 'Enter', 3)).toBeNull();
    expect(proximaCelula({ l: 0, c: 0 }, 'ArrowRight', 0)).toBeNull();
  });

  it('proximoIndice: setas, Home e End sem sair da fileira', () => {
    expect(proximoIndice(0, 'ArrowRight', 4)).toBe(1);
    expect(proximoIndice(3, 'ArrowRight', 4)).toBe(3);
    expect(proximoIndice(0, 'ArrowLeft', 4)).toBe(0);
    expect(proximoIndice(2, 'Home', 4)).toBe(0);
    expect(proximoIndice(1, 'End', 4)).toBe(3);
    expect(proximoIndice(1, 'x', 4)).toBeNull();
    expect(proximoIndice(0, 'ArrowRight', 0)).toBeNull();
  });
});

describe('cores', () => {
  it('contraste conhece o par preto e branco', () => {
    expect(contraste('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contraste('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
  });

  it('o texto branco nas cores de posição e de supercategoria tem contraste >= 4,5', () => {
    for (const c of Object.values(COR_POSICAO)) expect(contraste(c, COR_TEXTO_CLARO)).toBeGreaterThanOrEqual(4.5);
    for (const c of PALETA_GRUPOS) expect(contraste(c, COR_TEXTO_CLARO)).toBeGreaterThanOrEqual(4.5);
  });

  it('misturar vai de uma cor à outra e limita t', () => {
    expect(misturar('#000000', '#ffffff', 0)).toBe('#000000');
    expect(misturar('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(misturar('#000000', '#ffffff', 5)).toBe('#ffffff');
  });
});

describe('escalaNice', () => {
  it('eixo de inteiros que cobre o máximo', () => {
    expect(escalaNice(0)).toEqual({ topo: 1, marcas: [0, 1] });
    expect(escalaNice(1)).toEqual({ topo: 1, marcas: [0, 1] });
    const e = escalaNice(37);
    expect(e.topo).toBeGreaterThanOrEqual(37);
    expect(e.marcas.every(Number.isInteger)).toBe(true);
    expect(e.marcas[0]).toBe(0);
    expect(e.marcas.at(-1)).toBe(e.topo);
    expect(escalaNice(NaN).topo).toBe(1);
  });
});
