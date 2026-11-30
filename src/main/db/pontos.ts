// Pontos de salvamento (contrato 3.4, v1.6). Criar grava `ponto_salvamento` com o número do último evento e um lote só
// de registro (`ponto.criar`, `desfazivel = 0`). Restaurar, numa transação só: cria o ponto automático
// `antes de restaurar <nome>`; grava um lote `desfazivel = 0` com os inversos de todos os eventos de dados depois do
// ponto, em ordem inversa (inclusive os de lotes de desfazer e de restaurações anteriores), mais o `ponto.restaurar`
// (`{ eventoAtual }` / `{ eventoDoPonto }`, que a escolha do vigente de Verificar lê); e aplica cada inverso depois de
// conferir, como na seção 3.3, que o alvo está como o evento original o deixou. Um conflito desfaz tudo, inclusive o
// ponto automático. Os inversos se aplicam como estão (sem a regra do SEM, contrato 2.2). A pilha da sessão é zerada
// por quem chama (canal `ponto.restaurar`).
import type { Alvo, Mudou, PontoInfo, VideoId } from '../../compartilhado/tipos';
import type { Banco } from './abrir';
import { aplicarEvento, conferirAlvo, instrucao, type EventoGravado } from './aplicar';
import { gravarLote, mudouDosTipos, type EventoNovo } from './eventos';
import { ErroOperacao, ErroPermissao, type Contexto } from './motor';

export const MENSAGEM_CONFLITO_RESTAURAR = 'Não foi possível restaurar: o registro não confere com o estado. Use Reconstruir.';
export const MENSAGEM_NOME_PONTO = 'O nome do ponto de salvamento precisa ter de 1 a 120 caracteres.';
export const MENSAGEM_ADMIN_PONTO = 'Ligue o modo administrador em Configurações para restaurar um ponto de salvamento.';
export const MENSAGEM_SEM_PONTO = 'Ponto de salvamento não encontrado.';
/** Tamanho máximo do nome, em caracteres (pontos de código), depois de `trim` (contrato 4). */
export const MAXIMO_NOME_PONTO = 120;

class Conflito extends Error {}

type LinhaPonto = { id: number; nome: string; evento: number; autor: string; criado_em: string; automatico: number };

const ultimoEvento = (banco: Banco): number => (instrucao(banco, 'SELECT max(n) AS n FROM evento').get() as { n: number | null }).n ?? 0;

/**
 * Cria um ponto de salvamento. O nome dado pelo usuário vale com 1 a 120 caracteres depois de `trim` (senão,
 * `ErroOperacao`); o do ponto automático (`antes de restaurar <nome>`) é composto pelo programa e não tem limite.
 */
export function criarPonto(banco: Banco, nome: string, ctx: Contexto, automatico = false): { id: number; lote: number } {
  const limpo = nome.trim();
  const tamanho = [...limpo].length;
  if (tamanho === 0 || (!automatico && tamanho > MAXIMO_NOME_PONTO)) throw new ErroOperacao(MENSAGEM_NOME_PONTO);
  const agora = ctx.agora();
  return banco.transacao(() => {
    const evento = ultimoEvento(banco);
    if (evento === 0) throw new Error('banco sem eventos');
    const m = instrucao(banco, 'SELECT max(id) AS n FROM ponto_salvamento').get() as { n: number | null };
    const id = (m.n ?? 0) + 1;
    instrucao(banco, 'INSERT INTO ponto_salvamento (id, nome, evento, autor, criado_em, automatico) VALUES (?, ?, ?, ?, ?, ?)').run(
      id, limpo, evento, ctx.autor, agora, automatico ? 1 : 0,
    );
    const g = gravarLote(banco, { autor: ctx.autor, criadoEm: agora, descricao: `Criar ponto de salvamento: ${limpo}`, desfazivel: false, desfazLote: null }, [
      { classe: 'registro', tipo: 'ponto.criar', alvo: `ponto:${id}`, antes: 'null', depois: JSON.stringify({ nome: limpo, evento, automatico }) },
    ]);
    return { id, lote: g.lote };
  });
}

