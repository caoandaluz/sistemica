// Modelo de vista das janelas da coluna lateral (Bolhas, L × E, Posição, Origem, Datas, Vídeo, Juntos e Atores): os dados de cada gráfico, a
// lista de comentários de cada clique e a tabela que vai para o xlsx e o csv, a partir do índice do recorte. Puro (sem
// React, sem loja): as janelas `.tsx` só desenham o que sai daqui. Tudo segue o núcleo de análise: união nas contagens
// (a bolha da supercategoria mostra o número do núcleo, nunca a soma das categorias), bases do próprio vídeo, base 0 =
// `null` = "sem dados".
//
// O que foi clicado é guardado pelo seu significado (a categoria, o vídeo, o país, o dia), nunca pela posição numa
// coluna: o recorte pode mudar com a lista aberta. Cada `listaDe...` devolve `null` quando o que foi clicado deixou o
// recorte (a categoria sumiu do esquema, o vídeo saiu do recorte, o país ou o dia já não tem comentário), e a janela
// fecha a lista.
import { chaveNome } from '../../compartilhado/esquema';
import { ROTULO_POSICAO, ROTULO_TIPO_ATOR, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { AtorInfo, LinhaTabela, Posicao, TipoAtor, VideoId } from '../../compartilhado/tipos';
import { SEM_DADOS, pct } from '../analise/bases';
import { linhasDaCategoria, porCategoria, porSupercategoria } from '../analise/contagens';
import { atoresPorPais, linhasDoAtor, linhasDoPais, SEM_PAIS, type PaisContado } from '../analise/atores';
import { linhasDaInterseccao, type Matriz } from '../analise/coocorrencia';
import { cruzar } from '../analise/cruzamentos';
import { baseDoVideo, POS_VIDEO, videoNoRecorte, type Indice } from '../analise/indice';
import { linhasDaOrigem, origemPorVideo, OUTROS_ORIGEM, SEM_ORIGEM } from '../analise/origem';
import { videosDoRecorte } from '../analise/recorte';
import { linhaDoTempoDoVideo, linhasDoMinuto, linhasDoPeriodo, porData } from '../analise/tempo';
import { PALETA_GRUPOS } from '../graficos/apoio';
import type { BarraPosicao } from '../graficos/BarraEmpilhada';
import type { LinhaDupla } from '../graficos/BarrasDuplas';
import type { GrupoBolha } from '../graficos/Bolhas';
import type { TabelaExportavel } from '../graficos/exportarTabela';
import { linhasDuplas } from '../graficos/modeloTabelas';
import { pontosPorData, pontosPorMinuto, type PontoTempo } from '../graficos/LinhaDoTempo';

/** A lista de comentários de um clique: o título e as linhas, na ordem da Tabela mestre. */
export type ListaAberta = { titulo: string; linhas: LinhaTabela[] };

const casas1 = (p: number | null): number | string => (p === null || !Number.isFinite(p) ? SEM_DADOS : Math.round(p * 10) / 10);

/** Da maior para a menor; o empate fica na ordem em que vieram (a do livro). */
function porMaior<T>(xs: readonly T[], valor: (x: T) => number): T[] {
  return xs
    .map((x, i) => ({ x, i }))
    .sort((a, b) => valor(b.x) - valor(a.x) || a.i - b.i)
    .map(({ x }) => x);
}

// ---- Bolhas ----

export type ItemBolha = { id: string; nome: string; total: number; L: number; E: number };
export type SuperLista = ItemBolha & { categorias: ItemBolha[] };

/** A supercategoria em que se entrou, se ainda existe e tem comentário no recorte; senão `null` (todas). */
export function entradaDeBolhas(ix: Indice, entrada: string | null): string | null {
  if (entrada === null) return null;
  return porSupercategoria(ix).some((s) => s.id === entrada && s.total > 0) ? entrada : null;
}

/** Os grupos das bolhas: uma supercategoria (a em que se entrou) ou todas, cada uma com a união que o núcleo calcula. */
export function gruposDeBolhas(ix: Indice, entrada: string | null): GrupoBolha[] {
  const dentro = entradaDeBolhas(ix, entrada);
  const categorias = new Map(porCategoria(ix).map((c) => [c.id, c]));
  // a cor é a posição da supercategoria entre todas as que têm comentário: entrar nela não muda a cor
  return porSupercategoria(ix)
    .filter((s) => s.total > 0)
    .map((s, i) => ({ s, cor: PALETA_GRUPOS[i % PALETA_GRUPOS.length]! }))
    .filter(({ s }) => dentro === null || s.id === dentro)
    .map(({ s, cor }) => ({
      id: s.id,
      nome: s.nome,
      uniao: s.total,
      cor,
      filhos: s.categorias
        .map((id) => categorias.get(id)!)
        .filter((c) => c.total > 0)
        .map((c) => ({ id: c.id, nome: c.nome, valor: c.total, L: c.L, E: c.E })),
    }));
}

const item = (c: { id: string; nome: string; total: number; L: number; E: number }): ItemBolha => ({ id: c.id, nome: c.nome, total: c.total, L: c.L, E: c.E });

/** A lista ao lado das bolhas (nomes inteiros e contagens, para o teclado e o leitor de tela), das maiores para as menores. */
export function itensDeBolhas(ix: Indice, entrada: string | null): SuperLista[] {
  const dentro = entradaDeBolhas(ix, entrada);
  const categorias = new Map(porCategoria(ix).map((c) => [c.id, c]));
  const supers = porSupercategoria(ix).filter((s) => s.total > 0 && (dentro === null || s.id === dentro));
  return porMaior(supers, (s) => s.total).map((s) => ({
    ...item(s),
    categorias: porMaior(
      s.categorias.map((id) => categorias.get(id)!).filter((c) => c.total > 0),
      (c) => c.total,
    ).map(item),
  }));
}

export function resumoDaCategoria(ix: Indice, id: string): ItemBolha | null {
  const c = porCategoria(ix).find((x) => x.id === id);
  return c ? item(c) : null;
}

/** Os comentários de uma categoria do recorte; `null` se a bolha já não está no recorte (sumiu, ou ficou sem comentário). */
export function listaDeBolhas(ix: Indice, id: string): ListaAberta | null {
  const c = resumoDaCategoria(ix, id);
  if (c === null || c.total === 0) return null;
  return { titulo: c.nome, linhas: linhasDaCategoria(ix, id) };
}

// ---- L × E ----

export type OrdemLxE = 'total' | 'diferenca';

/** Distância entre as duas porcentagens, em pontos percentuais; `null` se uma delas não tem base (recorte de um vídeo só). */
export function diferencaLxE(l: Pick<LinhaDupla, 'pctL' | 'pctE'>): number | null {
  return l.pctL === null || l.pctE === null ? null : Math.abs(l.pctL - l.pctE);
}

/** As categorias do recorte em % de cada vídeo, por total (Laje + Eduardo) ou pela maior diferença; o empate fica na ordem do livro. */
export function linhasLxE(ix: Indice, ordem: OrdemLxE): LinhaDupla[] {
  const linhas = linhasDuplas(ix, 'categoria');
  return ordem === 'total' ? porMaior(linhas, (l) => l.L + l.E) : porMaior(linhas, (l) => diferencaLxE(l) ?? -1);
}

/** O que foi clicado numa barra de L × E: a categoria e o vídeo da barra. */
export type SelecaoLxE = { id: string; video: VideoId };

export function listaDeLxE(ix: Indice, sel: SelecaoLxE): ListaAberta | null {
  if (!videoNoRecorte(ix, sel.video)) return null;
  const c = resumoDaCategoria(ix, sel.id);
  if (c === null) return null;
  return { titulo: `${c.nome}: ${ROTULO_VIDEO[sel.video]}`, linhas: linhasDaCategoria(ix, sel.id).filter((l) => l.video === sel.video) };
}

export function tabelaDeLxE(linhas: readonly LinhaDupla[]): TabelaExportavel {
  return {
    colunas: ['Categoria', 'Laje (comentários)', 'Laje (%)', 'Eduardo (comentários)', 'Eduardo (%)', 'Diferença (pontos)'],
    linhas: linhas.map((l) => [l.nome, l.L, casas1(l.pctL), l.E, casas1(l.pctE), casas1(diferencaLxE(l))]),
  };
}

// ---- Posição ----

const POSICOES: readonly Posicao[] = ['A', 'C', 'I'];

type PosicaoDaCategoria = { id: string; nome: string; A: number; C: number; I: number; total: number; aFavor: number; contra: number };

function posicaoPorCategoria(ix: Indice): PosicaoDaCategoria[] {
  const posicao = cruzar(ix, 'categoria', 'posicao').linhas;
  const ironia = cruzar(ix, 'categoria', 'ironia').linhas;
  return posicao.map((l, i) => ({
    id: l.id,
    nome: l.rotulo,
    A: l.valores[0]!,
    C: l.valores[1]!,
    I: l.valores[2]!,
    total: l.valores[3]!,
    aFavor: ironia[i]!.valores[0]!,
    contra: ironia[i]!.valores[1]!,
  }));
}

/** A ironia por escrito ("ironia 3 (a favor 2, contra 1)"): a barra nunca marca a ironia só por cor. */
export function notaDeIronia(aFavor: number, contra: number): string {
  if (aFavor + contra === 0) return 'sem ironia';
  const partes = [...(aFavor > 0 ? [`a favor ${aFavor}`] : []), ...(contra > 0 ? [`contra ${contra}`] : [])];
  return `ironia ${aFavor + contra} (${partes.join(', ')})`;
}

/** Uma barra por categoria com alinhado, contrário e indeterminado sobre os comentários dela; da maior para a menor. */
export function barrasDePosicao(ix: Indice): BarraPosicao[] {
  return porMaior(posicaoPorCategoria(ix), (c) => c.total).map((c) => ({
    id: c.id,
    nome: c.nome,
    A: c.A,
    C: c.C,
    I: c.I,
    nota: notaDeIronia(c.aFavor, c.contra),
  }));
}

/** O que foi clicado numa barra de posição: a categoria e a posição do trecho. */
export type SelecaoPosicao = { id: string; posicao: Posicao };

export function listaDePosicao(ix: Indice, sel: SelecaoPosicao): ListaAberta | null {
  const c = resumoDaCategoria(ix, sel.id);
  if (c === null) return null;
  return { titulo: `${c.nome}: ${ROTULO_POSICAO[sel.posicao]}`, linhas: linhasDaCategoria(ix, sel.id).filter((l) => l.posicao === sel.posicao) };
}

export function tabelaDePosicao(ix: Indice): TabelaExportavel {
  return {
    colunas: ['Categoria', ...POSICOES.map((p) => ROTULO_POSICAO[p][0]!.toUpperCase() + ROTULO_POSICAO[p].slice(1)), 'Total', 'Ironia a favor', 'Ironia contra'],
    linhas: porMaior(posicaoPorCategoria(ix), (c) => c.total).map((c) => [c.nome, c.A, c.C, c.I, c.total, c.aFavor, c.contra]),
  };
}

// ---- Origem ----

export type LinhaOrigem = { id: string; rotulo: string; tipo: 'pais' | 'outros' | 'sem'; L: number; E: number; total: number; pctL: number | null; pctE: number | null };

/** Países reconhecidos (do mais citado ao menos), depois "Outros (como escrito)" e "Sem origem", sempre separados. */
export function linhasDeOrigem(ix: Indice): LinhaOrigem[] {
  const o = origemPorVideo(ix);
  const bL = baseDoVideo(ix, 'L');
  const bE = baseDoVideo(ix, 'E');
  const linha = (id: string, rotulo: string, tipo: LinhaOrigem['tipo'], c: { L: number; E: number; total: number }): LinhaOrigem => ({
    id,
    rotulo,
    tipo,
    L: c.L,
    E: c.E,
    total: c.total,
    pctL: pct(c.L, bL),
    pctE: pct(c.E, bE),
  });
  return [
    ...o.paises.map((p) => linha(p.pais, p.pais, 'pais', p)),
    linha(OUTROS_ORIGEM, o.outros.rotulo, 'outros', o.outros),
    linha(SEM_ORIGEM, o.semOrigem.rotulo, 'sem', o.semOrigem),
  ];
}

/** O gráfico: os `limite` países mais citados e, separadas, as linhas "Outros (como escrito)" e "Sem origem" (as que têm comentário). */
export function barrasDeOrigem(ix: Indice, limite = 15): LinhaDupla[] {
  const todas = linhasDeOrigem(ix);
  const paises = todas.filter((l) => l.tipo === 'pais').slice(0, Math.max(0, limite));
  const especiais = todas.filter((l) => l.tipo !== 'pais' && l.total > 0);
  return [...paises, ...especiais].map((l) => ({ id: l.id, nome: l.rotulo, L: l.L, E: l.E, pctL: l.pctL, pctE: l.pctE }));
}

/** O que foi clicado: o país (ou "Outros (como escrito)" ou "Sem origem") e o vídeo do número; `null`: os dois vídeos. */
export type SelecaoOrigem = { alvo: string; video: VideoId | null };

export function listaDeOrigem(ix: Indice, sel: SelecaoOrigem): ListaAberta | null {
  if (sel.video !== null && !videoNoRecorte(ix, sel.video)) return null;
  const todas = linhasDaOrigem(ix, sel.alvo);
  if (todas.length === 0) return null;
  const doisVideos = videosDoRecorte(ix.recorte).length === 2;
  return {
    titulo: sel.video !== null && doisVideos ? `Origem: ${sel.alvo} — ${ROTULO_VIDEO[sel.video]}` : `Origem: ${sel.alvo}`,
    linhas: sel.video === null ? todas : todas.filter((l) => l.video === sel.video),
  };
}

export function tabelaDeOrigem(ix: Indice): TabelaExportavel {
  return {
    colunas: ['Origem declarada', 'Laje (comentários)', 'Laje (%)', 'Eduardo (comentários)', 'Eduardo (%)'],
    linhas: linhasDeOrigem(ix).map((l) => [l.rotulo, l.L, casas1(l.pctL), l.E, casas1(l.pctE)]),
  };
}

// ---- Datas ----

export type PeriodoDatas = 'dia' | 'semana';

/** Os pontos do gráfico por dia ou semana (fuso do computador) e os comentários de data ilegível, contados à parte. */
export function pontosDeDatas(ix: Indice, periodo: PeriodoDatas): { pontos: PontoTempo[]; semData: number } {
  const r = porData(ix, periodo);
  return { pontos: pontosPorData(r.pontos), semData: r.semData };
}

/** O que foi clicado: o dia ou a semana (pela data de início, `AAAA-MM-DD`). */
export type SelecaoDatas = { periodo: PeriodoDatas; inicio: string };

const dataBr = (inicio: string) => inicio.split('-').reverse().join('/');

export function listaDeDatas(ix: Indice, sel: SelecaoDatas): ListaAberta | null {
  const linhas = linhasDoPeriodo(ix, sel.periodo, sel.inicio);
  if (linhas.length === 0) return null;
  return { titulo: sel.periodo === 'dia' ? `Postados em ${dataBr(sel.inicio)}` : `Semana de ${dataBr(sel.inicio)}`, linhas };
}

/** O fuso horário deste computador (IANA, como "America/Sao_Paulo"), em que os dias e as semanas de Datas são contados. */
export function fusoDoComputador(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'desconhecido';
  } catch {
    return 'desconhecido';
  }
}

