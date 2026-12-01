// Histórico completo (contrato 4, v1.9): `historico.buscar` (lotes que passam no filtro, 50 por página, mais recentes
// primeiro, paginação por faixa de número de lote, nunca `OFFSET`), `historico.eventos` (os próximos 200 eventos de um
// lote) e `historico.autores`; e a leitura dos eventos do registro exportado (`historico.exportar`).
//
// O banco não tem índice em `evento.lote` (e esta etapa não muda o banco). A leitura se apoia em duas coisas que o
// registro garante: os eventos de um lote têm números seguidos, e o número do lote cresce com o do evento (gravarLote).
// Assim, os eventos de um lote são uma faixa de `evento.n`, achada por busca binária na chave primária, e o filtro por
// tipo ou por alvo percorre `evento` de trás para a frente pela chave primária, em blocos, até completar a página.
// `historico.consultar` (a Ficha) continua em `consultas.ts`.
import { z } from 'zod';
import { AlvoZ } from '../../compartilhado/operacoes';
import type { EventoResumo, FiltroHistorico, LoteResumo } from '../../compartilhado/tipos';
import type { Banco } from './abrir';
import { instrucao } from './aplicar';

export type { FiltroHistorico, LoteResumo };

export const LOTES_POR_PAGINA = 50;
export const EVENTOS_POR_LOTE = 200;
/** Eventos lidos por vez ao percorrer o registro com filtro por tipo ou alvo. */
const BLOCO = 2000;

/** Os tipos de evento da seção 3.2 do contrato (o filtro por tipo só aceita estes). */
export const TIPOS_EVENTO = [
  'projeto.criar', 'projeto.migrar', 'esquema.propor', 'codigo.adicionar', 'codigo.remover', 'posicao.mudar', 'ironia.mudar', 'estado.mudar',
  'origem.mudar', 'comentario_rapido.mudar', 'atores.mudar', 'anotacao.criar', 'anotacao.editar', 'anotacao.remover', 'codigo.criar',
  'categoria.renomear', 'esquema.ativar', 'ator.classificar', 'verificar.responder', 'qdpx.guid', 'importacao.aplicar', 'ponto.criar',
  'ponto.restaurar',
] as const;

const dataValida = (s: string) => {
  const [a, m, d] = s.split('-').map(Number) as [number, number, number];
  const x = new Date(a, m - 1, d);
  return x.getFullYear() === a && x.getMonth() === m - 1 && x.getDate() === d;
};
const Data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(dataValida, 'data inexistente');

/** `FiltroHistorico` (contrato 4, v1.9), zod estrito. */
export const FiltroHistoricoZ = z
  .object({
    autor: z.string().min(1).max(200).optional(),
    tipos: z.array(z.enum(TIPOS_EVENTO)).max(30).optional(),
    alvo: AlvoZ.optional(),
    de: Data.optional(),
    ate: Data.optional(),
  })
  .strict() satisfies z.ZodType<FiltroHistorico>;

/** Entrada de `historico.buscar`: o cursor é o número do último lote já mostrado (`null` na primeira página). */
export const BuscarHistoricoZ = z
  .object({ filtro: FiltroHistoricoZ, cursor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).nullable() })
  .strict();
/** Entrada de `historico.eventos`: `depois` é o `n` do último evento já mostrado (0 para começar do primeiro). */
export const EventosDoLoteZ = z
  .object({ lote: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), depois: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER) })
  .strict();

/** Meia-noite local do dia `AAAA-MM-DD` (mais `dias`), em ISO, para comparar com `lote.criado_em`. */
function inicioDoDia(data: string, dias = 0): string {
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  return new Date(a, m - 1, d + dias).toISOString();
}

/** As condições do filtro sobre o lote (`l`), com os parâmetros: autor e datas (de e até inclusivas, no fuso local). */
function condicoesDoLote(f: FiltroHistorico): { sql: string[]; params: string[] } {
  const sql: string[] = [];
  const params: string[] = [];
  if (f.autor !== undefined) {
    sql.push('l.autor = ?');
    params.push(f.autor);
  }
  if (f.de !== undefined) {
    sql.push('l.criado_em >= ?');
    params.push(inicioDoDia(f.de));
  }
  if (f.ate !== undefined) {
    sql.push('l.criado_em < ?');
    params.push(inicioDoDia(f.ate, 1));
  }
  return { sql, params };
}

