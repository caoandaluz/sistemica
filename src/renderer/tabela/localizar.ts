import type { CodigoInfo, ColunaId, LinhaTabela } from '../../compartilhado/tipos';
import { COLUNA_POR_ID, normalizar } from './colunas';

/** Células que contêm o termo (sem acento e sem caixa), só nas `colunas` dadas (as visíveis, na ordem da grade). `indice` é a posição em `linhas`. */
export function localizarEmTudo(linhas: LinhaTabela[], termo: string, codigos: Map<string, CodigoInfo>, colunas: ColunaId[]): { indice: number; coluna: ColunaId }[] {
  const t = normalizar(termo.trim());
  if (t === '') return [];
  const achados: { indice: number; coluna: ColunaId }[] = [];
  linhas.forEach((l, indice) => {
    for (const id of colunas) {
      if (normalizar(COLUNA_POR_ID[id].texto(l, codigos)).includes(t)) achados.push({ indice, coluna: id });
    }
  });
  return achados;
}
