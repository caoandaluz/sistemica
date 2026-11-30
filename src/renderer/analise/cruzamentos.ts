// Tabelas cruzadas da aba Tabelas e gráficos (desenho 7.6): categoria ou supercategoria por vídeo, posição, ironia ou
// camada (literal, R17 e total, para "com e sem R17"), e o nº de categorias por comentário. Contagens de comentários
// distintos, pela união; as porcentagens saem de `bases.ts`, sobre o total da linha (posição e ironia) ou sobre os
// elegíveis do vídeo.
import type { Ironia, LinhaTabela, Posicao, VideoId } from '../../compartilhado/tipos';
import { ROTULO_VIDEO } from '../../compartilhado/rotulos';
import { videosDoRecorte } from './recorte';
import { linhasDe, type Indice } from './indice';

export type Tabela = { titulo: string; colunas: string[]; linhas: { id: string; rotulo: string; valores: number[] }[] };
export type EixoLinhas = 'categoria' | 'supercategoria';
export type EixoColunas = 'video' | 'posicao' | 'ironia' | 'camada';

const TITULO_LINHAS: Record<EixoLinhas, string> = { categoria: 'Categoria', supercategoria: 'Supercategoria' };
const TITULO_COLUNAS: Record<EixoColunas, string> = { video: 'vídeo', posicao: 'posição', ironia: 'ironia', camada: 'camada' };
const POSICOES: Posicao[] = ['A', 'C', 'I'];
const IRONIAS: Ironia[] = ['a favor', 'contra', ''];

/** Colunas de vídeo do recorte: Laje e Eduardo, mais "Os dois" quando o recorte tem os dois. */
export function colunasDeVideo(ix: Indice): string[] {
  const vs = videosDoRecorte(ix.recorte);
  return vs.length === 2 ? [ROTULO_VIDEO.L, ROTULO_VIDEO.E, 'Os dois'] : [ROTULO_VIDEO[vs[0]!]];
}

/** Valores por vídeo de uma contagem [L, E], nas colunas do recorte. */
export function valoresDeVideo(ix: Indice, L: number, E: number): number[] {
  const vs = videosDoRecorte(ix.recorte);
  return vs.length === 2 ? [L, E, L + E] : [vs[0] === 'L' ? L : E];
}

export function cruzar(ix: Indice, linhas: EixoLinhas, colunas: EixoColunas): Tabela {
  const porSuper = linhas === 'supercategoria';
  const itens = porSuper ? ix.supercategorias : ix.categorias;
  const listas = porSuper ? ix.linhasDaSuper : ix.linhasDaCat;
  const titulo = `${TITULO_LINHAS[linhas]} × ${TITULO_COLUNAS[colunas]}`;

  if (colunas === 'video') {
    return {
      titulo,
      colunas: colunasDeVideo(ix),
      linhas: itens.map((item, k) => {
        let L = 0;
        for (const i of listas[k]!) if (ix.videoDaLinha[i] === 0) L++;
        const E = listas[k]!.length - L;
        return { id: item.id, rotulo: item.nome, valores: valoresDeVideo(ix, L, E) };
      }),
    };
  }
  if (colunas === 'posicao' || colunas === 'ironia') {
    const chaves: string[] = colunas === 'posicao' ? POSICOES : IRONIAS;
    return {
      titulo,
      colunas: colunas === 'posicao' ? ['Alinhado', 'Contrário', 'Indeterminado', 'Total'] : ['A favor', 'Contra', 'Sem ironia', 'Total'],
      linhas: itens.map((item, k) => {
        const v = new Array<number>(chaves.length + 1).fill(0);
        for (const i of listas[k]!) {
          const l = ix.linhas[i]!;
          v[chaves.indexOf(colunas === 'posicao' ? l.posicao : l.ironia)]!++;
          v[chaves.length]!++;
        }
        return { id: item.id, rotulo: item.nome, valores: v };
      }),
    };
  }
  // camada: o comentário tem a categoria (ou alguma da supercategoria) por aplicação literal, por R17, e no total (união)
  return {
    titulo,
    colunas: ['Literal', 'R17', 'Total'],
    linhas: itens.map((item, k) => {
      const tem = (cats: number[]) => (porSuper ? cats.some((c) => ix.superDaCategoria[c] === k) : cats.includes(k));
      let lit = 0;
      let r17 = 0;
      for (const i of listas[k]!) {
        if (tem(ix.catsLiteral[i]!)) lit++;
        if (tem(ix.catsR17[i]!)) r17++;
      }
      return { id: item.id, rotulo: item.nome, valores: [lit, r17, listas[k]!.length] };
    }),
  };
}

