// O que o principal usa de `reconstruir.conferir` (contrato 4, v1.9): o tipo do trabalho, o rótulo do progresso, os
// nomes dos arquivos, a entrada (zod estrito) e a forma do resultado. Sem a montagem: `criar.ts` e o resto só entram na
// thread (`reconstruir.ts`).
import { z } from 'zod';

/** O tipo do trabalho no registro (`TRABALHOS`). */
export const TRABALHO_RECONSTRUIR = 'reconstruir-conferir';
/** O rótulo do progresso (`tarefa.progresso`). */
export const ROTULO_RECONSTRUIR = 'Conferindo com a origem';
/** A cópia instantânea do banco vivo, na pasta do trabalho. */
export const NOME_COPIA_RECONSTRUIR = 'copia.sqlite';
/** O banco montado, na pasta guardada da reconstrução (`sistemica-reconstruir-*`). */
export const NOME_RECONSTRUIDO = 'reconstruido.sqlite';
/** No máximo tantas diferenças voltam (contrato 4). */
export const LIMITE_DIFERENCAS = 50;

/**
 * A entrada do trabalho: a pasta do projeto (origem e manifesto) e o destino do banco montado (na pasta guardada, que o
 * principal cria e apaga). A cópia instantânea do banco vivo fica na pasta do trabalho, com o nome `NOME_COPIA_RECONSTRUIR`.
 */
export const EntradaReconstruirZ = z.object({ pastaProjeto: z.string().min(1), destino: z.string().min(1) }).strict();
export type EntradaReconstruir = z.infer<typeof EntradaReconstruirZ>;

/** O que o trabalho devolve ao principal. */
export type ResultadoConferencia = {
  igual: boolean;
  /** No máximo `LIMITE_DIFERENCAS`; os valores só das colunas codificadas ou curtas (só voltam à interface, nunca ao registro). */
  diferencas: string[];
  /** Havia mais diferenças do que as `LIMITE_DIFERENCAS` mostradas (revisão da Tarefa 5, Fable M2 / Opus M-1). */
  truncado: boolean;
  /**
   * O banco montado pode substituir o atual [C1]: houve diferença, a origem confere com o manifesto, todos os eventos se
   * aplicaram, a cadeia dele confere e o `integrity_check` dele deu `ok`.
   */
  substituivel: boolean;
  /** O último evento da cópia do banco vivo (o número e o hash): a conferência vale só enquanto ele for o último. */
  evento: number;
  hash: string;
  /** SHA-256 do banco montado, quando substituível. */
  sha256: string | null;
};
