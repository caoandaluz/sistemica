// Posições de texto sempre em pontos de código (Array.from), como o ATLAS.ti conta.
// Nunca em unidades UTF-16: uma bandeira são 2 pontos de código, mas 4 unidades UTF-16.

export type Faixa = { inicio: number; fim: number };

export const SEPARADOR_PARTES = ' ... ';

export function pontosDeCodigo(texto: string): string[] {
  return Array.from(texto);
}

function indiceDe(pontos: string[], parte: string[], aPartirDe = 0): number {
  if (parte.length === 0) return -1;
  const ultimo = pontos.length - parte.length;
  for (let i = aPartirDe; i <= ultimo; i++) {
    let igual = true;
    for (let k = 0; k < parte.length; k++) {
      if (pontos[i + k] !== parte[k]) {
        igual = false;
        break;
      }
    }
    if (igual) return i;
  }
  return -1;
}

/**
 * Localiza a citação no texto, em pontos de código (fim exclusivo). Uma citação com " ... "
 * vira uma faixa por parte, na ordem das partes (não supõe ordem entre elas no texto), com a
 * primeira ocorrência de cada uma. Se alguma parte não aparece, devolve lista vazia.
 */
export function localizarCitacao(texto: string, citacao: string): Faixa[] {
  const pontos = pontosDeCodigo(texto);
  const partes = citacao.split(SEPARADOR_PARTES).filter((p) => p.length > 0);
  if (partes.length === 0) return [];
  const faixas: Faixa[] = [];
  for (const parte of partes) {
    const alvo = pontosDeCodigo(parte);
    const inicio = indiceDe(pontos, alvo);
    if (inicio < 0) return [];
    faixas.push({ inicio, fim: inicio + alvo.length });
  }
  return faixas;
}

/** Limites de grafema em pontos de código, incluindo o fim do texto. Só para a tela. */
export function limitesDeGrafema(texto: string): number[] {
  const segmentador = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const limites: number[] = [];
  let posicao = 0;
  for (const { segment } of segmentador.segment(texto)) {
    limites.push(posicao);
    posicao += Array.from(segment).length;
  }
  limites.push(posicao);
  return limites;
}
