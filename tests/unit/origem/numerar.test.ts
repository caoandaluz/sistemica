import { describe, expect, test } from 'vitest';
import { lerMestre } from '../../../src/origem/mestre';
import { numerarAplicacoes } from '../../../src/origem/numerar';
import type { RegistroMestre } from '../../../src/origem/tipos';
import { fixture } from './fixture';

const registro = (n: number): RegistroMestre =>
  ({ video: 'L', id: 'C1', codigos: Array.from({ length: n }, (_, i) => ({ codigo: `X${i}`, citacao: '', fonte: '', regra: '', trecho_video: '' })) }) as unknown as RegistroMestre;

describe('numerarAplicacoes', () => {
  test('ids 1..N na ordem do mestre, registro a registro', () => {
    expect(numerarAplicacoes([registro(2), registro(0), registro(3)])).toEqual([[1, 2], [], [3, 4, 5]]);
  });
  test('fictício: 66 aplicações, ids contíguos de 1 a 66', () => {
    const ids = numerarAplicacoes(lerMestre(fixture('mestre.jsonl')));
    expect(ids).toHaveLength(48);
    expect(ids.flat()).toEqual(Array.from({ length: 66 }, (_, i) => i + 1));
  });
});