/** As condições do filtro sobre o evento (`e`): tipos e alvo (o mesmo evento passa nos dois). */
function condicoesDoEvento(f: FiltroHistorico): { sql: string[]; params: string[] } {
  const sql: string[] = [];
  const params: string[] = [];
  // lista vazia é "sem filtro de tipo", como sem o campo
  if (f.tipos !== undefined && f.tipos.length > 0) {
    sql.push(`e.tipo IN (${f.tipos.map(() => '?').join(', ')})`);
    params.push(...f.tipos);
  }
  if (f.alvo !== undefined) {
    sql.push('e.alvo = ?');
    params.push(`${f.alvo.video}:${f.alvo.id}`);
  }
  return { sql, params };
}

/**
 * Roda `fn` numa transação de leitura (`BEGIN` adiado), que também dá à página uma leitura só do banco. Fora de
 * transação, cada instrução do SQLite trava e destrava o arquivo e relê o cabeçalho; no Windows isso custa dezenas de
 * microssegundos por instrução, e uma página faz centenas delas (as buscas binárias). Já dentro de uma transação (não
 * acontece pelos canais, que são síncronos), lê nela. Falha do `BEGIN` sobe.
 */
export function emLeitura<T>(b: Banco, fn: () => T): T {
  if (b.isTransaction) return fn();
  b.exec('BEGIN');
  try {
    return fn();
  } finally {
    b.exec('COMMIT');
  }
}

const ultimoEventoN = (b: Banco): number => (instrucao(b, 'SELECT max(n) AS n FROM evento').get() as { n: number | null }).n ?? 0;

/**
 * O número do primeiro evento cujo lote é `>= lote`, ou `ultimo + 1` se não há nenhum: busca binária na chave primária,
 * porque o lote cresce com o número do evento. Invariantes: todo evento abaixo de `baixo` é de um lote menor; o
 * primeiro evento a partir de `alto` é de um lote `>= lote`.
 */
function primeiroEventoDesde(b: Banco, lote: number, ultimo: number): number {
  const prox = instrucao(b, 'SELECT n, lote FROM evento WHERE n >= ? ORDER BY n LIMIT 1');
  let baixo = 1;
  let alto = ultimo + 1;
  while (baixo < alto) {
    const meio = Math.floor((baixo + alto) / 2);
    const r = prox.get(meio) as { n: number; lote: number } | undefined;
    if (!r || r.lote >= lote) alto = meio;
    else baixo = r.n + 1;
  }
  return (prox.get(baixo) as { n: number } | undefined)?.n ?? ultimo + 1;
}

/** A faixa de eventos `[inicio, fim]` do lote (vazia, `fim < inicio`, se o lote não tem eventos). */
function faixaDoLote(b: Banco, lote: number, ultimo: number): { inicio: number; fim: number } {
  return { inicio: primeiroEventoDesde(b, lote, ultimo), fim: primeiroEventoDesde(b, lote + 1, ultimo) - 1 };
}

/** Quantos eventos o lote tem no todo (pela faixa na chave primária; o lote cresce com o número do evento). */
export function totalEventosDoLote(b: Banco, lote: number, ultimo: number = ultimoEventoN(b)): number {
  const { inicio, fim } = faixaDoLote(b, lote, ultimo);
  return contarNaFaixa(b, lote, inicio, fim);
}

/** Quantos eventos o lote tem na faixa (a faixa pela chave primária). */
const contarNaFaixa = (b: Banco, lote: number, de: number, ate: number): number =>
  ate < de ? 0 : (instrucao(b, 'SELECT count(*) AS n FROM evento WHERE n BETWEEN ? AND ? AND lote = ?').get(de, ate, lote) as { n: number }).n;

const SELECAO_EVENTO = `SELECT e.n, e.lote, l.autor, l.criado_em AS criadoEm, e.tipo, e.alvo, e.antes, e.depois, l.descricao AS descricaoLote
  FROM evento e JOIN lote l ON l.n = e.lote`;

