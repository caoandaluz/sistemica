import type { Alvo } from '../../compartilhado/tipos';

/** Vizinhos do alvo na ordem visível da Tabela mestre. Fora da vista, anterior e próximo são nulos. */
export function vizinhos(vista: Alvo[], atual: Alvo): { anterior: Alvo | null; proximo: Alvo | null } {
  const i = vista.findIndex((a) => a.video === atual.video && a.id === atual.id);
  if (i < 0) return { anterior: null, proximo: null };
  return { anterior: vista[i - 1] ?? null, proximo: vista[i + 1] ?? null };
}