/**
 * A frase do rodapé de um arquivo exportado da janela Datas (revisão final da Etapa 3): os dias e as semanas são os do
 * fuso deste computador, e o mesmo comentário pode cair em outro dia num computador com outro fuso.
 */
export function notaDoFuso(fuso: string = fusoDoComputador()): string {
  return `Dias e semanas no fuso horário deste computador: ${fuso}`;
}

export function tabelaDeDatas(pontos: readonly PontoTempo[], periodo: PeriodoDatas): TabelaExportavel {
  return {
    colunas: [periodo === 'dia' ? 'Dia' : 'Semana (início)', 'Laje', 'Eduardo', 'Total'],
    linhas: pontos.map((p) => [p.rotulo, p.L, p.E, p.L + p.E]),
  };
}

/** Para exportar: cada supercategoria (com a união) seguida das suas categorias. */
export function tabelaDeBolhas(itens: readonly SuperLista[]): TabelaExportavel {
  return {
    colunas: ['Supercategoria', 'Categoria', 'Comentários', 'Laje', 'Eduardo'],
    linhas: itens.flatMap((s) => [
      [s.nome, '', s.total, s.L, s.E],
      ...s.categorias.map((c) => [s.nome, c.nome, c.total, c.L, c.E]),
    ]),
  };
}

