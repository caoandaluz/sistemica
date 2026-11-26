import type { Momento, Segmento } from './tipos';

const TEMPO = /^\[(\d+):(\d{2}):(\d{2})(?:–(\d+):(\d{2}):(\d{2}))?\]$/;

export function lerTempoMomento(tempo: string): { inicio: number; fim: number } | null {
  const m = TEMPO.exec(tempo.trim());
  if (!m) return null;
  const inicio = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  const fim = m[4] === undefined ? inicio : Number(m[4]) * 3600 + Number(m[5]) * 60 + Number(m[6]);
  return { inicio, fim };
}

/**
 * Um momento casa quando o seu intervalo começa no início de um segmento e termina no fim
 * de um segmento igual ou posterior (uma sequência contígua de segmentos). Nos dados reais, essa
 * é a definição que deixa exatamente 2 de 1.066 momentos sem casar. Um tempo único (sem
 * intervalo) casa com o segmento que o contém.
 */
export function resolverMomentos(momentos: Momento[], segmentos: Segmento[]): { segmentoIds: number[]; casou: boolean }[] {
  return momentos.map((momento) => {
    const t = lerTempoMomento(momento.tempo);
    if (!t) return { segmentoIds: [], casou: false };
    if (t.inicio === t.fim) {
      const dentro = segmentos.find((s) => s.inicio <= t.inicio && t.inicio <= s.fim);
      return dentro ? { segmentoIds: [dentro.id], casou: true } : { segmentoIds: [], casou: false };
    }
    for (let i = 0; i < segmentos.length; i++) {
      if (segmentos[i]!.inicio !== t.inicio) continue;
      for (let j = i; j < segmentos.length; j++) {
        if (segmentos[j]!.fim === t.fim) {
          return { segmentoIds: segmentos.slice(i, j + 1).map((s) => s.id), casou: true };
        }
      }
    }
    return { segmentoIds: [], casou: false };
  });
}
