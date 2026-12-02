// Estado num evento (contrato 2.3 e 1.5, v1.9; Tarefa 5). `montarEstado` monta, num arquivo à parte, o banco a partir da
// origem do projeto (seção 2.1) e aplica de frente os eventos de dados de uma cópia de banco até o evento `ate` (nulo:
// todos; senão, o evento tem de estar na cópia com aquele hash). A cópia é aberta como banco de fora (`desconfiado`), e o
// evento 1 dela tem de ser o `projeto.criar` desta origem. O que fica fora do registro:
// - cópia de confiança (o banco do próprio projeto: reconstruir, base da importação): `grupo_verificar` (com
//   `resposta_atual = NULL`; os eventos `verificar.responder` dão a resposta), `grupo_membro` e os esquemas salvos vêm
//   da cópia, como manda o contrato 2.3;
// - cópia que não é de confiança (o banco trazido num pacote, Tarefa 4): os grupos ficam os da origem, e os da cópia têm
//   de ser iguais a eles (nenhum a mais, a menos ou mexido); os esquemas salvos vêm da cópia.
// Os esquemas são conferidos pelo `EsquemaZ` (e o nome guardado é o do conteúdo). `qdpx_guid` nunca é copiada: só os
// eventos `qdpx.guid` a fazem [I5]. Com `comRegistro`, copia também `lote`, `evento` e `ponto_salvamento`, no lugar das
// linhas `n = 1` (lote e evento de `projeto.criar`) que a origem acabou de criar [C1]. Toda coluna copiada tem o tipo
// conferido (as de fora da cadeia de hash não teriam outra conferência). Na cópia que não é de confiança, o `antes` de
// cada evento de dados tem de ser o estado do alvo naquele ponto (como no desfazer). Um evento que não se aplica, a
// cópia fora do formato, uma restrição ou chave estrangeira que não confere e um inteiro acima de 2^53 fazem a montagem lançar
// `ErroMontagem`, com o motivo em português e sem texto de comentário [C1]; erro de disco sobe como está. Numa falha,
// nenhum arquivo fica no destino. Só lê a pasta do projeto e a cópia; nunca grava nelas. Síncrona: roda na thread dos
// trabalhos (reconstruir, `montar-estado`, a análise da importação) ou nos testes.
import { existsSync } from 'node:fs';
import { EsquemaZ } from '../../compartilhado/esquema';
import { removerComTentativas } from '../tentativas';
import { ErroCancelado, type CtxTrabalho } from '../trabalho/erros';
import { abrirBanco, type Banco } from './abrir';
import { aplicarEvento, conferirAlvo, type EventoGravado } from './aplicar';
import { criarBancoDaOrigem } from './criar';
import { EntradaMontarEstadoZ, type MarcaEvento, type ResultadoMontarEstado } from './estado-no-evento-entrada';
import { cargaConfere } from './carga-evento';
import { colunaExiste, VERSAO_BANCO } from './migracoes';

export type { MarcaEvento } from './estado-no-evento-entrada';

/**
 * A montagem não deu: um evento que não se aplica (com o número, o tipo e o alvo dele), a cópia fora do formato ou que
 * não é desta origem. A mensagem nunca leva texto de comentário: só números, tipos, alvos, nomes de tabela e a causa do
 * motor.
 */
export class ErroMontagem extends Error {
  override name = 'ErroMontagem';
  readonly code = 'EMONTAGEM';
  constructor(
    mensagem: string,
    readonly evento: number | null = null,
    readonly tipo: string | null = null,
    readonly alvo: string | null = null,
    readonly causa: string = '',
  ) {
    super(mensagem);
  }
}

/**
 * A origem não cria o banco (arquivo de origem ilegível ou fora do formato; revisão dos Steps 4 a 6, Fable M2): o pacote
 * mostra a mensagem da origem, não a do banco trazido. Erro de disco e cancelamento continuam subindo como estão.
 */
export class ErroOrigemMontagem extends ErroMontagem {
  override name = 'ErroOrigemMontagem';
  constructor() {
    super('a origem do projeto não cria o banco');
  }
}