// ---- Vídeo ----

/**
 * Quantos minutos tem o eixo de um vídeo: os da duração lida do próprio vídeo (`duracaoSeg`), e nunca menos do que o último
 * minuto com comentário mais um (um dado que passa da duração, por um vídeo mais curto que o da pesquisa, aparece mesmo
 * assim). Sem duração (o vídeo ainda não carregou, ou não existe), vale só o dado.
 */
export function minutosDoEixo(ultimoMinutoComDado: number | null, duracaoSeg: number | null): number {
  const dado = ultimoMinutoComDado === null ? 0 : ultimoMinutoComDado + 1;
  const duracao = duracaoSeg !== null && Number.isFinite(duracaoSeg) && duracaoSeg > 0 ? Math.ceil(duracaoSeg / 60) : 0;
  return Math.max(dado, duracao);
}

/** Os pontos do gráfico de um vídeo: um por minuto, de 0 até o fim do eixo, com zero onde nenhum comentário se refere. */
export function pontosDoVideo(ix: Indice, video: VideoId, duracaoSeg: number | null): PontoTempo[] {
  if (!videoNoRecorte(ix, video)) return [];
  const dados = linhaDoTempoDoVideo(ix, video);
  const total = minutosDoEixo(dados.length > 0 ? dados.length - 1 : null, duracaoSeg);
  const linha = Array.from({ length: total }, (_, minuto) => ({ minuto, n: dados[minuto]?.n ?? 0 }));
  return pontosPorMinuto(linha, video);
}

