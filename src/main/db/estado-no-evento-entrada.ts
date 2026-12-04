// O que o principal usa do trabalho `montar-estado` (contrato 2.3 e 1.5, v1.9): o tipo do trabalho, a entrada (zod
// estrito) e a forma do resultado. Sem a montagem: `criar.ts` e o resto só entram na thread (`estado-no-evento.ts`).
import { z } from 'zod';

/** O tipo do trabalho no registro (`TRABALHOS`). */
export const TRABALHO_MONTAR_ESTADO = 'montar-estado';

/** Um evento pelo número e pelo hash: a montagem só vale se a cópia tem esse evento com esse hash (revisão, Fable I2). */
export const MarcaEventoZ = z
  .object({ n: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER), hash: z.string().regex(/^[0-9a-f]{64}$/) })
  .strict();
export type MarcaEvento = z.infer<typeof MarcaEventoZ>;

/**
 * A entrada do trabalho: a pasta do projeto (origem e manifesto), a cópia do banco de onde se monta, o evento até onde
 * (nulo: todos), o destino do banco montado, se copia o registro e se a cópia é de confiança (o banco do próprio projeto)
 * ou não (o banco trazido num pacote, Tarefa 4).
 */
export const EntradaMontarEstadoZ = z
  .object({
    pastaProjeto: z.string().min(1),
    copiaViva: z.string().min(1),
    ate: MarcaEventoZ.nullable(),
    destino: z.string().min(1),
    comRegistro: z.boolean(),
    confiavel: z.boolean(),
  })
  .strict();
export type EntradaMontarEstado = z.infer<typeof EntradaMontarEstadoZ>;

/** O resultado: montado, ou a recusa em português (um evento que não se aplica, a cópia fora do formato), como dado. */
export type ResultadoMontarEstado = { ok: true } | { recusa: string };