/** Nº de categorias do recorte por comentário, de 0 ao máximo (sem buraco), por vídeo do recorte. */
export function contagemPorComentario(ix: Indice): Tabela {
  const L: number[] = [];
  const E: number[] = [];
  for (const i of ix.doRecorte) {
    const k = ix.catsDaLinha[i]!.length;
    const alvo = ix.videoDaLinha[i] === 0 ? L : E;
    while (L.length <= k) L.push(0);
    while (E.length <= k) E.push(0);
    alvo[k]!++;
  }
  return {
    titulo: 'Categorias por comentário',
    colunas: colunasDeVideo(ix),
    linhas: L.map((_, k) => ({ id: String(k), rotulo: String(k), valores: valoresDeVideo(ix, L[k]!, E[k]!) })),
  };
}

/** O vídeo de uma coluna de vídeo (`colunasDeVideo`): Laje, Eduardo ou, em "Os dois", `null` (os dois vídeos). */
export function videoDaColuna(ix: Indice, coluna: number): VideoId | null {
  const vs = videosDoRecorte(ix.recorte);
  return vs.length === 2 ? (coluna === 0 ? 'L' : coluna === 1 ? 'E' : null) : vs[0]!;
}

/**
 * Os comentários de uma célula de `cruzar(ix, linhas, colunas)` (a coluna é a posição dela em `Tabela.colunas`), na ordem
 * das linhas. O tamanho da lista é sempre o número da célula. Id ou coluna que não existem: lista vazia.
 */
export function linhasDaCelula(ix: Indice, linhas: EixoLinhas, colunas: EixoColunas, idLinha: string, coluna: number): LinhaTabela[] {
  const porSuper = linhas === 'supercategoria';
  const k = (porSuper ? ix.posSupercategoria : ix.posCategoria).get(idLinha);
  if (k === undefined) return [];
  const todas = (porSuper ? ix.linhasDaSuper : ix.linhasDaCat)[k]!;
  const tem = (cats: number[]) => (porSuper ? cats.some((c) => ix.superDaCategoria[c] === k) : cats.includes(k));
  let escolhidas: number[];
  if (colunas === 'video') {
    const v = coluna >= 0 && coluna < colunasDeVideo(ix).length ? videoDaColuna(ix, coluna) : undefined;
    if (v === undefined) return [];
    escolhidas = v === null ? todas : todas.filter((i) => ix.videoDaLinha[i] === (v === 'L' ? 0 : 1));
  } else if (colunas === 'posicao' || colunas === 'ironia') {
    const chaves: string[] = colunas === 'posicao' ? POSICOES : IRONIAS;
    if (coluna === chaves.length) escolhidas = todas;
    else if (coluna >= 0 && coluna < chaves.length) escolhidas = todas.filter((i) => (colunas === 'posicao' ? ix.linhas[i]!.posicao : ix.linhas[i]!.ironia) === chaves[coluna]);
    else return [];
  } else if (coluna === 2) escolhidas = todas;
  else if (coluna === 0 || coluna === 1) escolhidas = todas.filter((i) => tem((coluna === 0 ? ix.catsLiteral : ix.catsR17)[i]!));
  else return [];
  return linhasDe(ix, escolhidas);
}

/** Os comentários do recorte com exatamente `k` categorias (de um vídeo, ou dos dois sem `video`), na ordem das linhas. */
export function linhasComNCategorias(ix: Indice, k: number, video: VideoId | null = null): LinhaTabela[] {
  const v = video === null ? -1 : video === 'L' ? 0 : 1;
  return linhasDe(ix, ix.doRecorte.filter((i) => ix.catsDaLinha[i]!.length === k && (v < 0 || ix.videoDaLinha[i] === v)));
}
