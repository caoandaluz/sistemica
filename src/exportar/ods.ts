import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import * as XLSX from 'xlsx';
import type { Banco } from '../main/db/abrir';
import { comCopia, lerMarca, lerModelo, type Aba } from './modelo';

export const FRASE_FORMULAS = 'São fórmulas sobre a aba Comentários: mudam se a aba for editada.';
export const FRASE_ODS = 'Neste arquivo ods são números fixos, calculados na exportação: não mudam se a aba Comentários for editada.';

function paraFolha(aba: Aba): XLSX.WorkSheet {
  const f: XLSX.WorkSheet = {};
  let maxC = 0;
  aba.linhas.forEach((linha, r) => {
    linha.forEach((v, c) => {
      if (v === null || v === '') return;
      const ref = XLSX.utils.encode_cell({ r, c });
      // Fórmula entra só como valor: o SheetJS grava referência a outra aba (`Comentários!$A$2`) em sintaxe que o ODF não aceita.
      // Texto sempre como string (t: 's'), mesmo que comece com "=": nunca vira fórmula.
      f[ref] = typeof v === 'string' ? { t: 's', v } : typeof v === 'number' ? { t: 'n', v } : { t: 'n', v: v.valor };
      if (c > maxC) maxC = c;
    });
  });
  f['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(aba.linhas.length - 1, 0), c: maxC } });
  return f;
}

/**
 * Exporta para ods com o SheetJS (o ExcelJS não grava ods). Só valores (as fórmulas de Contagens viram números), sem estilos. O gravador de ods do SheetJS
 * não tem como ocultar abas: `_sistemica` sai visível.
 */
export async function exportarOds(banco: Banco, destino: string): Promise<void> {
  const abas = comCopia(banco, (copia) => lerModelo(copia, lerMarca(copia)));
  // no ods, Contagens vai com números fixos: a "Leia primeiro" não pode dizer que são fórmulas
  for (const aba of abas)
    for (const linha of aba.linhas)
      linha.forEach((v, i) => {
        if (typeof v === 'string' && v.includes(FRASE_FORMULAS)) linha[i] = v.replace(FRASE_FORMULAS, FRASE_ODS);
      });
  const wb = XLSX.utils.book_new();
  for (const aba of abas) XLSX.utils.book_append_sheet(wb, paraFolha(aba), aba.nome);
  const bytes = XLSX.write(wb, { bookType: 'ods', type: 'buffer' }) as Buffer;
  mkdirSync(dirname(destino), { recursive: true });
  const parcial = `${destino}.parcial`;
  try {
    writeFileSync(parcial, bytes);
    renameSync(parcial, destino);
  } catch (e) {
    rmSync(parcial, { force: true });
    throw e;
  }
}
