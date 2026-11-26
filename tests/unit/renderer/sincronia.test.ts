import { describe, expect, it, vi } from 'vitest';
import type { Ficha, Segmento } from '../../../src/compartilhado/tipos';
import { inicioDoMomento, Seguidor, segmentoNoInstante } from '../../../src/renderer/ficha/sincronia';

const seg = (id: number, inicio: number, fim: number): Segmento => ({ id, inicio, fim, texto: `s${id}`, marcas: [] });
// 0-4, 4-9, 9-14, buraco de 14 a 20, 20-25
const SEGS = [seg(0, 0, 4), seg(1, 4, 9), seg(2, 9, 14), seg(3, 20, 25)];

describe('segmentoNoInstante', () => {
  it('no instante exato do início, o segmento começa ali', () => {
    expect(segmentoNoInstante(SEGS, 0)).toBe(0);
    expect(segmentoNoInstante(SEGS, 4)).toBe(1);
    expect(segmentoNoInstante(SEGS, 20)).toBe(3);
  });
  it('no meio do segmento', () => {
    expect(segmentoNoInstante(SEGS, 6.5)).toBe(1);
    expect(segmentoNoInstante(SEGS, 22)).toBe(3);
  });
  it('no buraco entre dois segmentos, o anterior', () => {
    expect(segmentoNoInstante(SEGS, 14)).toBe(2);
    expect(segmentoNoInstante(SEGS, 17.3)).toBe(2);
  });
  it('antes do primeiro, nulo; depois do último, o último', () => {
    expect(segmentoNoInstante(SEGS, -1)).toBeNull();
    expect(segmentoNoInstante([seg(7, 5, 9)], 4.9)).toBeNull();
    expect(segmentoNoInstante(SEGS, 999)).toBe(3);
    expect(segmentoNoInstante([], 3)).toBeNull();
  });
  it('devolve o id do segmento, não a posição', () => {
    expect(segmentoNoInstante([seg(10, 0, 2), seg(11, 2, 4)], 3)).toBe(11);
  });
  it('941 segmentos: cada consulta em menos de 1 ms', () => {
    const muitos = Array.from({ length: 941 }, (_, i) => seg(i, i * 5, i * 5 + 4.5));
    const consultas = 2000;
    const t0 = performance.now();
    let soma = 0;
    for (let i = 0; i < consultas; i++) soma += segmentoNoInstante(muitos, (i * 2.37) % 4705) ?? 0;
    const porConsulta = (performance.now() - t0) / consultas;
    expect(soma).toBeGreaterThan(0);
    expect(porConsulta).toBeLessThan(1);
    expect(segmentoNoInstante(muitos, 500 * 5 + 1)).toBe(500);
  });
});

type Momento = Ficha['momentos'][number];
const momento = (inicio: number, segmentos: number[]): Momento => ({ ordem: 1, inicio, fim: inicio + 5, texto: '', base: '', segmentos });

describe('inicioDoMomento', () => {
  it('momento casado: início do primeiro segmento casado', () => {
    expect(inicioDoMomento(momento(9.2, [2, 3]), SEGS)).toBe(9);
    expect(inicioDoMomento(momento(0, [3]), SEGS)).toBe(20);
  });
  it('momento sem segmento: o início do próprio momento', () => {
    expect(inicioDoMomento(momento(62, []), SEGS)).toBe(62);
  });
  it('segmento casado que não está na transcrição: o início do momento', () => {
    expect(inicioDoMomento(momento(7, [99]), SEGS)).toBe(7);
  });
});

describe('Seguidor', () => {
  it('avisa só quando o segmento muda', () => {
    const aviso = vi.fn();
    const s = new Seguidor(aviso, SEGS);
    s.tempo(1);
    s.tempo(2);
    s.tempo(5);
    expect(aviso.mock.calls).toEqual([[0], [1]]);
    expect(s.seguindo).toBe(true);
  });
  it('depois de usuarioRolou não avisa mais, e voltarASeguir retoma pelo instante atual', () => {
    const aviso = vi.fn();
    const s = new Seguidor(aviso, SEGS);
    s.tempo(1);
    s.usuarioRolou();
    expect(s.seguindo).toBe(false);
    s.tempo(10);
    s.tempo(22);
    expect(aviso.mock.calls).toEqual([[0]]);
    s.voltarASeguir();
    expect(s.seguindo).toBe(true);
    expect(aviso.mock.calls).toEqual([[0], [3]]);
    s.tempo(23);
    expect(aviso).toHaveBeenCalledTimes(2);
  });
  it('troca de segmentos reavalia o instante', () => {
    const aviso = vi.fn();
    const s = new Seguidor(aviso);
    s.tempo(1);
    expect(aviso.mock.calls).toEqual([[null]]);
    s.definirSegmentos(SEGS);
    expect(aviso.mock.calls).toEqual([[null], [0]]);
  });
});
