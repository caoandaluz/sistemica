// O que o principal usa de `historico.exportar` (contrato 4, v1.9): a entrada (zod estrito), o nome sugerido, as
// colunas, o corte das células e as constantes do trabalho. Sem os gravadores: o ExcelJS só entra na thread
// (`registro.ts`).
import { z } from 'zod';
import { dataLocal } from '../compartilhado/datas';
import { FiltroHistoricoZ } from '../main/db/historico';

/** O tipo do trabalho no registro (`TRABALHOS`). */
export const TRABALHO_REGISTRO = 'exportar-registro';
/** O rótulo do progresso (`tarefa.progresso`). */
export const ROTULO_REGISTRO = 'Exportando o registro';
/** O nome da cópia instantânea na pasta do trabalho. */
export const NOME_COPIA_REGISTRO = 'copia.sqlite';

/** As colunas do registro exportado (contrato 4, `historico.exportar`), nesta ordem. */
export const COLUNAS_REGISTRO = ['Nº', 'Lote', 'Data e hora', 'Pessoa', 'Tipo', 'Alvo', 'Antes', 'Depois', 'Motivo', 'Descrição do lote', 'Desfaz o lote', 'Hash'] as const;

/** Célula do registro acima deste tamanho (unidades UTF-16) é cortada (contrato 4). */
export const LIMITE_CELULA_REGISTRO = 32_000;
/** A marca de célula cortada, contada dentro do limite. */
export const MARCA_CORTE_REGISTRO = '… (cortado)';

/** Entrada de `historico.exportar` (e do trabalho), zod estrito. */
export const EntradaRegistroZ = z.object({ filtro: FiltroHistoricoZ, formato: z.enum(['xlsx', 'csv']) }).strict();
export type EntradaRegistro = z.infer<typeof EntradaRegistroZ>;

const segmentador = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * Texto acima de `LIMITE_CELULA_REGISTRO` unidades UTF-16 é cortado por grafema (nunca no meio de um) e termina com
 * `MARCA_CORTE_REGISTRO`, contada dentro do limite. Texto que cabe fica igual.
 */
export function cortarCelulaRegistro(s: string): string {
  if (s.length <= LIMITE_CELULA_REGISTRO) return s;
  const cabe = LIMITE_CELULA_REGISTRO - MARCA_CORTE_REGISTRO.length;
  let fim = 0;
  for (const { segment, index } of segmentador.segment(s)) {
    if (index + segment.length > cabe) break;
    fim = index + segment.length;
  }
  return s.slice(0, fim) + MARCA_CORTE_REGISTRO;
}

/** `Sistemica - registro - AAAA-MM-DD - e<n>` (sem extensão; a data no fuso local). */
export function nomeSugeridoRegistro(agora: Date, ultimoEvento: number): string {
  return `Sistemica - registro - ${dataLocal(agora)} - e${ultimoEvento}`;
}