/** O que foi clicado: o vídeo e o minuto (0 é o primeiro). */
export type SelecaoVideo = { video: VideoId; minuto: number };

export function listaDeVideo(ix: Indice, sel: SelecaoVideo): ListaAberta | null {
  if (!videoNoRecorte(ix, sel.video)) return null;
  const linhas = linhasDoMinuto(ix, sel.video, sel.minuto);
  return linhas.length === 0 ? null : { titulo: `${ROTULO_VIDEO[sel.video]}: minuto ${sel.minuto}`, linhas };
}

/** Quantos comentários do vídeo, no recorte, não citam nenhum momento (ficam fora do gráfico), e quantos são ao todo. */
export function semMomentoNoVideo(ix: Indice, video: VideoId): { sem: number; total: number } {
  if (!videoNoRecorte(ix, video)) return { sem: 0, total: 0 };
  let sem = 0;
  let total = 0;
  for (const i of ix.doRecorte) {
    if (ix.videoDaLinha[i] !== POS_VIDEO[video]) continue;
    total++;
    if (ix.linhas[i]!.momentosSeg.length === 0) sem++;
  }
  return { sem, total };
}

export function tabelaDoVideo(pontos: readonly PontoTempo[], video: VideoId): TabelaExportavel {
  return { colunas: ['Minuto', `Comentários (${ROTULO_VIDEO[video]})`], linhas: pontos.map((p) => [Number(p.id), video === 'L' ? p.L : p.E]) };
}

