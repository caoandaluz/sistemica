// O formato do pacote do projeto (contrato 1.5): a lista fechada da origem, os tetos (uma fonte só, para a ida e a volta)
// e o `trabalho/info.json`. Módulo folha, sem importar nada do projeto: `pacote.ts` o reexporta, e a exportação, as
// checagens, a reconstrução e o banco trazido o importam sem criar ciclo com a instalação.
import { z } from 'zod';

const MiB = 1024 * 1024;
const GiB = 1024 * MiB;

/** Os arquivos de `origem/`, na ordem da lista fechada do contrato 1.5. */
export const ARQUIVOS_ORIGEM = [
  'corpus_comentarios.csv', 'mestre.jsonl', 'mestre.csv', 'codigos.json', 'mapa-dos-videos.json', 'transcricao-L.json',
  'transcricao-E.json', 'momentos-nao-casados.json', 'grupos-verificar.json', 'livro-de-codigos.md',
] as const;

/**
 * Tetos do contrato 1.5, nos bytes descompactados de fato. O do manifesto é nosso (o contrato só o põe no total). (v1.9)
 * `banco` e `info` são os de `trabalho/projeto.sqlite` e `trabalho/info.json`; a exportação confere os mesmos.
 */
export const TETOS = {
  entradas: 64,
  manifesto: 1 * MiB,
  origem: 64 * MiB,
  video: 2 * GiB,
  banco: 512 * MiB,
  info: 1 * MiB,
  total: 3 * GiB,
} as const;

/** `trabalho/info.json` (contrato 1.5, zod estrito). */
export const InfoPacoteZ = z
  .object({
    formato: z.literal(1),
    versaoPrograma: z.string().min(1).max(100),
    exportadoEm: z.string().datetime(),
    comVideos: z.boolean(),
    idProjeto: z.string().regex(/^[a-z0-9-]{8,64}$/),
    ultimoEvento: z.number().int().positive(),
    hashUltimoEvento: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();
export type InfoPacote = z.infer<typeof InfoPacoteZ>;
