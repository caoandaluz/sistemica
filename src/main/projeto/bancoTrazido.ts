// O banco trazido num pacote com o trabalho (contrato 1.5, "Pacote com o trabalho", v1.9, e 4.3; D4 = A, Fable I11). Ele
// nunca é adotado como está: roda na thread dos trabalhos (`banco-trazido`), sobre o arquivo extraído na `.instalando`, e
// é conferido antes de qualquer linha ser lida (`conferirBancoTrazido`: tamanho, `user_version`, `sqlite_master` exatamente
// o do programa, `integrity_check`, `foreign_key_check`, o tamanho de cada célula, o número de eventos, os pares tipo e
// classe da seção 3.2, até 50 esquemas salvos válidos); depois a marca (o `trabalho/info.json` e o evento 1) e a cadeia
// de hash. Passando, o programa monta o banco a partir da origem da `.instalando`, sem confiança (`montarEstado`: os
// grupos de Verificar ficam os da origem; o registro e os esquemas vêm do trazido, com os tipos conferidos), e o banco
// montado tem de ser igual ao trazido, tabela a tabela (`compararBancos`). Toda recusa é dado, em português, sem texto de
// comentário e sem nome vindo do banco trazido. O banco é aberto como banco de fora (`desconfiado`: `trusted_schema=OFF`,
// `cell_size_check=ON`, `mmap_size=0`), só para leitura.
import { rmSync, statSync } from 'node:fs';
import { EsquemaZ } from '../../compartilhado/esquema';
import { abrirBanco, type Banco } from '../db/abrir';
import { ErroCargaEvento, erroDeDisco, ErroMontagem, ErroOrigemMontagem, montarEstado, type CtxMontagem } from '../db/estado-no-evento';
import { aplicarMigracoes } from '../db/migracoes';
import { compararBancos } from '../db/reconstruir';
import { ErroCancelado, type CtxTrabalho } from '../trabalho/erros';
import { EntradaBancoTrazidoZ, type EntradaBancoTrazido, type ResultadoBancoTrazido } from './bancoTrazido-entrada';
import { conferirCadeia } from './checagens';
import { TETOS, type InfoPacote } from './pacote-formato';

const MiB = 1024 * 1024;

/** Os limites das conferências (contrato 1.5): os testes trocam um deles por vez. */
export const LIMITES_TRAZIDO = { bytes: TETOS.banco, eventos: 1_000_000, celula: 1 * MiB, esquemas: 50 } as const;
export type LimitesTrazido = { bytes: number; eventos: number; celula: number; esquemas: number };

/** Os pares (tipo, classe) de evento da seção 3.2 do contrato. Um evento fora daqui recusa o banco trazido. */
export const PARES_TIPO_CLASSE: Readonly<Record<string, 'dados' | 'registro'>> = {
  'projeto.criar': 'registro',
  'projeto.migrar': 'registro',
  'esquema.propor': 'registro',
  'importacao.aplicar': 'registro',
  'ponto.criar': 'registro',
  'ponto.restaurar': 'registro',
  'codigo.adicionar': 'dados',
  'codigo.remover': 'dados',
  'posicao.mudar': 'dados',
  'ironia.mudar': 'dados',
  'estado.mudar': 'dados',
  'origem.mudar': 'dados',
  'comentario_rapido.mudar': 'dados',
  'atores.mudar': 'dados',
  'anotacao.criar': 'dados',
  'anotacao.editar': 'dados',
  'anotacao.remover': 'dados',
  'codigo.criar': 'dados',
  'categoria.renomear': 'dados',
  'esquema.ativar': 'dados',
  'ator.classificar': 'dados',
  'verificar.responder': 'dados',
  'qdpx.guid': 'dados',
};

const PREFIXO = 'O banco de trabalho do pacote';
const ROTULO_TIPO: Readonly<Record<string, { um: string; nome: string }>> = {
  table: { um: 'uma', nome: 'tabela' },
  index: { um: 'um', nome: 'índice' },
  trigger: { um: 'um', nome: 'gatilho' },
  view: { um: 'uma', nome: 'visão' },
};
const rotulo = (tipo: string) => ROTULO_TIPO[tipo] ?? { um: 'uma', nome: 'entrada' };

