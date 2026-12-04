import { Writable } from 'node:stream';
import ExcelJS from 'exceljs';
import { escaparXlsx, formaNaPlanilha, type Aba } from './modelo';

/** Avisa quantas linhas a mais foram escritas: a cada `LINHAS_POR_AVANCO` e no fim de cada aba (progresso do trabalho). */
export type Avancar = (linhas: number) => void;
/** De quantas em quantas linhas o gravador avisa o progresso (e o trabalho olha o pedido de cancelar). */
export const LINHAS_POR_AVANCO = 500;

const ARIAL: Partial<ExcelJS.Font> = { name: 'Arial', size: 10 };
const ARIAL_NEGRITO: Partial<ExcelJS.Font> = { name: 'Arial', size: 10, bold: true };
const TITULO: Partial<ExcelJS.Font> = { name: 'Arial', size: 12, bold: true };
const NOTA: Partial<ExcelJS.Font> = { name: 'Arial', size: 9, italic: true };
const FUNDO_CABECALHO: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8E6DF' } };
const QUEBRA_TOPO: Partial<ExcelJS.Alignment> = { wrapText: true, vertical: 'top' };
const QUEBRA_CENTRO: Partial<ExcelJS.Alignment> = { wrapText: true, vertical: 'middle' };

function escreverAba(wb: ExcelJS.stream.xlsx.WorkbookWriter, aba: Aba, avancar?: Avancar): void {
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
      c.value = typeof v === 'object' ? { formula: v.formula, result: v.valor } : typeof v === 'string' ? escaparXlsx(formaNaPlanilha(v, 'xlsx')) : v;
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
    if (n % LINHAS_POR_AVANCO === 0) avancar?.(LINHAS_POR_AVANCO);
  });
  if (aba.filtro) ws.autoFilter = aba.filtro;
  ws.commit();
  avancar?.(aba.linhas.length % LINHAS_POR_AVANCO);
}

/**
 * O xlsx das abas (contrato 2.8): como a v1.4, mais as colunas novas e a aba oculta `_sistemica`. Grava em fluxo
 * (ExcelJS `WorkbookWriter`) e devolve os bytes; quem grava o arquivo é o principal. Texto vai sempre como célula de
 * texto, intacto (o ExcelJS só trata como fórmula um objeto `{ formula }`); as fórmulas de Contagens são do programa.
 */
export async function gerarXlsx(abas: Aba[], avancar?: Avancar): Promise<Uint8Array> {
  const partes: Buffer[] = [];
  const saida = new Writable({
    write(parte: Buffer, _codificacao, pronto) {
      partes.push(parte);
      pronto();
    },
  });
  const terminou = new Promise<void>((pronto, falhou) => {
    saida.on('finish', pronto);
    saida.on('error', falhou);
  });
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: saida, useStyles: true, useSharedStrings: true });
  for (const aba of abas) escreverAba(wb, aba, avancar);
  await wb.commit();
  await terminou;
  return Buffer.concat(partes);
}
