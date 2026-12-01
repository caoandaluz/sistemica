// O que o principal usa de `exportar.qdpx` (contrato 2.10 e 4, v1.9): a entrada do trabalho (zod estrito), o nome
// sugerido e as constantes. Sem o montador nem o zip: eles só entram na thread (`qdpx.ts`).
import { z } from 'zod';
import { dataLocal } from '../compartilhado/datas';

/** O tipo do trabalho no registro (`TRABALHOS`). */
export const TRABALHO_QDPX = 'exportar-qdpx';
/** O rótulo do progresso (`tarefa.progresso`). */
export const ROTULO_QDPX = 'Exportando o QDPX';
/** O nome da cópia instantânea na pasta do trabalho. */
export const NOME_COPIA_QDPX = 'copia.sqlite';

/**
 * Entrada do trabalho: só a hora da exportação, que vira a data das entradas do zip (o `project.qde` não leva data
 * nenhuma, contrato 2.10).
 */
export const EntradaQdpxZ = z.object({ exportadoEm: z.string().datetime() }).strict();
export type EntradaQdpx = z.infer<typeof EntradaQdpxZ>;

/** `Sistemica - QDPX - AAAA-MM-DD - e<n>` (sem extensão; a data no fuso local). */
export function nomeSugeridoQdpx(agora: Date, ultimoEvento: number): string {
  return `Sistemica - QDPX - ${dataLocal(agora)} - e${ultimoEvento}`;
}
