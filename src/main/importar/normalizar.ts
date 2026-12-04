// Normalizador único de célula da importação (contrato 2.9, v1.9, com os acréscimos da Tarefa 3) [C3]. Vale igual para
// a base, o arquivo e o atual, antes de comparar, e para o valor gravado:
// - `richText` vira o texto concatenado; hiperlink vira o texto mostrado;
// - o `_xHHHH_` já vem decodificado (uma vez só) pelo leitor do ExcelJS: aqui não se decodifica de novo;
// - CRLF e CR viram LF; os controles U+0000 a U+001F (menos tabulação e LF) e U+007F saem; surrogate solto vira U+FFFD;
// - número vira texto, sem notação científica;
// - data, fórmula (o resultado guardado nunca é lido), booleano, célula de erro e qualquer outro objeto não são valores;
// - `trim` do começo e do fim da célula inteira (espaços internos e a forma Unicode ficam; nada de NFC).
// Posição e estado são lidos pelos rótulos de `ROTULO_POSICAO` e `ROTULO_ESTADO`, sem maiúsculas nem acentos.
// Puro: roda na thread da análise e no principal.
import { ROTULO_ESTADO, ROTULO_POSICAO } from '../../compartilhado/rotulos';
import type { EstadoRevisao, Posicao } from '../../compartilhado/tipos';

export type CelulaNormalizada = { valor: string } | { erro: 'data' | 'formula' | 'tipo' };

/** Controles U+0000 a U+001F (menos tabulação e LF) e U+007F. */
const CONTROLES = /[\u0000-\u0008\u000B-\u001F\u007F]/g;
/** Metade de surrogate sem par. */
const SURROGATE_SOZINHO = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** A regra de texto do normalizador (a mesma para a base, o arquivo e o atual). */
export function normalizarTexto(s: string): string {
  const lf = s.includes('\r') ? s.replace(/\r\n?/g, '\n') : s;
  return lf.replace(CONTROLES, '').replace(SURROGATE_SOZINHO, '�').trim();
}

/** Número como texto, sem notação científica (`String(n)` quando ela não a usa). */
function numeroComoTexto(n: number): string {
  const s = String(n);
  if (!/e/i.test(s)) return s;
  return n.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 100 });
}

const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** O texto de um `richText` do ExcelJS (`{ richText: { text }[] }`), ou `null` se não tem essa forma. */
function textoRico(v: Record<string, unknown>): string | null {
  const partes = v.richText;
  if (!Array.isArray(partes)) return null;
  let s = '';
  for (const p of partes) {
    if (!ehObjeto(p) || (p.text !== undefined && typeof p.text !== 'string')) return null;
    s += (p.text as string | undefined) ?? '';
  }
  return s;
}

/**
 * Uma célula como o ExcelJS a entrega (ou um texto), normalizada. As chaves de fórmula são olhadas antes de tudo e o
 * `result` nunca é lido.
 */
export function normalizarCelula(v: unknown): CelulaNormalizada {
  if (v === null || v === undefined) return { valor: '' };
  if (typeof v === 'string') return { valor: normalizarTexto(v) };
  if (typeof v === 'number') return Number.isFinite(v) ? { valor: normalizarTexto(numeroComoTexto(v)) } : { erro: 'tipo' };
  if (v instanceof Date) return { erro: 'data' };
  if (!ehObjeto(v)) return { erro: 'tipo' };
  if ('formula' in v || 'sharedFormula' in v) return { erro: 'formula' };
  if ('richText' in v) {
    const t = textoRico(v);
    return t === null ? { erro: 'tipo' } : { valor: normalizarTexto(t) };
  }
  if ('hyperlink' in v) {
    const t = v.text;
    if (t === undefined || t === null) return { valor: '' };
    if (typeof t === 'string') return { valor: normalizarTexto(t) };
    const rico = ehObjeto(t) ? textoRico(t) : null;
    return rico === null ? { erro: 'tipo' } : { valor: normalizarTexto(rico) };
  }
  return { erro: 'tipo' };
}

/** Sem acentos, em minúsculas, sem espaços nas pontas (a comparação dos rótulos). */
function chaveRotulo(s: string): string {
  return normalizarTexto(s).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
}

function leitor<T extends string>(rotulos: Record<T, string>): (s: string) => T | null {
  const porChave = new Map<string, T>((Object.entries(rotulos) as [T, string][]).map(([valor, rotulo]) => [chaveRotulo(rotulo), valor]));
  return (s) => porChave.get(chaveRotulo(s)) ?? null;
}

/** `Posição` pelo rótulo (`alinhado`, `contrário`, `indeterminado`), sem maiúsculas nem acentos; outro valor → `null`. */
export const lerPosicao: (s: string) => Posicao | null = leitor<Posicao>(ROTULO_POSICAO);
/** `Estado de revisão` pelo rótulo (`Não revisado`…), sem maiúsculas nem acentos; outro valor → `null`. */
export const lerEstado: (s: string) => EstadoRevisao | null = leitor<EstadoRevisao>(ROTULO_ESTADO);
