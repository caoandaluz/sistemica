// Números do Painel e das janelas que contam comentários por categoria, supercategoria, estado e posição (contrato
// 2.2, 2.5 e 2.6). Tudo sai do índice: um comentário conta uma vez por categoria e por supercategoria (união); as
// bases são os elegíveis do próprio vídeo no recorte; base 0 dá porcentagem `null`.
import type { EstadoRevisao, LinhaTabela, Posicao, VideoId } from '../../compartilhado/tipos';
import { ehRevisado } from '../revisao/filtroRevisao';
import { atingeLimiar, pct } from './bases';
import { baseDoVideo, linhasDe, POS_VIDEO, videoNoRecorte, type Indice } from './indice';

/** Limiar de "temas presentes nas duas audiências" (contrato 2.6): `>=` 2% dos elegíveis de cada vídeo. */
export const LIMIAR_DUAS_AUDIENCIAS = 2;

export type ContagemVideo = { id: string; nome: string; L: number; E: number; total: number; pctL: number | null; pctE: number | null; pctTotal: number | null };
export type ContagemCategoria = ContagemVideo & { supercategoria: string };
export type ContagemSupercategoria = ContagemVideo & { categorias: string[] };

export type NumerosChave = {
  /** Comentários elegíveis do recorte. */
  comentarios: number;
  porVideo: { L: number; E: number };
  /** Com ao menos uma categoria do recorte. */
  comTema: { n: number; pct: number | null };
  /** Categorias com >= 2% dos elegíveis em cada vídeo (sempre os dois vídeos), de M categorias do recorte. */
  temasNasDuas: { n: number; de: number };
  comMomento: { n: number; pct: number | null };
  /** Andamento da revisão: revisados entre os comentários de algum grupo de Verificar (união). */
  revisados: { n: number; de: number; pct: number | null };
};

function contagem(ix: Indice, id: string, nome: string, vetor: Int32Array, pos: number): ContagemVideo {
  const L = videoNoRecorte(ix, 'L') ? vetor[pos * 2]! : 0;
  const E = videoNoRecorte(ix, 'E') ? vetor[pos * 2 + 1]! : 0;
  const bL = baseDoVideo(ix, 'L');
  const bE = baseDoVideo(ix, 'E');
  return { id, nome, L, E, total: L + E, pctL: pct(L, bL), pctE: pct(E, bE), pctTotal: pct(L + E, bL + bE) };
}

export function numerosChave(ix: Indice): NumerosChave {
  let comTema = 0;
  let comMomento = 0;
  let deVerificar = 0;
  let revisados = 0;
  const porVideo = { L: 0, E: 0 };
  for (const i of ix.doRecorte) {
    const l = ix.linhas[i]!;
    porVideo[l.video]++;
    if (ix.catsDaLinha[i]!.length > 0) comTema++;
    if (l.momentosSeg.length > 0) comMomento++;
    if (l.grupos.length > 0) {
      deVerificar++;
      if (ehRevisado(l.estado)) revisados++;
    }
  }
  const comentarios = ix.doRecorte.length;
  let nasDuas = 0;
  for (let c = 0; c < ix.categorias.length; c++) {
    if (atingeLimiar(ix.catVideo[c * 2]!, ix.elegiveis[0], LIMIAR_DUAS_AUDIENCIAS) && atingeLimiar(ix.catVideo[c * 2 + 1]!, ix.elegiveis[1], LIMIAR_DUAS_AUDIENCIAS)) nasDuas++;
  }
  return {
    comentarios,
    porVideo,
    comTema: { n: comTema, pct: pct(comTema, comentarios) },
    temasNasDuas: { n: nasDuas, de: ix.categorias.length },
    comMomento: { n: comMomento, pct: pct(comMomento, comentarios) },
    revisados: { n: revisados, de: deVerificar, pct: pct(revisados, deVerificar) },
  };
}

/** Uma linha por categoria do recorte, na ordem do livro. */
export function porCategoria(ix: Indice): ContagemCategoria[] {
  return ix.categorias.map((c, i) => ({ ...contagem(ix, c.id, c.nome, ix.catVideo, i), supercategoria: c.supercategoria }));
}