/** As mensagens da conferência, com o sujeito: o banco trazido (na volta) ou a cópia do banco do projeto (na exportação). */
function mensagens(sujeito: string) {
  return {
    bytes: `${sujeito} passa do teto de 512 MiB.`,
    naoBanco: `${sujeito} não se lê (não é um banco do programa ou está danificado).`,
    versao: (v: number) => `${sujeito} é de uma versão que este programa não conhece (${v}).`,
    estrutura: (o_que: string) => `${sujeito} não tem a estrutura do programa (${o_que}).`,
    integridade: `${sujeito} não passou na conferência de integridade.`,
    chaves: `${sujeito} tem referências entre tabelas que não conferem.`,
    celula: (tabela: string, coluna: string) => `${sujeito} tem um valor acima de 1 MiB (${tabela}.${coluna}).`,
    eventos: (n: number) => `${sujeito} tem mais de ${n} eventos.`,
    tipo: `${sujeito} tem um evento de um tipo que o programa não conhece.`,
    esquemas: (n: number) => `${sujeito} tem mais de ${n} esquemas salvos.`,
    esquema: `${sujeito} tem um esquema salvo fora do formato.`,
    versaoEvento: `${sujeito} tem um evento de uma versão que o programa não conhece.`,
  } as const;
}

export const MENSAGENS_TRAZIDO = {
  ...mensagens(PREFIXO),
  outroProjeto: 'O trabalho/info.json do pacote é de outro projeto.',
  criacao: `O evento 1 do banco de trabalho do pacote não é a criação deste projeto.`,
  marca: `${PREFIXO} não é o descrito em trabalho/info.json (último evento ou hash diferentes).`,
  cadeia: (n: number) => `O registro de mudanças do banco de trabalho do pacote não confere (evento ${n}).`,
  montagem: (motivo: string) => `${PREFIXO} não se monta a partir da origem: ${motivo}.`,
  origem: 'A origem do pacote não cria o banco do projeto. Peça um pacote novo a quem o enviou.',
  diferente: (n: number, truncado: boolean) =>
    `O estado montado a partir da origem difere do banco de trabalho do pacote (${truncado ? `mais de ${n} diferenças` : `${n} diferença${n === 1 ? '' : 's'}`}).`,
} as const;

type Conferencia = { ok: true; versao: 1 | 2 } | { ok: false; motivo: string };
type Entrada = { type: string; name: string; tbl_name: string; sql: string | null };

const aspas = (nome: string) => `"${nome.replace(/"/g, '""')}"`;

/** `sqlite_master` de um banco vazio criado pelo programa em cada versão (uma vez por thread). */
const referencias = new Map<number, Entrada[]>();
function sqliteMasterDe(b: Banco): Entrada[] {
  return b.prepare('SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name').all() as Entrada[];
}
function referencia(versao: 1 | 2): Entrada[] {
  let r = referencias.get(versao);
  if (!r) {
    const vazio = abrirBanco(':memory:');
    try {
      aplicarMigracoes(vazio, versao);
      r = sqliteMasterDe(vazio);
    } finally {
      vazio.fechar();
    }
    referencias.set(versao, r);
  }
  return r;
}

/** A primeira diferença entre o `sqlite_master` do banco e o do programa, sem nomes (vêm do banco trazido). */
function diferencaDeEstrutura(b: Banco, versao: 1 | 2): string | null {
  const chave = (e: Entrada) => `${e.type}\u0000${e.name}`;
  const ref = new Map(referencia(versao).map((e) => [chave(e), e]));
  const doBanco = new Map(sqliteMasterDe(b).map((e) => [chave(e), e]));
  for (const [k, e] of doBanco) if (!ref.has(k)) return `${rotulo(e.type).um} ${rotulo(e.type).nome} a mais`;
  for (const [k, e] of ref) if (!doBanco.has(k)) return `${rotulo(e.type).um} ${rotulo(e.type).nome} a menos`;
  for (const [k, e] of ref) {
    const x = doBanco.get(k)!;
    if (x.tbl_name !== e.tbl_name || x.sql !== e.sql) return `a definição de ${rotulo(e.type).um} ${rotulo(e.type).nome} difere`;
  }
  return null;
}

