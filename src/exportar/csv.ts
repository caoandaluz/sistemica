import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Banco } from '../main/db/abrir';
import { comCopia, lerMarca, lerModelo, type Celula } from './modelo';

export type OpcoesCsv = {
  separador: ';' | ',';
  /**
   * Só no csv (que é exportação, nunca importado de volta): texto que começa com `=`, `+`, `-`, `@`, tabulação ou retorno recebe um
   * apóstrofo na frente, para o Excel não tratar como fórmula (S10). Padrão: ligado. No xlsx e no ods o texto vai intacto.
   */
  protegerFormulas?: boolean;
};

/** Texto que o Excel trataria como fórmula (S10): no csv, recebe um apóstrofo na frente. */
export const PERIGOSO = /^[=+\-@\t\r]/;

/** Número no csv: com o separador `;`, o não inteiro sai com vírgula decimal (`4,5`), como o Excel em português lê; inteiro sai igual. */
function numero(n: number, sep: string): string {
  const s = String(n);
  return sep === ';' && !Number.isInteger(n) ? s.replace('.', ',') : s;
}

/**
 * Um campo do csv: número com vírgula decimal quando o separador é `;`, o apóstrofo de `PERIGOSO` (com `proteger`) e
 * aspas quando há separador, aspas ou quebra de linha.
 */
export function campo(v: Celula, sep: string, proteger: boolean): string {
  if (v === null) return '';
  let s: string;
  if (typeof v === 'number') s = numero(v, sep);
  else if (typeof v === 'object') s = numero(v.valor, sep);
  else s = proteger && PERIGOSO.test(v) ? `'${v}` : v;
  return s.includes(sep) || /["\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** Exporta a tabela mestre (aba Comentários) em UTF-8 com BOM, linhas terminadas em CRLF. */
export async function exportarCsv(banco: Banco, destino: string, opcoes: OpcoesCsv): Promise<void> {
  const { separador, protegerFormulas = true } = opcoes;
  const abas = comCopia(banco, (copia) => lerModelo(copia, lerMarca(copia)));
  const comentarios = abas.find((a) => a.nome === 'Comentários');
  if (!comentarios) throw new Error('aba Comentários ausente');
  const texto = comentarios.linhas.map((l) => l.map((v) => campo(v, separador, protegerFormulas)).join(separador)).join('\r\n') + '\r\n';
  mkdirSync(dirname(destino), { recursive: true });
  const parcial = `${destino}.parcial`;
  try {
    writeFileSync(parcial, '﻿' + texto, 'utf8');
    renameSync(parcial, destino);
  } catch (e) {
    rmSync(parcial, { force: true });
    throw e;
  }
}
