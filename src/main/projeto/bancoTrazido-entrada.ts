// O que o principal usa do trabalho `banco-trazido` (contrato 1.5, "Pacote com o trabalho", v1.9, e 4.3; D4 = A, Fable
// I11): o tipo do trabalho, a entrada (zod estrito) e a forma do resultado, sem a montagem (que só entra na thread,
// `bancoTrazido.ts`). A thread que cai (sem memória, por exemplo, com um banco feito para isso) ou que
// para de avançar recusa o pacote (`invalido`), em vez de virar falha de disco (`bancoTrazido-na-thread.ts`, só do
// principal).
import { z } from 'zod';
import { InfoPacoteZ } from './pacote-formato';

/** O tipo do trabalho no registro (`TRABALHOS`). */
export const TRABALHO_BANCO_TRAZIDO = 'banco-trazido';
/** O rótulo do progresso (`tarefa.progresso`). */
export const ROTULO_BANCO_TRAZIDO = 'Conferindo o banco do pacote';

/**
 * A entrada: a pasta provisória da instalação (`<idProjeto>.instalando`, com `manifesto.json` e `origem/`), o banco
 * trazido já extraído, o destino do banco montado (o `projeto.sqlite` da pasta provisória), o `trabalho/info.json` lido e
 * o `idProjeto` do manifesto.
 */
export const EntradaBancoTrazidoZ = z
  .object({
    pastaProjeto: z.string().min(1),
    trazido: z.string().min(1),
    destino: z.string().min(1),
    info: InfoPacoteZ,
    idProjeto: z.string().regex(/^[a-z0-9-]{8,64}$/),
  })
  .strict();
export type EntradaBancoTrazido = z.infer<typeof EntradaBancoTrazidoZ>;

/** Montado em `destino`, ou a recusa em português (sem texto de comentário), como dado. */
export type ResultadoBancoTrazido = { ok: true } | { recusa: string };

/** A thread caiu ou parou de avançar no meio da conferência: o pacote é recusado. */
export const MENSAGEM_TRAZIDO_INTERROMPIDO = 'A conferência do banco de trabalho do pacote parou no meio (banco grande demais ou feito para travar o programa).';
