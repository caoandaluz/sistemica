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

const PERIGOSO = /^[=+\-@\t\r]/;

function campo(v: Celula, sep: string, proteger: boolean): string {
  if (v === null) return '';
  let s: string;
  if (typeof v === 'number') s = String(v);
  else if (typeof v === 'object') s = String(v.valor);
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
