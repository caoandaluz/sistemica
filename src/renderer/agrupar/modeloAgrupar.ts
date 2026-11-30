// Modelo de vista da janela Agrupar: a lista de categorias por supercategoria do livro (com a busca e o grupo do
// rascunho em que cada uma está) e os números de cada grupo do rascunho e da seleção, a partir do índice do recorte SEM
// esquema (cada código ativo é uma categoria `cat:<codigo>`): o rascunho é medido sobre os códigos originais, seja qual
// for o esquema ativo. Tudo segue o núcleo de análise (contrato 2.2, 2.5 e 2.6): o número de um grupo é a união (um
// comentário conta uma vez, nunca a soma das categorias); Laje e Eduardo sobre os elegíveis do próprio vídeo; base 0 =
// `null` = "sem dados". Puro: sem React e sem loja.
import type { CodigoLivro, Esquema } from '../../compartilhado/esquema';
import type { LinhaTabela } from '../../compartilhado/tipos';
import { SEM_DADOS } from '../analise/bases';
import { porCategoria, uniaoDeCategorias, type Uniao } from '../analise/contagens';
import { linhasDe, type Indice } from '../analise/indice';
import { idCategoria } from '../analise/recorte';
import { normalizar } from '../tabela/colunas';

export type CategoriaLista = {
  codigo: string;
  nome: string;
  supercategoria: string;
  /** Comentários do recorte com a categoria. */
  total: number;
  /** Grupo do rascunho em que a categoria está (`null`: fora de grupo). */
  grupo: { id: string; nome: string } | null;
};

export type SecaoLista = { supercategoria: string; categorias: CategoriaLista[] };

/** Os códigos que a lista mostra: ativos, sem SEM, na ordem do livro (empate pelo id). */
export function codigosDaLista(livro: readonly CodigoLivro[]): CodigoLivro[] {
  return livro.filter((c) => c.ativo && c.id !== 'SEM').sort((a, b) => a.ordem - b.ordem || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * As seções da lista (uma por supercategoria do livro, na ordem do livro), com as categorias que passam pela busca (no
 * nome ou no id, sem acento nem caixa). Uma seção sem nenhuma categoria que passe some.
 */
export function secoesDaLista(livro: readonly CodigoLivro[], ix: Indice, rascunho: Esquema | null, busca = ''): SecaoLista[] {
  const total = new Map(porCategoria(ix).map((c) => [c.id, c.total]));
  const grupoDe = new Map<string, { id: string; nome: string }>();
  for (const g of rascunho?.grupos ?? []) for (const c of g.codigos) grupoDe.set(c, { id: g.id, nome: g.nome });
  const termo = normalizar(busca.trim());
  const secoes: SecaoLista[] = [];
  const porSuper = new Map<string, SecaoLista>();
  for (const c of codigosDaLista(livro)) {
    if (termo !== '' && !normalizar(c.nome).includes(termo) && !normalizar(c.id).includes(termo)) continue;
    let s = porSuper.get(c.supercategoria);
    if (!s) {
      s = { supercategoria: c.supercategoria, categorias: [] };
      porSuper.set(c.supercategoria, s);
      secoes.push(s);
    }
    s.categorias.push({ codigo: c.id, nome: c.nome, supercategoria: c.supercategoria, total: total.get(idCategoria(c.id)) ?? 0, grupo: grupoDe.get(c.id) ?? null });
  }
  return secoes;
}

/** Os números de um conjunto de códigos no recorte: a união, as marcações somadas, quem tem mais de uma, Laje e Eduardo. */
export function uniaoDosCodigos(ix: Indice, codigos: readonly string[]): Uniao {
  return uniaoDeCategorias(ix, codigos.map(idCategoria));
}

export type CategoriaDoGrupo = { codigo: string; nome: string; total: number };
export type ResumoGrupo = { id: string; nome: string; modo: Esquema['grupos'][number]['modo']; categorias: CategoriaDoGrupo[]; uniao: Uniao };

/** Um resumo por grupo do rascunho, na ordem do rascunho; as categorias de cada um na ordem do grupo (a do livro). */
export function resumosDosGrupos(ix: Indice, livro: readonly CodigoLivro[], rascunho: Esquema | null): ResumoGrupo[] {
  if (!rascunho) return [];
  const total = new Map(porCategoria(ix).map((c) => [c.id, c.total]));
  const nomes = new Map(livro.map((c) => [c.id, c.nome]));
  return rascunho.grupos.map((g) => ({
    id: g.id,
    nome: g.nome,
    modo: g.modo,
    categorias: g.codigos.map((codigo) => ({ codigo, nome: nomes.get(codigo) ?? codigo, total: total.get(idCategoria(codigo)) ?? 0 })),
    uniao: uniaoDosCodigos(ix, g.codigos),
  }));
}

/** Os comentários do recorte com algum dos códigos (cada um uma vez), na ordem da Tabela mestre. */
export function linhasDaUniao(ix: Indice, codigos: readonly string[]): LinhaTabela[] {
  const alvo = new Set<number>();
  for (const c of codigos) {
    const p = ix.posCategoria.get(idCategoria(c));
    if (p !== undefined) alvo.add(p);
  }
  if (alvo.size === 0) return [];
  const posicoes: number[] = [];
  for (const i of ix.doRecorte) if (ix.catsDaLinha[i]!.some((c) => alvo.has(c))) posicoes.push(i);
  return linhasDe(ix, posicoes);
}

/**
 * Porcentagem para a tela: inteira ("26%"); abaixo de 1% e acima de 0, com uma casa ("0,4%"), para um grupo pequeno não
 * parecer vazio; base 0, "sem dados".
 */
export function textoPorcentagem(p: number | null): string {
  if (p === null || !Number.isFinite(p)) return SEM_DADOS;
  const casas = p > 0 && p < 1 ? 1 : 0;
  return `${p.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas })}%`;
}

/** Largura da barra, de 0 a 100 (base 0: 0). */
export function larguraBarra(p: number | null): number {
  return p === null || !Number.isFinite(p) ? 0 : Math.max(0, Math.min(100, p));
}

const milhar = (n: number) => n.toLocaleString('pt-BR');
export const textoComentarios = (n: number): string => `${milhar(n)} ${n === 1 ? 'comentário' : 'comentários'}`;
export const textoCategorias = (n: number): string => `${milhar(n)} ${n === 1 ? 'categoria' : 'categorias'}`;

/** "N comentários têm mais de uma destas categorias" (um: "1 comentário tem"). */
export function textoMaisDeUma(n: number): string {
  return `${textoComentarios(n)} ${n === 1 ? 'tem' : 'têm'} mais de uma destas categorias`;
}

/**
 * A faixa contínua entre duas categorias na ordem em que estão na tela (para o Shift): inclui as duas pontas. Uma ponta
 * que não está na tela (a busca a escondeu) vale só a outra.
 */
export function faixaEntre(ordem: readonly string[], de: string | null, ate: string): string[] {
  const j = ordem.indexOf(ate);
  if (j < 0) return [];
  const i = de === null ? -1 : ordem.indexOf(de);
  if (i < 0) return [ate];
  return i <= j ? ordem.slice(i, j + 1) : ordem.slice(j, i + 1);
}
