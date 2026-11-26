import type { EstadoRevisao, Posicao, VideoId } from './tipos';

export const ROTULO_ESTADO: Record<EstadoRevisao, string> = {
  nao_revisado: 'Não revisado',
  analisar: 'Analisar',
  nao_confiavel: 'Não confiável',
  confiavel: 'Confiável',
  analisado: 'Analisado',
};

export const ROTULO_POSICAO: Record<Posicao, string> = {
  A: 'alinhado',
  C: 'contrário',
  I: 'indeterminado',
};

export const ROTULO_VIDEO: Record<VideoId, string> = { L: 'Laje', E: 'Eduardo' };

/** Laje e Eduardo distinguidos por cor e por rótulo (C4). */
export const COR_VIDEO: Record<VideoId, string> = { L: '#2f6fb3', E: '#b3562f' };
