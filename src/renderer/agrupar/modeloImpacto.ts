// Modelo de vista do impacto, das sugestões e da comparação de esquemas da janela Agrupar (especificação 8.1; Tarefa
// 9b). Puro: sem React e sem loja. O impacto de um grupo e as sugestões contam nos códigos originais (o índice do
// recorte sem esquema, como os cartões dos grupos); "antes e depois, no painel" e a comparação contam com o esquema
// (um índice do recorte com cada esquema). Tudo segue o núcleo de análise (contrato 2.2, 2.5 e 2.6): união, nunca soma;
// Laje e Eduardo sobre os elegíveis do próprio vídeo; base 0 = `null` = "sem dados".
import type { CodigoLivro, Esquema, GrupoEsquema } from '../../compartilhado/esquema';
import { pct } from '../analise/bases';
import { numerosChave, uniaoDeCategorias, type Uniao } from '../analise/contagens';
import { paresMaisFrequentes } from '../analise/coocorrencia';
import { videoNoRecorte, type Indice } from '../analise/indice';
import { idCategoria } from '../analise/recorte';

/** Uma categoria domina o grupo quando responde por mais de 60% dos comentários dele (especificação 8.1, plano 9b). */
export const LIMIAR_DOMINANTE = 60;
/** Concentração por vídeo: uma audiência com pelo menos o dobro da porcentagem da outra. */
export const RAZAO_CONCENTRACAO = 2;
/** Quantas sugestões a janela mostra. */
export const SUGESTOES_NA_JANELA = 5;

export type PesoCategoria = { codigo: string; nome: string; total: number; /** % dos comentários do grupo. */ pctDoGrupo: number | null };

export type Concentracao =
  | { tipo: 'um-video' }
  | { tipo: 'sem-dados' }
  | { tipo: 'concentrado'; video: 'L' | 'E' }
  | { tipo: 'equilibrado' };

export type ImpactoGrupo = {
  id: string;
  nome: string;
  modo: GrupoEsquema['modo'];
  uniao: Uniao;
  /** Da maior para a menor (empate na ordem do grupo). */
  pesos: PesoCategoria[];
  /** A categoria que responde por mais de 60% do grupo (só em grupo com duas ou mais). */
  dominante: PesoCategoria | null;
  concentracao: Concentracao;
};

const semPrefixo = (id: string) => id.slice(id.indexOf(':') + 1);

/** O impacto de um grupo do rascunho, no índice do recorte sem esquema. */
export function impactoDoGrupo(ix: Indice, livro: readonly CodigoLivro[], grupo: GrupoEsquema): ImpactoGrupo {
  const uniao = uniaoDeCategorias(ix, grupo.codigos.map(idCategoria));
  const nomes = new Map(livro.map((c) => [c.id, c.nome]));
  const pesos = grupo.codigos
    .map((codigo, ordem) => {
      const p = ix.posCategoria.get(idCategoria(codigo));
      const total = p === undefined ? 0 : ix.linhasDaCat[p]!.length;
      return { codigo, nome: nomes.get(codigo) ?? codigo, total, pctDoGrupo: pct(total, uniao.comentarios), ordem };
    })
    .sort((a, b) => b.total - a.total || a.ordem - b.ordem)
    .map(({ ordem: _o, ...p }) => p);
  const maior = pesos[0];
  // em aritmética inteira: exatamente 60% não passa do limiar
  const dominante = pesos.length >= 2 && maior && uniao.comentarios > 0 && maior.total * 100 > LIMIAR_DOMINANTE * uniao.comentarios ? maior : null;
  return { id: grupo.id, nome: grupo.nome, modo: grupo.modo, uniao, pesos, dominante, concentracao: concentracao(ix, uniao) };
}

/** Em que audiência o grupo pesa mais (porcentagens sobre os elegíveis de cada vídeo). */
export function concentracao(ix: Indice, u: Uniao): Concentracao {
  if (!videoNoRecorte(ix, 'L') || !videoNoRecorte(ix, 'E')) return { tipo: 'um-video' };
  if (u.pctL === null || u.pctE === null || (u.pctL === 0 && u.pctE === 0)) return { tipo: 'sem-dados' };
  if (u.pctE >= RAZAO_CONCENTRACAO * u.pctL) return { tipo: 'concentrado', video: 'E' };
  if (u.pctL >= RAZAO_CONCENTRACAO * u.pctE) return { tipo: 'concentrado', video: 'L' };
  return { tipo: 'equilibrado' };
}

export type NumerosPainel = { supercategorias: number; categorias: number; temasNasDuas: { n: number; de: number }; comTema: number };

/** Os números do Painel que o esquema muda (e o "com pelo menos um tema", que não muda). */
export function numerosDoPainel(ix: Indice): NumerosPainel {
  const n = numerosChave(ix);
  return { supercategorias: ix.supercategorias.length, categorias: ix.categorias.length, temasNasDuas: n.temasNasDuas, comTema: n.comTema.n };
}

