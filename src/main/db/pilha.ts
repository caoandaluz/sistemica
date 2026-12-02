// Desfazer e refazer (contrato 3.3): pilha em memória por sessão de projeto aberto. Desfazer e refazer são
// lotes de compensação: os eventos de dados do lote alvo, invertidos e em ordem inversa, com `desfaz_lote`
// preenchido. Antes de aplicar cada evento, confere que o alvo está como o lote alvo o deixou; se algum
// não estiver, o lote inteiro é recusado e nada é gravado.
// Cada entrada da pilha é um passo e guarda uma lista de lotes: as gravações seguidas de uma mesma anotação (a criação
// dela e as edições que vêm logo depois) entram na mesma entrada, e um Ctrl+Z desfaz todas juntas (`juntaComTopo`).
import type { Alvo, Mudou, PilhaEstado, VideoId } from '../../compartilhado/tipos';
import type { Banco } from './abrir';
import { aplicarEvento, conferirAlvo, instrucao, type EventoGravado } from './aplicar';
import { gravarLote, mudouDosLotes, type EventoNovo } from './eventos';
import type { Contexto } from './motor';

/** Um passo: os lotes em ordem de gravação. Desfazer e refazer compensam do último ao primeiro, numa transação só. */
type Entrada = { lotes: number[]; descricao: string };
type Resultado = { lote: number; resumo: string; alvos: Alvo[]; mudou: Mudou[] } | { recusado: true; motivo: string };

class Conflito extends Error {
  constructor(readonly alvo: string) {
    super(`conflito em ${alvo}`);
  }
}

function descreverAlvo(alvo: string): string {
  const m = /^([LE]):(.+)$/.exec(alvo);
  if (m) return `${m[1]} ${m[2]}`;
  if (alvo.startsWith('codigo:')) return `o código ${alvo.slice('codigo:'.length)}`;
  if (alvo.startsWith('grupo:')) return `a resposta do grupo ${alvo.slice('grupo:'.length)}`;
  if (alvo === 'projeto:esquema_ativo') return 'o esquema aplicado';
  if (alvo.startsWith('ator:')) return `a classificação de ${alvo.slice('ator:'.length)}`;
  // v1.9: o GUID de uma importação do QDPX; a chave pode ter o nome de um usuário do ATLAS.ti, que não é citado
  if (alvo.startsWith('qdpx:')) return 'um identificador do ATLAS.ti';
  return alvo;
}

export class Pilha {
  private desfazerP: Entrada[] = [];
  /** Cada entrada aponta para o lote de desfazer que o refazer inverte. */
  private refazerP: Entrada[] = [];

  constructor(private readonly limite = 40) {}

  /**
   * Uma ação nova: entra na pilha de desfazer e esvazia a de refazer. Lote 0 (tudo pulado) não entra. Com o banco, um
   * lote de `anotacao.editar` que continua a anotação da entrada do topo (`juntaComTopo`) é acrescentado a ela em vez de
   * virar um passo novo.
   */
  registrar(lote: number, descricao: string, banco?: Banco): void {
    if (!Number.isSafeInteger(lote) || lote <= 0) return;
    this.refazerP = [];
    const topo = this.desfazerP.at(-1);
    if (banco && topo && juntaComTopo(banco, topo.lotes.at(-1)!, lote)) {
      topo.lotes.push(lote);
      return;
    }
    this.empilhar({ lotes: [lote], descricao });
  }

  desfazer(banco: Banco, ctx: Contexto): Resultado {
    this.depurar(banco);
    const topo = this.desfazerP.at(-1);
    if (!topo) return { recusado: true, motivo: 'Não há nada para desfazer.' };
    const r = compensarEntrada(banco, ctx, topo.lotes, `Desfazer: ${topo.descricao}`);
    if ('conflito' in r) return { recusado: true, motivo: `Não foi possível desfazer "${topo.descricao}": ${descreverAlvo(r.conflito)} mudou depois desta ação.` };
    this.desfazerP.pop();
    this.refazerP.push({ lotes: r.lotes, descricao: topo.descricao });
    return { lote: r.lotes.at(-1)!, resumo: `Desfeito: ${topo.descricao}`, alvos: r.alvos, mudou: mudouDosLotes(banco, r.lotes) };
  }