/**
 * A carga (`antes`/`depois`) de um evento de dados está fora do formato que o motor grava (cópia que não é de confiança;
 * revisão dos Steps 4 a 6, Fable M4). Leva o número e o tipo; nunca o alvo nem a carga.
 */
export class ErroCargaEvento extends ErroMontagem {
  override name = 'ErroCargaEvento';
  constructor(n: number, tipo: string) {
    super(`o evento ${n} (${tipo}) está fora do formato`, n, tipo, null, '');
  }
}

export type OpcoesMontagem = {
  /** Pasta com `manifesto.json` e `origem/` (só lida). */
  pastaProjeto: string;
  /** Cópia do banco de onde se monta (só lida, aberta como banco de fora). */
  copiaViva: string;
  /** Último evento aplicado, pelo número e pelo hash; `null`: todos. */
  ate: MarcaEvento | null;
  /** Arquivo do banco montado (não pode existir). */
  destino: string;
  /** Copia o registro (lotes, eventos e pontos); só com `ate` nulo. */
  comRegistro: boolean;
  /** A cópia é do banco do próprio projeto (grupos copiados dela) ou não (grupos da origem, conferidos com ela). */
  confiavel: boolean;
};

/** O que a thread passa: o progresso (eventos aplicados) e o pedido de fim. */
export type CtxMontagem = { progresso?(feito: number, total: number | null): void; cancelado?(): boolean };

/** Progresso a cada tantos eventos aplicados. */
const PASSO = 500;

type Linha = Record<string, unknown>;

const ehTexto = (v: unknown): v is string => typeof v === 'string';
const ehInteiro = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const ehBit = (v: unknown) => v === 0 || v === 1;

function exigir(condicao: boolean, motivo: string): void {
  if (!condicao) throw new ErroMontagem(motivo);
}

/** Erros do SQLite e do sistema que são do disco (cheio, sem acesso, ocupado), não da cópia: sobem como estão. */
const PRIMARIOS_DE_DISCO = new Set([3, 5, 6, 7, 10, 13, 14]); // PERM, BUSY, LOCKED, NOMEM, IOERR, FULL, CANTOPEN
// ENOTDIR e EEXIST: o caminho do banco montado não se cria (um arquivo no lugar de uma pasta), problema do disco
const CODIGOS_DE_DISCO = new Set(['ENOSPC', 'EIO', 'EACCES', 'EPERM', 'EBUSY', 'EMFILE', 'ENFILE', 'EROFS', 'ENOTDIR', 'EEXIST']);
export function erroDeDisco(e: unknown): boolean {
  const x = e as { code?: unknown; errcode?: unknown } | null;
  if (x?.code === 'ERR_SQLITE_ERROR' && typeof x.errcode === 'number') return PRIMARIOS_DE_DISCO.has(x.errcode & 0xff);
  return typeof x?.code === 'string' && CODIGOS_DE_DISCO.has(x.code);
}

/** A classe e o código de um erro (nunca a mensagem, que pode citar o que foi lido). */
function classe(e: unknown): string {
  const x = (e ?? {}) as { name?: unknown; code?: unknown };
  return [typeof x.name === 'string' ? x.name : 'Error', typeof x.code === 'string' ? x.code : ''].filter(Boolean).join(' ');
}

/** Roda uma fase da montagem: o que falhar nela (fora disco e cancelamento) vira `ErroMontagem` com o motivo da fase. */
function naFase<T>(fase: string, fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof ErroMontagem || e instanceof ErroCancelado || erroDeDisco(e)) throw e;
    throw new ErroMontagem(`${fase} não confere (${classe(e)})`);
  }
}

/** O evento `ate` está na cópia, com aquele hash (revisão, Fable I2): nunca se monta "tudo" no lugar dele. */
function conferirMarca(vivo: Banco, ate: MarcaEvento): void {
  const l = vivo.prepare('SELECT hash FROM evento WHERE n = ?').get(ate.n) as { hash: unknown } | undefined;
  if (!l) throw new ErroMontagem(`o evento ${ate.n} não está no banco de onde se monta`);
  if (l.hash !== ate.hash) throw new ErroMontagem(`o evento ${ate.n} do banco de onde se monta não tem o hash esperado`);
}

