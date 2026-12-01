// Cortes de texto que nunca partem um grafema (emoji com modificador, bandeira, família com ZWJ): o corte cai sempre entre
// dois grafemas e termina em "…".
let segmentador: Intl.Segmenter | null = null;

function grafemas(texto: string): Iterable<string> {
  segmentador ??= new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });
  return [...segmentador.segment(texto)].map((s) => s.segment);
}

/** Até `max` grafemas; acima disso, os `max` primeiros e "…". */
export function cortarEmGrafemas(texto: string, max: number): string {
  if (texto.length <= max) return texto; // cada grafema ocupa ao menos uma unidade
  const partes: string[] = [];
  for (const g of grafemas(texto)) {
    if (partes.length === max) return `${partes.join('')}…`;
    partes.push(g);
  }
  return partes.join('');
}

/** Até `max` unidades UTF-16 contando o "…" do corte (um limite do zod em `.length`), sem partir grafema. */
export function cortarEmUnidades(texto: string, max: number): string {
  if (texto.length <= max) return texto;
  let r = '';
  for (const g of grafemas(texto)) {
    if (r.length + g.length > max - 1) break;
    r += g;
  }
  return `${r}…`;
}
