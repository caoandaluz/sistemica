// Grupos de Verificar e respostas em bloco (contrato 1.3 e 3.2, item 8). Responder grava um lote só, um passo de
// desfazer, nesta ordem: (a) os inversos, em ordem inversa e com a conferência da seção 3.3, dos eventos de dados que
// vêm depois do `verificar.responder` no lote da resposta vigente; (b) um `verificar.responder`; (c) as operações
// guardadas da resposta nova (com a regra do SEM) e, no "sim", Confiável para os membros `nao_revisado`. Cada operação
// guardada só se aplica se o comentário ainda está como na origem; senão é pulada e volta em `avisos`.
import { z } from 'zod';
import { OperacaoZ, type Operacao } from '../../compartilhado/operacoes';
import { ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { Alvo, GrupoResumo, Mudou, VideoId } from '../../compartilhado/tipos';
import type { Banco } from './abrir';
import { conferirAlvo, instrucao, lerGrupo, type EventoGravado, type RespostaGrupo } from './aplicar';
import { RESPOSTAS_CONFERIDAS, respostasConferidas, sha256Respostas } from './conferidas';
import { comporLote, ErroOperacao, type Contexto } from './motor';

export const MENSAGEM_NAO_CONFERIDO = 'Este grupo aguarda a conferência do pesquisador.';
export const MENSAGEM_SEM_RESPOSTA = 'Este grupo não tem resposta em bloco.';
const MENSAGEM_SEM_GRUPO = 'Grupo de Verificar não encontrado.';

/** Respostas guardadas em `grupo_verificar.respostas` (contrato 1.3). */
export const RespostasZ = z.object({ sim: z.array(OperacaoZ), nao: z.array(OperacaoZ) }).strict();
export type Respostas = z.infer<typeof RespostasZ>;

const ROTULO_RESPOSTA: Record<'sim' | 'nao', string> = { sim: 'sim', nao: 'não' };
const alvoDoGrupo = (grupo: string) => `grupo:${grupo}`;

function descreverAlvo(alvo: string): string {
  const m = /^([LE]):(.+)$/.exec(alvo);
  return m ? `${ROTULO_VIDEO[m[1] as VideoId]} ${m[2]}` : alvo;
}

/** Lê as respostas guardadas; JSON ilegível ou fora do formato é erro de dados (a mensagem não cita o conteúdo). */
export function lerRespostas(grupo: string, json: string): Respostas {
  let bruto: unknown;
  try {
    bruto = JSON.parse(json) as unknown;
  } catch {
    throw new Error(`respostas ilegíveis no grupo ${grupo}`);
  }
  const r = RespostasZ.safeParse(bruto);
  if (!r.success) throw new Error(`respostas fora do formato no grupo ${grupo}`);
  return r.data;
}

/** Grupos na ordem da origem (`rowid`), com o nº de membros e se as respostas estão conferidas. */
export function resumoGrupos(banco: Banco, conferidas: ReadonlyMap<string, string> = RESPOSTAS_CONFERIDAS): GrupoResumo[] {
  const linhas = instrucao(
    banco,
    `SELECT g.id, g.titulo, g.explicacao, g.respostas, g.resposta_atual, (SELECT count(*) FROM grupo_membro m WHERE m.grupo = g.id) AS membros
     FROM grupo_verificar g ORDER BY g.rowid`,
  ).all() as { id: string; titulo: string; explicacao: string; respostas: string | null; resposta_atual: RespostaGrupo; membros: number }[];
  return linhas.map((g) => ({
    id: g.id,
    titulo: g.titulo,
    explicacao: g.explicacao,
    membros: g.membros,
    temResposta: g.respostas !== null,
    conferido: g.respostas !== null && respostasConferidas(g.id, g.respostas, conferidas),
    respostaAtual: g.resposta_atual,
    operacoesNao: g.respostas === null ? 0 : lerRespostas(g.id, g.respostas).nao.length,
  }));
}

/** Membros do grupo, Laje antes de Eduardo, por id (como a Tabela mestre). */
export function membrosDoGrupo(banco: Banco, grupo: string): Alvo[] {
  if (!lerGrupo(banco, grupo)) throw new ErroOperacao(MENSAGEM_SEM_GRUPO);
  return (
    instrucao(banco, "SELECT video, id FROM grupo_membro WHERE grupo = ? ORDER BY CASE video WHEN 'L' THEN 0 ELSE 1 END, id").all(grupo) as Alvo[]
  ).map((m) => ({ video: m.video, id: m.id }));
}

/**
 * Lote da resposta vigente (contrato 3.2, item 8): o lote original de resposta que ainda está valendo, achado
 * reaplicando, na ordem de `n`, os lotes que têm um `verificar.responder` do grupo e os de restauração de ponto:
 * - lote original (sem `desfaz_lote`): passa a ser o vigente;
 * - lote que desfaz um lote que aplicou um original (o próprio original ou um refazer): o vigente volta a ser o que era
 *   antes daquele lote;
 * - lote que refaz (desfaz um desfazer): o vigente passa a ser o original a que a cadeia de desfazer e refazer leva;
 * - lote com `ponto.restaurar`: o vigente volta a ser o que era no ponto (a restauração inverte todos os eventos de
 *   dados depois dele), ou seja, o desta mesma reaplicação feita só até o evento do ponto; sem resposta valendo no
 *   ponto, nenhum.
 * Um vigente cujo `verificar.responder` não leva à `resposta_atual` (mudada por fora do registro) também dá `null`.
 */
export function loteDaRespostaVigente(banco: Banco, grupo: string): number | null {
  const g = lerGrupo(banco, grupo);
  if (!g) throw new ErroOperacao(MENSAGEM_SEM_GRUPO);
  const lotes = instrucao(
    banco,
    `SELECT l.n, l.desfaz_lote, (SELECT max(u.n) FROM evento u WHERE u.lote = l.n) AS ultimo,
       (SELECT r.depois FROM evento r WHERE r.lote = l.n AND r.tipo = 'ponto.restaurar') AS restaura,
       (SELECT r.alvo FROM evento r WHERE r.lote = l.n AND r.tipo = 'ponto.restaurar') AS ponto
     FROM lote l
     WHERE l.n IN (SELECT e.lote FROM evento e WHERE (e.alvo = ? AND e.tipo = 'verificar.responder') OR e.tipo = 'ponto.restaurar')
     ORDER BY l.n`,
  ).all(alvoDoGrupo(grupo)) as { n: number; desfaz_lote: number | null; ultimo: number; restaura: string | null; ponto: string | null }[];
  let vigente: number | null = null;
  // efeito de cada lote na cadeia: qual original ele aplica (desfeito = false) ou desfaz (desfeito = true)
  const efeito = new Map<number, { original: number; desfeito: boolean }>();
  // vigente de antes de cada lote que aplicou um original (o original ou um refazer), para o desfazer dele
  const anterior = new Map<number, number | null>();
  // vigente depois de cada lote já reaplicado, com o último evento dele: o vigente "no ponto" sai daqui
  const depoisDe: { ultimo: number; vigente: number | null }[] = [];
  for (const l of lotes) {
    if (l.restaura !== null) {
      const evento = eventoDoPonto(banco, l.restaura, l.ponto);
      vigente = evento === null ? null : (depoisDe.findLast((d) => d.ultimo <= evento)?.vigente ?? null);
    } else if (l.desfaz_lote === null) {
      efeito.set(l.n, { original: l.n, desfeito: false });
      anterior.set(l.n, vigente);
      vigente = l.n;
    } else {
      const alvo = efeito.get(l.desfaz_lote);
      if (!alvo) {
        vigente = null; // compensa um lote fora da cadeia (não acontece pela pilha): nada a inverter com segurança
      } else {
        const e = { original: alvo.original, desfeito: !alvo.desfeito };
        efeito.set(l.n, e);
        if (e.desfeito) vigente = anterior.get(l.desfaz_lote) ?? null;
        else {
          anterior.set(l.n, vigente);
          vigente = e.original;
        }
      }
    }
    depoisDe.push({ ultimo: l.ultimo, vigente });
  }
  if (vigente === null) return null;
  const leva = instrucao(banco, "SELECT 1 AS x FROM evento WHERE lote = ? AND alvo = ? AND tipo = 'verificar.responder' AND depois = ?").get(
    vigente,
    alvoDoGrupo(grupo),
    JSON.stringify(g.resposta_atual),
  );
  return leva ? vigente : null;
}

/**
 * Evento do ponto restaurado: `depois.eventoDoPonto` do `ponto.restaurar` (contrato 3.2) ou, se faltar,
 * `ponto_salvamento.evento` do ponto do alvo (`ponto:<id>`); `null` se nenhum dos dois se lê.
 */
function eventoDoPonto(banco: Banco, depois: string, alvo: string | null): number | null {
  try {
    const v = (JSON.parse(depois) as { eventoDoPonto?: unknown } | null)?.eventoDoPonto;
    if (typeof v === 'number' && Number.isSafeInteger(v)) return v;
  } catch {
    /* ilegível: tenta o ponto */
  }
  const m = alvo ? /^ponto:(\d+)$/.exec(alvo) : null;
  if (!m) return null;
  const p = instrucao(banco, 'SELECT evento FROM ponto_salvamento WHERE id = ?').get(Number(m[1])) as { evento: number } | undefined;
  return p?.evento ?? null;
}

/** Eventos de dados depois do `verificar.responder` do grupo no lote dado (as operações daquela resposta), na ordem. */
function operacoesDaResposta(banco: Banco, lote: number, grupo: string, resposta: RespostaGrupo): EventoGravado[] {
  const eventos = instrucao(banco, 'SELECT n, tipo, classe, alvo, antes, depois FROM evento WHERE lote = ? ORDER BY n').all(lote) as EventoGravado[];
  const i = eventos.findIndex((e) => e.tipo === 'verificar.responder' && e.alvo === alvoDoGrupo(grupo) && e.depois === JSON.stringify(resposta));
  if (i < 0) throw new Error(`o lote ${lote} não tem a resposta do grupo ${grupo}`);
  return eventos.slice(i + 1).filter((e) => e.classe === 'dados');
}

/** No máximo tantos comentários citados na recusa por conflito; o resto vira "e mais N". */
const MAX_CONFLITOS_CITADOS = 20;

/**
 * Recusa de `verificar.responder` quando comentários do grupo mudaram depois da resposta vigente: todos os comentários
 * em conflito (rótulo do vídeo e id, nunca texto), até 20, e "e mais N" para o resto.
 */
export function mensagemDeConflito(rotulos: string[]): string {
  const citados = rotulos.slice(0, MAX_CONFLITOS_CITADOS).join(', ');
  const resto = rotulos.length - MAX_CONFLITOS_CITADOS;
  const lista = resto > 0 ? `${citados} e mais ${resto}` : citados;
  return `${lista} ${rotulos.length === 1 ? 'mudou' : 'mudaram'} depois da resposta atual; a resposta do grupo não foi trocada.`;
}

function descricaoDaResposta(titulo: string, resposta: RespostaGrupo): string {
  if (resposta === 'sim') return `Aprovar todos (sim): ${titulo}`;
  if (resposta === 'nao') return `Recusar todos (não): ${titulo}`;
  return `Limpar resposta: ${titulo}`;
}

/**
 * Responde (ou limpa, com `null`) um grupo com respostas guardadas e conferidas. Vale no modo comum, mesmo removendo
 * códigos. Mesma resposta: nada é gravado (`lote: 0`) e volta um aviso. Conflito nos inversos recusa tudo.
 */
export function responderGrupo(
  banco: Banco,
  grupo: string,
  resposta: 'sim' | 'nao' | null,
  ctx: Contexto,
  conferidas: ReadonlyMap<string, string> = RESPOSTAS_CONFERIDAS,
): { lote: number; avisos: string[]; alvos: Alvo[]; mudou: Mudou[] } {
  if (resposta !== 'sim' && resposta !== 'nao' && resposta !== null) throw new ErroOperacao('Resposta inválida.');
  const g = lerGrupo(banco, grupo);
  if (!g) throw new ErroOperacao(MENSAGEM_SEM_GRUPO);
  if (g.respostas === null) throw new ErroOperacao(MENSAGEM_SEM_RESPOSTA);
  if (!respostasConferidas(grupo, g.respostas, conferidas)) throw new ErroOperacao(MENSAGEM_NAO_CONFERIDO);
  if (g.resposta_atual === resposta)
    return {
      lote: 0,
      avisos: [resposta === null ? 'O grupo já estava sem resposta.' : `O grupo já estava com a resposta "${ROTULO_RESPOSTA[resposta]}".`],
      alvos: [],
      mudou: [],
    };
  const guardadas = lerRespostas(grupo, g.respostas);
  // o "sim" das ampliações é composto na hora: Confiável para os membros, só os nao_revisado (`soNaoRevisados`); as
  // operações guardadas seguem a regra comum
  const doSim: Operacao[] = resposta === 'sim' ? membrosDoGrupo(banco, grupo).map((alvo): Operacao => ({ tipo: 'estado.mudar', alvo, valor: 'confiavel' })) : [];
  const operacoes: Operacao[] = resposta === null ? [] : resposta === 'nao' ? guardadas.nao : [...guardadas.sim, ...doSim];

  return comporLote(banco, { descricao: descricaoDaResposta(g.titulo, resposta), operacoes }, ctx, {
    admin: 'dispensar',
    pularForaDaOrigem: true,
    soNaoRevisados: new Set(doSim),
    antes: (emitir) => {
      // (a) inversos das operações da resposta vigente, em ordem inversa, cada alvo conferido antes (contrato 3.3)
      // todos os comentários em conflito vão na recusa (vídeo e id, sem texto); a transação desfaz o que já foi emitido
      const lote = loteDaRespostaVigente(banco, grupo);
      const vigentes = lote === null ? [] : operacoesDaResposta(banco, lote, grupo, g.resposta_atual);
      const conflitos: string[] = [];
      for (const ev of vigentes.reverse()) {
        if (!conferirAlvo(banco, ev, 'depois')) {
          const d = descreverAlvo(ev.alvo);
          if (!conflitos.includes(d)) conflitos.push(d);
          continue;
        }
        emitir(ev.tipo, ev.alvo, JSON.parse(ev.depois) as unknown, JSON.parse(ev.antes) as unknown);
      }
      if (conflitos.length > 0) throw new ErroOperacao(mensagemDeConflito(conflitos));
      // (b) um só verificar.responder; (c) as operações vêm depois, pelo compositor
      emitir('verificar.responder', alvoDoGrupo(grupo), g.resposta_atual, resposta);
    },
  });
}

/** Lista com todos os grupos de respostas do banco (gancho de teste `SISTEMICA_CONFERIDAS=*`). */
export function todasConferidas(banco: Banco): ReadonlyMap<string, string> {
  const linhas = instrucao(banco, 'SELECT id, respostas FROM grupo_verificar WHERE respostas IS NOT NULL ORDER BY rowid').all() as {
    id: string;
    respostas: string;
  }[];
  return new Map(linhas.map((g) => [g.id, sha256Respostas(g.respostas)]));
}
