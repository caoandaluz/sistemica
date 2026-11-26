export type VideoId = 'L' | 'E';

/** Ids do YouTube usados no CSV do corpus (o mestre.jsonl usa L e E). */
export const ID_YOUTUBE: Record<VideoId, string> = { L: 'eQu9JgSWQkQ', E: 'uZIhM5ARXNs' };
export const VIDEO_POR_ID_YOUTUBE: Record<string, VideoId> = { eQu9JgSWQkQ: 'L', uZIhM5ARXNs: 'E' };

export type Comentario = {
  video: VideoId;
  id: string;
  tipo: 'comentario' | 'resposta';
  /** Id do comentário pai (só nas respostas). */
  pai: string | null;
  autor: string;
  data: string;
  curtidas: number;
  texto: string;
  /** Motivo da exclusão; vazio se o comentário entra na análise. */
  exclusao: string;
  /** possivel_acao_coordenada = "sim" no corpus. */
  coordenada: boolean;
  autoresMesmoTexto: number;
  amostra: string;
};

export type AplicacaoOrigem = {
  codigo: string;
  citacao: string;
  fonte: string;
  regra: string;
  trecho_video: string;
};

export type Momento = { tempo: string; texto: string; base: string };

export type RegistroMestre = {
  video: VideoId;
  id: string;
  codigos: AplicacaoOrigem[];
  atores: string[];
  posicao: string;
  ironia: string;
  origem: string;
  regra_posicao: string;
  trecho_video_posicao: string;
  nota: string;
  momento_video: Momento[];
  duvida: string;
  historico: unknown[];
  origem_registro: string;
  atores_por_regra?: Record<string, string> | undefined;
  harmonizacao?: unknown;
  extracheck?: unknown;
  texto?: string | undefined;
  rodada?: unknown;
};

export type Marca = 'recuperado' | 'so-legenda' | `lingua:${string}`;

/** Tempos em segundos. */
export type Segmento = { id: number; inicio: number; fim: number; texto: string; marcas: Marca[] };

export type MomentoNaoCasado = { video: VideoId; id: string; ordem: number; tempo: string; base: string };

export type Estatisticas = {
  comentarios: number;
  porVideo: Record<VideoId, number>;
  aplicacoes: number;
  paresDistintos: number;
  comR17: number;
  comDuvida: number;
  comMomento: number;
  seisOuMais: number;
};