/** O evento 1 da cópia é o `projeto.criar` desta origem (o que a origem acabou de criar no banco montado). */
function conferirCriacao(vivo: Banco, novo: Banco): void {
  const sql = 'SELECT lote, classe, tipo, alvo, antes, depois FROM evento WHERE n = 1';
  const a = vivo.prepare(sql).get() as Linha | undefined;
  const b = novo.prepare(sql).get() as Linha;
  const igual = !!a && a.lote === 1 && a.classe === 'registro' && (['tipo', 'alvo', 'antes', 'depois'] as const).every((c) => ehTexto(a[c]) && a[c] === b[c]);
  if (!igual) throw new ErroMontagem('o evento 1 do banco de onde se monta não é o projeto.criar desta origem');
}

/**
 * Copia `grupo_verificar` (com `resposta_atual = NULL`) e `grupo_membro` de `vivo` para `novo`, no lugar dos da origem
 * (contrato 2.3: reconstruir copia essas tabelas do banco atual).
 */
export function copiarGrupos(vivo: Banco, novo: Banco): void {
  novo.exec('DELETE FROM grupo_membro');
  novo.exec('DELETE FROM grupo_verificar');
  const insGrupo = novo.prepare('INSERT INTO grupo_verificar (id, titulo, explicacao, respostas, resposta_atual) VALUES (?, ?, ?, ?, NULL)');
  for (const g of vivo.prepare('SELECT id, titulo, explicacao, respostas FROM grupo_verificar ORDER BY rowid').iterate() as Iterable<Linha>) {
    exigir(ehTexto(g.id) && ehTexto(g.titulo) && ehTexto(g.explicacao) && (g.respostas === null || ehTexto(g.respostas)), 'um grupo de Verificar está fora do formato');
    insGrupo.run(g.id as string, g.titulo as string, g.explicacao as string, g.respostas as string | null);
  }
  const insMembro = novo.prepare('INSERT INTO grupo_membro (grupo, video, id) VALUES (?, ?, ?)');
  for (const m of vivo.prepare('SELECT grupo, video, id FROM grupo_membro ORDER BY grupo, video, id').iterate() as Iterable<Linha>) {
    exigir(ehTexto(m.grupo) && ehTexto(m.video) && ehTexto(m.id), 'um membro de grupo de Verificar está fora do formato');
    insMembro.run(m.grupo as string, m.video as string, m.id as string);
  }
}

/**
 * Cópia que não é de confiança: os grupos ficam os da origem, e os da cópia têm de ser exatamente iguais a eles. O número
 * de linhas é conferido antes de ler as listas inteiras (revisão dos Steps 4 a 6, Fable M5).
 */
function conferirGruposDaOrigem(vivo: Banco, novo: Banco): void {
  const contar = (b: Banco, tabela: string) => Number((b.prepare(`SELECT count(*) AS n FROM ${tabela}`).get() as { n: number }).n);
  if (contar(vivo, 'grupo_verificar') !== contar(novo, 'grupo_verificar'))
    throw new ErroMontagem('os grupos de Verificar do banco de onde se monta não são os da origem');
  if (contar(vivo, 'grupo_membro') !== contar(novo, 'grupo_membro'))
    throw new ErroMontagem('os membros dos grupos de Verificar do banco de onde se monta não são os da origem');
  const lista = (b: Banco, sql: string) => JSON.stringify(b.prepare(sql).all());
  const grupos = 'SELECT id, titulo, explicacao, respostas FROM grupo_verificar ORDER BY id';
  const membros = 'SELECT grupo, video, id FROM grupo_membro ORDER BY grupo, video, id';
  if (lista(vivo, grupos) !== lista(novo, grupos)) throw new ErroMontagem('os grupos de Verificar do banco de onde se monta não são os da origem');
  if (lista(vivo, membros) !== lista(novo, membros)) throw new ErroMontagem('os membros dos grupos de Verificar do banco de onde se monta não são os da origem');
}

