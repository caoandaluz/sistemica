import { expect, test } from 'vitest';
import { atingeLimiar, pct, SEM_DADOS, textoPct } from '../../../../src/renderer/analise/bases';

test('pct: porcentagem de 0 a 100; base 0 vira null, nunca NaN nem Infinity', () => {
  expect(pct(1, 4)).toBe(25);
  expect(pct(0, 7)).toBe(0);
  expect(pct(0, 0)).toBeNull();
  expect(pct(3, 0)).toBeNull();
  expect(pct(2, 3)).toBeCloseTo(66.667, 3);
});

test('textoPct: arredonda, vírgula decimal, e "sem dados" na base 0', () => {
  expect(textoPct(pct(1, 3))).toBe('33%');
  expect(textoPct(pct(1, 8), 1)).toBe('12,5%');
  expect(textoPct(null)).toBe(SEM_DADOS);
  expect(SEM_DADOS).toBe('sem dados');
});

test('atingeLimiar: >= em aritmética inteira; base 0 nunca atinge', () => {
  expect(atingeLimiar(2, 100, 2)).toBe(true);
  expect(atingeLimiar(1, 50, 2)).toBe(true);
  expect(atingeLimiar(1, 51, 2)).toBe(false);
  expect(atingeLimiar(45, 2227, 2)).toBe(true); // 2,02%
  expect(atingeLimiar(44, 2227, 2)).toBe(false); // 1,98%
  expect(atingeLimiar(0, 0, 2)).toBe(false);
});