// ---- Juntos ----

/** O que foi clicado na matriz: as duas categorias da célula (na diagonal, a mesma duas vezes). */
export type SelecaoJuntos = { a: string; b: string };

export function listaDeJuntos(ix: Indice, sel: SelecaoJuntos): ListaAberta | null {
  const a = resumoDaCategoria(ix, sel.a);
  const b = resumoDaCategoria(ix, sel.b);
  if (a === null || b === null) return null;
  // a lista fecha também quando o par ficou sem comentário junto (o recorte mudou), como nas outras janelas
  const linhas = linhasDaInterseccao(ix, sel.a, sel.b);
  return linhas.length === 0 ? null : { titulo: sel.a === sel.b ? a.nome : `${a.nome} e ${b.nome}`, linhas };
}

export function tabelaDeJuntos(m: Matriz): TabelaExportavel {
  return { colunas: ['Categoria', ...m.nomes], linhas: m.nomes.map((nome, i) => [nome, ...m.valores[i]!]) };
}

// ---- Atores ----

/** A marca de onde veio a classificação do ator: a sugestão embutida, a correção do pesquisador ou nada. */
export type MarcaDoAtor = 'sugestão' | 'corrigido' | 'sem classificação';

const MARCA: Record<AtorInfo['fonte'], MarcaDoAtor> = { sugestao: 'sugestão', pesquisador: 'corrigido', nenhuma: 'sem classificação' };

