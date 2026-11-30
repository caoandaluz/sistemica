// Coocorrência de categorias no mesmo comentário ("Juntos", só como matriz; e as sugestões do Agrupar). Uma passada
// pelos comentários do recorte, O(n·k²) com k categorias por comentário.
import type { LinhaTabela } from '../../compartilhado/tipos';
import { pct } from './bases';
import type { Indice } from './indice';

export type Matriz = { ids: string[]; nomes: string[]; valores: number[][] };

/** Matriz simétrica das categorias do recorte: fora da diagonal, comentários com as duas; na diagonal, com a categoria. */
export function matriz(ix: Indice): Matriz {
  const n = ix.categorias.length;
  const valores = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (const i of ix.doRecorte) {
    const cats = ix.catsDaLinha[i]!;
    for (let a = 0; a < cats.length; a++) {
      const ca = cats[a]!;
      valores[ca]![ca]!++;
      for (let b = a + 1; b < cats.length; b++) {
        const cb = cats[b]!;
        valores[ca]![cb]!++;
        valores[cb]![ca]!++;
      }
    }
  }
  return { ids: ix.categorias.map((c) => c.id), nomes: ix.categorias.map((c) => c.nome), valores };
}

export type Par = { a: string; b: string; nomeA: string; nomeB: string; juntos: number; percentualDoMenor: number };

/**
 * Pares de categorias que mais aparecem juntas: por `juntos`, depois pelo % do menor (juntos sobre os comentários da
 * categoria menor), depois pela ordem do livro. Só pares com pelo menos um comentário.
 */
export function paresMaisFrequentes(ix: Indice, limite: number): Par[] {
  const m = matriz(ix).valores;
  const pares: Par[] = [];
  for (let a = 0; a < m.length; a++) {
    for (let b = a + 1; b < m.length; b++) {
      const juntos = m[a]![b]!;
      if (juntos === 0) continue;
      pares.push({
        a: ix.categorias[a]!.id,
        b: ix.categorias[b]!.id,
        nomeA: ix.categorias[a]!.nome,
        nomeB: ix.categorias[b]!.nome,
        juntos,
        percentualDoMenor: pct(juntos, Math.min(m[a]![a]!, m[b]![b]!))!,
      });
    }
  }
  // a ordem de inserção já segue o livro; o sort é estável
  pares.sort((x, y) => y.juntos - x.juntos || y.percentualDoMenor - x.percentualDoMenor);
  return pares.slice(0, Math.max(0, limite));
}

/** Comentários do recorte com as duas categorias (célula da matriz). */
export function linhasDaInterseccao(ix: Indice, a: string, b: string): LinhaTabela[] {
  const ca = ix.posCategoria.get(a);
  const cb = ix.posCategoria.get(b);
  if (ca === undefined || cb === undefined) return [];
  return ix.linhasDaCat[ca]!.filter((i) => ix.catsDaLinha[i]!.includes(cb)).map((i) => ix.linhas[i]!);
}