/**
 * Copia os esquemas salvos (`esquema_agrupamento`, fora do registro; contrato 2.3) de `vivo` para `novo`, com o mesmo
 * `id` e o `conteudo` byte a byte. Do banco v1, sem a coluna `atualizado_em`, ela vale `''` (contrato 1.8, v1.8). Com
 * `validar`, cada linha tem os tipos certos, o conteúdo passa no `EsquemaZ` e o nome guardado é o do conteúdo (senão,
 * `ErroMontagem`).
 */
export function copiarEsquemas(vivo: Banco, novo: Banco, validar = false): void {
  const atualizado = colunaExiste(vivo, 'esquema_agrupamento', 'atualizado_em') ? 'atualizado_em' : "'' AS atualizado_em";
  const ins = novo.prepare('INSERT INTO esquema_agrupamento (id, nome, modo, conteudo, situacao, atualizado_em) VALUES (?, ?, ?, ?, ?, ?)');
  for (const e of vivo.prepare(`SELECT id, nome, modo, conteudo, situacao, ${atualizado} FROM esquema_agrupamento ORDER BY id`).all() as Linha[]) {
    if (validar) {
      exigir(ehInteiro(e.id), 'um esquema salvo está fora do formato');
      const tipos = ehTexto(e.nome) && ehTexto(e.modo) && ehTexto(e.situacao) && ehTexto(e.atualizado_em);
      const nome = tipos ? nomeDoEsquema(e.conteudo) : null;
      exigir(nome !== null && nome === e.nome, `o esquema salvo ${String(e.id)} não está num formato válido`);
    }
    ins.run(e.id as number, e.nome as string, e.modo as string, e.conteudo as string, e.situacao as string, e.atualizado_em as string);
  }
}

/** O nome de um esquema salvo válido pelo `EsquemaZ`, ou `null`. */
function nomeDoEsquema(conteudo: unknown): string | null {
  if (!ehTexto(conteudo)) return null;
  try {
    const r = EsquemaZ.safeParse(JSON.parse(conteudo));
    return r.success ? r.data.nome : null;
  } catch {
    return null;
  }
}

/** O `antes` do evento é o estado do alvo em `novo`; um alvo fora da forma também não confere. */
function antesConfere(novo: Banco, ev: EventoGravado): boolean {
  try {
    return conferirAlvo(novo, ev, 'antes');
  } catch (e) {
    if (e instanceof ErroCancelado || erroDeDisco(e)) throw e;
    return false;
  }
}

/** Aplica de frente, em ordem, os eventos de dados de `vivo` com `n <= ate`; o primeiro fora do formato ou que não se aplica lança. */
function aplicarEventos(vivo: Banco, novo: Banco, ate: number | null, ctx: CtxMontagem, estrito: boolean): void {
  const limite = ate ?? Number.MAX_SAFE_INTEGER;
  const total = Number((vivo.prepare("SELECT count(*) AS n FROM evento WHERE classe = 'dados' AND n <= ?").get(limite) as { n: number }).n);
  ctx.progresso?.(0, total);
  const eventos = vivo.prepare("SELECT n, tipo, classe, alvo, antes, depois FROM evento WHERE classe = 'dados' AND n <= ? ORDER BY n").iterate(limite);
  let feito = 0;
  for (const linha of eventos) {
    const ev = linha as EventoGravado;
    exigir(ehInteiro(ev.n) && ehTexto(ev.tipo) && ehTexto(ev.alvo) && ehTexto(ev.antes) && ehTexto(ev.depois), 'um evento de dados está fora do formato');
    // cópia que não é de confiança: a carga tem a forma que o motor grava (um objeto no lugar de um texto viraria
    // parâmetros nomeados no node:sqlite, e o UPDATE não mudaria nada, em silêncio)
    if (estrito && !cargaConfere(ev)) throw new ErroCargaEvento(Number(ev.n), ev.tipo);
    // e o `antes` é o estado do alvo agora, como o desfazer confere (pilha.ts): um `antes` falso daria o mesmo estado final,
    // mas mudaria o que se lê do registro (a lista de atores de origem, a resposta vigente de Verificar). Só o número e o
    // tipo, nunca o alvo (revisão da Tarefa 4, Fable)
    if (estrito && !antesConfere(novo, ev)) throw new ErroMontagem(`o evento ${ev.n} (${ev.tipo}) não se aplica`, Number(ev.n), ev.tipo, null, 'antes');
    try {
      aplicarEvento(novo, ev, 'frente');
    } catch (e) {
      const causa = e instanceof Error ? e.message : String(e);
      throw new ErroMontagem(`o evento ${ev.n} (${ev.tipo} ${ev.alvo}) não se aplica: ${causa}`, Number(ev.n), ev.tipo, ev.alvo, causa);
    }
    if (++feito % PASSO === 0) {
      ctx.progresso?.(feito, total);
      if (ctx.cancelado?.()) throw new ErroCancelado();
    }
  }
  ctx.progresso?.(feito, total);
}

