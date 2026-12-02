// O que o Livro de códigos guarda ao sair da tela: a busca e o código cuja lista "N comentários" está aberta. Voltar da
// Ficha (aberta por essa lista) reencontra a tela como estava. Abrir um projeto recomeça do zero.
import { aoAbrirProjeto } from '../estado/app';
import { criarLoja } from '../estado/loja';
import type { Destino } from '../estado/navegacao';

export const lojaLivro = criarLoja<{
  busca: string;
  listaDe: string | null;
  /** O destino de navegação cujo `foco` já foi tratado (o objeto é o mesmo ao voltar da Ficha): a chegada vale uma vez. */
  destinoTratado: Destino | null;
}>({ busca: '', listaDe: null, destinoTratado: null });

export function reiniciarLivro(): void {
  lojaLivro.definir({ busca: '', listaDe: null, destinoTratado: null });
}

aoAbrirProjeto(reiniciarLivro);