  refazer(banco: Banco, ctx: Contexto): Resultado {
    this.depurar(banco);
    const topo = this.refazerP.at(-1);
    if (!topo) return { recusado: true, motivo: 'Não há nada para refazer.' };
    const r = compensarEntrada(banco, ctx, topo.lotes, `Refazer: ${topo.descricao}`);
    if ('conflito' in r) return { recusado: true, motivo: `Não foi possível refazer "${topo.descricao}": ${descreverAlvo(r.conflito)} mudou depois desta ação.` };
    this.refazerP.pop();
    // o refazer é uma ação desfazível como as outras (sem esvaziar o resto da pilha de refazer)
    this.empilhar({ lotes: r.lotes, descricao: topo.descricao });
    return { lote: r.lotes.at(-1)!, resumo: `Refeito: ${topo.descricao}`, alvos: r.alvos, mudou: mudouDosLotes(banco, r.lotes) };
  }

  estado(banco: Banco): PilhaEstado {
    this.depurar(banco);
    const ultimo = instrucao(banco, 'SELECT criado_em FROM lote ORDER BY n DESC LIMIT 1').get() as { criado_em: string } | undefined;
    return { desfazer: this.desfazerP.at(-1)?.descricao ?? null, refazer: this.refazerP.at(-1)?.descricao ?? null, ultimoLoteEm: ultimo?.criado_em ?? null };
  }

  zerar(): void {
    this.desfazerP = [];
    this.refazerP = [];
  }

  private empilhar(e: Entrada): void {
    this.desfazerP.push(e);
    if (this.desfazerP.length > this.limite) this.desfazerP.splice(0, this.desfazerP.length - this.limite);
  }

  /** Só lotes de dados existentes ficam na pilha: um lote de registro ou inexistente nunca é desfeito. */
  private depurar(banco: Banco): void {
    const valido = (e: Entrada) =>
      e.lotes.every((n) => (instrucao(banco, 'SELECT desfazivel FROM lote WHERE n = ?').get(n) as { desfazivel: number } | undefined)?.desfazivel === 1);
    this.desfazerP = this.desfazerP.filter(valido);
    this.refazerP = this.refazerP.filter(valido);
  }
}

/** Gravações de uma anotação mais distantes que isto viram passos separados. */
export const JANELA_ANOTACAO_MS = 2 * 60_000;

type LoteLido = { n: number; autor: string; criado_em: string; desfaz_lote: number | null };

/** Id da anotação de que todos os eventos de dados do lote tratam, se todos são dos tipos pedidos; senão `null`. */
function anotacaoDoLote(banco: Banco, lote: number, tipos: readonly string[]): number | null {
  const evs = instrucao(banco, "SELECT tipo, antes, depois FROM evento WHERE lote = ? AND classe = 'dados'").all(lote) as { tipo: string; antes: string; depois: string }[];
  let id: number | null = null;
  for (const e of evs) {
    if (!tipos.includes(e.tipo)) return null;
    const v = JSON.parse(e.depois) as { anotacaoId?: unknown } | null;
    if (typeof v?.anotacaoId !== 'number' || (id !== null && v.anotacaoId !== id)) return null;
    id = v.anotacaoId;
  }
  return id;
}

/**
 * `novo` continua a entrada cujo último lote é `anterior`: `novo` só edita uma anotação; `anterior` é uma ação original
 * (não um desfazer ou refazer) que só criou ou editou a mesma anotação; mesmo autor; menos de `JANELA_ANOTACAO_MS` entre
 * os dois; e nenhum outro lote no meio (nem de registro).
 */