/** Até `limite` eventos do lote com `n` entre `de` e `ate`, por `n`. */
function eventosNaFaixa(b: Banco, lote: number, de: number, ate: number, limite: number): EventoResumo[] {
  if (ate < de) return [];
  const linhas = instrucao(b, `${SELECAO_EVENTO} WHERE e.n BETWEEN ? AND ? AND e.lote = ? ORDER BY e.n LIMIT ?`).all(de, ate, lote, limite) as EventoResumo[];
  return linhas.map((e) => ({ ...e }));
}

/** Os números dos lotes que passam no filtro, com `n < cursor`, do maior para o menor, até `quantos`. */
function lotesDoFiltro(b: Banco, f: FiltroHistorico, cursor: number | null, quantos: number): number[] {
  const lote = condicoesDoLote(f);
  const ev = condicoesDoEvento(f);
  if (ev.sql.length === 0) {
    // só condições do lote: a tabela de lotes de trás para a frente
    const onde = ['l.n < ?', ...lote.sql].join(' AND ');
    const linhas = b.prepare(`SELECT l.n FROM lote l WHERE ${onde} ORDER BY l.n DESC LIMIT ?`).all(cursor ?? Number.MAX_SAFE_INTEGER, ...lote.params, quantos) as {
      n: number;
    }[];
    return linhas.map((l) => l.n);
  }
  // tipo ou alvo: os eventos de trás para a frente, em blocos pela chave primária, até juntar `quantos` lotes
  const ultimo = ultimoEventoN(b);
  let teto = cursor === null ? ultimo + 1 : primeiroEventoDesde(b, cursor, ultimo); // eventos com n < teto
  const onde = ['e.n < ?', 'e.n >= ?', ...ev.sql, ...lote.sql].join(' AND ');
  const q = b.prepare(`SELECT e.n, e.lote FROM evento e JOIN lote l ON l.n = e.lote WHERE ${onde} ORDER BY e.n DESC`);
  // com alvo, o índice `evento_alvo` já leva só às linhas daquele alvo: um bloco só, do começo
  const bloco = f.alvo !== undefined ? Number.MAX_SAFE_INTEGER : BLOCO;
  const achados: number[] = [];
  while (teto > 1 && achados.length < quantos) {
    const piso = Math.max(1, teto - bloco);
    for (const r of q.all(teto, piso, ...ev.params, ...lote.params) as { n: number; lote: number }[]) {
      if (achados.at(-1) !== r.lote) achados.push(r.lote);
      if (achados.length >= quantos) break;
    }
    teto = piso;
  }
  return achados.slice(0, quantos);
}

/**
 * `historico.buscar` (contrato 4, v1.9): os lotes em que algum evento passa no filtro (`autor` e datas do lote; `tipos`
 * e `alvo` do evento, os dois no mesmo evento), 50 por página, mais recentes primeiro; a página seguinte é a dos lotes
 * com `n < cursor` (`proximo`, o `n` do último lote da página, ou `null` na última). Cada lote vem com os 200 primeiros
 * eventos (todos, não só os que passaram no filtro) e `totalEventos`.
 */
export function buscarHistorico(b: Banco, f: FiltroHistorico, cursor: number | null): { lotes: LoteResumo[]; proximo: number | null } {
  return emLeitura(b, () => buscarNaLeitura(b, f, cursor));
}

function buscarNaLeitura(b: Banco, f: FiltroHistorico, cursor: number | null): { lotes: LoteResumo[]; proximo: number | null } {
  const ns = lotesDoFiltro(b, f, cursor, LOTES_POR_PAGINA + 1);
  const pagina = ns.slice(0, LOTES_POR_PAGINA);
  if (pagina.length === 0) return { lotes: [], proximo: null };
  const ultimo = ultimoEventoN(b);
  const cab = instrucao(b, 'SELECT n, autor, criado_em AS criadoEm, descricao, desfazivel, desfaz_lote AS desfazLote FROM lote WHERE n = ?');
  const lotes = pagina.map((n): LoteResumo => {
    const l = cab.get(n) as { n: number; autor: string; criadoEm: string; descricao: string; desfazivel: number; desfazLote: number | null };
    const { inicio, fim } = faixaDoLote(b, n, ultimo);
    return {
      n: l.n,
      autor: l.autor,
      criadoEm: l.criadoEm,
      descricao: l.descricao,
      desfazivel: l.desfazivel === 1,
      desfazLote: l.desfazLote,
      eventos: eventosNaFaixa(b, n, inicio, fim, EVENTOS_POR_LOTE),
      totalEventos: contarNaFaixa(b, n, inicio, fim),
    };
  });
  return { lotes, proximo: ns.length > LOTES_POR_PAGINA ? pagina.at(-1)! : null };
}