/** Grupos por modo e categorias que ficam fora de grupo, no rascunho conferido com o livro. */
export function resumoDoEsquema(e: Esquema | null, livro: readonly CodigoLivro[]): { agrupar: number; fundir: number; emGrupo: number; foraDeGrupo: number } {
  const ativos = new Set(livro.filter((c) => c.ativo && c.id !== 'SEM').map((c) => c.id));
  let agrupar = 0;
  let fundir = 0;
  const emGrupo = new Set<string>();
  for (const g of e?.grupos ?? []) {
    const cs = g.codigos.filter((c) => ativos.has(c));
    if (cs.length === 0) continue;
    if (g.modo === 'fundir') fundir++;
    else agrupar++;
    for (const c of cs) emGrupo.add(c);
  }
  return { agrupar, fundir, emGrupo: emGrupo.size, foraDeGrupo: ativos.size - emGrupo.size };
}

export type Sugestao = {
  a: string;
  b: string;
  nomeA: string;
  nomeB: string;
  juntos: number;
  /** % de `nomeMenor` (a categoria com menos comentários no recorte) que tem também a outra. */
  pctDoMenor: number;
  nomeMenor: string;
};

/**
 * Os pares de categorias que mais aparecem juntas no mesmo comentário (no recorte, nos códigos originais), com o % do
 * menor. Um par que já está inteiro num mesmo grupo do rascunho não é sugerido.
 */
export function sugestoes(ix: Indice, rascunho: Esquema | null, limite = SUGESTOES_NA_JANELA): Sugestao[] {
  const grupoDe = new Map<string, string>();
  for (const g of rascunho?.grupos ?? []) for (const c of g.codigos) grupoDe.set(c, g.id);
  const r: Sugestao[] = [];
  for (const p of paresMaisFrequentes(ix, Number.MAX_SAFE_INTEGER)) {
    const a = semPrefixo(p.a);
    const b = semPrefixo(p.b);
    const ga = grupoDe.get(a);
    if (ga !== undefined && ga === grupoDe.get(b)) continue;
    const na = ix.linhasDaCat[ix.posCategoria.get(p.a)!]!.length;
    const nb = ix.linhasDaCat[ix.posCategoria.get(p.b)!]!.length;
    r.push({ a, b, nomeA: p.nomeA, nomeB: p.nomeB, juntos: p.juntos, pctDoMenor: p.percentualDoMenor, nomeMenor: nb < na ? p.nomeB : p.nomeA });
    if (r.length >= limite) break;
  }
  return r;
}

// ---- comparar ----

export type LadoComparado = { numeros: NumerosPainel; resumo: ReturnType<typeof resumoDoEsquema>; grupos: { nome: string; modo: GrupoEsquema['modo']; categorias: number; comentarios: number }[] };

/** Os números de um esquema para a comparação: `ix` é o índice do recorte com esse esquema; `ixOriginal`, sem esquema. */
export function ladoComparado(ix: Indice, ixOriginal: Indice, e: Esquema | null, livro: readonly CodigoLivro[]): LadoComparado {
  const ativos = new Set(livro.filter((c) => c.ativo && c.id !== 'SEM').map((c) => c.id));
  const grupos = (e?.grupos ?? [])
    .map((g) => ({ g, cs: g.codigos.filter((c) => ativos.has(c)) }))
    .filter((x) => x.cs.length > 0)
    .map(({ g, cs }) => ({ nome: g.nome, modo: g.modo, categorias: cs.length, comentarios: uniaoDeCategorias(ixOriginal, cs.map(idCategoria)).comentarios }));
  return { numeros: numerosDoPainel(ix), resumo: resumoDoEsquema(e, livro), grupos };
}

export type Mudanca = { codigo: string; nome: string; a: string; b: string };

const lugar = (e: Esquema | null, codigo: string): string => {
  const g = e?.grupos.find((x) => x.codigos.includes(codigo));
  return g ? `${g.nome} (${g.modo === 'fundir' ? 'Fundir' : 'Agrupar'})` : 'fora de grupo';
};

/** As categorias (ativas no livro, sem SEM, na ordem do livro) que ficam em lugares diferentes nos dois esquemas. */
export function categoriasQueMudam(a: Esquema | null, b: Esquema | null, livro: readonly CodigoLivro[]): Mudanca[] {
  const r: Mudanca[] = [];
  const cs = livro.filter((c) => c.ativo && c.id !== 'SEM').sort((x, y) => x.ordem - y.ordem || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  for (const c of cs) {
    const la = lugar(a, c.id);
    const lb = lugar(b, c.id);
    if (la !== lb) r.push({ codigo: c.id, nome: c.nome, a: la, b: lb });
  }
  return r;
}
