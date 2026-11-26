import type { CodigoInfo, ColunaId, Condicao, FiltroTabela, LinhaTabela } from '../../compartilhado/tipos';
import { COLUNA_POR_ID, normalizar, rotuloDoValor } from './colunas';

const colador = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

function passa(l: LinhaTabela, c: Condicao, codigos: Map<string, CodigoInfo>): boolean {
  const col = COLUNA_POR_ID[c.coluna];
  if (c.tipo === 'valores') {
    const marcados = new Set(c.valores);
    return col.valoresDe(l, codigos).some((v) => marcados.has(v));
  }
  const termo = normalizar(c.texto.trim());
  if (termo === '') return true;
  return normalizar(col.texto(l, codigos)).includes(termo);
}

/** Sem condições, tudo passa. `valores` sem nenhum valor marcado não deixa passar nada. */
export function aplicarFiltro(linhas: LinhaTabela[], f: FiltroTabela, codigos: Map<string, CodigoInfo>): LinhaTabela[] {
  if (f.condicoes.length === 0) return linhas;
  return linhas.filter((l) => {
    const res = (c: Condicao) => passa(l, c, codigos);
    return f.modo === 'e' ? f.condicoes.every(res) : f.condicoes.some(res);
  });
}

/** Conta comentários (não aplicações) por valor; mais frequentes primeiro, depois ordem alfabética. */
export function contarValores(linhas: LinhaTabela[], coluna: ColunaId, codigos: Map<string, CodigoInfo>): { valor: string; n: number }[] {
  const col = COLUNA_POR_ID[coluna];
  const contagem = new Map<string, number>();
  for (const l of linhas) {
    for (const v of new Set(col.valoresDe(l, codigos))) contagem.set(v, (contagem.get(v) ?? 0) + 1);
  }
  return [...contagem].map(([valor, n]) => ({ valor, n })).sort((a, b) => b.n - a.n || colador.compare(rotuloDoValor(coluna, a.valor, codigos), rotuloDoValor(coluna, b.valor, codigos)));
}
