import type { CodigoInfo, ColunaId, LinhaTabela } from '../../compartilhado/tipos';
import { COLUNA_POR_ID, COLUNAS_NUMERICAS } from './colunas';

const colador = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

export type Ordem = { coluna: ColunaId; sentido: 'asc' | 'desc' }[];

function chave(l: LinhaTabela, coluna: ColunaId, codigos: Map<string, CodigoInfo>): string | number {
  if (coluna === 'curtidas') return l.curtidas;
  if (coluna === 'nAnotacoes') return l.nAnotacoes;
  return COLUNA_POR_ID[coluna].texto(l, codigos);
}

/** Classificação estável por até vários níveis; valores vazios ficam no fim nos dois sentidos. */
export function ordenar(linhas: LinhaTabela[], por: Ordem, codigos: Map<string, CodigoInfo>): LinhaTabela[] {
  if (por.length === 0) return linhas;
  const chaves = new Map<LinhaTabela, (string | number)[]>();
  for (const l of linhas) chaves.set(l, por.map((p) => chave(l, p.coluna, codigos)));
  return [...linhas].sort((a, b) => {
    const ka = chaves.get(a)!;
    const kb = chaves.get(b)!;
    for (let i = 0; i < por.length; i++) {
      const p = por[i]!;
      const va = ka[i]!;
      const vb = kb[i]!;
      const sinal = p.sentido === 'asc' ? 1 : -1;
      let r: number;
      if (COLUNAS_NUMERICAS.has(p.coluna)) {
        r = ((va as number) - (vb as number)) * sinal;
      } else {
        const ea = va === '';
        const eb = vb === '';
        if (ea !== eb) return ea ? 1 : -1;
        r = colador.compare(va as string, vb as string) * sinal;
      }
      if (r !== 0) return r;
    }
    return 0;
  });
}
