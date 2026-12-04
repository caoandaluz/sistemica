// Reconstrução (contrato 2.3, 3.3 e seção 4, `reconstruir.conferir`; v1.9). `conferirMontagem` é o que o trabalho
// `reconstruir-conferir` roda na thread: confere a origem com o manifesto, monta o banco pela origem e por todos os
// eventos da cópia do banco vivo, com o registro (`montarEstado`, de confiança: os grupos e os esquemas salvos vêm da
// cópia, contrato 2.3), e compara os dois bancos inteiros: o `user_version`, os índices, gatilhos e visões (pelo nome,
// pelo tipo e pela definição, sem mostrá-la), as colunas e **todas** as tabelas linha a linha. A diferença mostra o
// valor só das colunas codificadas ou curtas (estado, posição, ironia, código, camada, fonte, ordem, ativa, resposta,
// ator, GUID…); as de texto, que podem ser texto de comentário, dizem só "difere". Assim o banco montado é igual ao vivo
// fora das linhas que a conferência mostra [I12]. `qdpx_guid` vem só de eventos e entra na comparação [I5]. O banco
// montado só pode substituir o atual quando a origem confere, todos os eventos se aplicaram, a cadeia dele confere e o
// `integrity_check` dele dá `ok` [C1]. No máximo 50 diferenças; com mais, `truncado`. (v1.8) O banco montado nasce v2; o
// vivo pode ser v1, aberto só para leitura sem migrar: tabela ausente nele vale vazia, a coluna que só o montado tem fica
// de fora, e o `user_version` 1 contra 2 não conta. `conferirReconstrucao` faz o mesmo no próprio processo, sobre uma
// cópia instantânea do banco aberto (testes e scripts).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Manifesto } from '../../origem/manifesto';
import { sha256DoArquivoSync } from '../backup/conferir';
import { conferirCadeia, conferirOrigem } from '../projeto/checagens';
import { ARQUIVOS_ORIGEM } from '../projeto/pacote-formato';
import { ErroCancelado, type CtxTrabalho } from '../trabalho/erros';
import { PREFIXO_RECONSTRUIR } from '../trabalho/temporarios';
import { abrirBanco, copiaInstantanea, type Banco } from './abrir';
import { ErroMontagem, montarEstado, type CtxMontagem } from './estado-no-evento';
import { EntradaReconstruirZ, LIMITE_DIFERENCAS, NOME_COPIA_RECONSTRUIR, type EntradaReconstruir, type ResultadoConferencia } from './reconstruir-entrada';

export { copiarEsquemas } from './estado-no-evento';

type Linha = Record<string, unknown>;
/** Como descrever uma linha e de quais colunas a diferença mostra os valores. */
type Descricao = { descrever: (l: Linha) => string; mostra: (coluna: string) => boolean };

const todas = () => true;
const nenhuma = () => false;
const so = (...colunas: string[]) => {
  const s = new Set(colunas);
  return (c: string) => s.has(c);
};

/**
 * A ordem e a descrição das tabelas na comparação. A diferença mostra o valor só das colunas codificadas ou curtas
 * (revisão da Tarefa 5, Opus I-1); as de texto dizem "coluna X difere". Tabela fora desta lista entra depois, em ordem
 * alfabética, descrita só pela chave primária e sem valores.
 */
