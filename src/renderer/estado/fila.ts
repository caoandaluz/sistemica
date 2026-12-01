// A fila da Ficha: a ordem em que "Anterior" e "Próximo da fila" andam. Quem abre a Ficha a define: a Tabela mestre com a
// vista dela, a Revisão com a vista dela, a lista aberta de um gráfico (`ListaComentarios`) com os comentários dela.
// Fica guardada até outra tela definir uma nova (ou o projeto ser aberto de novo).
import type { Alvo } from '../../compartilhado/tipos';
import { criarLoja } from './loja';

/**
 * `grafico`: a lista de comentários aberta de um gráfico ou quadro de análise (`ListaComentarios`). `livro`: a lista
 * "N comentários" de um código do Livro de códigos (a mesma `ListaComentarios`). `importacao`: os comentários da tela de
 * diferenças de uma importação, na ordem da lista ("Ver na ficha").
 */
export type OrigemFila = 'tabela' | 'revisao' | 'grafico' | 'livro' | 'importacao';

export const lojaFila = criarLoja<{ origem: OrigemFila; alvos: Alvo[] }>({ origem: 'tabela', alvos: [] });

/** Guarda uma cópia: a lista de quem chamou pode mudar depois sem mexer na fila. */
export function definirFila(origem: OrigemFila, alvos: Alvo[]): void {
  lojaFila.definir({ origem, alvos: alvos.map((a) => ({ video: a.video, id: a.id })) });
}

export function reiniciarFila(): void {
  lojaFila.definir({ origem: 'tabela', alvos: [] });
}
