// Recusa dos canais que gravam (contrato 4), com a pilha de desfazer do projeto. Um canal que espera (o backup
// `antes-esquema` na fila) pode terminar com o projeto já fechado: então a pilha é a vazia, sem ler a conexão fechada,
// e o motivo da recusa chega à interface em vez de um erro genérico (revisão final da Etapa 3).
import type { PilhaEstado, Recusa } from '../compartilhado/tipos';

export const PILHA_VAZIA: PilhaEstado = { desfazer: null, refazer: null, ultimoLoteEm: null };

/** O que a recusa precisa do projeto: a pilha e a conexão. */
type ComPilha<B> = { pilha: { estado(banco: B): PilhaEstado }; banco: B };

/** Recusa com a pilha de `p` se ele ainda é o projeto aberto (`aberto`); senão, com a pilha vazia. */
export function recusaDoProjeto<B>(motivo: string, p: ComPilha<B>, aberto: boolean): Recusa {
  return { recusado: true, motivo, pilha: aberto ? p.pilha.estado(p.banco) : PILHA_VAZIA };
}