const TABELAS: [string, Descricao][] = [
  ['aplicacao', { descrever: (l) => `aplicacao ${l.id} (${l.video}:${l.comentario})`, mostra: so('id', 'video', 'comentario', 'codigo', 'fonte', 'camada', 'ativa') }],
  ['comentario_estado', { descrever: (l) => `comentario_estado ${l.video}:${l.id}`, mostra: so('video', 'id', 'posicao', 'ironia', 'estado', 'n_correcoes_origem') }],
  ['ator_comentario', { descrever: (l) => `ator_comentario ${l.video}:${l.id} ordem ${l.ordem}`, mostra: so('video', 'id', 'ordem', 'ator') }],
  ['anotacao', { descrever: (l) => `anotacao ${l.id} (${l.video}:${l.comentario})`, mostra: so('id', 'video', 'comentario', 'criada_em', 'ativa') }],
  ['codigo', { descrever: (l) => `codigo ${l.id}`, mostra: so('id', 'nome', 'supercategoria', 'ordem', 'criado_por', 'ativo') }],
  ['projeto_config', { descrever: (l) => `projeto_config ${l.chave}`, mostra: so('chave') }],
  // v1.8: vem dos eventos ator.classificar; ausente no banco v1 (só leitura, sem migrar), vale vazia
  ['ator_info', { descrever: (l) => `ator_info ${String(l.ator)}`, mostra: todas }],
  // v1.9: vem dos eventos qdpx.guid [I5]
  ['qdpx_guid', { descrever: (l) => `qdpx_guid ${String(l.tipo)}:${String(l.chave)}`, mostra: todas }],
  // copiada do banco atual, menos resposta_atual, que vem de eventos (contrato 2.3, v1.6)
  ['grupo_verificar', { descrever: (l) => `grupo_verificar ${String(l.id)}`, mostra: so('resposta_atual') }],
  ['comentario', { descrever: (l) => `comentario ${l.video}:${l.id}`, mostra: nenhuma }],
  ['momento', { descrever: (l) => `momento ${l.video}:${l.id} ordem ${l.ordem}`, mostra: nenhuma }],
  ['grupo_membro', { descrever: (l) => `grupo_membro ${String(l.grupo)} ${l.video}:${l.id}`, mostra: nenhuma }],
  ['esquema_agrupamento', { descrever: (l) => `esquema_agrupamento ${l.id}`, mostra: nenhuma }],
  ['lote', { descrever: (l) => `lote ${l.n}`, mostra: nenhuma }],
  ['evento', { descrever: (l) => `evento ${l.n}`, mostra: nenhuma }],
  ['ponto_salvamento', { descrever: (l) => `ponto_salvamento ${l.id}`, mostra: nenhuma }],
];

const ROTULO_ENTRADA: Readonly<Record<string, string>> = { index: 'índice', trigger: 'gatilho', view: 'visão' };

const aspas = (nome: string) => `"${nome.replace(/"/g, '""')}"`;

function mostrar(v: unknown): string {
  const s = JSON.stringify(v) ?? String(v);
  return s.length > 80 ? `${s.slice(0, 77)}...` : s;
}

