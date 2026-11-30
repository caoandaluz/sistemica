// Modelo de vista do Painel: os números dos cartões e os dados de cada quadro, a partir do índice do recorte e dos grupos
// de Verificar. Puro (sem React, sem loja): `Painel.tsx` só desenha o que sai daqui. Tudo segue o núcleo de análise
// (união nas contagens, bases do próprio vídeo, base 0 = `null`, "sem dados").
import { ROTULO_ESTADO, ROTULO_POSICAO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { Alvo, EstadoRevisao, GrupoResumo, LinhaTabela, Posicao, VideoId } from '../../compartilhado/tipos';
import { SEM_DADOS, textoPct } from '../analise/bases';
import {
  linhasDaCategoria,
  linhasDaSupercategoria,
  numerosChave,
  porCategoria,
  porEstado,
  porSupercategoria,
  posicaoPorVideo,
  type NumerosChave,
} from '../analise/contagens';
import { atoresMaisCitados } from '../analise/atores';
import type { Indice } from '../analise/indice';
import type { BarraPosicao } from '../graficos/BarraEmpilhada';
import type { LinhaDupla } from '../graficos/BarrasDuplas';
import type { TabelaExportavel } from '../graficos/exportarTabela';
import { PERGUNTAS_DE_REGRA } from '../revisao/Cartoes';

/** Quantas categorias e quantos atores o Painel mostra. */
export const CATEGORIAS_NO_PAINEL = 12;
export const ATORES_NO_PAINEL = 8;

/** Grupo de Verificar das dúvidas dos codificadores (contrato 1.3). */
export const GRUPO_DUVIDAS = 'duvidas';

/** Situação da leitura de `verificar.grupos`: até chegar (ou se falhar), dúvidas e perguntas abertas não têm número. */
export type EstadoGrupos = 'carregando' | 'falhou' | 'pronto';

export function estadoDosGrupos(carregados: boolean, falhou: boolean): EstadoGrupos {
  return carregados ? 'pronto' : falhou ? 'falhou' : 'carregando';
}

export type CartoesPainel = {
  comentarios: NumerosChave['comentarios'];
  porVideo: NumerosChave['porVideo'];
  comTema: NumerosChave['comTema'];
  temasNasDuas: NumerosChave['temasNasDuas'];
  comMomento: NumerosChave['comMomento'];
  revisao: { pct: number | null; revisados: number; de: number; duvidas: number; perguntasAbertas: number; grupos: EstadoGrupos };
};

/** As perguntas de regra que ainda aguardam conferência (as nove entram no pacote só depois da conferência, A13). */
export function perguntasAbertas(grupos: readonly GrupoResumo[]): number {
  const conferidas = grupos.filter((g) => g.id.startsWith('pergunta-') && g.conferido).length;
  return Math.max(0, PERGUNTAS_DE_REGRA - conferidas);
}

/**
 * Os cinco cartões do topo. "Temas nas duas audiências" sai do próprio índice: ele conta os dois vídeos inteiros qualquer
 * que seja o vídeo do recorte (só o R17 e o esquema do recorte mudam o número), como pede o contrato 2.6.
 */
export function cartoesDoPainel(ix: Indice, grupos: readonly GrupoResumo[], estadoGrupos: EstadoGrupos = 'pronto'): CartoesPainel {
  const n = numerosChave(ix);
  return {
    comentarios: n.comentarios,
    porVideo: n.porVideo,
    comTema: n.comTema,
    temasNasDuas: n.temasNasDuas,
    comMomento: n.comMomento,
    revisao: {
      pct: n.revisados.pct,
      revisados: n.revisados.n,
      de: n.revisados.de,
      duvidas: grupos.find((g) => g.id === GRUPO_DUVIDAS)?.membros ?? 0,
      perguntasAbertas: perguntasAbertas(grupos),
      grupos: estadoGrupos,
    },
  };
}

export type TextoDoCartao = { id: 'comentarios' | 'tema' | 'duas' | 'momento' | 'revisao'; titulo: string; valor: string; legenda: string; info: string };

const milhar = (n: number) => n.toLocaleString('pt-BR');
const plural = (n: number, um: string, varios: string) => `${milhar(n)} ${n === 1 ? um : varios}`;

function legendaRevisao(r: CartoesPainel['revisao']): string {
  if (r.grupos === 'carregando') return 'dúvidas e perguntas abertas: carregando…';
  if (r.grupos === 'falhou') return 'dúvidas e perguntas abertas indisponíveis';
  return `${plural(r.duvidas, 'dúvida', 'dúvidas')} e ${plural(r.perguntasAbertas, 'pergunta aberta', 'perguntas abertas')}`;
}

/** Título, valor, legenda e "i" de cada cartão (a legenda do primeiro leva os pontos de Laje e Eduardo na tela). */
export function textosDosCartoes(c: CartoesPainel): TextoDoCartao[] {
  return [
    {
      id: 'comentarios',
      titulo: 'Comentários analisados',
      valor: milhar(c.comentarios),
      legenda: `${ROTULO_VIDEO.L} ${milhar(c.porVideo.L)} · ${ROTULO_VIDEO.E} ${milhar(c.porVideo.E)}`,
      info: 'Os comentários elegíveis do recorte (os excluídos ficam fora de tudo), com quantos são de Laje e de Eduardo. Com os dois vídeos, é o total; com um só, é o total dele.',
    },
    {
      id: 'tema',
      titulo: 'Com pelo menos um tema',
      valor: textoPct(c.comTema.pct),
      legenda: 'os demais não têm categoria do livro',
      info: 'A parte dos comentários do recorte que tem ao menos uma categoria do livro (sem contar SEM). Um comentário conta uma vez, mesmo com várias categorias. Segue o recorte: com R17 ligado, entram também as categorias marcadas pela regra 17; o esquema de agrupamento em uso não muda este número.',
    },
    {
      id: 'duas',
      titulo: 'Temas presentes nas duas audiências',
      valor: `${milhar(c.temasNasDuas.n)} de ${milhar(c.temasNasDuas.de)}`,
      legenda: 'com 2% ou mais dos comentários de cada vídeo',
      info: 'Conta as categorias que aparecem em 2% ou mais dos comentários de Laje e, ao mesmo tempo, em 2% ou mais dos de Eduardo (cada porcentagem sobre os elegíveis do próprio vídeo). O cálculo usa sempre os dois vídeos, mesmo que o recorte mostre só um. Ele segue a escolha de R17: com R17 ligado, as categorias marcadas pela regra 17 entram na conta; desligado, só as literais, e o número pode ser menor. O total (depois do "de") é o número de categorias do recorte, já com o esquema de agrupamento em uso.',
    },
    {
      id: 'momento',
      titulo: 'Momento do vídeo identificado',
      valor: milhar(c.comMomento.n),
      legenda: 'comentários ligados a um minuto do vídeo',
      info: `Comentários do recorte que se referem a algum momento do vídeo (um ou mais trechos com minuto e segundo)${c.comMomento.pct === null ? '' : `: ${textoPct(c.comMomento.pct)} dos comentários do recorte`}.`,
    },
    {
      id: 'revisao',
      titulo: 'Revisão',
      valor: textoPct(c.revisao.pct),
      legenda: legendaRevisao(c.revisao),
      info: 'A porcentagem dos comentários que estão em algum grupo de Verificar e já foram revisados (Confiável, Não confiável ou Analisado); um comentário em dois grupos conta uma vez, e a conta segue o vídeo do recorte. As dúvidas dos codificadores e as perguntas de regra que ainda aguardam conferência (pendência A13) valem para o projeto todo.',
    },
  ];
}

const paraDupla =(c: { id: string; nome: string; L: number; E: number; pctL: number | null; pctE: number | null }): LinhaDupla => ({
  id: c.id,
  nome: c.nome,
  L: c.L,
  E: c.E,
  pctL: c.pctL,
  pctE: c.pctE,
});

/** Supercategorias (as do recorte, com o esquema) da que tem mais comentários para a que tem menos, em % de cada vídeo. */
export function linhasSupercategorias(ix: Indice): LinhaDupla[] {
  return porSupercategoria(ix)
    .map((s, i) => ({ s, i }))
    .sort((a, b) => b.s.total - a.s.total || a.i - b.i)
    .map(({ s }) => paraDupla(s));
}

/** As `limite` categorias com mais comentários (Laje e Eduardo somados; empate fica na ordem do livro). */
export function linhasCategorias(ix: Indice, limite = CATEGORIAS_NO_PAINEL): LinhaDupla[] {
  return porCategoria(ix)
    .map((c, i) => ({ c, i }))
    .sort((a, b) => b.c.total - a.c.total || a.i - b.i)
    .slice(0, Math.max(0, limite))
    .map(({ c }) => paraDupla(c));
}

/** Uma barra de posição por vídeo do recorte; a base é a dos elegíveis do vídeo. */
export function barrasPosicao(ix: Indice): BarraPosicao[] {
  return posicaoPorVideo(ix).map((p) => ({ id: p.video, nome: ROTULO_VIDEO[p.video], A: p.A, C: p.C, I: p.I, base: p.comentarios, video: p.video }));
}

export type LinhaEstado = { estado: EstadoRevisao; rotulo: string; n: number; pct: number | null };

export function linhasEstado(ix: Indice): LinhaEstado[] {
  return porEstado(ix).map((e) => ({ ...e, rotulo: ROTULO_ESTADO[e.estado] }));
}

export function atoresDoPainel(ix: Indice, limite = ATORES_NO_PAINEL): { ator: string; n: number }[] {
  return atoresMaisCitados(ix, limite);
}

export type ItemVerificar = { id: string; titulo: string; membros: number };

/** Os grupos de Verificar na ordem do pacote, com o número de comentários de cada um. */
export function itensVerificar(grupos: readonly GrupoResumo[]): ItemVerificar[] {
  return grupos.map((g) => ({ id: g.id, titulo: g.titulo, membros: g.membros }));
}

// ---- a lista aberta de um clique ----

/** O que foi clicado: uma barra de categoria ou de supercategoria (de um vídeo), ou um segmento de posição de um vídeo. */
export type Selecao =
  | { tipo: 'categoria' | 'supercategoria'; id: string; video: VideoId }
  | { tipo: 'posicao'; video: VideoId; posicao: Posicao };

/** Comentários do recorte de um vídeo com a posição. */
export function linhasDaPosicao(ix: Indice, video: VideoId, posicao: Posicao): LinhaTabela[] {
  const r: LinhaTabela[] = [];
  for (const i of ix.doRecorte) {
    const l = ix.linhas[i]!;
    if (l.video === video && l.posicao === posicao) r.push(l);
  }
  return r;
}

/**
 * Título e comentários da lista de uma seleção, no recorte de agora; `null` se a categoria ou a supercategoria já não
 * existe nele (o recorte ou o esquema mudou) e a lista deve fechar.
 */
export function listaDaSelecao(ix: Indice, sel: Selecao): { titulo: string; linhas: LinhaTabela[] } | null {
  if (sel.tipo === 'posicao') return { titulo: `${ROTULO_VIDEO[sel.video]}: ${ROTULO_POSICAO[sel.posicao]}`, linhas: linhasDaPosicao(ix, sel.video, sel.posicao) };
  const nome =
    sel.tipo === 'categoria'
      ? ix.categorias[ix.posCategoria.get(sel.id) ?? -1]?.nome
      : ix.supercategorias[ix.posSupercategoria.get(sel.id) ?? -1]?.nome;
  if (nome === undefined) return null;
  const todas = sel.tipo === 'categoria' ? linhasDaCategoria(ix, sel.id) : linhasDaSupercategoria(ix, sel.id);
  return { titulo: `${nome}: ${ROTULO_VIDEO[sel.video]}`, linhas: todas.filter((l) => l.video === sel.video) };
}

export const comoAlvos = (linhas: readonly LinhaTabela[]): Alvo[] => linhas.map((l) => ({ video: l.video, id: l.id }));

// ---- tabelas para exportar (xlsx e csv) ----

const casas1 = (p: number | null): number | string => (p === null || !Number.isFinite(p) ? SEM_DADOS : Math.round(p * 10) / 10);

export function tabelaDuplas(linhas: readonly LinhaDupla[], primeira: string): TabelaExportavel {
  return {
    colunas: [primeira, 'Laje (comentários)', 'Laje (%)', 'Eduardo (comentários)', 'Eduardo (%)'],
    linhas: linhas.map((l) => [l.nome, l.L, casas1(l.pctL), l.E, casas1(l.pctE)]),
  };
}

export function tabelaPosicao(barras: readonly BarraPosicao[]): TabelaExportavel {
  return {
    colunas: ['Vídeo', 'Comentários', ...(['A', 'C', 'I'] as const).map((p) => `${ROTULO_POSICAO[p]} (comentários)`)],
    linhas: barras.map((b) => [b.nome, b.base ?? b.A + b.C + b.I, b.A, b.C, b.I]),
  };
}

export function tabelaEstado(linhas: readonly LinhaEstado[]): TabelaExportavel {
  return { colunas: ['Estado', 'Comentários', '%'], linhas: linhas.map((l) => [l.rotulo, l.n, casas1(l.pct)]) };
}

export function tabelaAtores(atores: readonly { ator: string; n: number }[]): TabelaExportavel {
  return { colunas: ['Ator', 'Comentários'], linhas: atores.map((a) => [a.ator, a.n]) };
}
