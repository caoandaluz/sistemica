import { expect, test } from 'vitest';
import { interpretarFaixa } from '../../../src/main/faixa';

test('faixa aberta', () => expect(interpretarFaixa('bytes=100-', 1000)).toEqual({ inicio: 100, fim: 999 }));
test('faixa fechada', () => expect(interpretarFaixa('bytes=0-499', 1000)).toEqual({ inicio: 0, fim: 499 }));
test('fim além do arquivo é cortado', () => expect(interpretarFaixa('bytes=900-5000', 1000)).toEqual({ inicio: 900, fim: 999 }));
test('sufixo', () => expect(interpretarFaixa('bytes=-200', 1000)).toEqual({ inicio: 800, fim: 999 }));
test('sufixo maior que o arquivo', () => expect(interpretarFaixa('bytes=-5000', 1000)).toEqual({ inicio: 0, fim: 999 }));
test('sem cabeçalho', () => expect(interpretarFaixa(null, 1000)).toBeNull());
test('cabeçalho vazio', () => expect(interpretarFaixa('', 1000)).toBeNull());
test('fora do arquivo', () => expect(interpretarFaixa('bytes=999999999-', 1000)).toBe('invalida'));
test('malformada', () => expect(interpretarFaixa('bytes=abc', 1000)).toBe('invalida'));
test('fim antes do início', () => expect(interpretarFaixa('bytes=500-100', 1000)).toBe('invalida'));
test('sufixo zero', () => expect(interpretarFaixa('bytes=-0', 1000)).toBe('invalida'));
test('sem números', () => expect(interpretarFaixa('bytes=-', 1000)).toBe('invalida'));
test('outra unidade', () => expect(interpretarFaixa('items=0-1', 1000)).toBe('invalida'));
test('várias faixas não são suportadas', () => expect(interpretarFaixa('bytes=0-1,5-6', 1000)).toBe('invalida'));
test('número gigante', () => expect(interpretarFaixa('bytes=0-99999999999999999999999', 1000)).toEqual({ inicio: 0, fim: 999 }));
test('arquivo vazio', () => expect(interpretarFaixa('bytes=0-', 0)).toBe('invalida'));
