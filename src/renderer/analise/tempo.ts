// Tempo: a linha do tempo de cada vídeo (comentários por minuto, dos momentos em segundos de `momentosSeg`) e as datas
// de postagem por dia ou semana. A `data` da origem é ISO 8601 em UTC (`2026-03-01T08:00:00Z`); o dia é o do fuso do
// computador, e a semana começa na segunda-feira. Dias e semanas vazios no meio entram com 0.
import type { LinhaTabela, VideoId } from '../../compartilhado/tipos';
import { linhasDe, POS_VIDEO, type Indice } from './indice';

/** Minutos que um momento toca: de `inicio` até antes de `fim` (um fim exato no minuto não entra no seguinte). */
function minutos(m: { inicio: number; fim: number }): [number, number] {
  const a = Math.floor(Math.max(0, m.inicio) / 60);
  const b = m.fim > m.inicio ? Math.ceil(m.fim / 60) - 1 : a;
  return [a, Math.max(a, b)];
}

/** Por minuto do vídeo, de 0 ao último com comentário: comentários do recorte que se referem ao minuto (cada um uma vez). */
export function linhaDoTempoDoVideo(ix: Indice, video: VideoId): { minuto: number; n: number }[] {
  const v = POS_VIDEO[video];
  const n: number[] = [];
  for (const i of ix.doRecorte) {
    if (ix.videoDaLinha[i] !== v) continue;
    const momentos = ix.linhas[i]!.momentosSeg;
    if (momentos.length === 0) continue;
    const tocados = new Set<number>();
    for (const m of momentos) {
      const [a, b] = minutos(m);
      for (let k = a; k <= b; k++) tocados.add(k);
    }
    for (const k of tocados) {
      while (n.length <= k) n.push(0);
      n[k]!++;
    }
  }
  return n.map((x, minuto) => ({ minuto, n: x }));
}

/** Comentários do recorte que se referem ao minuto do vídeo. */
export function linhasDoMinuto(ix: Indice, video: VideoId, minuto: number): LinhaTabela[] {
  const v = POS_VIDEO[video];
  return linhasDe(
    ix,
    ix.doRecorte.filter((i) => {
      if (ix.videoDaLinha[i] !== v) return false;
      return ix.linhas[i]!.momentosSeg.some((m) => {
        const [a, b] = minutos(m);
        return minuto >= a && minuto <= b;
      });
    }),
  );
}

const dois = (n: number) => String(n).padStart(2, '0');

/** `AAAA-MM-DD` do dia no fuso do computador. */
export function chaveDia(d: Date): string {
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}

/** Início do período (meia-noite local) da data; a semana começa na segunda-feira. */
function inicioDoPeriodo(d: Date, periodo: 'dia' | 'semana'): Date {
  const recuo = periodo === 'semana' ? (d.getDay() + 6) % 7 : 0;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - recuo);
}

export type PontoData = { inicio: string; L: number; E: number; total: number };

/** Comentários do recorte por dia ou semana de postagem (fuso do computador); datas ilegíveis contadas em `semData`. */
export function porData(ix: Indice, periodo: 'dia' | 'semana'): { pontos: PontoData[]; semData: number } {
  const contas = new Map<string, PontoData>();
  let semData = 0;
  let primeiro: Date | null = null;
  let ultimo: Date | null = null;
  for (const i of ix.doRecorte) {
    const d = new Date(ix.linhas[i]!.data);
    if (Number.isNaN(d.getTime())) {
      semData++;
      continue;
    }
    const inicio = inicioDoPeriodo(d, periodo);
    const k = chaveDia(inicio);
    let p = contas.get(k);
    if (!p) contas.set(k, (p = { inicio: k, L: 0, E: 0, total: 0 }));
    if (ix.videoDaLinha[i] === 0) p.L++;
    else p.E++;
    p.total++;
    if (!primeiro || inicio < primeiro) primeiro = inicio;
    if (!ultimo || inicio > ultimo) ultimo = inicio;
  }
  const pontos: PontoData[] = [];
  if (primeiro && ultimo) {
    const passo = periodo === 'semana' ? 7 : 1;
    // por componentes de data (não por milissegundos), para o horário de verão não pular nem repetir dia
    for (let d = primeiro; d <= ultimo; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + passo)) {
      const k = chaveDia(d);
      pontos.push(contas.get(k) ?? { inicio: k, L: 0, E: 0, total: 0 });
    }
  }
  return { pontos, semData };
}

/**
 * Comentários do recorte postados no dia, ou na semana (que começa na segunda-feira), que começa em `inicio`
 * (`AAAA-MM-DD`, como em `PontoData.inicio`), no fuso do computador; na ordem das linhas.
 */
export function linhasDoPeriodo(ix: Indice, periodo: 'dia' | 'semana', inicio: string): LinhaTabela[] {
  return linhasDe(
    ix,
    ix.doRecorte.filter((i) => {
      const d = new Date(ix.linhas[i]!.data);
      return !Number.isNaN(d.getTime()) && chaveDia(inicioDoPeriodo(d, periodo)) === inicio;
    }),
  );
}
