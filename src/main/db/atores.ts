// Classificação dos atores (contrato 2.7, 3.2 e 4, v1.8): país e tipo de cada ator em `ator_info`, só por evento
// `ator.classificar` (dados; alvo `ator:<nome>`; `{ pais, tipo, fonte }` ou `null`). `atores.classificar` grava a
// classificação do pesquisador (`fonte: 'pesquisador'`) ou limpa (volta à sugestão embutida, ou apaga a linha); um
// passo de desfazer. O lote da sugestão, na abertura para escrita, grava a sugestão embutida dos atores dos comentários
// sem correção do pesquisador e com a sugestão gravada faltando ou diferente; é do programa e fica fora da pilha.
// `atores.listar` junta os atores dos comentários e os de `ator_info`; no banco v1 (só leitura, sem `ator_info`), só a
// sugestão. Nenhuma mensagem leva texto de comentário.
import { z } from 'zod';
import type { AtorInfo, Mudou, TipoAtor } from '../../compartilhado/tipos';
import type { Banco } from './abrir';
import { aplicarEvento, canonico, instrucao, type EventoGravado } from './aplicar';
import { gravarLote, type EventoNovo } from './eventos';
import { tabelaExiste } from './migracoes';
import { ErroOperacao, type Contexto } from './motor';

export const TIPOS_ATOR = ['', 'pessoa', 'partido', 'governo', 'instituicao', 'outro'] as const satisfies readonly TipoAtor[];
export const MENSAGEM_ATOR_DESCONHECIDO = 'Ator desconhecido.';
/** Descrição do lote da sugestão (contrato 2.7); a versão do programa vem depois, entre parênteses. */
export const DESCRICAO_SUGESTAO = 'Sugestão de atores';

const pontos = (s: string) => [...s].length;
const NomeAtorZ = z.string().max(10_000).trim().refine((s) => pontos(s) >= 1 && pontos(s) <= 200, 'O nome do ator precisa ter de 1 a 200 caracteres.');
const PaisZ = z.string().max(10_000).trim().refine((s) => pontos(s) <= 80, 'O país precisa ter até 80 caracteres.');
const TipoZ = z.enum(TIPOS_ATOR);

/** Entrada de `atores.classificar` (contrato 4), zod estrito. */
export const ClassificarZ = z.union([
  z.object({ ator: NomeAtorZ, pais: PaisZ, tipo: TipoZ }).strict(),
  z.object({ ator: NomeAtorZ, limpar: z.literal(true) }).strict(),
]);

/** A sugestão embutida (ou a injetada nos testes), com os limites de `atores.classificar` e nomes já sem espaços nas pontas. */
export const MapaSugestaoZ = z.record(
  z.string().refine((s) => s === s.trim() && pontos(s) >= 1 && pontos(s) <= 200),
  z.object({ pais: z.string().refine((s) => s === s.trim() && pontos(s) <= 80), tipo: TipoZ }).strict(),
);
export type MapaSugestao = Readonly<Record<string, { pais: string; tipo: TipoAtor }>>;

type ValorAtor = { pais: string; tipo: TipoAtor; fonte: 'sugestao' | 'pesquisador' };

const sugestaoDe = (mapa: MapaSugestao, ator: string): ValorAtor | null => {
  const s = Object.hasOwn(mapa, ator) ? mapa[ator] : undefined;
  return s ? { pais: s.pais, tipo: s.tipo, fonte: 'sugestao' } : null;
};

export function lerAtorInfo(banco: Banco, ator: string): ValorAtor | null {
  const l = instrucao(banco, 'SELECT pais, tipo, fonte FROM ator_info WHERE ator = ?').get(ator) as ValorAtor | undefined;
  return l ? { pais: l.pais, tipo: l.tipo, fonte: l.fonte } : null;
}

const ordenar = (a: string, b: string) => a.localeCompare(b, 'pt-BR') || (a < b ? -1 : a > b ? 1 : 0);

/** `atores.listar` (contrato 2.7): a linha de `ator_info` vale; sem linha, a sugestão (`sugestao`) ou nada (`nenhuma`). */
export function listarAtores(banco: Banco, sugestao: MapaSugestao): AtorInfo[] {
  const dosComentarios = (banco.prepare('SELECT DISTINCT ator FROM ator_comentario').all() as { ator: string }[]).map((l) => l.ator);
  const gravados = new Map<string, ValorAtor>();
  // banco v1 aberto só para leitura: sem ator_info, só a sugestão (nada é gravado)
  if (tabelaExiste(banco, 'ator_info'))
    for (const l of banco.prepare('SELECT ator, pais, tipo, fonte FROM ator_info').all() as (ValorAtor & { ator: string })[])
      gravados.set(l.ator, { pais: l.pais, tipo: l.tipo, fonte: l.fonte });
  const nomes = [...new Set([...dosComentarios, ...gravados.keys()])].sort(ordenar);
  return nomes.map((ator): AtorInfo => {
    const v = gravados.get(ator) ?? sugestaoDe(sugestao, ator);
    const comSugestao = sugestaoDe(sugestao, ator) !== null;
    return v ? { ator, pais: v.pais, tipo: v.tipo, fonte: v.fonte, comSugestao } : { ator, pais: '', tipo: '', fonte: 'nenhuma', comSugestao };
  });
}

