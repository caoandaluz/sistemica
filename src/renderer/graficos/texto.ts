// Texto dos gráficos: corte por grafema (`Intl.Segmenter`, nunca por unidade de UTF-16: emoji com modificador, bandeira,
// sequência com ZWJ e acento combinado ficam inteiros) e uma largura estimada determinística, para decidir o corte sem
// medir no DOM (o mesmo resultado na tela, no PNG e nos testes). A estimativa erra para mais: um rótulo cortado por ela
// nunca passa da largura pedida com as fontes do sistema. Os textos (comentário, categoria, grupo, ator) são não
// confiáveis e só saem como nó de texto: nada aqui interpreta marcação.

export const RETICENCIAS = '…';

const segmentador = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });

export function grafemas(s: string): string[] {
  const r: string[] = [];
  for (const { segment } of segmentador.segment(s)) r.push(segment);
  return r;
}

/** Quebras e espaços repetidos viram um espaço; pontas aparadas (um rótulo de gráfico é uma linha). */
export function umaLinha(s: string): string {
  return s.replace(/\s+/gu, ' ').trim();
}

/** Até `maximo` grafemas; se cortou, o último é a reticência (que conta no limite). */
export function truncarGrafemas(s: string, maximo: number): string {
  if (maximo <= 0) return '';
  const g = grafemas(s);
  if (g.length <= maximo) return s;
  return g.slice(0, maximo - 1).join('').trimEnd() + RETICENCIAS;
}

/**
 * Até `maximo` unidades de UTF-16 (os limites de tamanho dos canais, que o zod conta assim), sem partir grafema; se
 * cortou, termina com reticência (dentro do limite).
 */
export function cortarEmUnidades(s: string, maximo: number): string {
  if (s.length <= maximo) return s;
  if (maximo < RETICENCIAS.length) return '';
  let r = '';
  for (const g of grafemas(s)) {
    if (r.length + g.length > maximo - RETICENCIAS.length) break;
    r += g;
  }
  return r.trimEnd() + RETICENCIAS;
}

const LARGO = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/u;
const ESTREITO = /^[iIljtfr.,:;'!|()[\]{}"`´]/u;
const MUITO_LARGO = /^[mwMW@%ÆæŒœ]/u;
const MAIUSCULA = /^\p{Lu}/u;

/** Largura de um grafema em "em" (fração do tamanho da fonte). */
function emDoGrafema(g: string): number {
  if (g === ' ' || g === '\u00a0') return 0.3;
  if (g === RETICENCIAS) return 0.9;
  if (LARGO.test(g)) return 1.3;
  if (ESTREITO.test(g)) return 0.36;
  if (MUITO_LARGO.test(g)) return 0.9;
  if (MAIUSCULA.test(g)) return 0.7;
  return 0.58; // minúsculas comuns, algarismos e o resto
}

/** Largura estimada, em px, do texto numa fonte de `tamanho` px. Determinística (não mede no DOM). */
export function larguraEstimada(s: string, tamanho: number): number {
  let em = 0;
  for (const g of grafemas(s)) em += emDoGrafema(g);
  return em * tamanho;
}

/**
 * O texto inteiro, se a largura estimada cabe; senão, o maior começo (por grafema) que cabe com a reticência no fim.
 * Nem a reticência cabe: vazio.
 */
export function truncarParaLargura(s: string, largura: number, tamanho: number): string {
  if (larguraEstimada(s, tamanho) <= largura) return s;
  const resto = largura - emDoGrafema(RETICENCIAS) * tamanho;
  if (resto < 0) return '';
  let usado = 0;
  let fim = 0;
  const g = grafemas(s);
  while (fim < g.length) {
    const w = emDoGrafema(g[fim]!) * tamanho;
    if (usado + w > resto) break;
    usado += w;
    fim++;
  }
  return g.slice(0, fim).join('').trimEnd() + RETICENCIAS;
}

/** Pedaços (por grafema) de uma palavra maior que a linha, cada um dentro da largura. */
function partirPalavra(palavra: string, largura: number, tamanho: number): string[] {
  const pedacos: string[] = [];
  let atual = '';
  let usado = 0;
  for (const g of grafemas(palavra)) {
    const w = emDoGrafema(g) * tamanho;
    if (atual !== '' && usado + w > largura) {
      pedacos.push(atual);
      atual = '';
      usado = 0;
    }
    atual += g;
    usado += w;
  }
  if (atual !== '') pedacos.push(atual);
  return pedacos;
}

/**
 * Quebra o texto (numa linha só, ver `umaLinha`) em linhas de até `largura` px, entre palavras; uma palavra maior que a
 * linha é partida por grafema. Passou de `maximo` linhas, a última leva o resto cortado com reticência.
 */
export function quebrarEmLinhas(s: string, largura: number, tamanho: number, maximo: number): string[] {
  const texto = umaLinha(s);
  if (texto === '' || maximo <= 0) return [];
  const linhas: string[] = [];
  let atual = '';
  for (const palavra of texto.split(' ')) {
    const junto = atual === '' ? palavra : `${atual} ${palavra}`;
    if (larguraEstimada(junto, tamanho) <= largura) {
      atual = junto;
      continue;
    }
    if (atual !== '') linhas.push(atual);
    if (larguraEstimada(palavra, tamanho) <= largura) {
      atual = palavra;
      continue;
    }
    const pedacos = partirPalavra(palavra, largura, tamanho);
    linhas.push(...pedacos.slice(0, -1));
    atual = pedacos[pedacos.length - 1] ?? '';
  }
  if (atual !== '') linhas.push(atual);
  if (linhas.length <= maximo) return linhas;
  const ultima = truncarParaLargura(linhas.slice(maximo - 1).join(' '), largura, tamanho);
  return [...linhas.slice(0, maximo - 1), ultima];
}