export type LinhaAtor = PaisContado['atores'][number] & {
  rotuloTipo: string;
  marca: MarcaDoAtor;
  /** O país como está gravado para o ator (o campo de edição começa por ele), que pode diferir da grafia do grupo. */
  paisEscrito: string;
  /** A lista embutida no programa tem sugestão para o ator. */
  comSugestao: boolean;
};
export type GrupoDePais = Omit<PaisContado, 'atores'> & { atores: LinhaAtor[] };

/** Os países (do mais citado ao menos, "Sem país" por último) com os atores, cada um com tipo, marca, contagens e temas. */
export function grupoDePaises(ix: Indice, info: readonly AtorInfo[]): GrupoDePais[] {
  const infoDe = new Map(info.map((i) => [i.ator, i]));
  return atoresPorPais(ix, info).map((p) => ({
    ...p,
    atores: p.atores.map((a) => ({
      ...a,
      rotuloTipo: ROTULO_TIPO_ATOR[a.tipo],
      marca: MARCA[a.fonte],
      paisEscrito: infoDe.get(a.ator)?.pais.trim() ?? '',
      comSugestao: infoDe.get(a.ator)?.comSugestao ?? a.fonte === 'sugestao',
    })),
  }));
}

/**
 * O pedido de "Confirmar sugestão": grava o país e o tipo que já estão, agora como do pesquisador (`fonte: 'pesquisador'`),
 * para que uma versão futura do programa não os mude. Só vale para quem está com a marca "sugestão".
 */
export function pedidoDeConfirmacao(a: LinhaAtor): { ator: string; pais: string; tipo: TipoAtor } | null {
  return a.marca === 'sugestão' ? { ator: a.ator, pais: a.paisEscrito, tipo: a.tipo } : null;
}

/**
 * Por que "Confirmar sugestão" está desligado (escrito ao lado do botão e ligado a ele por `aria-describedby`; revisão
 * da Etapa 3): gravando, ou com os campos mexidos (então vale Salvar). `null` quando está ligado.
 */
export function motivoConfirmarDesligado(o: { salvando: boolean; mexido: boolean }): string | null {
  if (o.salvando) return 'Gravando a classificação…';
  if (o.mexido) return 'Salve as mudanças, ou desfaça-as, para confirmar a sugestão como ela está.';
  return null;
}

/**
 * O que desfazer a correção se chama: "Voltar à sugestão" quando a lista embutida tem sugestão para o ator, "Limpar
 * classificação" quando não tem (o ator fica sem classificação). Só existe para o que está "corrigido".
 */
export function acaoDeVolta(a: LinhaAtor): 'Voltar à sugestão' | 'Limpar classificação' | null {
  if (a.marca !== 'corrigido') return null;
  return a.comSugestao ? 'Voltar à sugestão' : 'Limpar classificação';
}

export type ColunaDeVideo = { video: VideoId | null; rotulo: string };

/** As colunas de contagem da tela e da tabela exportada: os vídeos do recorte e, com os dois, "Os dois" (`video: null`). */
export function colunasDeVideos(ix: Indice): ColunaDeVideo[] {
  const videos = videosDoRecorte(ix.recorte);
  return [...videos.map((v) => ({ video: v, rotulo: ROTULO_VIDEO[v] })), ...(videos.length === 2 ? [{ video: null, rotulo: 'Os dois' }] : [])];
}

