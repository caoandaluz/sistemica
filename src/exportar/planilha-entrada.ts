// O que o principal usa de `exportar.planilha` (contrato 2.8 e 4, v1.9): a entrada (zod estrito), o nome sugerido, a
// mensagem da vista com alvo inexistente e as constantes do trabalho. Sem os gravadores: o ExcelJS e o SheetJS só
// entram na thread (`planilha.ts`).
import { z } from 'zod';
import { dataLocal } from '../compartilhado/datas';
import { AlvoZ } from '../compartilhado/operacoes';
import type { EntradaExportarPlanilha, VistaExportada } from '../compartilhado/tipos';

/** O tipo do trabalho no registro (`TRABALHOS`). */
export const TRABALHO_PLANILHA = 'exportar-planilha';
/** O rótulo do progresso (`tarefa.progresso`). */
export const ROTULO_PLANILHA = 'Exportando a tabela mestre';
/** O nome da cópia instantânea na pasta do trabalho. */
export const NOME_COPIA = 'copia.sqlite';

/** Até 5.000 alvos, sem repetição, na ordem da vista; descrição do filtro até 1.000 caracteres (contrato 4, v1.9). */
export const VistaExportadaZ = z
  .object({
    alvos: z.array(AlvoZ).min(1).max(5000),
    descricao: z.string().max(1000),
  })
  .strict()
  .refine((v) => new Set(v.alvos.map((a) => `${a.video}:${a.id}`)).size === v.alvos.length, { path: ['alvos'], message: 'alvo repetido' }) satisfies z.ZodType<VistaExportada>;

/** Entrada de `exportar.planilha` (zod estrito): `separador` só no csv. */
export const EntradaPlanilhaZ = z
  .object({
    formato: z.enum(['xlsx', 'csv', 'ods']),
    separador: z.enum([';', ',']).optional(),
    vista: VistaExportadaZ.optional(),
  })
  .strict()
  .refine((e) => e.separador === undefined || e.formato === 'csv', { path: ['separador'], message: 'separador só no csv' }) satisfies z.ZodType<EntradaExportarPlanilha>;

export type EntradaPlanilha = z.infer<typeof EntradaPlanilhaZ>;

/**
 * A recusa da exportação (alvo da vista que não é linha da tabela mestre: não existe, ou é um excluído), em português,
 * com até 20 rótulos e nenhum texto de comentário.
 */
export function mensagemVistaInexistente(rotulos: readonly string[]): string {
  const lista = rotulos.slice(0, 20).join(', ') + (rotulos.length > 20 ? ` e mais ${rotulos.length - 20}` : '');
  return rotulos.length === 1
    ? `A vista tem um comentário que não está na tabela mestre deste projeto (${lista}). Nada foi exportado.`
    : `A vista tem ${rotulos.length} comentários que não estão na tabela mestre deste projeto (${lista}). Nada foi exportado.`;
}

/** `Sistemica - tabela mestre - AAAA-MM-DD - e<n>[ - vista filtrada]` (sem extensão; a data no fuso local). */
export function nomeSugeridoPlanilha(agora: Date, ultimoEvento: number, vista: boolean): string {
  return `Sistemica - tabela mestre - ${dataLocal(agora)} - e${ultimoEvento}${vista ? ' - vista filtrada' : ''}`;
}
