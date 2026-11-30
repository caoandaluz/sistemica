import { describe, expect, test } from 'vitest';
import { ehArraste, ehArrasteDeGrupo, escreverArraste, lerArraste, TIPO_ARRASTE, TIPO_DE_GRUPO } from '../../../src/renderer/agrupar/arrastar';

/** DataTransfer mínimo (o ambiente dos testes de unidade não tem o do navegador). */
function dt(dados: Record<string, string> = {}): DataTransfer {
  const d = { ...dados };
  return {
    get types() {
      return Object.keys(d);
    },
    setData: (t: string, v: string) => {
      d[t] = v;
    },
    getData: (t: string) => d[t] ?? '',
    effectAllowed: 'none',
  } as unknown as DataTransfer;
}

describe('arrastar categorias', () => {
  test('ida e volta: só ids e o grupo de origem, num tipo próprio', () => {
    const d = dt();
    escreverArraste(d, { codigos: ['A1', 'A2', 'A1'], de: 'g1' });
    expect(Array.from(d.types)).toEqual([TIPO_ARRASTE, TIPO_DE_GRUPO]);
    expect(ehArrasteDeGrupo(d)).toBe(true);
    expect(d.effectAllowed).toBe('move');
    expect(ehArraste(d)).toBe(true);
    expect(lerArraste(d)).toEqual({ codigos: ['A1', 'A2'], de: 'g1' });
  });

  test('da lista: sem a marca de grupo (a lista não acende)', () => {
    const d = dt();
    escreverArraste(d, { codigos: ['A1'], de: null });
    expect(Array.from(d.types)).toEqual([TIPO_ARRASTE]);
    expect(ehArraste(d)).toBe(true);
    expect(ehArrasteDeGrupo(d)).toBe(false);
    expect(ehArrasteDeGrupo(dt({ [TIPO_DE_GRUPO]: '1' }))).toBe(false);
    expect(ehArrasteDeGrupo(null)).toBe(false);
  });

  test('qualquer coisa fora da forma vale nada', () => {
    expect(ehArraste(dt({ 'text/plain': 'x' }))).toBe(false);
    expect(ehArraste(null)).toBe(false);
    expect(lerArraste(null)).toBeNull();
    for (const v of ['', 'x', 'null', '[]', '{"codigos":[],"de":null}', '{"codigos":[1],"de":null}', '{"codigos":["A1"],"de":3}', `{"codigos":["${'a'.repeat(101)}"],"de":null}`]) {
      expect(lerArraste(dt({ [TIPO_ARRASTE]: v }))).toBeNull();
    }
    expect(lerArraste(dt({ [TIPO_ARRASTE]: '{"codigos":["A1"],"de":null}' }))).toEqual({ codigos: ['A1'], de: null });
  });
});