export type ResultadoAtor = { lote: number; avisos: string[]; alvos: []; mudou: Mudou[]; descricao: string };

/** Grava um lote de eventos `ator.classificar` e os aplica, na mesma transação. */
function gravarClassificacoes(banco: Banco, cab: { autor: string; criadoEm: string; descricao: string; desfazivel: boolean }, mudancas: { ator: string; antes: ValorAtor | null; depois: ValorAtor | null }[]): number {
  return banco.transacao(() => {
    const evs: EventoNovo[] = mudancas.map((m) => ({ classe: 'dados', tipo: 'ator.classificar', alvo: `ator:${m.ator}`, antes: JSON.stringify(m.antes), depois: JSON.stringify(m.depois) }));
    const g = gravarLote(banco, { ...cab, desfazLote: null }, evs);
    evs.forEach((e, i) => {
      const ev: EventoGravado = { n: g.primeiroEvento + i, tipo: e.tipo, classe: 'dados', alvo: e.alvo, antes: e.antes, depois: e.depois };
      aplicarEvento(banco, ev, 'frente');
    });
    return g.lote;
  });
}

/**
 * `atores.classificar` (contrato 4), modo comum: valida a entrada (zod estrito), confere que o ator existe (nos
 * comentários ou em `ator_info`) e grava um lote desfazível com um evento `ator.classificar`. `{ ator, pais, tipo }`
 * grava com `fonte: 'pesquisador'`; `limpar` volta à sugestão embutida ou apaga a linha. O mesmo estado é pulado com
 * aviso (`lote: 0`). Quem chama põe o lote na pilha. Recusa com `ErroOperacao`.
 */
export function classificarAtor(banco: Banco, entrada: unknown, ctx: Contexto, sugestao: MapaSugestao): ResultadoAtor {
  const lida = ClassificarZ.safeParse(entrada);
  if (!lida.success) {
    const propria = lida.error.issues.find((i) => i.code === 'custom');
    throw new ErroOperacao(propria ? propria.message : 'A classificação pedida não está num formato válido.');
  }
  const { ator } = lida.data;
  return banco.transacao((): ResultadoAtor => {
    const existe =
      instrucao(banco, 'SELECT 1 AS x FROM ator_comentario WHERE ator = ? LIMIT 1').get(ator) !== undefined ||
      instrucao(banco, 'SELECT 1 AS x FROM ator_info WHERE ator = ?').get(ator) !== undefined;
    if (!existe) throw new ErroOperacao(MENSAGEM_ATOR_DESCONHECIDO);
    const antes = lerAtorInfo(banco, ator);
    const depois: ValorAtor | null = 'limpar' in lida.data ? sugestaoDe(sugestao, ator) : { pais: lida.data.pais, tipo: lida.data.tipo, fonte: 'pesquisador' };
    const descricao = 'limpar' in lida.data ? `Voltar à sugestão: ${ator}` : `Classificar ator: ${ator}`;
    if (canonico(antes) === canonico(depois))
      return { lote: 0, avisos: [`${ator} já estava com essa classificação`], alvos: [], mudou: [], descricao };
    const lote = gravarClassificacoes(banco, { autor: ctx.autor, criadoEm: ctx.agora(), descricao, desfazivel: true }, [{ ator, antes, depois }]);
    return { lote, avisos: [], alvos: [], mudou: ['atores'], descricao };
  });
}

/**
 * Lote da sugestão na abertura para escrita (contrato 2.7): um evento `ator.classificar` para cada ator dos
 * comentários com entrada em `sugestao`, sem linha do pesquisador e cuja linha de sugestão falta ou difere. Autor
 * `'programa'`, descrição "Sugestão de atores (versão <versao>)", `desfazivel = 0` (fora da pilha). Nenhum ator assim:
 * nenhum lote (`lote: 0`). Lança se algo falha (a transação desfaz tudo; quem chama registra).
 */
export function gravarSugestaoAtores(banco: Banco, sugestao: MapaSugestao, ctx: { versao: string; agora: () => string }): { lote: number; atores: number } {
  if (!MapaSugestaoZ.safeParse(sugestao).success) throw new Error('a sugestão de atores está fora do formato');
  return banco.transacao(() => {
    const atores = (banco.prepare('SELECT DISTINCT ator FROM ator_comentario').all() as { ator: string }[]).map((l) => l.ator).sort(ordenar);
    const mudancas: { ator: string; antes: ValorAtor | null; depois: ValorAtor }[] = [];
    for (const ator of atores) {
      const depois = sugestaoDe(sugestao, ator);
      if (!depois) continue;
      const antes = lerAtorInfo(banco, ator);
      if (antes?.fonte === 'pesquisador') continue;
      if (antes && canonico(antes) === canonico(depois)) continue;
      mudancas.push({ ator, antes, depois });
    }
    if (mudancas.length === 0) return { lote: 0, atores: 0 };
    const lote = gravarClassificacoes(banco, { autor: 'programa', criadoEm: ctx.agora(), descricao: `${DESCRICAO_SUGESTAO} (versão ${ctx.versao})`, desfazivel: false }, mudancas);
    return { lote, atores: mudancas.length };
  });
}
