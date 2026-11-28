// Grupos de Verificar e respostas em bloco (contrato 1.3 e 3.2, item 8). Responder grava um lote só, um passo de
// desfazer, nesta ordem: (a) os inversos, em ordem inversa e com a conferência da seção 3.3, dos eventos de dados que
// vêm depois do `verificar.responder` no lote da resposta vigente; (b) um `verificar.responder`; (c) as operações
// guardadas da resposta nova (com a regra do SEM) e, no "sim", Confiável para os membros `nao_revisado`. Cada operação
// guardada só se aplica se o comentário ainda está como na origem; senão é pulada e volta em `avisos`.
import { z } from 'zod';
import { OperacaoZ, type Operacao } from '../../compartilhado/operacoes';
import { ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { Alvo, GrupoResumo, VideoId } from '../../compartilhado/tipos';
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
 * Lote da resposta vigente (contrato 3.2, item 8): o mais recente sem `desfaz_lote` e sem `ponto.restaurar` cujo
 * `verificar.responder` daquele grupo tem `depois` igual a `resposta_atual`; `null` se não há nenhum.
 */
export function loteDaRespostaVigente(banco: Banco, grupo: string): number | null {
  const g = lerGrupo(banco, grupo);
  if (!g) throw new ErroOperacao(MENSAGEM_SEM_GRUPO);
  const l = instrucao(
    banco,
    `SELECT max(e.lote) AS n FROM evento e JOIN lote l ON l.n = e.lote
     WHERE e.alvo = ? AND e.tipo = 'verificar.responder' AND e.depois = ? AND l.desfaz_lote IS NULL
       AND NOT EXISTS (SELECT 1 FROM evento r WHERE r.lote = l.n AND r.tipo = 'ponto.restaurar')`,
  ).get(alvoDoGrupo(grupo), JSON.stringify(g.resposta_atual)) as { n: number | null };
  return l.n;
}

/** Eventos de dados depois do `verificar.responder` do grupo no lote dado (as operações daquela resposta), na ordem. */
function operacoesDaResposta(banco: Banco, lote: number, grupo: string, resposta: RespostaGrupo): EventoGravado[] {
  const eventos = instrucao(banco, 'SELECT n, tipo, classe, alvo, antes, depois FROM evento WHERE lote = ? ORDER BY n').all(lote) as EventoGravado[];
  const i = eventos.findIndex((e) => e.tipo === 'verificar.responder' && e.alvo === alvoDoGrupo(grupo) && e.depois === JSON.stringify(resposta));
  if (i < 0) throw new Error(`o lote ${lote} não tem a resposta do grupo ${grupo}`);
  return eventos.slice(i + 1).filter((e) => e.classe === 'dados');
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
): { lote: number; avisos: string[]; alvos: Alvo[] } {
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
    };
  const guardadas = lerRespostas(grupo, g.respostas);
  // o "sim" das ampliações é composto na hora: Confiável para os membros (só os nao_revisado, pelo pularForaDaOrigem)
  const operacoes: Operacao[] =
    resposta === null
      ? []
      : resposta === 'nao'
        ? guardadas.nao
        : [...guardadas.sim, ...membrosDoGrupo(banco, grupo).map((alvo): Operacao => ({ tipo: 'estado.mudar', alvo, valor: 'confiavel' }))];

  return comporLote(banco, { descricao: descricaoDaResposta(g.titulo, resposta), operacoes }, ctx, {
    admin: 'dispensar',
    pularForaDaOrigem: true,
    antes: (emitir) => {
      // (a) inversos das operações da resposta vigente, em ordem inversa, cada alvo conferido antes (contrato 3.3)
      const lote = loteDaRespostaVigente(banco, grupo);
      const vigentes = lote === null ? [] : operacoesDaResposta(banco, lote, grupo, g.resposta_atual);
      for (const ev of vigentes.reverse()) {
        if (!conferirAlvo(banco, ev, 'depois'))
          throw new ErroOperacao(`${descreverAlvo(ev.alvo)} mudou depois da resposta atual; a resposta do grupo não foi trocada.`);
        emitir(ev.tipo, ev.alvo, JSON.parse(ev.depois) as unknown, JSON.parse(ev.antes) as unknown);
      }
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
