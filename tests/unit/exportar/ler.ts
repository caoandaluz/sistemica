import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';

/** Célula lida por um leitor independente do gravador (SheetJS): tipo, valor e fórmula. */
export type CelulaLida = { tipo: 'texto' | 'numero' | 'vazio'; valor: string | number | null; formula: string | null };

export type PlanilhaLida = {
  nomes: string[];
  ocultas: string[];
  celulas(aba: string): Map<string, CelulaLida>;
  /** Valor da célula (`A1`), ou null se vazia. */
  valor(aba: string, ref: string): string | number | null;
  celula(aba: string, ref: string): CelulaLida;
  linhas(aba: string): (string | number | null)[][];
  ref(aba: string): string | undefined;
  filtro(aba: string): string | undefined;
};

/** Lê o arquivo (caminho) ou os bytes gravados (xlsx ou ods). */
export function lerPlanilha(caminho: string | Uint8Array): PlanilhaLida {
  const wb = XLSX.read(typeof caminho === 'string' ? readFileSync(caminho) : caminho, { type: 'buffer', cellFormula: true, cellStyles: true, cellNF: true });
  const folha = (aba: string) => {
    const f = wb.Sheets[aba];
    if (!f) throw new Error(`aba inexistente: ${aba}`);
    return f;
  };
  const converter = (c: XLSX.CellObject | undefined): CelulaLida => {
    if (!c || c.t === 'z' || c.v === undefined || c.v === null || c.v === '') return { tipo: 'vazio', valor: null, formula: c?.f ?? null };
    if (c.t === 's') return { tipo: 'texto', valor: String(c.v), formula: c.f ?? null };
    if (c.t === 'n') return { tipo: 'numero', valor: Number(c.v), formula: c.f ?? null };
    throw new Error(`tipo de célula inesperado: ${c.t}`);
  };
  const celulas = (aba: string) => {
    const f = folha(aba);
    const m = new Map<string, CelulaLida>();
    for (const k of Object.keys(f)) if (!k.startsWith('!')) m.set(k, converter(f[k] as XLSX.CellObject));
    return m;
  };
  return {
    nomes: wb.SheetNames,
    ocultas: (wb.Workbook?.Sheets ?? []).filter((s) => s.Hidden).map((s) => String(s.name)),
    celulas,
    celula: (aba, ref) => converter(folha(aba)[ref] as XLSX.CellObject | undefined),
    valor: (aba, ref) => converter(folha(aba)[ref] as XLSX.CellObject | undefined).valor,
    linhas(aba) {
      const f = folha(aba);
      const r = XLSX.utils.decode_range(f['!ref'] ?? 'A1:A1');
      const saida: (string | number | null)[][] = [];
      for (let i = r.s.r; i <= r.e.r; i++) {
        const l: (string | number | null)[] = [];
        for (let j = r.s.c; j <= r.e.c; j++) l.push(converter(f[XLSX.utils.encode_cell({ r: i, c: j })] as XLSX.CellObject | undefined).valor);
        saida.push(l);
      }
      return saida;
    },
    ref: (aba) => folha(aba)['!ref'],
    filtro: (aba) => (folha(aba)['!autofilter'] as { ref: string } | undefined)?.ref,
  };
}