/**
 * `historico.eventos` (contrato 4, v1.9): os próximos 200 eventos do lote, por `n`, com `n > depois`; `proximo` é o `n`
 * do último devolvido quando ainda há mais, ou `null` no fim. Lote que não existe: nada.
 */
export function eventosDoLote(b: Banco, lote: number, depois: number): { eventos: EventoResumo[]; proximo: number | null } {
  return emLeitura(b, () => {
    const { inicio, fim } = faixaDoLote(b, lote, ultimoEventoN(b));
    const eventos = eventosNaFaixa(b, lote, Math.max(inicio, depois + 1), fim, EVENTOS_POR_LOTE);
    const ultimoDevolvido = eventos.at(-1)?.n;
    return { eventos, proximo: ultimoDevolvido !== undefined && ultimoDevolvido < fim ? ultimoDevolvido : null };
  });
}

/** `historico.autores` (contrato 4, v1.9): os autores distintos dos lotes, em ordem alfabética. */
export function autoresDoHistorico(b: Banco): string[] {
  const nomes = (instrucao(b, 'SELECT DISTINCT autor FROM lote').all() as { autor: string }[]).map((l) => l.autor);
  return nomes.sort((x, y) => x.localeCompare(y, 'pt-BR') || (x < y ? -1 : x > y ? 1 : 0));
}

/** Um evento do registro exportado (`historico.exportar`): o evento com os campos do lote. */
export type EventoDoRegistro = {
  n: number;
  lote: number;
  criadoEm: string;
  autor: string;
  tipo: string;
  alvo: string;
  antes: string;
  depois: string;
  motivo: string;
  descricaoLote: string;
  desfazLote: number | null;
  hash: string;
};

/** Quantos eventos passam no filtro (o evento mesmo: autor e datas do lote, tipo e alvo do evento). */
export function contarEventosDoFiltro(b: Banco, f: FiltroHistorico): number {
  const lote = condicoesDoLote(f);
  const ev = condicoesDoEvento(f);
  const condicoes = [...ev.sql, ...lote.sql];
  const onde = condicoes.length > 0 ? ` WHERE ${condicoes.join(' AND ')}` : '';
  return (b.prepare(`SELECT count(*) AS n FROM evento e JOIN lote l ON l.n = e.lote${onde}`).get(...ev.params, ...lote.params) as { n: number }).n;
}

/**
 * Os eventos que passam no filtro (o evento mesmo, não o lote inteiro), por `n`, lidos em blocos de `bloco` pela chave
 * primária (nunca um SELECT do registro inteiro). Quem consome junta o que quiser: o registro exportado
 * (`exportar/registro.ts`) monta o arquivo inteiro na memória da thread do trabalho (até 1.024 MiB de heap), como a
 * planilha mestre.
 */
export function* eventosDoFiltro(b: Banco, f: FiltroHistorico, bloco = BLOCO): Generator<EventoDoRegistro> {
  const lote = condicoesDoLote(f);
  const ev = condicoesDoEvento(f);
  const onde = ['e.n > ?', ...ev.sql, ...lote.sql].join(' AND ');
  const q = b.prepare(
    `SELECT e.n, e.lote, l.criado_em AS criadoEm, l.autor, e.tipo, e.alvo, e.antes, e.depois, e.motivo, l.descricao AS descricaoLote,
       l.desfaz_lote AS desfazLote, e.hash
     FROM evento e JOIN lote l ON l.n = e.lote WHERE ${onde} ORDER BY e.n LIMIT ?`,
  );
  let depois = 0;
  for (;;) {
    const linhas = q.all(depois, ...ev.params, ...lote.params, bloco) as EventoDoRegistro[];
    for (const l of linhas) yield { ...l };
    if (linhas.length < bloco) return;
    depois = linhas.at(-1)!.n;
  }
}