/**
 * Copia `lote`, `evento` e `ponto_salvamento` de `vivo` como estão, no lugar do lote e do evento `n = 1` que a origem
 * acabou de criar em `novo` (contrato 1.5, v1.9) [C1], com o tipo de cada coluna conferido. Em ordem de `n`: cada lote
 * antes dos seus eventos e do lote que o desfaz; os pontos por último.
 */
function copiarRegistro(vivo: Banco, novo: Banco): void {
  const conta = (sql: string) => Number((novo.prepare(sql).get() as { n: number }).n);
  if (conta('SELECT count(*) AS n FROM lote') !== 1 || conta('SELECT count(*) AS n FROM evento') !== 1 || conta('SELECT count(*) AS n FROM ponto_salvamento') !== 0)
    throw new Error('o banco montado já tem registro além da criação');
  novo.exec('DELETE FROM evento WHERE n = 1');
  novo.exec('DELETE FROM lote WHERE n = 1');
  const insLote = novo.prepare('INSERT INTO lote (n, autor, criado_em, descricao, desfazivel, desfaz_lote) VALUES (?, ?, ?, ?, ?, ?)');
  for (const l of vivo.prepare('SELECT n, autor, criado_em, descricao, desfazivel, desfaz_lote FROM lote ORDER BY n').iterate() as Iterable<Linha>) {
    exigir(
      ehInteiro(l.n) && ehTexto(l.autor) && ehTexto(l.criado_em) && ehTexto(l.descricao) && ehBit(l.desfazivel) && (l.desfaz_lote === null || ehInteiro(l.desfaz_lote)),
      'um lote do registro de mudanças está fora do formato',
    );
    insLote.run(l.n as number, l.autor as string, l.criado_em as string, l.descricao as string, l.desfazivel as number, l.desfaz_lote as number | null);
  }
  const insEvento = novo.prepare(
    'INSERT INTO evento (n, lote, classe, tipo, versao, alvo, antes, depois, motivo, hash_anterior, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  for (const e of vivo.prepare('SELECT n, lote, classe, tipo, versao, alvo, antes, depois, motivo, hash_anterior, hash FROM evento ORDER BY n').iterate() as Iterable<Linha>) {
    exigir(
      ehInteiro(e.n) && ehInteiro(e.lote) && (e.classe === 'dados' || e.classe === 'registro') && ehInteiro(e.versao) &&
        (['tipo', 'alvo', 'antes', 'depois', 'motivo', 'hash_anterior', 'hash'] as const).every((c) => ehTexto(e[c])),
      'um evento do registro de mudanças está fora do formato',
    );
    insEvento.run(
      e.n as number, e.lote as number, e.classe as string, e.tipo as string, e.versao as number, e.alvo as string, e.antes as string, e.depois as string,
      e.motivo as string, e.hash_anterior as string, e.hash as string,
    );
  }
  const insPonto = novo.prepare('INSERT INTO ponto_salvamento (id, nome, evento, autor, criado_em, automatico) VALUES (?, ?, ?, ?, ?, ?)');
  for (const p of vivo.prepare('SELECT id, nome, evento, autor, criado_em, automatico FROM ponto_salvamento ORDER BY id').iterate() as Iterable<Linha>) {
    exigir(
      ehInteiro(p.id) && ehTexto(p.nome) && ehInteiro(p.evento) && ehTexto(p.autor) && ehTexto(p.criado_em) && ehBit(p.automatico),
      'um ponto de salvamento está fora do formato',
    );
    insPonto.run(p.id as number, p.nome as string, p.evento as number, p.autor as string, p.criado_em as string, p.automatico as number);
  }
}