function juntaComTopo(banco: Banco, anterior: number, novo: number): boolean {
  if (novo <= anterior) return false;
  const ler = (n: number) => instrucao(banco, 'SELECT n, autor, criado_em, desfaz_lote FROM lote WHERE n = ?').get(n) as LoteLido | undefined;
  const a = ler(anterior);
  const b = ler(novo);
  if (!a || !b || a.desfaz_lote !== null || b.desfaz_lote !== null || a.autor !== b.autor) return false;
  const meio = instrucao(banco, 'SELECT count(*) AS n FROM lote WHERE n > ? AND n < ?').get(anterior, novo) as { n: number };
  if (meio.n !== 0) return false;
  const passou = Date.parse(b.criado_em) - Date.parse(a.criado_em);
  if (!(passou >= 0 && passou < JANELA_ANOTACAO_MS)) return false;
  const id = anotacaoDoLote(banco, novo, ['anotacao.editar']);
  return id !== null && anotacaoDoLote(banco, anterior, ['anotacao.criar', 'anotacao.editar']) === id;
}

/**
 * Compensa os lotes de uma entrada do último ao primeiro numa transação só (um lote de compensação por lote, cada um
 * com o seu `desfaz_lote`); conflito em qualquer um recusa tudo. Devolve os lotes gravados, em ordem de gravação.
 */
function compensarEntrada(banco: Banco, ctx: Contexto, lotes: readonly number[], descricao: string): { lotes: number[]; alvos: Alvo[] } | { conflito: string } {
  try {
    return banco.transacao(() => {
      const gravados: number[] = [];
      const alvos = new Map<string, Alvo>();
      for (const alvo of [...lotes].reverse()) {
        const r = compensar(banco, ctx, alvo, descricao);
        if ('conflito' in r) throw new Conflito(r.conflito);
        gravados.push(r.lote);
        for (const a of r.alvos) alvos.set(`${a.video}:${a.id}`, a);
      }
      return { lotes: gravados, alvos: [...alvos.values()] };
    });
  } catch (e) {
    if (e instanceof Conflito) return { conflito: e.alvo };
    throw e;
  }
}

/** Grava e aplica o lote que inverte `loteAlvo`, conferindo cada alvo antes; conflito desfaz tudo. */
function compensar(banco: Banco, ctx: Contexto, loteAlvo: number, descricao: string): { lote: number; alvos: Alvo[] } | { conflito: string } {
  const originais = instrucao(banco, "SELECT tipo, alvo, antes, depois FROM evento WHERE lote = ? AND classe = 'dados' ORDER BY n DESC").all(loteAlvo) as {
    tipo: string;
    alvo: string;
    antes: string;
    depois: string;
  }[];
  if (originais.length === 0) throw new Error(`o lote ${loteAlvo} não tem eventos de dados`);
  const inversos: EventoNovo[] = originais.map((e) => ({ classe: 'dados', tipo: e.tipo, alvo: e.alvo, antes: e.depois, depois: e.antes }));
  try {
    return banco.transacao(() => {
      const g = gravarLote(banco, { autor: ctx.autor, criadoEm: ctx.agora(), descricao, desfazivel: true, desfazLote: loteAlvo }, inversos);
      const alvos = new Map<string, Alvo>();
      inversos.forEach((inv, i) => {
        const ev: EventoGravado = { n: g.primeiroEvento + i, classe: 'dados', tipo: inv.tipo, alvo: inv.alvo, antes: inv.antes, depois: inv.depois };
        if (!conferirAlvo(banco, ev, 'antes')) throw new Conflito(ev.alvo);
        aplicarEvento(banco, ev, 'frente');
        const m = /^([LE]):(.+)$/.exec(ev.alvo);
        if (m && !alvos.has(ev.alvo)) alvos.set(ev.alvo, { video: m[1] as VideoId, id: m[2]! });
      });
      return { lote: g.lote, alvos: [...alvos.values()] };
    });
  } catch (e) {
    if (e instanceof Conflito) return { conflito: e.alvo };
    throw e;
  }
}
