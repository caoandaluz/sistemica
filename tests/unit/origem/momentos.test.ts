import { describe, expect, test } from 'vitest';
import { lerMestre } from '../../../src/origem/mestre';
import { lerTempoMomento, resolverMomentos } from '../../../src/origem/momentos';
import { lerTranscricao } from '../../../src/origem/transcricao';
import type { Segmento } from '../../../src/origem/tipos';
import { fixture } from './fixture';

const seg = (id: number, inicio: number, fim: number): Segmento => ({ id, inicio, fim, texto: 't', marcas: [] });
const segs = [seg(0, 0, 4), seg(1, 4, 9), seg(2, 9, 14), seg(3, 20, 25)];
const mom = (tempo: string) => ({ tempo, texto: 'x', base: 'retoma uma fala' });

describe('lerTempoMomento', () => {
  test('intervalo com horas', () => expect(lerTempoMomento('[01:02:03–01:02:05]')).toEqual({ inicio: 3723, fim: 3725 }));
  test('tempo único', () => expect(lerTempoMomento('[00:00:07]')).toEqual({ inicio: 7, fim: 7 }));
  test('formato estranho devolve null', () => expect(lerTempoMomento('abc')).toBeNull());
});

describe('resolverMomentos', () => {
  test('um segmento exato', () => expect(resolverMomentos([mom('[00:00:04–00:00:09]')], segs)).toEqual([{ segmentoIds: [1], casou: true }]));
  test('vários segmentos seguidos: começa num início e termina num fim', () =>
    expect(resolverMomentos([mom('[00:00:00–00:00:14]')], segs)).toEqual([{ segmentoIds: [0, 1, 2], casou: true }]));
  test('fim que cai no início do próximo segmento (pausa) não casa', () =>
    expect(resolverMomentos([mom('[00:00:00–00:00:20]')], segs)[0]!.casou).toBe(false));
  test('momento numa pausa sem segmento não casa', () =>
    expect(resolverMomentos([mom('[00:00:15–00:00:18]')], segs)).toEqual([{ segmentoIds: [], casou: false }]));
  test('momento não casado é relatado', () =>
    expect(resolverMomentos([{ tempo: '[00:28:32–00:28:44]', texto: 'x', base: 'retoma uma fala' }], segs).at(0)!.casou).toBe(false));
  test('tempo ilegível não casa', () => expect(resolverMomentos([mom('???')], segs)[0]!.casou).toBe(false));
  test('tempo único dentro de um segmento casa com ele', () =>
    expect(resolverMomentos([mom('[00:00:06]')], segs)).toEqual([{ segmentoIds: [1], casou: true }]));
});

describe('momentos do fictício', () => {
  const registros = lerMestre(fixture('mestre.jsonl'));
  const transcricao = { L: lerTranscricao(fixture('transcricoes/L.md'), 'L'), E: lerTranscricao(fixture('transcricoes/E.md'), 'E') };
  const resolver = (video: 'L' | 'E', id: string) => {
    const r = registros.find((x) => x.video === video && x.id === id)!;
    return resolverMomentos(r.momento_video, transcricao[video]);
  };
  test('L C0013: 16 momentos, todos casam', () => {
    const r = resolver('L', 'C0013');
    expect(r).toHaveLength(16);
    expect(r.every((x) => x.casou)).toBe(true);
  });
  test('L C0014 e E C0014 não casam (pausa e fora do fim)', () => {
    expect(resolver('L', 'C0014').map((x) => x.casou)).toEqual([false]);
    expect(resolver('E', 'C0014').map((x) => x.casou)).toEqual([false]);
  });
  test('E C0009 casa', () => expect(resolver('E', 'C0009').every((x) => x.casou)).toBe(true));
  test('exatamente 2 não casados no projeto', () => {
    const naoCasados = registros.flatMap((r) => resolverMomentos(r.momento_video, transcricao[r.video]).filter((x) => !x.casou));
    expect(naoCasados).toHaveLength(2);
  });
});
