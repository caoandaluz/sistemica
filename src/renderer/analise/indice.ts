// Índice de análise: uma passada pelas linhas da Tabela mestre (só elegíveis; os excluídos nem chegam aqui) que
// resolve as categorias de cada comentário no recorte e conta, por categoria e por supercategoria, os comentários
// distintos de cada vídeo (contrato 2.2 e 2.5: códigos distintos ativos, sem SEM; "sem R17" tira a camada `r17`; um
// comentário conta uma vez por categoria e por supercategoria, pela união). Todas as linhas são indexadas, dos dois
// vídeos, porque "temas nas duas audiências" usa sempre os dois (contrato 2.6); o filtro de vídeo do recorte fica em
// `noRecorte`. Puro: não muda as linhas nem o livro.
import type { CodigoLivro } from '../../compartilhado/esquema';
import type { LinhaTabela, VideoId } from '../../compartilhado/tipos';
import { categoriasDoRecorte, type CategoriaRecorte, type Recorte, type SupercategoriaRecorte } from './recorte';

/** Posição do vídeo nos vetores do índice. */
export const POS_VIDEO: Record<VideoId, 0 | 1> = { L: 0, E: 1 };
export const VIDEOS: readonly VideoId[] = ['L', 'E'];

export type Indice = {
  recorte: Recorte;
  linhas: readonly LinhaTabela[];
  categorias: CategoriaRecorte[];
  supercategorias: SupercategoriaRecorte[];
  posCategoria: ReadonlyMap<string, number>;
  posSupercategoria: ReadonlyMap<string, number>;
  /** Supercategoria (posição) de cada categoria (posição). */
  superDaCategoria: Int32Array;
  /** Categorias (posições) de cada supercategoria, na ordem. */
  categoriasDaSuper: number[][];
  /** Por linha (todas): categorias do recorte, em ordem crescente, seguindo o R17 do recorte. */
  catsDaLinha: number[][];
  /** Por linha: categorias vindas de aplicação `literal` e de `r17` (esta vazia sem R17). */
  catsLiteral: number[][];
  catsR17: number[][];
  /** Por linha: 0 = Laje, 1 = Eduardo. */
  videoDaLinha: Uint8Array;
  /** Por linha: 1 se o vídeo dela está no recorte. */
  noRecorte: Uint8Array;
  /** Linhas do recorte (posições em `linhas`), na ordem das linhas. */
  doRecorte: number[];
  /** Elegíveis de cada vídeo, em todas as linhas (independente do vídeo do recorte). */
  elegiveis: [number, number];
  /** Comentários por categoria e vídeo, em todas as linhas: posição `c * 2 + v`. */
  catVideo: Int32Array;
  /** Comentários por supercategoria e vídeo, em todas as linhas (união): posição `s * 2 + v`. */
  superVideo: Int32Array;
  /** Linhas do recorte de cada categoria e de cada supercategoria. */
  linhasDaCat: number[][];
  linhasDaSuper: number[][];
};

const crescente = (a: number, b: number) => a - b;

export function indexar(linhas: readonly LinhaTabela[], livro: readonly CodigoLivro[], recorte: Recorte): Indice {
  const { categorias, supercategorias } = categoriasDoRecorte(livro, recorte.esquema);
  const posCategoria = new Map(categorias.map((c, i) => [c.id, i]));
  const posSupercategoria = new Map(supercategorias.map((s, i) => [s.id, i]));
  const catDoCodigo = new Map<string, number>();
  categorias.forEach((c, i) => c.codigos.forEach((codigo) => catDoCodigo.set(codigo, i)));
  const superDaCategoria = Int32Array.from(categorias, (c) => posSupercategoria.get(c.supercategoria)!);
  const categoriasDaSuper: number[][] = supercategorias.map(() => []);
  superDaCategoria.forEach((s, c) => categoriasDaSuper[s]!.push(c));

  const nC = categorias.length;
  const nS = supercategorias.length;
  const n = linhas.length;
  const catsDaLinha: number[][] = new Array(n);
  const catsLiteral: number[][] = new Array(n);
  const catsR17: number[][] = new Array(n);
  const videoDaLinha = new Uint8Array(n);
  const noRecorte = new Uint8Array(n);
  const doRecorte: number[] = [];
  const elegiveis: [number, number] = [0, 0];
  const catVideo = new Int32Array(nC * 2);
  const superVideo = new Int32Array(nS * 2);
  const linhasDaCat: number[][] = categorias.map(() => []);
  const linhasDaSuper: number[][] = supercategorias.map(() => []);
  const supersVistas = new Int32Array(nS).fill(-1);

  for (let i = 0; i < n; i++) {
    const l = linhas[i]!;
    const v = POS_VIDEO[l.video];
    const dentro = recorte.video === 'ambos' || recorte.video === l.video;
    videoDaLinha[i] = v;
    noRecorte[i] = dentro ? 1 : 0;
    elegiveis[v]++;
    if (dentro) doRecorte.push(i);

    const lit: number[] = [];
    const r17: number[] = [];
    for (const a of l.codigos) {
      const c = catDoCodigo.get(a.codigo);
      if (c === undefined) continue; // SEM, código desativado ou fora do livro
      if (a.camada === 'r17') {
        if (recorte.comR17 && !r17.includes(c)) r17.push(c);
      } else if (!lit.includes(c)) lit.push(c);
    }
    const cats = lit.slice();
    for (const c of r17) if (!cats.includes(c)) cats.push(c);
    cats.sort(crescente);
    catsDaLinha[i] = cats;
    catsLiteral[i] = lit.sort(crescente);
    catsR17[i] = r17.sort(crescente);

    for (const c of cats) {
      catVideo[c * 2 + v]!++;
      if (dentro) linhasDaCat[c]!.push(i);
      const s = superDaCategoria[c]!;
      if (supersVistas[s] === i) continue; // união: a supercategoria conta o comentário uma vez
      supersVistas[s] = i;
      superVideo[s * 2 + v]!++;
      if (dentro) linhasDaSuper[s]!.push(i);
    }
  }

  return {
    recorte, linhas, categorias, supercategorias, posCategoria, posSupercategoria, superDaCategoria, categoriasDaSuper,
    catsDaLinha, catsLiteral, catsR17, videoDaLinha, noRecorte, doRecorte, elegiveis, catVideo, superVideo, linhasDaCat, linhasDaSuper,
  };
}

/** O vídeo está no recorte? */
export function videoNoRecorte(ix: Indice, video: VideoId): boolean {
  return ix.recorte.video === 'ambos' || ix.recorte.video === video;
}

/** Base de um vídeo no recorte: os elegíveis dele, ou 0 se o recorte o deixa de fora. */
export function baseDoVideo(ix: Indice, video: VideoId): number {
  return videoNoRecorte(ix, video) ? ix.elegiveis[POS_VIDEO[video]] : 0;
}

/** As linhas de uma lista de posições. */
export function linhasDe(ix: Indice, posicoes: readonly number[]): LinhaTabela[] {
  return posicoes.map((i) => ix.linhas[i]!);
}
