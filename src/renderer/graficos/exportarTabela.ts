// Exportar a tabela de um quadro em xlsx ou csv (contrato 4, `exportar.tabela`, v1.8). Os limites do canal são
// conferidos aqui antes de mandar: até 5.000 linhas e 100 colunas; texto de célula até 500 caracteres e cabeçalho até
// 200, cortados por grafema; número que não é finito vira célula vazia. Título e rodapé levam o recorte.
import type { CelulaExportada, ResultadoExportar } from '../../compartilhado/tipos';
import { api } from '../api';
import { cortarEmUnidades } from './texto';

export const MAX_LINHAS = 5000;
export const MAX_COLUNAS = 100;
const MAX_CELULA = 500;
const MAX_CABECALHO = 200;

export type TabelaExportavel = { colunas: string[]; linhas: CelulaExportada[][] };

function celula(c: CelulaExportada): CelulaExportada {
  if (typeof c === 'number') return Number.isFinite(c) ? c : null;
  if (typeof c === 'string') return cortarEmUnidades(c, MAX_CELULA);
  return null;
}

/** Manda a tabela ao principal (diálogo de salvar). `{ erro: 'cancelado' }` se o diálogo foi fechado. */
export async function exportarTabela(p: { nome: string; formato: 'xlsx' | 'csv'; titulo: string; rodape: string } & TabelaExportavel): Promise<ResultadoExportar> {
  const canal = api()?.exportar?.tabela;
  if (!canal) return { erro: 'Sem ligação com o programa.' };
  if (p.linhas.length > MAX_LINHAS) return { erro: `A tabela tem mais de ${MAX_LINHAS.toLocaleString('pt-BR')} linhas e não pode ser exportada.` };
  if (p.colunas.length > MAX_COLUNAS) return { erro: `A tabela tem mais de ${MAX_COLUNAS} colunas e não pode ser exportada.` };
  const n = p.colunas.length;
  const linhas = p.linhas.map((l) => Array.from({ length: n }, (_, i) => celula(l[i] ?? null)));
  try {
    return await canal({
      nome: p.nome,
      formato: p.formato,
      titulo: p.titulo,
      rodape: p.rodape,
      colunas: p.colunas.map((c) => cortarEmUnidades(c, MAX_CABECALHO)),
      linhas,
    });
  } catch {
    return { erro: 'Não foi possível exportar a tabela. Tente de novo.' };
  }
}
