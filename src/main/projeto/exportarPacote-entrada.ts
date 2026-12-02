// O que o principal usa de `projeto.exportarPacote` e `projeto.tamanhoPacote` (contrato 1.5, "Pacote com o trabalho", e
// 4, v1.9; D4 = A): a entrada do canal e a do trabalho (zod estrito), o `trabalho/info.json` (zod estrito, que a volta
// também usa), o nome sugerido, a estimativa do tamanho (só `stat`) e as constantes do trabalho. Sem o yazl e sem as
// conferências do banco: o zip só se monta na thread (`exportarPacote.ts`).
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { dataLocal } from '../../compartilhado/datas';
import { ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { VideoId } from '../../compartilhado/tipos';
import type { Marca } from '../../exportar/modelo';
import { ARQUIVOS_ORIGEM } from './pacote-formato';

export { InfoPacoteZ, type InfoPacote } from './pacote-formato';

/** O tipo do trabalho no registro (`TRABALHOS`). */
export const TRABALHO_PACOTE = 'pacote-projeto';
/** O rótulo do progresso (`tarefa.progresso`). */
export const ROTULO_PACOTE = 'Exportando o pacote do projeto';
/** O nome da cópia instantânea do banco na pasta do trabalho. */
export const NOME_COPIA_PACOTE = 'copia.sqlite';

/** Entrada de `projeto.exportarPacote` (zod estrito). */
export const ExportarPacoteZ = z.object({ comVideos: z.boolean() }).strict();

/** Entrada do trabalho `pacote-projeto`, montada pelo principal (a cópia instantânea fica na pasta do trabalho). */
export const TrabalhoPacoteZ = z
  .object({
    pastaProjeto: z.string().min(1),
    destinoParcial: z.string().min(1),
    comVideos: z.boolean(),
    versao: z.string().min(1).max(100),
    exportadoEm: z.string().datetime(),
  })
  .strict();
export type EntradaTrabalhoPacote = z.infer<typeof TrabalhoPacoteZ>;

/** O que o trabalho devolve: o pacote gravado no `.parcial` (com o tamanho e a marca da cópia), ou a recusa em português. */
export type ResultadoPacote = { ok: true; bytes: number; marca: Marca } | { recusa: string };

/** Com vídeos e um deles indisponível neste computador (contrato 1.5: com `comVideos`, os dois vídeos têm de vir). */
export function mensagemVideoIndisponivel(v: VideoId): string {
  return `O vídeo ${ROTULO_VIDEO[v]} não está disponível neste computador. Exporte o pacote sem os vídeos.`;
}

/** Um arquivo do projeto (manifesto, origem, vídeo) não se leu (código `ELEITURA` da thread; revisão dos Steps 1 a 3, M3). */
export const MENSAGEM_PACOTE_LEITURA = 'Não foi possível ler os arquivos do projeto. Feche outros programas que estejam usando a pasta do projeto e tente de novo.';

/** Falta espaço no disco para a cópia instantânea ou para o pacote (o principal vê o código do erro, não a thread). */
export const MENSAGEM_PACOTE_ESPACO = 'Falta espaço livre no disco para gerar o pacote. Libere espaço e tente de novo.';

/** `Sistemica - projeto - AAAA-MM-DD - e<n>[ - com vídeos]` (sem extensão; a data no fuso local). */
export function nomeSugeridoPacote(agora: Date, ultimoEvento: number, comVideos: boolean): string {
  return `Sistemica - projeto - ${dataLocal(agora)} - e${ultimoEvento}${comVideos ? ' - com vídeos' : ''}`;
}

const tamanho = async (arquivo: string): Promise<number> => {
  try {
    return (await stat(arquivo)).size;
  } catch {
    return 0;
  }
};

/**
 * `projeto.tamanhoPacote` (contrato 4, v1.9): a soma de `manifesto.json`, `origem/*` e o tamanho atual do banco e, em
 * `comVideos`, mais os vídeos disponíveis. Estimativa, sem compressão; só `stat`, sem ler o banco nem copiar.
 */
export async function tamanhoDoPacote(pasta: string, videoDisponivel: Readonly<Record<VideoId, boolean>>): Promise<{ semVideos: number; comVideos: number }> {
  const [manifesto, banco, ...origem] = await Promise.all([
    tamanho(join(pasta, 'manifesto.json')),
    tamanho(join(pasta, 'projeto.sqlite')),
    ...ARQUIVOS_ORIGEM.map((n) => tamanho(join(pasta, 'origem', n))),
  ]);
  const videos = await Promise.all((['L', 'E'] as const).map((v) => (videoDisponivel[v] ? tamanho(join(pasta, 'midia', `video-${v}.mp4`)) : 0)));
  const semVideos = manifesto! + banco! + origem.reduce((s, n) => s + n, 0);
  return { semVideos, comVideos: semVideos + videos.reduce((s, n) => s + n, 0) };
}
