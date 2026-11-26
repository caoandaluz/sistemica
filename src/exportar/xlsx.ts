import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import ExcelJS from 'exceljs';
import type { Banco } from '../main/db/abrir';
import { comCopia, lerModelo, type Aba, type Marca } from './modelo';

export type OpcoesXlsx = Marca;

const ARIAL: Partial<ExcelJS.Font> = { name: 'Arial', size: 10 };
const ARIAL_NEGRITO: Partial<ExcelJS.Font> = { name: 'Arial', size: 10, bold: true };
const TITULO: Partial<ExcelJS.Font> = { name: 'Arial', size: 12, bold: true };
const NOTA: Partial<ExcelJS.Font> = { name: 'Arial', size: 9, italic: true };
const FUNDO_CABECALHO: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8E6DF' } };
const QUEBRA_TOPO: Partial<ExcelJS.Alignment> = { wrapText: true, vertical: 'top' };
const QUEBRA_CENTRO: Partial<ExcelJS.Alignment> = { wrapText: true, vertical: 'middle' };

function escreverAba(wb: ExcelJS.stream.xlsx.WorkbookWriter, aba: Aba): void {
  const ws = wb.addWorksheet(aba.nome, {
    state: aba.oculta ? 'hidden' : 'visible',
    views: aba.congelar > 0 ? [{ state: 'frozen', xSplit: 0, ySplit: aba.congelar }] : [],
  });
  ws.columns = aba.larguras.map((width) => ({ width }));
  const notas = new Set(aba.notas ?? []);
  aba.linhas.forEach((valores, i) => {
    const n = i + 1;
    const linha = ws.getRow(n);
    valores.forEach((v, j) => {
      if (v === null || v === '') return;
      const c = linha.getCell(j + 1);
      // Texto é sempre texto: o ExcelJS só trata como fórmula um objeto { formula }, nunca uma cadeia que comece com "=".
      c.value = typeof v === 'object' ? { formula: v.formula, result: v.valor } : v;
      if (aba.estilo === 'leia') {
        c.font = n === 1 && !aba.oculta ? TITULO : ARIAL;
        c.alignment = QUEBRA_TOPO;
      } else if (n <= (aba.estilo === 'contagens' ? 1 : aba.congelar) && aba.estilo === 'tabela') {
        c.font = ARIAL_NEGRITO; c.fill = FUNDO_CABECALHO; c.alignment = QUEBRA_CENTRO;
      } else if (aba.estilo === 'contagens' && n === 1) {
        c.font = ARIAL_NEGRITO; c.fill = FUNDO_CABECALHO; c.alignment = { wrapText: true };
      } else if (notas.has(n)) {
        c.font = NOTA;
      } else if (aba.estilo === 'contagens' && n === 2 && j === 1) {
        c.font = ARIAL_NEGRITO;
      } else {
        c.font = ARIAL;
      }
      if (aba.percentual && n >= aba.percentual.de && n <= aba.percentual.ate && aba.percentual.colunas.includes(j + 1)) c.numFmt = '0.0%';
    });
    linha.commit();
  });
  if (aba.filtro) ws.autoFilter = aba.filtro;
  ws.commit();
}

/**
 * Exporta o banco para xlsx, como a v1.4 mais as colunas do Sistemica. Lê de uma cópia instantânea do banco (nunca da conexão viva),
 * grava em fluxo (ExcelJS WorkbookWriter) num arquivo `.parcial` e só então dá o nome final.
 */
export async function exportarXlsx(banco: Banco, destino: string, opcoes: OpcoesXlsx): Promise<void> {
  const abas = comCopia(banco, (copia) => lerModelo(copia, opcoes));
  mkdirSync(dirname(destino), { recursive: true });
  const parcial = `${destino}.parcial`;
  rmSync(parcial, { force: true });
  try {
    const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: parcial, useStyles: true, useSharedStrings: true });
    for (const aba of abas) escreverAba(wb, aba);
    await wb.commit();
    renameSync(parcial, destino);
  } catch (e) {
    rmSync(parcial, { force: true });
    throw e;
  }
}