/** Pontos de salvamento, mais recentes primeiro. */
export function listarPontos(banco: Banco): PontoInfo[] {
  const linhas = instrucao(banco, 'SELECT id, nome, evento, autor, criado_em, automatico FROM ponto_salvamento ORDER BY id DESC').all() as LinhaPonto[];
  return linhas.map((p) => ({ id: p.id, nome: p.nome, evento: p.evento, autor: p.autor, criadoEm: p.criado_em, automatico: p.automatico === 1 }));
}

/**
 * Restaura o ponto `id` (modo administrador). Devolve o lote da restauração, os comentários mexidos e o id do ponto
 * automático criado antes. Conflito: `ErroOperacao` com a mensagem do contrato, e nada é gravado.
 */
export function restaurarPonto(banco: Banco, id: number, ctx: Contexto): { lote: number; alvos: Alvo[]; pontoAutomatico: number; mudou: Mudou[] } {
  if (!ctx.admin) throw new ErroPermissao(MENSAGEM_ADMIN_PONTO);
  if (!Number.isSafeInteger(id) || id <= 0) throw new ErroOperacao(MENSAGEM_SEM_PONTO);
  const ponto = instrucao(banco, 'SELECT id, nome, evento FROM ponto_salvamento WHERE id = ?').get(id) as Pick<LinhaPonto, 'id' | 'nome' | 'evento'> | undefined;
  if (!ponto) throw new ErroOperacao(MENSAGEM_SEM_PONTO);
  try {
    return banco.transacao(() => {
      const automatico = criarPonto(banco, `antes de restaurar ${ponto.nome}`, ctx, true);
      const eventoAtual = ultimoEvento(banco);
      const originais = instrucao(
        banco,
        "SELECT n, tipo, classe, alvo, antes, depois FROM evento WHERE n > ? AND classe = 'dados' ORDER BY n DESC",
      ).all(ponto.evento) as EventoGravado[];
      const inversos: EventoNovo[] = originais.map((e) => ({ classe: 'dados', tipo: e.tipo, alvo: e.alvo, antes: e.depois, depois: e.antes }));
      const g = gravarLote(
        banco,
        { autor: ctx.autor, criadoEm: ctx.agora(), descricao: `Restaurar ponto de salvamento: ${ponto.nome}`, desfazivel: false, desfazLote: null },
        [
          ...inversos,
          {
            classe: 'registro', tipo: 'ponto.restaurar', alvo: `ponto:${ponto.id}`,
            antes: JSON.stringify({ eventoAtual }), depois: JSON.stringify({ eventoDoPonto: ponto.evento }),
          },
        ],
      );
      const alvos = new Map<string, Alvo>();
      inversos.forEach((inv, i) => {
        const ev: EventoGravado = { n: g.primeiroEvento + i, classe: 'dados', tipo: inv.tipo, alvo: inv.alvo, antes: inv.antes, depois: inv.depois };
        // o `antes` do inverso é o `depois` do original: o alvo tem de estar como o original o deixou (contrato 3.3)
        if (!conferirAlvo(banco, ev, 'antes')) throw new Conflito();
        aplicarEvento(banco, ev, 'frente');
        const m = /^([LE]):(.+)$/.exec(ev.alvo);
        if (m && !alvos.has(ev.alvo)) alvos.set(ev.alvo, { video: m[1] as VideoId, id: m[2]! });
      });
      return { lote: g.lote, alvos: [...alvos.values()], pontoAutomatico: automatico.id, mudou: mudouDosTipos(inversos.map((e) => e.tipo)) };
    });
  } catch (e) {
    if (e instanceof Conflito) throw new ErroOperacao(MENSAGEM_CONFLITO_RESTAURAR);
    throw e;
  }
}
