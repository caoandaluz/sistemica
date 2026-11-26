import type { CodigoInfo, ColunaId, LinhaTabela } from '../../compartilhado/tipos';
import { COLUNAS, normalizar } from './colunas';

/** Células que contêm o termo (sem acento e sem caixa), em ordem de linha e depois de coluna. `indice` é a posição em `linhas`. */
export function localizarEmTudo(linhas: LinhaTabela[], termo: string, codigos: Map<string, CodigoInfo>): { indice: number; coluna: ColunaId }[] {
  const t = normalizar(termo.trim());
  if (t === '') return [];
  const achados: { indice: number; coluna: ColunaId }[] = [];
  linhas.forEach((l, indice) => {
    for (const c of COLUNAS) {
      if (normalizar(c.texto(l, codigos)).includes(t)) achados.push({ indice, coluna: c.id });
    }
  });
  return achados;
}
