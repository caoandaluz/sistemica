// Grupos de Verificar e respostas em bloco (contrato 1.3 e 3.2). Responder grava um lote só, um passo de desfazer, nesta
// ordem (v1.9, D1 = C e D6 = B; uma definição só, na primeira resposta e na troca): (a') para cada evento de dados que
// vem depois do `verificar.responder` no lote da resposta vigente, em ordem inversa, um evento do mesmo tipo que leva o
// alvo ao valor de antes daquele evento, com `antes` = o valor atual; (b) um `verificar.responder`; (c) forçado: as
// operações guardadas da resposta nova sem o pulo de "mexido à mão" e, no "sim", Confiável para os membros
// `nao_revisado`; a regra do SEM no fim. Um evento forçado que sobrescreve um valor que não é nem o pressuposto nem o
// alvo é conflito: sem confirmação válida (`confirmar` igual ao último evento), nada é gravado e volta um
// `PedidoConfirmacao`; sem conflito, grava sempre.
import { z } from 'zod';
import { OperacaoZ, type Operacao } from '../../compartilhado/operacoes';
import { ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { Alvo, GrupoResumo, Mudou, PedidoConfirmacao, VideoId } from '../../compartilhado/tipos';
import type { Banco } from './abrir';
import {
  alvoComentario, atoresDeOrigem, canonico, COLUNA_SIMPLES, instrucao, lerAplicacao, lerAtores, lerColuna, lerGrupo, valorAplicacao,
  type EventoGravado, type RespostaGrupo, type ValorAplicacao,
} from './aplicar';
import { RESPOSTAS_CONFERIDAS, respostasConferidas, sha256Respostas } from './conferidas';
import { avisoForaDaOrigem, avisoJaRevisado, comporLote, ErroOperacao, type Contexto, type Emissor } from './motor';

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

/** No máximo tantos rótulos num pedido de confirmação e num aviso agregado; o resto vira "e mais N". */
export const MAX_ROTULOS = 20;

/** Os rótulos, até 20, separados por vírgula, e "e mais N" para o resto. */
export function listaDeRotulos(rotulos: readonly string[]): string {
  const citados = rotulos.slice(0, MAX_ROTULOS).join(', ');
  const resto = rotulos.length - MAX_ROTULOS;
  return resto > 0 ? `${citados} e mais ${resto}` : citados;
}

/** Aviso das mudanças forçadas que não foram gravadas porque o alvo já estava como a resposta pede. */
export const avisoJaEstavam = (n: number): string =>
  n === 1 ? '1 mudança já estava como a resposta pede' : `${n} mudanças já estavam como a resposta pede`;

/** Aviso dos comentários em conflito cujas mudanças a resposta confirmada substituiu (os mesmos do pedido). */
export const avisoSubstituidas = (rotulos: readonly string[]): string => `Mudanças substituídas em: ${listaDeRotulos(rotulos)}`;

/** Há conflito e a confirmação não vale: a transação é desfeita e o canal devolve o pedido. */
class PedidoPendente extends Error {
  override name = 'PedidoPendente';
}

function descricaoDaResposta(titulo: string, resposta: RespostaGrupo): string {
  if (resposta === 'sim') return `Aprovar todos (sim): ${titulo}`;
  if (resposta === 'nao') return `Recusar todos (não): ${titulo}`;
  return `Limpar resposta: ${titulo}`;
}

const ultimoEvento = (banco: Banco): number => (instrucao(banco, 'SELECT max(n) AS n FROM evento').get() as { n: number | null }).n ?? 0;

/**
 * Responde (ou limpa, com `null`) um grupo com respostas guardadas e conferidas. Vale no modo comum, mesmo removendo
 * códigos. Mesma resposta: nada é gravado (`lote: 0`) e volta um aviso. Com comentário em conflito (contrato 3.2, v1.9)
 * e `confirmar` diferente do último evento (ou ausente): nada é gravado e volta o `PedidoConfirmacao`; com `confirmar`
 * igual ao último evento, grava o lote composto, que vale para o grupo inteiro. Sem conflito, grava sempre.
 */
export function responderGrupo(
  banco: Banco,
  grupo: string,
  resposta: 'sim' | 'nao' | null,
  ctx: Contexto,
  conferidas: ReadonlyMap<string, string> = RESPOSTAS_CONFERIDAS,
  confirmar?: number,
): { lote: number; avisos: string[]; alvos: Alvo[]; mudou: Mudou[] } | PedidoConfirmacao {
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
  // o "sim" das ampliações é composto na hora: Confiável para os membros, só os nao_revisado (a definição do "sim")
  const doSim: Operacao[] = resposta === 'sim' ? membrosDoGrupo(banco, grupo).map((alvo): Operacao => ({ tipo: 'estado.mudar', alvo, valor: 'confiavel' })) : [];
  const operacoes: Operacao[] = resposta === null ? [] : resposta === 'nao' ? guardadas.nao : [...guardadas.sim, ...doSim];
  const compostasPeloSim = new Set(doSim);

  // o último evento é lido dentro da transação (o primeiro passo de `antes`), depois do BEGIN IMMEDIATE
  let evento = 0;
  const conflitos: string[] = [];
  const avisos: string[] = [];
  let jaEstavam = 0;
  const conflito = (alvo: string) => {
    const d = descreverAlvo(alvo);
    if (!conflitos.includes(d)) conflitos.push(d);
  };

  /**
   * Leva a aplicação `v` do comentário `alvo` a inativa (o inverso de um `codigo.adicionar` em (a'), ou um
   * `codigo.remover` de (c)). Ativa: um evento `tipo` que a desativa. Já inativa: "já estava", salvo a citação corrigida à
   * mão (outra aplicação ativa do mesmo código e camada, acrescentada depois da origem pelo especialista): conflito, e
   * essas também são desativadas. Um `SEM` já inativo não é contado (o programa o põe e tira sozinho) e nunca entra na
   * exceção.
   */
  const desativar = (emitir: Emissor, alvo: string, v: ValorAplicacao, tipo: 'codigo.adicionar' | 'codigo.remover') => {
    const atual = lerAplicacao(banco, v.aplicacaoId);
    if (atual && atual.ativa === 1) {
      emitir(tipo, alvo, v, null);
      return;
    }
    // SEM já inativo: o programa o tira e põe sozinho (regra do SEM); não conta como mudança da resposta
    if (v.codigo === 'SEM') return;
    const c = alvoComentario(alvo);
    const acrescentadas = instrucao(
      banco,
      `SELECT id FROM aplicacao WHERE video = ? AND comentario = ? AND codigo = ? AND camada = ? AND ativa = 1 AND id >= 1000000
         AND fonte = 'especialista' AND id <> ? ORDER BY id`,
    ).all(c.video, c.id, v.codigo, v.camada, v.aplicacaoId) as { id: number }[];
    if (acrescentadas.length === 0) {
      jaEstavam++;
      return;
    }
    conflito(alvo);
    for (const a of acrescentadas) emitir('codigo.remover', alvo, valorAplicacao(lerAplicacao(banco, a.id)!), null);
  };

  /** Valor atual de uma coluna simples ou da lista de atores do comentário (na forma do evento). */
  const valorAtual = (tipo: string, alvo: string): unknown => {
    const c = alvoComentario(alvo);
    if (tipo === 'atores.mudar') return lerAtores(banco, c.video, c.id);
    const v = lerColuna(banco, tipo, c.video, c.id);
    if (v === undefined) throw new ErroOperacao(`comentário não encontrado: ${descreverAlvo(alvo)}`);
    return v;
  };

  /** (a'): um evento compensado da resposta vigente, forçado. */
  const compensar = (emitir: Emissor, ev: EventoGravado) => {
    const antesDele = JSON.parse(ev.antes) as unknown;
    const deixado = JSON.parse(ev.depois) as unknown;
    if (COLUNA_SIMPLES[ev.tipo] || ev.tipo === 'atores.mudar') {
      const atual = valorAtual(ev.tipo, ev.alvo);
      if (canonico(atual) === canonico(antesDele)) {
        jaEstavam++;
        return;
      }
      // sem mudança por fora, o evento é exatamente o inverso de (a), com os bytes guardados
      if (canonico(atual) === canonico(deixado)) emitir(ev.tipo, ev.alvo, deixado, antesDele);
      else {
        conflito(ev.alvo);
        emitir(ev.tipo, ev.alvo, atual, antesDele);
      }
      return;
    }
    if (ev.tipo === 'codigo.remover') {
      // a resposta vigente desativou X: volta a ativa (aplicações são binárias: já ativa é "já estava")
      const v = antesDele as ValorAplicacao;
      const atual = lerAplicacao(banco, v.aplicacaoId);
      if (atual && atual.ativa === 1) jaEstavam++;
      else emitir('codigo.remover', ev.alvo, null, v);
      return;
    }
    if (ev.tipo === 'codigo.adicionar') {
      desativar(emitir, ev.alvo, deixado as ValorAplicacao, 'codigo.adicionar');
      return;
    }
    throw new Error(`evento ${ev.n}: tipo inesperado numa resposta de Verificar: ${ev.tipo}`);
  };

  /** (c) forçado: uma operação da resposta nova, avaliada no estado depois de (a'). */
  const forcar = (emitir: Emissor, op: Operacao) => {
    switch (op.tipo) {
      case 'codigo.remover': {
        const a = lerAplicacao(banco, op.aplicacaoId);
        // aplicação inexistente ou de outro comentário: pulada com aviso, como na v1.6
        if (!a || a.video !== op.alvo.video || a.comentario !== op.alvo.id) {
          avisos.push(avisoForaDaOrigem(op.alvo));
          return;
        }
        if (a.codigo === 'SEM') throw new ErroOperacao('o SEM é posto e tirado pelo programa');
        desativar(emitir, `${op.alvo.video}:${op.alvo.id}`, valorAplicacao(a), 'codigo.remover');
        return;
      }
      case 'atores.mudar': {
        const alvo = `${op.alvo.video}:${op.alvo.id}`;
        valorAtual('estado.mudar', alvo); // o comentário existe (senão, recusa: nada de linha órfã em ator_comentario)
        const atual = valorAtual(op.tipo, alvo);
        const novo = op.valor.map((x) => ({ ator: x.ator, regra: x.regra }));
        if (canonico(atual) === canonico(novo)) {
          jaEstavam++;
          return;
        }
        // pressuposto: a lista de atores de origem (contrato 2.3)
        if (canonico(atual) !== canonico(atoresDeOrigem(banco, op.alvo.video, op.alvo.id))) conflito(alvo);
        emitir(op.tipo, alvo, atual, novo);
        return;
      }
      case 'posicao.mudar':
      case 'ironia.mudar':
      case 'estado.mudar':
      case 'origem.mudar':
      case 'comentario_rapido.mudar': {
        const alvo = `${op.alvo.video}:${op.alvo.id}`;
        const atual = valorAtual(op.tipo, alvo);
        // o "sim" só leva a Confiável quem está em Não revisado; os outros ficam, com aviso, sem conflito
        if (compostasPeloSim.has(op) && atual !== 'nao_revisado') {
          avisos.push(avisoJaRevisado(op.alvo));
          return;
        }
        if (atual === op.valor) {
          jaEstavam++;
          return;
        }
        emitir(op.tipo, alvo, atual, op.valor);
        return;
      }
      default:
        throw new ErroOperacao(`operação guardada fora das respostas de Verificar: ${op.tipo}`);
    }
  };

  let r: { lote: number; avisos: string[]; alvos: Alvo[]; mudou: Mudou[] };
  try {
    r = comporLote(banco, { descricao: descricaoDaResposta(g.titulo, resposta), operacoes: [] }, ctx, {
      admin: 'dispensar',
      antes: (emitir) => {
        evento = ultimoEvento(banco);
        // (a') os eventos da resposta vigente, em ordem inversa, forçados
        const lote = loteDaRespostaVigente(banco, grupo);
        const vigentes = lote === null ? [] : operacoesDaResposta(banco, lote, grupo, g.resposta_atual);
        for (const ev of vigentes.reverse()) compensar(emitir, ev);
        // (b) um só verificar.responder
        emitir('verificar.responder', alvoDoGrupo(grupo), g.resposta_atual, resposta);
      },
      forcadas: (emitir) => {
        // (c) forçado, depois de (a'); a regra do SEM corre no fim, pelo compositor
        for (const op of operacoes) forcar(emitir, op);
        if (conflitos.length > 0 && confirmar !== evento) throw new PedidoPendente();
      },
    });
  } catch (e) {
    if (e instanceof PedidoPendente) return { confirmar: true, evento, comentarios: conflitos.slice(0, MAX_ROTULOS), total: conflitos.length };
    throw e;
  }
  return {
    ...r,
    avisos: [...r.avisos, ...avisos, ...(jaEstavam > 0 ? [avisoJaEstavam(jaEstavam)] : []), ...(conflitos.length > 0 ? [avisoSubstituidas(conflitos)] : [])],
  };
}

/** Lista com todos os grupos de respostas do banco (gancho de teste `SISTEMICA_CONFERIDAS=*`). */
export function todasConferidas(banco: Banco): ReadonlyMap<string, string> {
  const linhas = instrucao(banco, 'SELECT id, respostas FROM grupo_verificar WHERE respostas IS NOT NULL ORDER BY rowid').all() as {
    id: string;
    respostas: string;
  }[];
  return new Map(linhas.map((g) => [g.id, sha256Respostas(g.respostas)]));
}
