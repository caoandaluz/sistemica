import * as XLSX from 'xlsx';
import { formaNaPlanilha, type Aba } from './modelo';
import { LINHAS_POR_AVANCO, type Avancar } from './xlsx';

export const FRASE_FORMULAS = 'São fórmulas sobre a aba Comentários: mudam se a aba for editada.';
export const FRASE_ODS = 'Neste arquivo ods são números fixos, calculados na exportação: não mudam se a aba Comentários for editada.';

function paraFolha(aba: Aba, avancar?: Avancar): XLSX.WorkSheet {
  const f: XLSX.WorkSheet = {};
  let maxC = 0;
  aba.linhas.forEach((linha, r) => {
    if (r > 0 && r % LINHAS_POR_AVANCO === 0) avancar?.(LINHAS_POR_AVANCO);
    linha.forEach((v, c) => {
      if (v === null || v === '') return;
      const ref = XLSX.utils.encode_cell({ r, c });
      // Fórmula entra só como valor: o SheetJS grava referência a outra aba (`Comentários!$A$2`) em sintaxe que o ODF não aceita.
      // Texto sempre como string (t: 's'), mesmo que comece com "=": nunca vira fórmula.
      f[ref] = typeof v === 'string' ? { t: 's', v: formaNaPlanilha(v, 'ods') } : typeof v === 'number' ? { t: 'n', v } : { t: 'n', v: v.valor };
      if (c > maxC) maxC = c;
    });
  });
  f['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(aba.linhas.length - 1, 0), c: maxC } });
  avancar?.(aba.linhas.length - Math.floor(Math.max(aba.linhas.length - 1, 0) / LINHAS_POR_AVANCO) * LINHAS_POR_AVANCO);
  return f;
}

/**
 * O ods das abas (contrato 2.8), pelo SheetJS (o ExcelJS não grava ods): só valores (as fórmulas de Contagens viram os
 * números já calculados), sem estilos, e sem a `_sistemica` (que só vai no xlsx: o gravador de ods do SheetJS não oculta
 * abas). A Leia primeiro diz que, no ods, Contagens tem números fixos. Devolve os bytes; quem grava é o principal.
 */
export function gerarOds(abas: Aba[], avancar?: Avancar): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const aba of abas) {
    if (aba.nome === '_sistemica') continue;
    // no ods, Contagens vai com números fixos: a "Leia primeiro" não pode dizer que são fórmulas
    const linhas = aba.linhas.map((linha) => linha.map((v) => (typeof v === 'string' && v.includes(FRASE_FORMULAS) ? v.replace(FRASE_FORMULAS, FRASE_ODS) : v)));
    XLSX.utils.book_append_sheet(wb, paraFolha({ ...aba, linhas }, avancar), aba.nome);
  }
  return XLSX.write(wb, { bookType: 'ods', type: 'buffer' }) as Buffer;
}
