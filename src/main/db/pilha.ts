// Desfazer e refazer (contrato 3.3): pilha em memória por sessão de projeto aberto. Desfazer e refazer são
// lotes de compensação: os eventos de dados do lote alvo, invertidos e em ordem inversa, com `desfaz_lote`
// preenchido. Antes de aplicar cada evento, confere que o alvo está como o lote alvo o deixou; se algum
// não estiver, o lote inteiro é recusado e nada é gravado.
import type { Alvo, PilhaEstado, VideoId } from '../../compartilhado/tipos';
import type { Banco } from './abrir';
import { aplicarEvento, conferirAlvo, instrucao, type EventoGravado } from './aplicar';
import { gravarLote, type EventoNovo } from './eventos';
import type { Contexto } from './motor';

type Entrada = { lote: number; descricao: string };
type Resultado = { lote: number; resumo: string; alvos: Alvo[] } | { recusado: true; motivo: string };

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
  return alvo;
}

export class Pilha {
  private desfazerP: Entrada[] = [];
  /** Cada entrada aponta para o lote de desfazer que o refazer inverte. */
  private refazerP: Entrada[] = [];

  constructor(private readonly limite = 40) {}

  /** Uma ação nova: entra na pilha de desfazer e esvazia a de refazer. Lote 0 (tudo pulado) não entra. */
  registrar(lote: number, descricao: string): void {
    if (!Number.isSafeInteger(lote) || lote <= 0) return;
    this.refazerP = [];
    this.empilhar({ lote, descricao });
  }

  desfazer(banco: Banco, ctx: Contexto): Resultado {
    this.depurar(banco);
    const topo = this.desfazerP.at(-1);
    if (!topo) return { recusado: true, motivo: 'Não há nada para desfazer.' };
    const r = compensar(banco, ctx, topo.lote, `Desfazer: ${topo.descricao}`);
    if ('conflito' in r) return { recusado: true, motivo: `Não foi possível desfazer "${topo.descricao}": ${descreverAlvo(r.conflito)} mudou depois desta ação.` };
    this.desfazerP.pop();
    this.refazerP.push({ lote: r.lote, descricao: topo.descricao });
    return { lote: r.lote, resumo: `Desfeito: ${topo.descricao}`, alvos: r.alvos };
  }

  refazer(banco: Banco, ctx: Contexto): Resultado {
    this.depurar(banco);
    const topo = this.refazerP.at(-1);
    if (!topo) return { recusado: true, motivo: 'Não há nada para refazer.' };
    const r = compensar(banco, ctx, topo.lote, `Refazer: ${topo.descricao}`);
    if ('conflito' in r) return { recusado: true, motivo: `Não foi possível refazer "${topo.descricao}": ${descreverAlvo(r.conflito)} mudou depois desta ação.` };
    this.refazerP.pop();
    // o refazer é uma ação desfazível como as outras (sem esvaziar o resto da pilha de refazer)
    this.empilhar({ lote: r.lote, descricao: topo.descricao });
    return { lote: r.lote, resumo: `Refeito: ${topo.descricao}`, alvos: r.alvos };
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
    const valido = (e: Entrada) => {
      const l = instrucao(banco, 'SELECT desfazivel FROM lote WHERE n = ?').get(e.lote) as { desfazivel: number } | undefined;
      return l?.desfazivel === 1;
    };
    this.desfazerP = this.desfazerP.filter(valido);
    this.refazerP = this.refazerP.filter(valido);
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