/** Tabelas do programa (o esquema já conferido) e as colunas de cada uma. */
function tabelasEColunas(b: Banco): { tabela: string; colunas: string[] }[] {
  const tabelas = (b.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map((t) => t.name);
  return tabelas.map((tabela) => ({ tabela, colunas: (b.prepare(`PRAGMA table_info(${aspas(tabela)})`).all() as { name: string }[]).map((c) => c.name) }));
}

/** O esquema: `user_version` 1 ou 2 e `sqlite_master` exatamente o de um banco vazio do programa naquela versão. */
function conferirEsquema(b: Banco, msg: ReturnType<typeof mensagens>): Conferencia {
  const uv = Number(b.pragma('user_version'));
  if (uv !== 1 && uv !== 2) return { ok: false, motivo: msg.versao(uv) };
  const estrutura = diferencaDeEstrutura(b, uv);
  if (estrutura) return { ok: false, motivo: msg.estrutura(estrutura) };
  return { ok: true, versao: uv };
}

/**
 * O conteúdo, com as varreduras das tabelas: nenhuma célula acima de 1 MiB (em bytes; `max(length(...))` de cada coluna,
 * sem ler as linhas), com um aviso de progresso a cada tabela; o número de eventos; todo evento na versão 1 do formato;
 * os pares (tipo, classe); até 50 esquemas salvos, cada um válido pelo `EsquemaZ` e com o nome do conteúdo.
 */
function conferirConteudo(b: Banco, l: LimitesTrazido, msg: ReturnType<typeof mensagens>, aoAvancar: () => void): string | null {
  for (const { tabela, colunas } of tabelasEColunas(b)) {
    aoAvancar();
    const maximos = b.prepare(`SELECT ${colunas.map((c) => `max(length(CAST(${aspas(c)} AS BLOB)))`).join(', ')} FROM ${aspas(tabela)}`).get() as Record<string, unknown>;
    const valores = Object.values(maximos);
    for (let i = 0; i < colunas.length; i++) {
      const v = valores[i];
      if (typeof v === 'number' && v > l.celula) return msg.celula(tabela, colunas[i]!);
    }
  }
  const eventos = Number((b.prepare('SELECT count(*) AS n FROM evento').get() as { n: number }).n);
  if (eventos > l.eventos) return msg.eventos(l.eventos);
  if (b.prepare('SELECT 1 AS x FROM evento WHERE versao IS NOT 1 LIMIT 1').get()) return msg.versaoEvento;
  for (const p of b.prepare('SELECT DISTINCT tipo, classe FROM evento').all() as { tipo: unknown; classe: unknown }[])
    if (typeof p.tipo !== 'string' || !Object.hasOwn(PARES_TIPO_CLASSE, p.tipo) || PARES_TIPO_CLASSE[p.tipo] !== p.classe) return msg.tipo;
  const esquemas = Number((b.prepare('SELECT count(*) AS n FROM esquema_agrupamento').get() as { n: number }).n);
  if (esquemas > l.esquemas) return msg.esquemas(l.esquemas);
  for (const e of b.prepare('SELECT nome, conteudo FROM esquema_agrupamento').all() as { nome: unknown; conteudo: unknown }[]) {
    let nome: string | null = null;
    try {
      const r = typeof e.conteudo === 'string' ? EsquemaZ.safeParse(JSON.parse(e.conteudo)) : null;
      nome = r?.success ? r.data.nome : null;
    } catch {
      nome = null;
    }
    if (nome === null || nome !== e.nome) return msg.esquema;
  }
  return null;
}

/**
 * A parte barata da conferência, sobre uma conexão aberta (a exportação a roda também na cópia instantânea, revisão dos
 * Steps 1 a 3, M5): o esquema (`conferirEsquema`) e o conteúdo (`conferirConteudo`). A exportação roda antes o
 * `integrity_check` dela.
 */
export function conferirEstruturaDoBanco(
  b: Banco,
  limites: Partial<LimitesTrazido> = {},
  sujeito: string = PREFIXO,
  aoAvancar: () => void = () => undefined,
): Conferencia {
  const l = { ...LIMITES_TRAZIDO, ...limites };
  const msg = mensagens(sujeito);
  const esquema = conferirEsquema(b, msg);
  if (!esquema.ok) return esquema;
  const conteudo = conferirConteudo(b, l, msg, aoAvancar);
  return conteudo ? { ok: false, motivo: conteudo } : esquema;
}

/** Erro que é do banco trazido (não se lê, danificado), e não do disco: vira recusa. */
const doBanco = (e: unknown) => !erroDeDisco(e) && !(e instanceof ErroCancelado);

/**
 * Confere o arquivo do banco trazido antes de ler qualquer linha (contrato 1.5), nesta ordem (revisão dos Steps 4 a 6,
 * Opus M1): o tamanho (até 512 MiB); a abertura como banco de fora; o `user_version` e o `sqlite_master` exato; o
 * `integrity_check` e o `foreign_key_check`; só então as varreduras das tabelas e o resto (`conferirConteudo`). Banco
 * que não se lê vira recusa; erro de disco sobe como está.
 */
export function conferirBancoTrazido(arquivo: string, limites: Partial<LimitesTrazido> = {}, aoAvancar: () => void = () => undefined): Conferencia {
  const l = { ...LIMITES_TRAZIDO, ...limites };
  const msg = mensagens(PREFIXO);
  if (statSync(arquivo).size > l.bytes) return { ok: false, motivo: msg.bytes };
  let b: Banco;
  try {
    b = abrirBanco(arquivo, { somenteLeitura: true, desconfiado: true });
  } catch (e) {
    if (doBanco(e)) return { ok: false, motivo: msg.naoBanco };
    throw e;
  }
  try {
    const esquema = conferirEsquema(b, msg);
    if (!esquema.ok) return esquema;
    aoAvancar();
    let integro = false;
    try {
      const linhas = b.prepare('PRAGMA integrity_check').all() as { integrity_check?: unknown }[];
      integro = linhas.length === 1 && linhas[0]?.integrity_check === 'ok';
    } catch (e) {
      if (!doBanco(e)) throw e;
    }
    if (!integro) return { ok: false, motivo: msg.integridade };
    aoAvancar();
    if (b.prepare('PRAGMA foreign_key_check').all().length > 0) return { ok: false, motivo: msg.chaves };
    const conteudo = conferirConteudo(b, l, msg, aoAvancar);
    return conteudo ? { ok: false, motivo: conteudo } : esquema;
  } catch (e) {
    if (doBanco(e)) return { ok: false, motivo: msg.naoBanco };
    throw e;
  } finally {
    b.fechar();
  }
}

/** O `trabalho/info.json` descreve o banco (último evento e hash) e o evento 1 é a criação deste projeto. */
function conferirMarca(b: Banco, info: InfoPacote, idProjeto: string): string | null {
  if (info.idProjeto !== idProjeto) return MENSAGENS_TRAZIDO.outroProjeto;
  const primeiro = b.prepare('SELECT lote, classe, tipo, alvo FROM evento WHERE n = 1').get() as Record<string, unknown> | undefined;
  if (!primeiro || primeiro.lote !== 1 || primeiro.classe !== 'registro' || primeiro.tipo !== 'projeto.criar' || primeiro.alvo !== idProjeto) return MENSAGENS_TRAZIDO.criacao;
  const ultimo = b.prepare('SELECT n, hash FROM evento ORDER BY n DESC LIMIT 1').get() as { n: unknown; hash: unknown } | undefined;
  if (!ultimo || ultimo.n !== info.ultimoEvento || ultimo.hash !== info.hashUltimoEvento) return MENSAGENS_TRAZIDO.marca;
  return null;
}

/**
 * O motivo de uma montagem que não deu, sem nada vindo do banco trazido (revisão dos Steps 4 a 6, Important 2): de um
 * evento, só o número e o tipo (o tipo está na tabela de pares, já conferida); nunca o alvo (até 1 MiB, e `ator:<nome>`
 * é um nome do banco trazido) nem a causa do motor, que repete o alvo. A origem que não cria o banco tem a mensagem
 * dela (Fable M2). As outras mensagens da montagem são fixas.
 */
function motivoDaMontagem(e: ErroMontagem): string {
  if (e instanceof ErroOrigemMontagem) return MENSAGENS_TRAZIDO.origem;
  const motivo = e instanceof ErroCargaEvento ? e.message : e.evento !== null ? `o evento ${e.evento} (${e.tipo}) não se aplica` : e.message;
  return MENSAGENS_TRAZIDO.montagem(motivo);
}

function apagar(arquivo: string): void {
  try {
    rmSync(arquivo, { force: true, maxRetries: 4, retryDelay: 200 });
  } catch {
    /* fica para quem apaga a pasta provisória inteira */
  }
}

/**
 * Confere o banco trazido e monta o banco do projeto em `o.destino` a partir da origem de `o.pastaProjeto`, sem confiança
 * (contrato 1.5 e 4.3). `{ ok: true }` só quando o montado é igual ao trazido; senão `{ recusa }` e nada fica em
 * `destino`. Cancelamento e erro de disco sobem como estão. Avisa `(0, null)` a cada passo longo (cada tabela varrida, a
 * cada tantos eventos da cadeia e linhas comparadas; revisão dos Steps 4 a 6, Opus M2), além do progresso da montagem.
 */
export function montarBancoTrazido(o: EntradaBancoTrazido, ctx: CtxMontagem = {}, limites: Partial<LimitesTrazido> = {}): ResultadoBancoTrazido {
  const aoAvancar = () => ctx.progresso?.(0, null);
  const conferido = conferirBancoTrazido(o.trazido, limites, aoAvancar);
  if (!conferido.ok) return { recusa: conferido.motivo };
  aoAvancar();
  const trazido = abrirBanco(o.trazido, { somenteLeitura: true, desconfiado: true });
  try {
    const marca = conferirMarca(trazido, o.info, o.idProjeto);
    if (marca) return { recusa: marca };
    const cadeia = conferirCadeia(trazido, aoAvancar);
    if (!cadeia.ok) return { recusa: MENSAGENS_TRAZIDO.cadeia(cadeia.evento) };
    aoAvancar();
    if (ctx.cancelado?.()) throw new ErroCancelado();
    try {
      montarEstado({ pastaProjeto: o.pastaProjeto, copiaViva: o.trazido, ate: null, destino: o.destino, comRegistro: true, confiavel: false }, ctx);
    } catch (e) {
      if (e instanceof ErroMontagem) return { recusa: motivoDaMontagem(e) };
      throw e;
    }
    let pronto = false;
    try {
      const montado = abrirBanco(o.destino, { somenteLeitura: true });
      let comparacao: { diferencas: string[]; truncado: boolean };
      try {
        comparacao = compararBancos(trazido, montado, undefined, { aoAvancar });
      } finally {
        montado.fechar();
      }
      if (comparacao.diferencas.length > 0) return { recusa: MENSAGENS_TRAZIDO.diferente(comparacao.diferencas.length, comparacao.truncado) };
      pronto = true;
      return { ok: true };
    } finally {
      if (!pronto) apagar(o.destino);
    }
  } finally {
    trazido.fechar();
  }
}

/** Um erro de disco com o código de sistema que atravessa a thread: disco cheio vira `ENOSPC`; o resto, `EIO`. */
function comoErroDeDisco(e: unknown): Error {
  const x = e as { code?: unknown; errcode?: unknown } | null;
  const cheio = x?.code === 'ENOSPC' || (typeof x?.errcode === 'number' && (x.errcode & 0xff) === 13);
  return Object.assign(new Error('Erro de disco na conferência do banco do pacote.'), { name: 'ErroDisco', code: cheio ? 'ENOSPC' : 'EIO' });
}

/**
 * O trabalho `banco-trazido`: a entrada conferida pelo zod e a montagem. O primeiro aviso marca que o trabalho começou (a
 * thread que cai depois dele recusa o pacote; antes, é falha). Revisão dos Steps 4 a 6, Important 1: erro de disco sobe
 * com um código de sistema (`ENOSPC` para disco cheio, `EIO` para o resto), que atravessa a thread e faz a instalação
 * falhar como `falha` (o embutido tenta de novo na próxima partida); qualquer outro erro, fora o cancelamento, vira recusa.
 */
export async function trabalhoBancoTrazido(entrada: unknown, ctx: CtxTrabalho): Promise<ResultadoBancoTrazido> {
  const e = EntradaBancoTrazidoZ.parse(entrada);
  ctx.progresso(0, null);
  try {
    return montarBancoTrazido(e, ctx);
  } catch (x) {
    if (x instanceof ErroCancelado) throw x;
    if (erroDeDisco(x)) throw comoErroDeDisco(x);
    return { recusa: MENSAGENS_TRAZIDO.naoBanco };
  }
}