/** Apaga o banco montado pela metade (e o que a criação deixa ao lado); nunca esconde o erro de quem chama. */
function apagarMontado(destino: string): void {
  for (const a of [destino, `${destino}-journal`, `${destino}.criando`, `${destino}.criando-journal`]) {
    try {
      removerComTentativas(a);
    } catch {
      /* preso: a pasta temporária inteira sai depois (a do trabalho, ou a varredura da saída e da partida) */
    }
  }
}

/**
 * Monta em `destino` o estado do projeto no evento `ate` (contrato 2.3, v1.9). Lança `ErroMontagem` quando a cópia não
 * serve (evento que não se aplica, fora do formato, de outra origem, grupos diferentes, marca que não confere),
 * `ErroCancelado` com o pedido de fim; em qualquer falha, `destino` não fica.
 */
export function montarEstado(o: OpcoesMontagem, ctx: CtxMontagem = {}): void {
  if (o.ate !== null && (!ehInteiro(o.ate.n) || o.ate.n < 1 || !/^[0-9a-f]{64}$/.test(o.ate.hash))) throw new Error('marca do evento final inválida');
  if (o.comRegistro && o.ate !== null) throw new Error('o registro só é copiado com o estado inteiro (ate nulo)');
  if (existsSync(o.destino)) throw new Error('o banco montado já existe');
  if (ctx.cancelado?.()) throw new ErroCancelado();
  const vivo = abrirBanco(o.copiaViva, { somenteLeitura: true, desconfiado: true });
  let pronto = false;
  try {
    if (o.ate) naFase('o evento final do banco de onde se monta', () => conferirMarca(vivo, o.ate!));
    try {
      criarBancoDaOrigem(o.pastaProjeto, undefined, VERSAO_BANCO, o.destino);
    } catch (e) {
      // origem ilegível ou fora do formato: a mensagem da origem (revisão dos Steps 4 a 6, Fable M2)
      if (e instanceof ErroCancelado || erroDeDisco(e)) throw e;
      throw new ErroOrigemMontagem();
    }
    if (ctx.cancelado?.()) throw new ErroCancelado();
    const novo = abrirBanco(o.destino);
    try {
      novo.transacao(() => {
        naFase('o evento 1 do banco de onde se monta', () => conferirCriacao(vivo, novo));
        naFase('os grupos de Verificar do banco de onde se monta', () => (o.confiavel ? copiarGrupos(vivo, novo) : conferirGruposDaOrigem(vivo, novo)));
        naFase('os esquemas salvos do banco de onde se monta', () => copiarEsquemas(vivo, novo, true));
        naFase('os eventos de dados do banco de onde se monta', () => aplicarEventos(vivo, novo, o.ate?.n ?? null, ctx, !o.confiavel));
        if (o.comRegistro) naFase('o registro de mudanças (lotes, eventos e pontos de salvamento) do banco de onde se monta', () => copiarRegistro(vivo, novo));
      });
      naFase('as referências entre as tabelas do banco montado', () => {
        if (novo.prepare('PRAGMA foreign_key_check').all().length > 0) throw new ErroMontagem('o banco montado tem referências que não conferem (chave estrangeira)');
      });
    } finally {
      novo.fechar();
    }
    pronto = true;
  } finally {
    vivo.fechar();
    if (!pronto) apagarMontado(o.destino);
  }
}

/**
 * O trabalho `montar-estado` (contrato 2.3 e 1.5, v1.9): a entrada conferida pelo zod e a montagem; uma montagem que não
 * deu volta como recusa (dado, em português, sem texto de comentário).
 */
export async function trabalhoMontarEstado(entrada: unknown, ctx: CtxTrabalho): Promise<ResultadoMontarEstado> {
  const e = EntradaMontarEstadoZ.parse(entrada);
  try {
    montarEstado(e, ctx);
    return { ok: true };
  } catch (x) {
    if (x instanceof ErroMontagem) return { recusa: x.message };
    throw x;
  }
}