/** Os países que já estão em uso no projeto (qualquer ator), uma vez cada, em ordem alfabética: a sugestão do campo de país. */
export function paisesEmUso(info: readonly AtorInfo[]): string[] {
  const vistos = new Map<string, string>();
  for (const i of info) {
    const t = i.pais.trim();
    if (t !== '' && !vistos.has(chaveNome(t))) vistos.set(chaveNome(t), t);
  }
  return [...vistos.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/** O que foi clicado: um ator ou um país (`''` é "Sem país"), num vídeo ou nos dois (`null`). */
export type SelecaoAtores = { alvo: { tipo: 'ator' | 'pais'; nome: string }; video: VideoId | null };

export function listaDeAtores(ix: Indice, info: readonly AtorInfo[], sel: SelecaoAtores): ListaAberta | null {
  if (sel.video !== null && !videoNoRecorte(ix, sel.video)) return null;
  const todas = sel.alvo.tipo === 'ator' ? linhasDoAtor(ix, sel.alvo.nome) : linhasDoPais(ix, info, sel.alvo.nome);
  const linhas = sel.video === null ? todas : todas.filter((l) => l.video === sel.video);
  if (linhas.length === 0) return null;
  const nome = sel.alvo.tipo === 'ator' ? `Ator: ${sel.alvo.nome}` : `País: ${sel.alvo.nome === '' ? SEM_PAIS : sel.alvo.nome}`;
  return { titulo: sel.video === null ? nome : `${nome} — ${ROTULO_VIDEO[sel.video]}`, linhas };
}

/** Os tipos do seletor da edição (o enum de `atores.classificar`), com "Sem tipo" para o ator ainda sem classificação. */
export const TIPOS_DE_ATOR: { valor: TipoAtor; rotulo: string }[] = (['', 'pessoa', 'partido', 'governo', 'instituicao', 'outro'] as const).map((valor) => ({
  valor,
  rotulo: ROTULO_TIPO_ATOR[valor],
}));

export const LIMITE_PAIS = 80;

export type Edicao = { pais: string; tipo: TipoAtor };
export type ResultadoEdicao = { pode: boolean; erro: string | null; pedido: { ator: string; pais: string; tipo: TipoAtor } | null };

/** O pedido de `atores.classificar` para o que foi digitado (país sem espaços nas pontas), só se mudou algo e se cabe no limite. */
export function edicaoDeAtor(ator: string, atual: Edicao, novo: Edicao): ResultadoEdicao {
  const pais = novo.pais.trim();
  if (pais.length > LIMITE_PAIS) return { pode: false, erro: `O país pode ter até ${LIMITE_PAIS} caracteres.`, pedido: null };
  if (pais === atual.pais.trim() && novo.tipo === atual.tipo) return { pode: false, erro: null, pedido: null };
  return { pode: true, erro: null, pedido: { ator, pais, tipo: novo.tipo } };
}

const contagem = (c: ColunaDeVideo, n: { L: number; E: number; total: number }) => (c.video === 'L' ? n.L : c.video === 'E' ? n.E : n.total);

/** Os temas como na tela: os três primeiros com a contagem e, se houver mais, "e mais N". */
export function textoDeTemas(temas: readonly { nome: string; n: number }[]): string {
  const texto = temas.slice(0, 3).map((t) => `${t.nome} (${t.n})`).join(', ');
  return temas.length > 3 ? `${texto} e mais ${temas.length - 3}` : texto;
}

/**
 * Para exportar: cada país (linha "país", com a união dos comentários dos atores) seguido dos seus atores (linhas "ator"),
 * com as colunas de vídeo do recorte, como na tela.
 */
export function tabelaDeAtores(ix: Indice, grupos: readonly GrupoDePais[]): TabelaExportavel {
  const colunas = colunasDeVideos(ix);
  return {
    colunas: ['Nível', 'País', 'Ator', 'Tipo', 'Classificação', ...colunas.map((c) => c.rotulo), 'Temas ligados'],
    linhas: grupos.flatMap((p) => [
      ['país', p.pais, '', '', '', ...colunas.map((c) => contagem(c, p)), ''],
      ...p.atores.map((a) => ['ator', p.pais, a.ator, a.rotuloTipo, a.marca, ...colunas.map((c) => contagem(c, a)), textoDeTemas(a.temas)]),
    ]),
  };
}
