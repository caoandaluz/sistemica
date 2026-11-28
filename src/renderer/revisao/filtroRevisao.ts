// Filtro da aba Revisão: funções puras. A lista padrão só tem comentários de algum grupo de Verificar.
import type { EstadoRevisao, LinhaTabela } from '../../compartilhado/tipos';
import { normalizar } from '../tabela/colunas';

export type OpcoesRevisao = { grupo: string | 'todos'; busca: string; soPendentes: boolean };

/** Contam como revisados `confiavel`, `nao_confiavel` e `analisado` (desenho 14, A13). */
export function ehRevisado(e: EstadoRevisao): boolean {
  return e === 'confiavel' || e === 'nao_confiavel' || e === 'analisado';
}

// texto e ID já normalizados, por linha (a busca refaz o filtro a cada tecla; a linha trocada vira outro objeto)
const normalizadas = new WeakMap<LinhaTabela, string>();
function textoBuscavel(l: LinhaTabela): string {
  let t = normalizadas.get(l);
  if (t === undefined) {
    t = `${normalizar(l.id)}\n${normalizar(l.texto)}`;
    normalizadas.set(l, t);
  }
  return t;
}

/** Só linhas com algum grupo; `grupo` escolhe um; a busca olha o texto e o ID (sem acento nem caixa); `soPendentes` tira os revisados. */
export function linhasDaRevisao(linhas: LinhaTabela[], o: OpcoesRevisao): LinhaTabela[] {
  const termo = normalizar(o.busca.trim());
  return linhas.filter((l) => {
    if (l.grupos.length === 0) return false;
    if (o.grupo !== 'todos' && !l.grupos.includes(o.grupo)) return false;
    if (o.soPendentes && ehRevisado(l.estado)) return false;
    return termo === '' || textoBuscavel(l).includes(termo);
  });
}

/** Andamento = união dos grupos: cada comentário conta uma vez, mesmo em vários grupos. */
export function andamento(linhas: LinhaTabela[]): { total: number; revisados: number } {
  let total = 0;
  let revisados = 0;
  for (const l of linhas) {
    if (l.grupos.length === 0) continue;
    total++;
    if (ehRevisado(l.estado)) revisados++;
  }
  return { total, revisados };
}
