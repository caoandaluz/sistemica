// O modelo da linha do tempo (sem React): o passo agrupado de anotação como um item só, as marcas de desfazer e refazer,
// que evento passa no filtro e as etiquetas do filtro. Tudo sobre o que `historico.buscar` já devolveu.
import { ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { EventoResumo, FiltroHistorico, LoteResumo } from '../../compartilhado/tipos';
import { ROTULO_TIPO_EVENTO } from './descreverEvento';

/** Um item da linha do tempo: um lote, ou os lotes de um passo agrupado de anotação (do mais novo ao mais antigo). */
export type ItemLinha = {
  /** O número do lote mais novo do item. */
  chave: number;
  lotes: LoteResumo[];
  /** Mais de um lote: as gravações seguidas de uma anotação, que o desfazer trata como um passo só (contrato 3.3). */
  passoAgrupado: boolean;
  marca: 'desfazer' | 'refazer' | null;
};

/** Janela do passo agrupado (contrato 3.3): menos de 2 minutos entre uma gravação e a seguinte. */
const JANELA_DO_PASSO_MS = 120_000;

/** Lote que desfaz ou refaz outro: `desfazLote` preenchido; "Refazer: …" é refazer, o resto é desfazer. */
export function marcaDoLote(l: LoteResumo): 'desfazer' | 'refazer' | null {
  if (l.desfazLote === null) return null;
  return l.descricao.startsWith('Refazer:') ? 'refazer' : 'desfazer';
}

function json(bruto: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(bruto);
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** O comentário e a anotação de um lote só com eventos dos `tipos` dados; `null` se for outra coisa. */
function anotacaoDoLote(l: LoteResumo, tipos: readonly string[]): { alvo: string; anotacaoId: number } | null {
  if (l.eventos.length === 0 || l.eventos.length !== l.totalEventos) return null;
  let alvo: string | null = null;
  let id: number | null = null;
  for (const e of l.eventos) {
    if (!tipos.includes(e.tipo)) return null;
    const anotacaoId = json(e.depois).anotacaoId ?? json(e.antes).anotacaoId;
    if (typeof anotacaoId !== 'number') return null;
    if ((alvo !== null && alvo !== e.alvo) || (id !== null && id !== anotacaoId)) return null;
    alvo = e.alvo;
    id = anotacaoId;
  }
  return alvo === null || id === null ? null : { alvo, anotacaoId: id };
}

const CRIAR_OU_EDITAR = ['anotacao.criar', 'anotacao.editar'] as const;
const SO_EDITAR = ['anotacao.editar'] as const;

/**
 * `mais` (o lote de número maior) segue `menos` no mesmo passo agrupado de anotação? A regra é a de `juntaComTopo`
 * (src/main/db/pilha.ts): lotes seguidos, mesma pessoa, menos de 2 min, o mais novo só edita e o mais antigo cria ou edita
 * a mesma anotação. Desfazer e refazer de um passo só juntam quando os lotes que eles compensam, que têm de estar na
 * lista (`porN`), são eles mesmos um passo: dois Ctrl+Z seguidos em duas edições separadas não são "um passo só".
 */
function mesmoPasso(mais: LoteResumo, menos: LoteResumo, porN: ReadonlyMap<number, LoteResumo>): boolean {
  if (mais.n !== menos.n + 1 || mais.autor !== menos.autor) return false; // seguidos: nenhum outro lote no meio
  const marca = marcaDoLote(mais);
  if (marca !== marcaDoLote(menos)) return false;
  if (marca !== null) {
    // os lotes compensados vizinhos e, eles mesmos, um passo
    const a = porN.get(mais.desfazLote!);
    const b = porN.get(menos.desfazLote!);
    if (!a || !b || Math.abs(a.n - b.n) !== 1) return false;
    return a.n > b.n ? mesmoPasso(a, b, porN) : mesmoPasso(b, a, porN);
  }
  const novo = anotacaoDoLote(mais, SO_EDITAR);
  const antigo = anotacaoDoLote(menos, CRIAR_OU_EDITAR);
  if (!novo || !antigo || novo.alvo !== antigo.alvo || novo.anotacaoId !== antigo.anotacaoId) return false;
  const gap = Date.parse(mais.criadoEm) - Date.parse(menos.criadoEm);
  return gap >= 0 && gap < JANELA_DO_PASSO_MS;
}

/** Junta os lotes de um passo agrupado de anotação (e o desfazer ou refazer dele) num item só; os demais, um item por lote. */
export function agruparLotes(lotes: readonly LoteResumo[]): ItemLinha[] {
  const porN = new Map(lotes.map((l) => [l.n, l]));
  const itens: ItemLinha[] = [];
  for (const l of lotes) {
    const ultimo = itens[itens.length - 1];
    const anterior = ultimo?.lotes[ultimo.lotes.length - 1];
    if (ultimo && anterior && mesmoPasso(anterior, l, porN)) {
      ultimo.lotes.push(l);
      ultimo.passoAgrupado = true;
    } else {
      itens.push({ chave: l.n, lotes: [l], passoAgrupado: false, marca: marcaDoLote(l) });
    }
  }
  return itens;
}

/** "Desfaz o lote 5", "Refaz o que os lotes 9 a 10 desfizeram"; vazio para um item que não desfaz nem refaz. */
export function rotuloDoQueDesfaz(item: ItemLinha): string {
  const ns = item.lotes.map((l) => l.desfazLote).filter((n): n is number => n !== null);
  if (ns.length === 0) return '';
  const min = Math.min(...ns);
  const max = Math.max(...ns);
  const um = min === max;
  if (item.marca === 'refazer') return um ? `Refaz o que o lote ${min} desfez` : `Refaz o que os lotes ${min} a ${max} desfizeram`;
  return um ? `Desfaz o lote ${min}` : `Desfaz os lotes ${min} a ${max}`;
}

/** O campo aceita o número colado com espaços nas pontas: o limite do campo corta antes de aparar, e a validação vem depois. */
export const MAXIMO_DIGITADO_COMENTARIO = 16;

/** Quantos lotes já têm os eventos desenhados depois de mais um passo (`passo` lotes por vez), sem passar do total. */
export function proximoLimiteDesenhado(atual: number, total: number, passo: number): number {
  return Math.min(total, atual + passo);
}

/** O número de comentário do filtro cabe até a resposta (`C0001.R01`). */
export const MAXIMO_ID_COMENTARIO = 'C0001.R01'.length;

const FORMATO_ID_COMENTARIO = /^C\d{4}(\.R\d{2})?$/;

/** O número digitado em maiúsculas e sem espaços nas pontas, ou `null` se não tem o formato `C0001` ou `C0001.R01`. */
export function normalizarIdComentario(texto: string): string | null {
  const id = texto.trim().toUpperCase();
  return FORMATO_ID_COMENTARIO.test(id) ? id : null;
}

/** Os eventos do item, do mais antigo ao mais novo (a ordem em que aconteceram). */
export function eventosDoItem(item: ItemLinha): EventoResumo[] {
  return item.lotes.flatMap((l) => l.eventos).sort((x, y) => x.n - y.n);
}

/** O filtro olha eventos (`tipos`, `alvo`)? Autor e datas olham o lote inteiro. */
export function filtroOlhaEventos(f: FiltroHistorico): boolean {
  return (f.tipos?.length ?? 0) > 0 || f.alvo !== undefined;
}

/** O evento passa nas condições de evento do filtro? (Lista de tipos vazia = sem filtro de tipo.) */
export function eventoCorresponde(e: EventoResumo, f: FiltroHistorico): boolean {
  if (f.tipos && f.tipos.length > 0 && !f.tipos.includes(e.tipo)) return false;
  if (f.alvo && e.alvo !== `${f.alvo.video}:${f.alvo.id}`) return false;
  return true;
}

/**
 * O lote entrou por um evento que ainda não está na tela? Acontece quando o lote tem mais de 200 eventos: os que passam
 * no filtro podem estar atrás de "Ver mais".
 */
export function loteSemEventoDoFiltro(l: LoteResumo, f: FiltroHistorico): boolean {
  if (!filtroOlhaEventos(f) || l.eventos.length >= l.totalEventos) return false;
  return !l.eventos.some((e) => eventoCorresponde(e, f));
}

/** Tira o que está vazio (texto só de espaços, lista de tipos vazia, data vazia). */
export function normalizarFiltro(f: FiltroHistorico): FiltroHistorico {
  const r: FiltroHistorico = {};
  if (f.autor !== undefined && f.autor.trim() !== '') r.autor = f.autor;
  if (f.tipos && f.tipos.length > 0) r.tipos = [...new Set(f.tipos)];
  if (f.alvo) r.alvo = { video: f.alvo.video, id: f.alvo.id };
  if (f.de) r.de = f.de;
  if (f.ate) r.ate = f.ate;
  return r;
}

export function filtroVazio(f: FiltroHistorico): boolean {
  return Object.keys(normalizarFiltro(f)).length === 0;
}

/** "2026-11-01" → "01/11/2026". */
export function dataDoFiltro(aaaammdd: string): string {
  const [a, m, d] = aaaammdd.split('-');
  return a && m && d ? `${d}/${m}/${a}` : aaaammdd;
}

export type EtiquetaFiltro = { chave: string; texto: string; semEla: FiltroHistorico };

/** Uma etiqueta por condição (um tipo por etiqueta); `semEla` é o filtro depois de remover essa condição. */
export function etiquetasDoFiltro(filtro: FiltroHistorico): EtiquetaFiltro[] {
  const f = normalizarFiltro(filtro);
  const sem = (tira: (x: FiltroHistorico) => void): FiltroHistorico => {
    const c = { ...f, ...(f.tipos ? { tipos: [...f.tipos] } : {}) };
    tira(c);
    return normalizarFiltro(c);
  };
  const r: EtiquetaFiltro[] = [];
  if (f.autor !== undefined) r.push({ chave: 'autor', texto: `Pessoa: ${f.autor}`, semEla: sem((x) => delete x.autor) });
  for (const t of f.tipos ?? []) {
    r.push({ chave: `tipo:${t}`, texto: `Tipo: ${ROTULO_TIPO_EVENTO[t] ?? t}`, semEla: sem((x) => (x.tipos = x.tipos?.filter((o) => o !== t))) });
  }
  if (f.alvo) r.push({ chave: 'alvo', texto: `Comentário: ${ROTULO_VIDEO[f.alvo.video]} ${f.alvo.id}`, semEla: sem((x) => delete x.alvo) });
  if (f.de) r.push({ chave: 'de', texto: `De ${dataDoFiltro(f.de)}`, semEla: sem((x) => delete x.de) });
  if (f.ate) r.push({ chave: 'ate', texto: `Até ${dataDoFiltro(f.ate)}`, semEla: sem((x) => delete x.ate) });
  return r;
}
