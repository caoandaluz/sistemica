import type { EstadoRevisao, MotivoBackup, Posicao, VideoId } from './tipos';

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

/** O motivo de cada backup em português (contrato 3.5). */
export const ROTULO_MOTIVO_BACKUP: Record<MotivoBackup, string> = {
  abertura: 'Abertura do projeto',
  periodico: 'Periódico',
  'antes-importacao': 'Antes de importar',
  'antes-esquema': 'Antes de aplicar esquema',
  'antes-restauracao': 'Antes de restaurar',
  manual: 'Manual',
  danificado: 'Banco danificado',
};

/** Motivo do só leitura por cadeia de hash quebrada (contrato 1.8, g); o único com restauração guiada ao reabrir. */
export const MOTIVO_CADEIA_QUEBRADA = 'O registro de mudanças não confere.';