function tabelasDe(b: Banco): string[] {
  return (b.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map(
    (t) => t.name,
  );
}

type Coluna = { name: string; pk: number };
const colunasDe = (b: Banco, tabela: string) => b.prepare(`PRAGMA table_info(${aspas(tabela)})`).all() as Coluna[];

/** Junta as diferenças até uma a mais que o limite (para saber se a lista foi cortada). */
class Diferencas {
  readonly lista: string[] = [];
  constructor(private readonly limite: number) {}
  get cheia(): boolean {
    return this.lista.length > this.limite;
  }
  add(d: string): void {
    if (!this.cheia) this.lista.push(d);
  }
}

/** Aviso a cada tantas linhas comparadas (revisão dos Steps 4 a 6, Opus M2: zera o prazo de inatividade da thread). */
type Avanco = { aoAvancar?: () => void; cada?: number };
function contador(o: Avanco): () => void {
  const cada = o.cada ?? 5000;
  let n = 0;
  return () => {
    if (o.aoAvancar && ++n % cada === 0) o.aoAvancar();
  };
}

/** As duas consultas devolvem as mesmas linhas, na mesma ordem? (Em fluxo, sem guardar as linhas.) */
function linhasIguais(a: Banco, b: Banco, sql: string, colunas: readonly string[], avancar: () => void = () => undefined): boolean {
  const ia = a.prepare(sql).iterate()[Symbol.iterator]();
  const ib = b.prepare(sql).iterate()[Symbol.iterator]();
  try {
    for (;;) {
      const x = ia.next();
      const y = ib.next();
      if (x.done || y.done) return !!x.done && !!y.done;
      avancar();
      const lx = x.value as Linha;
      const ly = y.value as Linha;
      for (const c of colunas) if (lx[c] !== ly[c]) return false;
    }
  } finally {
    ia.return?.();
    ib.return?.();
  }
}

/**
 * O esquema dos dois bancos (revisão da Tarefa 5, Fable M3 / Opus M-3): o `user_version` (1 no banco vivo contra 2 no
 * montado é o banco v1 aberto só para leitura, e não conta) e os índices, gatilhos e visões pelo nome, pelo tipo e pela
 * definição, sem mostrar o SQL. Entrada que só o montado tem, de uma tabela que o vivo não tem (`ator_info` no banco v1),
 * não conta.
 */
function compararEsquema(vivo: Banco, novo: Banco, tabelasVivo: ReadonlySet<string>, d: Diferencas): void {
  const uvVivo = Number(vivo.pragma('user_version'));
  const uvNovo = Number(novo.pragma('user_version'));
  if (uvVivo !== uvNovo && !(uvVivo === 1 && uvNovo === 2)) d.add(`user_version: no banco ${uvVivo}, na reconstrução ${uvNovo}`);
  type Entrada = { type: string; name: string; tbl_name: string; sql: string | null };
  const sql = "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE type IN ('index', 'trigger', 'view')";
  const doVivo = new Map((vivo.prepare(sql).all() as Entrada[]).map((e) => [e.name, e]));
  const doNovo = new Map((novo.prepare(sql).all() as Entrada[]).map((e) => [e.name, e]));
  for (const nome of [...new Set([...doVivo.keys(), ...doNovo.keys()])].sort()) {
    const v = doVivo.get(nome);
    const n = doNovo.get(nome);
    if (v && !n) d.add(`${ROTULO_ENTRADA[v.type] ?? v.type} ${nome}: só no banco, falta na reconstrução`);
    else if (!v && n) {
      if (tabelasVivo.has(n.tbl_name)) d.add(`${ROTULO_ENTRADA[n.type] ?? n.type} ${nome}: existe na reconstrução e falta no banco`);
    } else if (v && n && (v.type !== n.type || v.sql !== n.sql)) d.add(`${ROTULO_ENTRADA[v.type] ?? v.type} ${nome}: difere`);
  }
}

/** Compara a tabela `nome` dos dois bancos e acrescenta as diferenças. `d` nulo: tabela fora da lista conhecida. */
function compararTabela(
  vivo: Banco, novo: Banco, nome: string, desc: Descricao | null, temNoVivo: boolean, temNoNovo: boolean, d: Diferencas, avancar: () => void,
): void {
  if (!temNoNovo) {
    d.add(`tabela ${nome}: só no banco, falta na reconstrução`);
    return;
  }
  const doNovo = colunasDe(novo, nome);
  const doVivo = temNoVivo ? colunasDe(vivo, nome).map((c) => c.name) : [];
  const noNovo = new Set(doNovo.map((c) => c.name));
  for (const c of doVivo) if (!noNovo.has(c)) d.add(`${nome}: coluna ${c} só no banco atual`);
  // coluna que só o montado tem (banco v1 aberto só para leitura) fica de fora
  const noVivo = new Set(doVivo);
  const colunas = temNoVivo ? doNovo.map((c) => c.name).filter((c) => noVivo.has(c)) : doNovo.map((c) => c.name);
  const chave = doNovo.filter((c) => c.pk > 0).sort((x, y) => x.pk - y.pk).map((c) => c.name);
  const ordem = chave.length > 0 ? chave : colunas;
  // tabela fora da lista: a linha é descrita só pela chave primária, e nenhum valor aparece (Opus M-4)
  const descricao: Descricao = desc ?? {
    descrever: (l) => (chave.length > 0 ? `${nome} ${JSON.stringify(chave.map((k) => l[k]))}` : `${nome} (linha sem chave primária)`),
    mostra: nenhuma,
  };
  const sql = `SELECT ${colunas.map(aspas).join(', ')} FROM ${aspas(nome)} ORDER BY ${ordem.map(aspas).join(', ')}`;
  if (temNoVivo && linhasIguais(vivo, novo, sql, colunas, avancar)) return;

  const chaveDe = (l: Linha) => JSON.stringify(ordem.map((k) => l[k]));
  const doNovoLinhas = new Map((novo.prepare(sql).all() as Linha[]).map((l) => [chaveDe(l), l]));
  // tabela que o banco vivo não tem (banco v1 aberto só para leitura): vale vazia
  const linhasVivo = temNoVivo ? (vivo.prepare(sql).all() as Linha[]) : [];
  for (const l of linhasVivo) {
    avancar();
    const k = chaveDe(l);
    const r = doNovoLinhas.get(k);
    if (!r) d.add(`${descricao.descrever(l)}: só no banco, falta na reconstrução`);
    else {
      doNovoLinhas.delete(k);
      for (const c of colunas)
        if (l[c] !== r[c])
          d.add(
            descricao.mostra(c)
              ? `${descricao.descrever(l)}: coluna ${c}: no banco ${mostrar(l[c])}, na reconstrução ${mostrar(r[c])}`
              : `${descricao.descrever(l)}: coluna ${c} difere`,
          );
    }
    if (d.cheia) return;
  }
  for (const r of doNovoLinhas.values()) {
    d.add(`${descricao.descrever(r)}: existe na reconstrução e falta no banco`);
    if (d.cheia) return;
  }
}

/**
 * As diferenças entre o banco vivo e o montado: o esquema e todas as tabelas de `sqlite_master` dos dois, no máximo
 * `limite`, e se a lista foi cortada. Vazio = iguais. As descrições só levam ids, nomes, colunas e, nas colunas
 * codificadas ou curtas, os valores.
 */
export function compararBancos(vivo: Banco, novo: Banco, limite = LIMITE_DIFERENCAS, o: Avanco = {}): { diferencas: string[]; truncado: boolean } {
  const avancar = contador(o);
  const doVivo = new Set(tabelasDe(vivo));
  const doNovo = new Set(tabelasDe(novo));
  const d = new Diferencas(limite);
  compararEsquema(vivo, novo, doVivo, d);
  const conhecidas = new Map(TABELAS);
  const outras = [...new Set([...doVivo, ...doNovo])].filter((n) => !conhecidas.has(n)).sort();
  for (const nome of [...TABELAS.map(([n]) => n), ...outras]) {
    if (d.cheia) break;
    if (!doVivo.has(nome) && !doNovo.has(nome)) continue;
    compararTabela(vivo, novo, nome, conhecidas.get(nome) ?? null, doVivo.has(nome), doNovo.has(nome), d, avancar);
  }
  return { diferencas: d.lista.slice(0, limite), truncado: d.cheia };
}

function integridadeOk(b: Banco): boolean {
  try {
    const linhas = b.prepare('PRAGMA integrity_check').all() as { integrity_check?: unknown }[];
    return linhas.length === 1 && linhas[0]?.integrity_check === 'ok';
  } catch {
    return false; // banco que nem se lê inteiro (SQLITE_CORRUPT): não passa
  }
}

/** O último evento (número e hash) de um arquivo de banco. */
function ultimoDoArquivo(arquivo: string): { evento: number; hash: string } {
  const b = abrirBanco(arquivo, { somenteLeitura: true });
  try {
    const l = b.prepare('SELECT n, hash FROM evento ORDER BY n DESC LIMIT 1').get() as { n: number; hash: string } | undefined;
    return { evento: l ? Number(l.n) : 0, hash: l?.hash ?? '' };
  } finally {
    b.fechar();
  }
}

/**
 * A origem do projeto confere com o manifesto (SHA-256 e tamanho, revisão da Tarefa 5, Fable M4)? Devolve o motivo, sem
 * caminho: só os nomes da lista fechada da origem.
 */
function origemNaoConfere(pastaProjeto: string): string | null {
  let m: Manifesto;
  try {
    m = Manifesto.parse(JSON.parse(readFileSync(join(pastaProjeto, 'manifesto.json'), 'utf8')));
  } catch {
    return 'o manifesto do projeto não se lê';
  }
  const divergentes = conferirOrigem(pastaProjeto, m);
  if (divergentes.length === 0) return null;
  const lista = new Set<string>(ARQUIVOS_ORIGEM);
  const nomes = divergentes.filter((n) => lista.has(n));
  const fora = divergentes.length - nomes.length;
  return `a origem do projeto não confere com o manifesto (${[...nomes, ...(fora > 0 ? [`mais ${fora} fora da lista`] : [])].join(', ')})`;
}

/** A diferença que conta por que a montagem não deu (o evento que não se aplica, ou a cópia fora do formato). */
function falhaDaMontagem(e: ErroMontagem): string {
  return e.evento !== null ? `o evento ${e.evento} (${e.tipo} ${e.alvo}) não se aplica na reconstrução: ${e.causa}` : e.message;
}

const NAO_SUBSTITUI = 'O banco reconstruído não pode substituir o atual';

/**
 * Confere a origem, monta o banco em `destino` pela origem e por todos os eventos da cópia `copiaViva` (com o registro)
 * e compara com a cópia (contrato 4, `reconstruir.conferir`, v1.9). Substituível só com diferença, a origem conferindo,
 * todos os eventos aplicados, a cadeia do banco montado conferindo e o `integrity_check` dele em `ok` [C1]; então devolve
 * também o SHA-256 dele. O motivo de não substituir vem como a primeira diferença. Quando a montagem falha, `destino` não
 * fica. `d.montar` troca a montagem (testes da conferência de integridade).
 */
export function conferirMontagem(
  o: EntradaReconstruir & { copiaViva: string },
  ctx: CtxMontagem = {},
  d: { montar?: typeof montarEstado } = {},
): ResultadoConferencia {
  const base = ultimoDoArquivo(o.copiaViva);
  const naoSubstitui = (lista: string[], truncado = false): ResultadoConferencia => ({
    igual: false, diferencas: lista.slice(0, LIMITE_DIFERENCAS), truncado: truncado || lista.length > LIMITE_DIFERENCAS, substituivel: false, ...base, sha256: null,
  });
  const motivos: string[] = [];
  // a origem que não confere com o manifesto nem é montada (re-check da Tarefa 5, Fable): estragada, ela faria a criação
  // do banco lançar um erro comum, que chegaria ao pesquisador como falha genérica
  const origem = origemNaoConfere(o.pastaProjeto);
  if (origem) return naoSubstitui([`${NAO_SUBSTITUI}: ${origem}.`]);
  if (ctx.cancelado?.()) throw new ErroCancelado();
  try {
    (d.montar ?? montarEstado)({ pastaProjeto: o.pastaProjeto, copiaViva: o.copiaViva, ate: null, destino: o.destino, comRegistro: true, confiavel: true }, ctx);
  } catch (e) {
    if (e instanceof ErroMontagem) return naoSubstitui([...motivos, falhaDaMontagem(e)]);
    throw e;
  }
  if (ctx.cancelado?.()) throw new ErroCancelado();
  let comparacao: { diferencas: string[]; truncado: boolean };
  const vivo = abrirBanco(o.copiaViva, { somenteLeitura: true });
  try {
    const novo = abrirBanco(o.destino, { somenteLeitura: true });
    try {
      // um banco montado que não passa na conferência de integridade nem é comparado (a leitura dele não vale)
      if (!integridadeOk(novo)) return naoSubstitui([...motivos, `${NAO_SUBSTITUI}: a conferência de integridade do banco não deu certo.`]);
      comparacao = compararBancos(vivo, novo);
      if (comparacao.diferencas.length > 0) {
        const cadeia = conferirCadeia(novo);
        if (!cadeia.ok) motivos.push(`${NAO_SUBSTITUI}: o registro de mudanças não confere (evento ${cadeia.evento}).`);
      }
    } finally {
      novo.fechar();
    }
  } finally {
    vivo.fechar();
  }
  if (motivos.length > 0) return naoSubstitui([...motivos, ...comparacao.diferencas], comparacao.truncado);
  if (comparacao.diferencas.length === 0) return { igual: true, diferencas: [], truncado: false, substituivel: false, ...base, sha256: null };
  if (ctx.cancelado?.()) throw new ErroCancelado();
  return { igual: false, ...comparacao, substituivel: true, ...base, sha256: sha256DoArquivoSync(o.destino).sha256 };
}

/**
 * O trabalho `reconstruir-conferir` (contrato 4, v1.9): a entrada conferida pelo zod; a cópia instantânea que o principal
 * pôs na pasta do trabalho; a origem, a montagem e a comparação.
 */
export async function trabalhoReconstruir(entrada: unknown, ctx: CtxTrabalho): Promise<ResultadoConferencia> {
  const e = EntradaReconstruirZ.parse(entrada);
  return conferirMontagem({ ...e, copiaViva: join(ctx.pastaTemp, NOME_COPIA_RECONSTRUIR) }, ctx);
}

/**
 * A conferência no próprio processo (testes e scripts): a cópia instantânea do banco aberto e o banco montado numa pasta
 * temporária (`sistemica-reconstruir-<pid>-*`, apagada no fim). Só lê o banco vivo e a pasta do projeto. `truncado`
 * só aparece quando a lista foi cortada em 50.
 */
export function conferirReconstrucao(pastaProjeto: string, banco: Banco): { igual: boolean; diferencas: string[]; truncado?: true } {
  // a pasta terá o banco inteiro, com os textos dos comentários: leva o pid, para a varredura da partida e da saída
  // (varrerTemporarios) saber se é de um processo que já saiu
  const tmp = mkdtempSync(join(tmpdir(), `${PREFIXO_RECONSTRUIR}${process.pid}-`));
  try {
    const copiaViva = join(tmp, 'copia.sqlite');
    copiaInstantanea(banco, copiaViva);
    const r = conferirMontagem({ pastaProjeto, copiaViva, destino: join(tmp, 'reconstruido.sqlite') });
    return { igual: r.igual, diferencas: r.diferencas, ...(r.truncado ? { truncado: true as const } : {}) };
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
  }
}