/** Uma linha por supercategoria do recorte; cada comentário conta uma vez (união das suas categorias). */
export function porSupercategoria(ix: Indice): ContagemSupercategoria[] {
  return ix.supercategorias.map((s, i) => ({
    ...contagem(ix, s.id, s.nome, ix.superVideo, i),
    categorias: ix.categoriasDaSuper[i]!.map((c) => ix.categorias[c]!.id),
  }));
}

const ESTADOS: EstadoRevisao[] = ['nao_revisado', 'analisar', 'nao_confiavel', 'confiavel', 'analisado'];

export function porEstado(ix: Indice): { estado: EstadoRevisao; n: number; pct: number | null }[] {
  const n = new Map<EstadoRevisao, number>(ESTADOS.map((e) => [e, 0]));
  for (const i of ix.doRecorte) {
    const e = ix.linhas[i]!.estado;
    n.set(e, (n.get(e) ?? 0) + 1);
  }
  return ESTADOS.map((estado) => ({ estado, n: n.get(estado)!, pct: pct(n.get(estado)!, ix.doRecorte.length) }));
}

export type PosicaoVideo = { video: VideoId; comentarios: number; A: number; C: number; I: number; pctA: number | null; pctC: number | null; pctI: number | null };

/** Posição em relação ao vídeo, por vídeo do recorte, sobre os elegíveis do vídeo. */
export function posicaoPorVideo(ix: Indice): PosicaoVideo[] {
  const n: Record<VideoId, Record<Posicao, number>> = { L: { A: 0, C: 0, I: 0 }, E: { A: 0, C: 0, I: 0 } };
  for (const i of ix.doRecorte) {
    const l = ix.linhas[i]!;
    n[l.video][l.posicao]++;
  }
  return (['L', 'E'] as const)
    .filter((v) => videoNoRecorte(ix, v))
    .map((video) => {
      const base = ix.elegiveis[POS_VIDEO[video]];
      const { A, C, I } = n[video];
      return { video, comentarios: base, A, C, I, pctA: pct(A, base), pctC: pct(C, base), pctI: pct(I, base) };
    });
}

export type Uniao = { comentarios: number; marcacoes: number; comMaisDeUma: number; L: number; E: number; pctL: number | null; pctE: number | null };

/**
 * União de categorias do recorte (ids com prefixo; desconhecidos são ignorados): comentários distintos, marcações
 * somadas (a soma das categorias) e quantos comentários têm mais de uma delas (Review Focus 1).
 */
export function uniaoDeCategorias(ix: Indice, ids: readonly string[]): Uniao {
  const alvo = new Set<number>();
  for (const id of ids) {
    const c = ix.posCategoria.get(id);
    if (c !== undefined) alvo.add(c);
  }
  let comentarios = 0;
  let marcacoes = 0;
  let comMaisDeUma = 0;
  const v = [0, 0];
  if (alvo.size > 0) {
    for (const i of ix.doRecorte) {
      let k = 0;
      for (const c of ix.catsDaLinha[i]!) if (alvo.has(c)) k++;
      if (k === 0) continue;
      comentarios++;
      marcacoes += k;
      if (k > 1) comMaisDeUma++;
      v[ix.videoDaLinha[i]!]!++;
    }
  }
  return { comentarios, marcacoes, comMaisDeUma, L: v[0]!, E: v[1]!, pctL: pct(v[0]!, baseDoVideo(ix, 'L')), pctE: pct(v[1]!, baseDoVideo(ix, 'E')) };
}

/** Comentários do recorte com a categoria (para a lista aberta de um gráfico). */
export function linhasDaCategoria(ix: Indice, id: string): LinhaTabela[] {
  const c = ix.posCategoria.get(id);
  return c === undefined ? [] : linhasDe(ix, ix.linhasDaCat[c]!);
}

/** Comentários do recorte com alguma categoria da supercategoria (cada um uma vez). */
export function linhasDaSupercategoria(ix: Indice, id: string): LinhaTabela[] {
  const s = ix.posSupercategoria.get(id);
  return s === undefined ? [] : linhasDe(ix, ix.linhasDaSuper[s]!);
}
