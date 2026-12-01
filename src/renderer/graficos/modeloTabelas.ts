// Modelo de vista da aba Tabelas e gráficos: as nove análises, os dados de cada tabela (contagem e porcentagem de cada
// célula, com a base no rodapé onde ela faz sentido), de cada gráfico, a tabela que vai para o xlsx e o csv, e a lista de
// comentários de cada clique. Puro (sem React, sem loja): `TabelasGraficos.tsx` só desenha o que sai daqui. Tudo segue o
// núcleo de análise (união nas contagens, bases do próprio vídeo, base 0 = `null`, "sem dados").
import { ROTULO_TIPO_ATOR, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { Alvo, AtorInfo, LinhaTabela, VideoId } from '../../compartilhado/tipos';
import { atoresPorPais, linhasDoAtor, linhasDoPais } from '../analise/atores';
import { SEM_DADOS, pct } from '../analise/bases';
import { linhasDaInterseccao, type Matriz } from '../analise/coocorrencia';
import { linhasDaCategoria, porCategoria, porSupercategoria } from '../analise/contagens';
import {
  colunasDeVideo,
  contagemPorComentario,
  cruzar,
  linhasComNCategorias,
  linhasDaCelula,
  valoresDeVideo,
  videoDaColuna,
  type EixoColunas,
  type EixoLinhas,
} from '../analise/cruzamentos';
import { baseDoVideo, type Indice } from '../analise/indice';
import { linhasDaOrigem, origemPorVideo, OUTROS_ORIGEM, SEM_ORIGEM } from '../analise/origem';
import { videosDoRecorte } from '../analise/recorte';
import type { BarraPosicao } from './BarraEmpilhada';
import type { LinhaDupla } from './BarrasDuplas';
import type { TabelaExportavel } from './exportarTabela';

// ---- as análises ----

export type IdAnalise =
  | 'categoria-video'
  | 'categoria-posicao'
  | 'categoria-ironia'
  | 'categoria-camada'
  | 'super-video'
  | 'coocorrencia'
  | 'atores-pais'
  | 'origem-video'
  | 'contagem';

export type DefAnalise = { id: IdAnalise; titulo: string; info: string };

/** As análises, na ordem do índice; a primeira (categorias por vídeo) é a que abre. */
export const ANALISES: readonly DefAnalise[] = [
  {
    id: 'categoria-video',
    titulo: 'Categoria × vídeo',
    info: 'Quantos comentários de Laje e de Eduardo têm cada categoria, com a porcentagem sobre os comentários elegíveis do próprio vídeo (a base de Laje é o total de Laje, a de Eduardo é o total de Eduardo, e “Os dois” usa o total dos dois). Um comentário com várias categorias aparece em cada uma delas; por isso as linhas não somam o total, que está na última linha. Clique num número ou num nome para ver os comentários.',
  },
  {
    id: 'categoria-posicao',
    titulo: 'Categoria × posição',
    info: 'Em cada categoria, quantos comentários estão alinhados, contrários ou indeterminados em relação ao vídeo. A porcentagem é sobre os comentários da própria categoria (a coluna Total); a última linha mostra a mesma divisão para todos os comentários do recorte. Clique num número para ver os comentários.',
  },
  {
    id: 'categoria-ironia',
    titulo: 'Categoria × ironia',
    info: 'Em cada categoria, quantos comentários têm ironia a favor, ironia contra ou nenhuma. A porcentagem é sobre os comentários da própria categoria (a coluna Total); a última linha mostra a mesma divisão para todos os comentários do recorte. Clique num número para ver os comentários.',
  },
  {
    id: 'categoria-camada',
    titulo: 'Categoria × camada',
    info: 'Em cada categoria, quantos comentários a têm por aplicação literal (o comentário traz a ideia), quantos pela regra 17 (tema trazido do vídeo) e quantos no total. Um comentário pode ter a categoria pelas duas camadas, por isso Literal e R17 podem somar mais que o Total, que conta cada comentário uma vez. Com R17 desligado, a coluna R17 fica em zero. Clique num número para ver os comentários.',
  },
  {
    id: 'super-video',
    titulo: 'Supercategoria × vídeo',
    info: 'Quantos comentários de cada vídeo têm ao menos uma categoria de cada supercategoria (ou de cada grupo do esquema em uso), com a porcentagem sobre os elegíveis do próprio vídeo. Um comentário com várias categorias da mesma supercategoria conta uma vez. Clique num número ou num nome para ver os comentários.',
  },
  {
    id: 'coocorrencia',
    titulo: 'Coocorrência de categorias',
    info: 'Quantos comentários do recorte têm duas categorias ao mesmo tempo. Fora da diagonal, o número é de comentários com as duas; na diagonal, de comentários com a categoria. A cor mais forte marca mais comentários juntos (a escala vai até o maior valor fora da diagonal). Clique numa célula para ver os comentários; o xlsx e o csv levam a matriz inteira.',
  },
  {
    id: 'atores-pais',
    titulo: 'Atores por país',
    info: 'Pessoas, partidos, governos e instituições citados nos comentários, agrupados pelo país que o pesquisador ou a sugestão do programa indica (sem país vai por último). O número do país conta cada comentário uma vez, mesmo que cite dois atores dele, por isso pode ser menor que a soma dos atores. Os temas são as categorias mais frequentes nos comentários que citam o ator. Clique num país ou num ator para ver os comentários, ou num número para ver só os daquele vídeo.',
  },
  {
    id: 'origem-video',
    titulo: 'Origem por vídeo',
    info: 'Países declarados pelos comentaristas (nome, sigla ou bandeira), por vídeo, com a porcentagem sobre os elegíveis do próprio vídeo. Um comentário que declara mais de um país conta em cada um. Lugares que não são reconhecidos como país ficam em “Outros (como escrito)”; comentário sem origem declarada fica em “Sem origem”. Clique num número para ver os comentários.',
  },
  {
    id: 'contagem',
    titulo: 'Categorias por comentário',
    info: 'Quantos comentários têm 0, 1, 2… categorias do recorte (cada categoria conta uma vez por comentário), com a porcentagem sobre o total de cada coluna. Aqui a última linha é a soma, porque cada comentário aparece numa linha só. Clique num número para ver os comentários.',
  },
];

export const ANALISE_INICIAL: IdAnalise = 'categoria-video';

// ---- tabelas de números ----

export type ColunaVista = { rotulo: string; /** a coluna mostra também a porcentagem */ pct: boolean };
/** `pct` nulo: sem dados (base 0). */
export type CelulaVista = { valor: number; pct: number | null };
export type LinhaVista = { id: string; rotulo: string; celulas: CelulaVista[] };
export type TabelaVista = { primeira: string; colunas: ColunaVista[]; linhas: LinhaVista[]; rodape: LinhaVista | null };

const ROTULO_BASE = 'Todos os comentários do recorte';

/** Os elegíveis de cada coluna de vídeo do recorte (Laje, Eduardo, os dois somados). */
function basesDeVideo(ix: Indice): number[] {
  const L = baseDoVideo(ix, 'L');
  const E = baseDoVideo(ix, 'E');
  return videosDoRecorte(ix.recorte).length === 2 ? [L, E, L + E] : [L + E];
}

const celulasDeBase = (bases: number[]): CelulaVista[] => bases.map((b) => ({ valor: b, pct: pct(b, b) }));

function comPctDaBase(valores: number[], bases: number[]): CelulaVista[] {
  return valores.map((v, c) => ({ valor: v, pct: pct(v, bases[c]!) }));
}

/** Todas as categorias do recorte por posição ou por ironia, entre todos os comentários do recorte (o rodapé). */
function distribuicaoDoRecorte(ix: Indice, colunas: 'posicao' | 'ironia'): number[] {
  const chaves: string[] = colunas === 'posicao' ? ['A', 'C', 'I'] : ['a favor', 'contra', ''];
  const v = new Array<number>(chaves.length + 1).fill(0);
  for (const i of ix.doRecorte) {
    const l = ix.linhas[i]!;
    v[chaves.indexOf(colunas === 'posicao' ? l.posicao : l.ironia)]!++;
    v[chaves.length]!++;
  }
  return v;
}

/** Tabela cruzada de categorias ou supercategorias (os números vêm de `cruzar`; aqui entram porcentagens e a base). */
export function tabelaCruzada(ix: Indice, eixo: EixoLinhas, colunas: EixoColunas): TabelaVista {
  const t = cruzar(ix, eixo, colunas);
  const primeira = eixo === 'categoria' ? 'Categoria' : 'Supercategoria';
  if (colunas === 'video') {
    const bases = basesDeVideo(ix);
    return {
      primeira,
      colunas: t.colunas.map((rotulo) => ({ rotulo, pct: true })),
      linhas: t.linhas.map((l) => ({ id: l.id, rotulo: l.rotulo, celulas: comPctDaBase(l.valores, bases) })),
      rodape: { id: 'base', rotulo: ROTULO_BASE, celulas: celulasDeBase(bases) },
    };
  }
  if (colunas === 'camada') {
    return {
      primeira,
      colunas: t.colunas.map((rotulo) => ({ rotulo, pct: false })),
      linhas: t.linhas.map((l) => ({ id: l.id, rotulo: l.rotulo, celulas: l.valores.map((valor) => ({ valor, pct: null })) })),
      rodape: null,
    };
  }
  // posição e ironia: a última coluna é o total da linha, base das porcentagens
  const total = t.colunas.length - 1;
  const celulas = (valores: number[]): CelulaVista[] => valores.map((valor, c) => ({ valor, pct: c === total ? null : pct(valor, valores[total]!) }));
  const base = distribuicaoDoRecorte(ix, colunas);
  return {
    primeira,
    colunas: t.colunas.map((rotulo, c) => ({ rotulo, pct: c !== total })),
    linhas: t.linhas.map((l) => ({ id: l.id, rotulo: l.rotulo, celulas: celulas(l.valores) })),
    rodape: { id: 'base', rotulo: ROTULO_BASE, celulas: celulas(base) },
  };
}

/** Categorias por comentário: a base de cada coluna é a soma dela (cada comentário está em uma linha só). */
export function tabelaContagem(ix: Indice): TabelaVista {
  const t = contagemPorComentario(ix);
  const somas = t.colunas.map((_, c) => t.linhas.reduce((s, l) => s + l.valores[c]!, 0));
  return {
    primeira: 'Categorias no comentário',
    colunas: t.colunas.map((rotulo) => ({ rotulo, pct: true })),
    linhas: t.linhas.map((l) => ({ id: l.id, rotulo: l.rotulo, celulas: comPctDaBase(l.valores, somas) })),
    rodape: { id: 'total', rotulo: 'Total de comentários', celulas: celulasDeBase(somas) },
  };
}

/** Origem declarada por vídeo: países reconhecidos, "Outros (como escrito)" e "Sem origem". */
export function tabelaOrigem(ix: Indice): TabelaVista {
  const o = origemPorVideo(ix);
  const bases = basesDeVideo(ix);
  const linha = (id: string, rotulo: string, c: { L: number; E: number }): LinhaVista => ({ id, rotulo, celulas: comPctDaBase(valoresDeVideo(ix, c.L, c.E), bases) });
  return {
    primeira: 'Origem declarada',
    colunas: colunasDeVideo(ix).map((rotulo) => ({ rotulo, pct: true })),
    linhas: [...o.paises.map((p) => linha(p.pais, p.pais, p)), linha(OUTROS_ORIGEM, o.outros.rotulo, o.outros), linha(SEM_ORIGEM, o.semOrigem.rotulo, o.semOrigem)],
    rodape: { id: 'base', rotulo: ROTULO_BASE, celulas: celulasDeBase(bases) },
  };
}

// ---- atores por país ----

export type LinhaAtorVista = {
  chave: string;
  nivel: 'pais' | 'ator';
  rotulo: string;
  /** Só nos atores; "Sem tipo" quando não foi classificado. */
  tipo: string;
  /** Uma contagem por coluna de vídeo do recorte. */
  valores: number[];
  /** Os três temas mais ligados ao ator ("Nome (n), …"); vazio no país. */
  temas: string;
  pais: string;
  semPais: boolean;
  ator: string;
};
export type TabelaAtoresVista = { colunas: string[]; linhas: LinhaAtorVista[] };

const TEMAS_POR_ATOR = 3;

export function tabelaAtoresPorPais(ix: Indice, info: readonly AtorInfo[]): TabelaAtoresVista {
  const linhas: LinhaAtorVista[] = [];
  for (const p of atoresPorPais(ix, info)) {
    linhas.push({ chave: `pais:${p.semPais ? '' : p.pais}`, nivel: 'pais', rotulo: p.pais, tipo: '', valores: valoresDeVideo(ix, p.L, p.E), temas: '', pais: p.pais, semPais: p.semPais, ator: '' });
    for (const a of p.atores) {
      linhas.push({
        chave: `ator:${a.ator}`,
        nivel: 'ator',
        rotulo: a.ator,
        tipo: ROTULO_TIPO_ATOR[a.tipo],
        valores: valoresDeVideo(ix, a.L, a.E),
        temas: a.temas.slice(0, TEMAS_POR_ATOR).map((t) => `${t.nome} (${t.n})`).join(', '),
        pais: p.pais,
        semPais: p.semPais,
        ator: a.ator,
      });
    }
  }
  return { colunas: colunasDeVideo(ix), linhas };
}

// ---- tabelas para exportar (xlsx e csv) ----

const casas1 = (p: number | null): number | string => (p === null || !Number.isFinite(p) ? SEM_DADOS : Math.round(p * 10) / 10);

/** Uma coluna de contagem e, onde há, uma de porcentagem (uma casa; "sem dados" na base 0); a base entra como última linha. */
export function tabelaExportavel(t: TabelaVista): TabelaExportavel {
  const linhas = t.rodape ? [...t.linhas, t.rodape] : t.linhas;
  return {
    colunas: [t.primeira, ...t.colunas.flatMap((c) => (c.pct ? [c.rotulo, `${c.rotulo} (%)`] : [c.rotulo]))],
    linhas: linhas.map((l) => [l.rotulo, ...l.celulas.flatMap((c, k) => (t.colunas[k]!.pct ? [c.valor, casas1(c.pct)] : [c.valor]))]),
  };
}

export function tabelaExportavelAtores(t: TabelaAtoresVista): TabelaExportavel {
  return {
    colunas: ['País', 'Ator', 'Tipo', ...t.colunas, 'Temas mais ligados'],
    linhas: t.linhas.map((l) => [l.pais, l.ator, l.tipo, ...l.valores, l.temas]),
  };
}

/** A matriz inteira: uma linha por categoria, a diagonal é o número de comentários da categoria. */
export function tabelaDaMatriz(m: Matriz): TabelaExportavel {
  return { colunas: ['Categoria', ...m.nomes], linhas: m.nomes.map((nome, i) => [nome, ...m.valores[i]!]) };
}

// ---- dados dos gráficos ----

const paraDupla = (c: { id: string; nome: string; L: number; E: number; pctL: number | null; pctE: number | null }): LinhaDupla => ({
  id: c.id,
  nome: c.nome,
  L: c.L,
  E: c.E,
  pctL: c.pctL,
  pctE: c.pctE,
});

/** Categorias ou supercategorias do recorte na ordem do livro, em % de cada vídeo (a mesma ordem da tabela). */
export function linhasDuplas(ix: Indice, eixo: EixoLinhas): LinhaDupla[] {
  return (eixo === 'categoria' ? porCategoria(ix) : porSupercategoria(ix)).map(paraDupla);
}

/** Uma barra por categoria com a divisão por posição; a base é o total da categoria. */
export function barrasPosicaoPorCategoria(ix: Indice): BarraPosicao[] {
  return cruzar(ix, 'categoria', 'posicao').linhas.map((l) => ({ id: l.id, nome: l.rotulo, A: l.valores[0]!, C: l.valores[1]!, I: l.valores[2]! }));
}

/** Os países reconhecidos mais citados, por vídeo (porcentagem sobre os elegíveis do vídeo). */
export function linhasOrigemDuplas(ix: Indice, limite = 12): LinhaDupla[] {
  const bL = baseDoVideo(ix, 'L');
  const bE = baseDoVideo(ix, 'E');
  return origemPorVideo(ix)
    .paises.slice(0, Math.max(0, limite))
    .map((p) => ({ id: p.pais, nome: p.pais, L: p.L, E: p.E, pctL: pct(p.L, bL), pctE: pct(p.E, bE) }));
}

/** Uma barra por nº de categorias no comentário, por vídeo. */
export function linhasContagemDuplas(ix: Indice): LinhaDupla[] {
  const bL = baseDoVideo(ix, 'L');
  const bE = baseDoVideo(ix, 'E');
  return contagemPorComentario(ix).linhas.map((l) => {
    const k = Number(l.id);
    const cL = colunaDoVideo(ix, 'L');
    const cE = colunaDoVideo(ix, 'E');
    const L = cL === null ? 0 : l.valores[cL]!;
    const E = cE === null ? 0 : l.valores[cE]!;
    return { id: l.id, nome: `${k} ${k === 1 ? 'categoria' : 'categorias'}`, L, E, pctL: pct(L, bL), pctE: pct(E, bE) };
  });
}

/** A coluna de um vídeo nas tabelas por vídeo do recorte; `null` se o recorte deixa o vídeo de fora. */
export function colunaDoVideo(ix: Indice, video: VideoId): number | null {
  const vs = videosDoRecorte(ix.recorte);
  if (vs.length === 2) return video === 'L' ? 0 : 1;
  return vs[0] === video ? 0 : null;
}

// ---- a lista aberta de um clique ----

/**
 * A coluna clicada numa tabela por vídeo, pelo significado: o vídeo, ou 'ambos' para a coluna "Os dois" (revisão final
 * da Etapa 3, como nas janelas laterais): mudar o recorte de Eduardo para "os dois" não troca a lista aberta para o Laje.
 */
export type ColunaVideo = VideoId | 'ambos';

/** A coluna clicada (a posição na tabela do recorte de agora), pelo significado. */
export function colunaVideoClicada(ix: Indice, coluna: number): ColunaVideo {
  return videoDaColuna(ix, coluna) ?? 'ambos';
}

/** A posição da coluna no recorte de agora, ou `null` se o recorte a deixa de fora (outro vídeo, ou "Os dois" com um só). */
export function posicaoDaColunaVideo(ix: Indice, v: ColunaVideo): number | null {
  const vs = videosDoRecorte(ix.recorte);
  if (vs.length === 2) return v === 'L' ? 0 : v === 'E' ? 1 : 2;
  return v === vs[0] ? 0 : null;
}

/**
 * O que foi clicado numa tabela ou num gráfico. Numa tabela por vídeo guarda o vídeo (`ColunaVideo`); nas outras
 * (posição, ironia, camada), `coluna` é a posição na tabela da análise, que não depende do recorte.
 */
export type Selecao =
  | { tipo: 'celula'; eixo: EixoLinhas; colunas: Exclude<EixoColunas, 'video'>; id: string; coluna: number }
  | { tipo: 'celula'; eixo: EixoLinhas; colunas: 'video'; id: string; video: ColunaVideo }
  | { tipo: 'coocorrencia'; a: string; b: string }
  | { tipo: 'pais'; pais: string; semPais: boolean; video?: ColunaVideo }
  | { tipo: 'ator'; ator: string; video?: ColunaVideo }
  | { tipo: 'origem'; alvo: string; video: ColunaVideo }
  | { tipo: 'contagem'; k: number; video: ColunaVideo };

/** A seleção de uma célula de `tabelaCruzada` (`coluna`: a posição clicada, no recorte de agora). */
export function selecaoDaCelula(ix: Indice, eixo: EixoLinhas, colunas: EixoColunas, id: string, coluna: number): Selecao {
  return colunas === 'video' ? { tipo: 'celula', eixo, colunas, id, video: colunaVideoClicada(ix, coluna) } : { tipo: 'celula', eixo, colunas, id, coluna };
}

export const comoAlvos = (linhas: readonly LinhaTabela[]): Alvo[] => linhas.map((l) => ({ video: l.video, id: l.id }));

const nomeDe = (ix: Indice, eixo: EixoLinhas, id: string): string | undefined =>
  eixo === 'categoria' ? ix.categorias[ix.posCategoria.get(id) ?? -1]?.nome : ix.supercategorias[ix.posSupercategoria.get(id) ?? -1]?.nome;

/** Acrescenta " — Laje" ou " — Eduardo" quando a coluna é de um vídeo e o recorte tem os dois. */
const comVideo = (titulo: string, ix: Indice, v: ColunaVideo): string =>
  v !== 'ambos' && videosDoRecorte(ix.recorte).length === 2 ? `${titulo} — ${ROTULO_VIDEO[v]}` : titulo;

/**
 * Título e comentários da lista de uma seleção, no recorte de agora; `null` se o que foi clicado já não existe nele (o
 * recorte ou o esquema mudou) e a lista deve fechar.
 */
export function listaDaSelecao(ix: Indice, info: readonly AtorInfo[], sel: Selecao): { titulo: string; linhas: LinhaTabela[] } | null {
  switch (sel.tipo) {
    case 'celula': {
      const nome = nomeDe(ix, sel.eixo, sel.id);
      const posicao = sel.colunas === 'video' ? posicaoDaColunaVideo(ix, sel.video) : sel.coluna;
      if (nome === undefined || posicao === null) return null;
      const coluna = cruzar(ix, sel.eixo, sel.colunas).colunas[posicao];
      if (coluna === undefined) return null;
      return { titulo: `${nome}: ${coluna}`, linhas: linhasDaCelula(ix, sel.eixo, sel.colunas, sel.id, posicao) };
    }
    case 'coocorrencia': {
      const a = nomeDe(ix, 'categoria', sel.a);
      const b = nomeDe(ix, 'categoria', sel.b);
      if (a === undefined || b === undefined) return null;
      return sel.a === sel.b
        ? { titulo: a, linhas: linhasDaCategoria(ix, sel.a) }
        : { titulo: `${a} e ${b}`, linhas: linhasDaInterseccao(ix, sel.a, sel.b) };
    }
    case 'pais':
    case 'ator': {
      // sem `video`, a linha inteira (o nome clicado); com ele, a coluna daquele vídeo (revisão da Etapa 3, como o M-3)
      let posicao: number | null = null;
      if (sel.video !== undefined) {
        posicao = posicaoDaColunaVideo(ix, sel.video);
        if (posicao === null) return null;
      }
      const v = posicao === null ? null : videoDaColuna(ix, posicao);
      const todas = sel.tipo === 'pais' ? linhasDoPais(ix, info, sel.semPais ? '' : sel.pais) : linhasDoAtor(ix, sel.ator);
      const linhas = v === null ? todas : todas.filter((l) => l.video === v);
      // o país ou o ator saiu do recorte (ou não tem comentário no vídeo clicado): a lista fecha
      if (linhas.length === 0) return null;
      const base = sel.tipo === 'pais' ? (sel.semPais ? 'Atores sem país' : `País: ${sel.pais}`) : `Ator: ${sel.ator}`;
      return { titulo: sel.video === undefined ? base : comVideo(base, ix, sel.video), linhas };
    }
    case 'origem': {
      const posicao = posicaoDaColunaVideo(ix, sel.video);
      if (posicao === null) return null;
      const v = videoDaColuna(ix, posicao);
      const todas = linhasDaOrigem(ix, sel.alvo);
      return { titulo: comVideo(`Origem: ${sel.alvo}`, ix, sel.video), linhas: v === null ? todas : todas.filter((l) => l.video === v) };
    }
    case 'contagem': {
      const posicao = posicaoDaColunaVideo(ix, sel.video);
      if (posicao === null) return null;
      const titulo = `${sel.k} ${sel.k === 1 ? 'categoria' : 'categorias'} por comentário`;
      return { titulo: comVideo(titulo, ix, sel.video), linhas: linhasComNCategorias(ix, sel.k, videoDaColuna(ix, posicao)) };
    }
  }
}
