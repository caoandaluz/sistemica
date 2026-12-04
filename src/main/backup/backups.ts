// Backups do projeto (contrato 3.5, v1.6). Cada backup é `backups/<id>.sqlite` com `<id>.json` ao lado; o id é
// `<AAAAMMDD-HHMMSS>-e<n>-<motivo>` (hora local, `n` = último evento, `-<k>` quando repete no mesmo segundo). A cópia
// sai da conexão de escrita (`VACUUM INTO`) para `<id>.sqlite.parcial`; `integrity_check` e SHA-256 rodam numa thread à
// parte (`trabalhador-backup.ts`) e só então o arquivo ganha o nome final. Depois vêm o `.json`, a rotação e o espelho
// na pasta de cópias. Nada é apagado antes de o novo passar na conferência; `antes-restauracao`, `danificado`, `manual`
// e (v1.8) `antes-migracao` e (v1.9) `reconstrucao` nunca são apagados. O `reconstrucao` é o banco montado pela
// reconstrução, guardado por `guardarComoBackup` (cópia de um arquivo de fora, conferida da mesma forma). A restauração
// roda com o projeto fechado. Nenhuma mensagem leva texto de comentário.
import { closeSync, copyFileSync, createReadStream, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, statfsSync, statSync, writeSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readdir, readFile, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { z } from 'zod';
import type { BackupInfo, MotivoBackup } from '../../compartilhado/tipos';
import { abrirBanco, backupPara, sincronizarArquivo, sincronizarArquivoAssinc, sincronizarPasta, sincronizarPastaAssinc, type Banco } from '../db/abrir';
import { conferirArquivo, erroDoSqlite, sha256DoArquivoSync, type Conferencia } from './conferir';
import { copiarAssinc, removerAssinc, removerComTentativas, renomearAssinc, renomearComTentativas } from '../tentativas';
import { gravarComParcial } from '../exportar/destino';

export { comTentativas, removerComTentativas, renomearComTentativas } from '../tentativas';

/** Id de backup (contrato 3.5). Só nomes que casam com ela são lidos, rotacionados ou restaurados. */
export const ID_BACKUP = /^\d{8}-\d{6}-e\d+-[a-z-]+(-\d+)?$/;
const PARTES_ID = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-e(\d+)-([a-z-]+?)(?:-(\d+))?$/;

export const MOTIVOS_BACKUP = [
  'abertura', 'periodico', 'antes-importacao', 'antes-esquema', 'antes-restauracao', 'manual', 'danificado', 'antes-migracao', 'reconstrucao',
] as const satisfies readonly MotivoBackup[];
// todos os motivos do tipo estão na lista (o `satisfies` acima confere o outro lado)
const _todosOsMotivos: [Exclude<MotivoBackup, (typeof MOTIVOS_BACKUP)[number]>] extends [never] ? true : never = true;
void _todosOsMotivos;

/**
 * Protegidos pelo nome, não só pelo `.json`: nunca saem na rotação. O `manual` foi pedido pelo usuário (contrato 3.5,
 * v1.7); o `antes-migracao` (v1.8) é o banco v1 de antes da migração, o único caminho de volta se ela der errado; o
 * `reconstrucao` (v1.9) é o banco montado que entrou no lugar do atual por `reconstruir.substituir`.
 */
const PROTEGIDOS_PELO_NOME: ReadonlySet<MotivoBackup> = new Set<MotivoBackup>(['antes-restauracao', 'danificado', 'manual', 'antes-migracao', 'reconstrucao']);

const PASTA_BACKUPS = 'backups';
const ARQUIVO_BANCO = 'projeto.sqlite';
const MANTER_RECENTES = 20;
const DIAS_UM_POR_DIA = 30;
const DIA_MS = 24 * 60 * 60 * 1000;

/** Mensagens em português, sem caminho nem texto de comentário (vão para `backup.aviso` e para a interface). */
export const MENSAGENS_BACKUP = {
  espaco: 'O backup não foi feito: falta espaço livre no disco (é preciso o dobro do tamanho do banco). O trabalho continua; libere espaço no disco.',
  conferencia: 'O backup não foi feito: a cópia não passou na conferência e foi descartada. O trabalho continua.',
  disco: 'O backup não foi feito: não foi possível gravar a cópia no disco. O trabalho continua.',
  emUso: 'O banco do projeto está em uso por outro programa. Feche-o e tente de novo.',
  semAcesso: 'Não foi possível acessar o banco do projeto agora (antivírus ou permissão). Tente de novo.',
  exportarDanificado: 'Esta cópia guarda um banco danificado e não pode ser exportada.',
  espelho: 'O backup foi feito, mas não foi possível copiá-lo para a pasta de cópias de segurança. Confira se a pasta ainda existe.',
  naoEncontrado: 'Backup não encontrado.',
  danificado: 'A cópia de um banco danificado não pode ser restaurada.',
  shaDiferente: 'O backup escolhido não confere (SHA-256 diferente do registrado) e não foi restaurado. Nada foi mudado.',
  antesRestauracao: 'Não foi possível gravar a cópia de segurança antes de restaurar. Confira o espaço livre no disco.',
  gravarCopia: 'Não foi possível gravar a cópia de segurança. Confira o espaço livre no disco.',
} as const;

export type CodigoErroBackup = 'espaco' | 'conferencia' | 'disco' | 'invalido' | 'sem-acesso';

/** Falha de backup ou restauração; `message` é uma das `MENSAGENS_BACKUP`. */
export class ErroBackup extends Error {
  readonly codigo: CodigoErroBackup;
  constructor(codigo: CodigoErroBackup, mensagem: string) {
    super(mensagem);
    this.name = 'ErroBackup';
    this.codigo = codigo;
  }
}

const RegistroZ = z
  .object({
    formato: z.literal(1),
    id: z.string().regex(ID_BACKUP),
    criadoEm: z.string().datetime({ offset: true }),
    evento: z.number().int().nonnegative(),
    motivo: z.enum(MOTIVOS_BACKUP),
    bytes: z.number().int().nonnegative(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    protegido: z.boolean(),
  })
  .strict();
type Registro = z.infer<typeof RegistroZ>;

// --- utilidades --------------------------------------------------------------------------------------------------

function registrarErro(onde: string, e: unknown): void {
  if (!(e instanceof Error)) {
    console.error(`[backup] ${onde}: falha sem classe`);
    return;
  }
  const { code } = e as { code?: unknown };
  const codigo = typeof code === 'string' ? ` (${code})` : '';
  console.error(`[backup] ${onde}: ${e.name}${codigo}${e instanceof SyntaxError || e instanceof ErroBackup ? '' : `: ${e.message}`}`);
}

function tentar(onde: string, fn: () => void): void {
  try {
    fn();
  } catch (e) {
    registrarErro(onde, e);
  }
}

async function tentarAssinc(onde: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (e) {
    registrarErro(onde, e);
  }
}

const dois = (n: number) => String(n).padStart(2, '0');

/** `AAAAMMDD-HHMMSS` na hora local. */
function carimbo(d: Date): string {
  return `${d.getFullYear()}${dois(d.getMonth() + 1)}${dois(d.getDate())}-${dois(d.getHours())}${dois(d.getMinutes())}${dois(d.getSeconds())}`;
}

const diaLocal = (d: Date) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;

type PartesId = { data: Date; evento: number; motivo: MotivoBackup; k: number };

function partesDoId(id: string): PartesId | null {
  if (!ID_BACKUP.test(id)) return null;
  const m = PARTES_ID.exec(id);
  if (!m) return null;
  const motivo = m[8] as MotivoBackup;
  if (!(MOTIVOS_BACKUP as readonly string[]).includes(motivo)) return null;
  const n = (i: number) => Number(m[i]);
  return { data: new Date(n(1), n(2) - 1, n(3), n(4), n(5), n(6)), evento: n(7), motivo, k: m[9] ? n(9) : 1 };
}

const protegidoPeloNome = (id: string) => {
  const p = partesDoId(id);
  return !!p && PROTEGIDOS_PELO_NOME.has(p.motivo);
};

function chaveOrdem(b: { id: string; criadoEm: string }): [number, number] {
  const t = Date.parse(b.criadoEm);
  return [Number.isNaN(t) ? -Infinity : t, partesDoId(b.id)?.k ?? 0];
}

/** Mais recente primeiro: pela data de criação, depois pelo `-<k>` do mesmo segundo, depois pelo id. */
function maisRecentePrimeiro(a: { id: string; criadoEm: string }, b: { id: string; criadoEm: string }): number {
  const [ta, ka] = chaveOrdem(a);
  const [tb, kb] = chaveOrdem(b);
  if (ta !== tb) return tb > ta ? 1 : -1;
  if (ka !== kb) return kb - ka;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

const paraInfo = (r: Registro): BackupInfo => ({ id: r.id, criadoEm: r.criadoEm, evento: r.evento, motivo: r.motivo, bytes: r.bytes, protegido: r.protegido });

/** Nomes da pasta; pasta ausente vale vazia. */
function lerNomes(pasta: string): string[] {
  try {
    return readdirSync(pasta);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
}

/** Primeiro id livre (`<base>`, `<base>-2`, …) entre os nomes das pastas dadas (o projeto e o espelho). */
function idLivre(pastas: (string | null)[], base: string): string {
  const ocupados = new Set<string>();
  for (const p of pastas) {
    if (!p) continue;
    let nomes: string[] = [];
    try {
      nomes = lerNomes(p);
    } catch {
      /* espelho inacessível: o aviso vem depois */
    }
    for (const n of nomes) ocupados.add(n.split('.')[0]!);
  }
  for (let k = 1; ; k++) {
    const id = k === 1 ? base : `${base}-${k}`;
    if (!ocupados.has(id)) return id;
  }
}

/** Registros válidos de uma pasta de backups (a do projeto ou a do espelho), do mais recente ao mais antigo. */
function registrosDaPasta(pasta: string): Registro[] {
  return registrosDosJson(lerNomes(pasta), (nome) => readFileSync(join(pasta, nome), 'utf8'));
}

/** Como `registrosDaPasta`, sem segurar o laço do principal (a rotação no fim de um backup). */
async function registrosDaPastaAssinc(pasta: string): Promise<Registro[]> {
  let nomes: string[];
  try {
    nomes = await readdir(pasta);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
  const textos = new Map<string, string | null>();
  for (const nome of nomes) {
    if (!nome.endsWith('.json')) continue;
    try {
      textos.set(nome, await readFile(join(pasta, nome), 'utf8'));
    } catch {
      textos.set(nome, null); // ilegível ou preso: fica de fora desta lista
    }
  }
  return registrosDosJson(nomes, (nome) => {
    const t = textos.get(nome);
    if (t == null) throw new Error('ilegível');
    return t;
  });
}

/** Os registros válidos entre os `nomes` de uma pasta; `ler` dá o texto de um `.json` (ou lança: fica de fora). */
function registrosDosJson(nomes: readonly string[], ler: (nome: string) => string): Registro[] {
  const presentes = new Set(nomes);
  const lista: Registro[] = [];
  for (const nome of nomes) {
    if (!nome.endsWith('.json')) continue;
    const id = nome.slice(0, -'.json'.length);
    const partes = partesDoId(id);
    if (!partes || !presentes.has(`${id}.sqlite`)) continue;
    let dados: unknown;
    try {
      dados = JSON.parse(ler(nome).replace(/^\uFEFF/, ''));
    } catch {
      continue; // ilegível ou preso: fica de fora desta lista
    }
    const r = RegistroZ.safeParse(dados);
    if (!r.success || r.data.id !== id || r.data.motivo !== partes.motivo || r.data.evento !== partes.evento) continue;
    lista.push(PROTEGIDOS_PELO_NOME.has(partes.motivo) ? { ...r.data, protegido: true } : r.data);
  }
  return lista.sort(maisRecentePrimeiro);
}

/** Grava o `.json` por provisório + rename (o provisório `.json.parcial` é apagado por `limparSobras`). */
function gravarRegistro(pasta: string, r: Registro): void {
  const destino = join(pasta, `${r.id}.json`);
  const parcial = `${destino}.parcial`;
  try {
    const fd = openSync(parcial, 'w');
    try {
      writeSync(fd, `${JSON.stringify(RegistroZ.parse(r), null, 2)}\n`);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renomearComTentativas(parcial, destino);
  } catch (e) {
    tentar('json', () => removerComTentativas(parcial));
    throw e;
  }
}

/** Copia por `.parcial` + fsync + rename; com `sha256`, confere a cópia antes do nome final. */
function copiarConferindo(de: string, para: string, sha256: string | null): void {
  const parcial = `${para}.parcial`;
  try {
    copyFileSync(de, parcial);
    sincronizarArquivo(parcial);
    if (sha256 !== null && sha256DoArquivoSync(parcial).sha256 !== sha256) throw new ErroBackup('disco', MENSAGENS_BACKUP.disco);
    renomearComTentativas(parcial, para);
  } catch (e) {
    tentar('cópia', () => removerComTentativas(parcial));
    throw e;
  }
}

/** Como `gravarRegistro`, sem segurar o laço do principal: escrita, `sync` do arquivo e rename assíncronos (o fim de um backup). */
async function gravarRegistroAssinc(pasta: string, r: Registro): Promise<void> {
  const destino = join(pasta, `${r.id}.json`);
  const parcial = `${destino}.parcial`;
  try {
    const f = await open(parcial, 'w');
    try {
      await f.writeFile(`${JSON.stringify(RegistroZ.parse(r), null, 2)}\n`);
      await f.sync();
    } finally {
      await f.close();
    }
    await renomearAssinc(parcial, destino);
  } catch (e) {
    await tentarAssinc('json', () => removerAssinc(parcial));
    throw e;
  }
}

/** Como `copiarConferindo`, sem segurar o laço do principal (o espelho no fim de um backup). */
async function copiarConferindoAssinc(de: string, para: string, sha256: string | null): Promise<void> {
  const parcial = `${para}.parcial`;
  try {
    await copiarAssinc(de, parcial);
    await sincronizarArquivoAssinc(parcial);
    if (sha256 !== null && (await sha256DoArquivoAssinc(parcial)) !== sha256) throw new ErroBackup('disco', MENSAGENS_BACKUP.disco);
    await renomearAssinc(parcial, para);
  } catch (e) {
    await tentarAssinc('cópia', () => removerAssinc(parcial));
    throw e;
  }
}

/** SHA-256 de um arquivo, lido em fluxo (sem segurar o laço). */
function sha256DoArquivoAssinc(caminho: string): Promise<string> {
  return new Promise((res, rej) => {
    const h = createHash('sha256');
    createReadStream(caminho)
      .on('data', (c) => h.update(c))
      .on('error', rej)
      .on('end', () => res(h.digest('hex')));
  });
}

/** Erro de disco ou do SQLite visto como falha de backup: disco cheio vira `espaco`; o resto, `disco`. */
function comoErroBackup(e: unknown): ErroBackup {
  if (e instanceof ErroBackup) return e;
  const x = e as { code?: unknown; errcode?: unknown } | null;
  if (x?.code === 'ENOSPC' || (typeof x?.errcode === 'number' && (x.errcode & 0xff) === 13)) return new ErroBackup('espaco', MENSAGENS_BACKUP.espaco);
  return new ErroBackup('disco', MENSAGENS_BACKUP.disco);
}

/**
 * Por que o banco do projeto fechado não abriu ou não se leu (contrato 1.8, d). Só `danificado` leva à cópia crua:
 * SQLITE_CORRUPT, SQLITE_NOTADB e SQLITE_READONLY_ROLLBACK (diário quente que a conexão só de leitura não desfaz).
 * SQLITE_BUSY e SQLITE_LOCKED são `em-uso`; SQLITE_CANTOPEN, SQLITE_IOERR, SQLITE_PERM, EACCES, EPERM e EBUSY são
 * `sem-acesso` (antivírus ou permissão): a restauração é recusada sem cópia nenhuma. Disco cheio e o resto: `outro`.
 * Vale o `errcode` do node:sqlite ou o nome em `code` (`SQLITE_BUSY`); "database is locked" sem código é `em-uso`.
 */
export function classificarFalhaDoBanco(e: unknown): 'danificado' | 'em-uso' | 'sem-acesso' | 'outro' {
  const x = e as { code?: unknown; errcode?: unknown; message?: unknown } | null;
  // o node:sqlite dá `code: 'ERR_SQLITE_ERROR'` e o número em `errcode`; outros caminhos dão o nome (`SQLITE_BUSY`)
  const errcode = erroDoSqlite(e) ? Number(x?.errcode) : typeof x?.code === 'string' ? (CODIGOS_SQLITE[x.code] ?? NaN) : NaN;
  if (!Number.isNaN(errcode)) {
    const primario = errcode & 0xff;
    if (primario === 11 || primario === 26 || errcode === 776) return 'danificado';
    if (primario === 5 || primario === 6) return 'em-uso';
    if (primario === 3 || primario === 10 || primario === 14) return 'sem-acesso';
    return 'outro';
  }
  if (x?.code === 'EACCES' || x?.code === 'EPERM' || x?.code === 'EBUSY') return 'sem-acesso';
  if (typeof x?.message === 'string' && /database is locked/i.test(x.message)) return 'em-uso';
  return 'outro';
}

/** Os códigos primários do SQLite pelo nome, para erros que trazem o nome em `code` (os de `classificarFalhaDoBanco`). */
const CODIGOS_SQLITE: Readonly<Record<string, number>> = {
  SQLITE_PERM: 3, SQLITE_BUSY: 5, SQLITE_LOCKED: 6, SQLITE_IOERR: 10, SQLITE_CORRUPT: 11, SQLITE_FULL: 13, SQLITE_CANTOPEN: 14, SQLITE_NOTADB: 26,
  SQLITE_READONLY_ROLLBACK: 776,
};

/** A falha do banco fechado como recusa; `null` quando ele está danificado (aí vale a cópia crua). */
function recusaDoBanco(e: unknown): ErroBackup | null {
  switch (classificarFalhaDoBanco(e)) {
    case 'danificado':
      return null;
    case 'em-uso':
      return new ErroBackup('disco', MENSAGENS_BACKUP.emUso);
    case 'sem-acesso':
      return new ErroBackup('sem-acesso', MENSAGENS_BACKUP.semAcesso);
    default:
      return comoErroBackup(e);
  }
}

/** `page_count × page_size`: o tamanho do banco que a cópia vai ocupar, no máximo. */
function tamanhoDoBanco(banco: Banco): number {
  return Number(banco.pragma('page_count')) * Number(banco.pragma('page_size'));
}

/** Último evento gravado (0 sem eventos). */
export function ultimoEvento(banco: Banco): number {
  return Number((banco.prepare('SELECT coalesce(max(n), 0) AS n FROM evento').get() as { n: number }).n);
}

function espacoLivrePadrao(pasta: string): number {
  const s = statfsSync(pasta);
  return Number(s.bavail) * Number(s.bsize);
}

/** Exige 2× `tamanho` livre em `pasta`; se o sistema não informa o espaço livre, segue (a cópia falha sozinha se faltar). */
function conferirEspaco(pasta: string, tamanho: number, medir?: (pasta: string) => number): void {
  let livre: number;
  try {
    livre = (medir ?? espacoLivrePadrao)(pasta);
  } catch (e) {
    registrarErro('espaço livre não medido', e);
    return;
  }
  if (Number.isFinite(livre) && livre < 2 * tamanho) throw new ErroBackup('espaco', MENSAGENS_BACKUP.espaco);
}

// --- conferência na thread à parte --------------------------------------------------------------------------------

let scriptTrabalhador: string | null = null;

/** Caminho do trabalhador de conferência (no app, o `?modulePath` do electron-vite); `null` confere no processo. */
export function usarTrabalhadorBackup(script: string | null): void {
  scriptTrabalhador = script;
}

type MensagemTrabalhador =
  | { tipo: 'comecou' }
  | { tipo: 'ok'; resultado: Conferencia }
  | { tipo: 'erro'; nome: string; mensagem: string; code?: string; errcode?: number };

/**
 * Confere a cópia (`integrity_check` só leitura, último evento e SHA-256) no trabalhador. Se ele nem começa (script
 * ausente, thread recusada), confere no próprio processo; se ele cai no meio, falha com `conferencia`.
 */
export function conferirCopia(caminho: string): Promise<Conferencia> {
  const aqui = () => new Promise<Conferencia>((res) => res(conferirArquivo(caminho)));
  const script = scriptTrabalhador;
  if (!script) return aqui();
  return new Promise<Conferencia>((resolver, rejeitar) => {
    let comecou = false;
    let acabou = false;
    let naReserva = false;
    const fim = (erro: unknown, r?: Conferencia) => {
      if (acabou) return;
      acabou = true;
      if (r) resolver(r);
      else rejeitar(erro);
    };
    const reserva = (porque: string) => {
      if (naReserva || acabou) return;
      naReserva = true;
      console.error(`[backup] trabalhador de conferência ${porque}; conferindo no processo principal`);
      aqui().then((r) => fim(undefined, r), (e: unknown) => fim(e));
    };
    let w: Worker;
    try {
      w = new Worker(script, { workerData: { caminho } });
    } catch {
      reserva('recusado');
      return;
    }
    w.on('message', (m: MensagemTrabalhador) => {
      if (m.tipo === 'comecou') comecou = true;
      else if (m.tipo === 'ok') fim(undefined, m.resultado);
      else
        fim(
          Object.assign(new Error(m.mensagem), {
            name: m.nome,
            ...(m.code !== undefined ? { code: m.code } : {}),
            ...(m.errcode !== undefined ? { errcode: m.errcode } : {}),
          }),
        );
    });
    w.on('error', () => {
      if (!comecou) reserva('não começou');
      else fim(new ErroBackup('conferencia', MENSAGENS_BACKUP.conferencia));
    });
    w.on('exit', () => {
      if (!comecou) reserva('saiu antes de começar');
      else fim(new ErroBackup('conferencia', MENSAGENS_BACKUP.conferencia));
    });
  });
}

// --- lista e rotação ----------------------------------------------------------------------------------------------

/** Backups do projeto, mais recentes primeiro; `.json` fora do esquema, com id diferente do nome ou sem o `.sqlite` ficam de fora. */
export function listarBackups(pastaProjeto: string): BackupInfo[] {
  return registrosDaPasta(join(pastaProjeto, PASTA_BACKUPS)).map(paraInfo);
}

/**
 * Ids a apagar (função pura): ficam os 20 mais recentes, o mais recente de cada dia (hora local) dos últimos 30 dias e
 * todo protegido (pelo `.json` ou pelo nome). Nunca devolve o mais recente, nem nome fora da regex, nem data ilegível.
 */
export function rotacionar(infos: readonly BackupInfo[], agora: Date): string[] {
  const candidatos = infos.filter((i) => ID_BACKUP.test(i.id)).sort(maisRecentePrimeiro);
  const manter = new Set<string>(candidatos.slice(0, MANTER_RECENTES).map((i) => i.id));
  const limite = agora.getTime() - DIAS_UM_POR_DIA * DIA_MS;
  const dias = new Set<string>();
  for (const i of candidatos) {
    if (i.protegido || protegidoPeloNome(i.id)) manter.add(i.id);
    const t = Date.parse(i.criadoEm);
    if (Number.isNaN(t)) {
      manter.add(i.id);
      continue;
    }
    if (t < limite) continue;
    const dia = diaLocal(new Date(t));
    if (!dias.has(dia)) {
      dias.add(dia);
      manter.add(i.id);
    }
  }
  return candidatos.filter((i) => !manter.has(i.id)).map((i) => i.id);
}

/**
 * Aplica a rotação numa pasta de backups (só depois de um backup novo conferido), sem segurar o laço do principal. `novo`
 * nunca sai, mesmo que o relógio tenha voltado e a data dele pareça antiga. Falha ao apagar não falha o backup.
 */
async function apagarRotacionados(pasta: string, agora: Date, novo: string): Promise<void> {
  let registros: Registro[];
  try {
    registros = await registrosDaPastaAssinc(pasta);
  } catch (e) {
    registrarErro('rotação', e);
    return;
  }
  for (const id of rotacionar(registros.map(paraInfo), agora)) {
    if (id === novo || !ID_BACKUP.test(id) || protegidoPeloNome(id)) continue;
    await tentarAssinc('rotação', async () => {
      await removerAssinc(join(pasta, `${id}.sqlite`));
      await removerAssinc(join(pasta, `${id}.json`));
    });
  }
}

/**
 * Espelha o backup conferido em `<pastaCopias>/<idProjeto>/` e rotaciona lá, sem segurar o laço do principal; falha vira
 * aviso, nunca erro.
 */
async function espelhar(pastaBackups: string, r: Registro, pastaCopias: string, destino: string, agora: Date): Promise<string | undefined> {
  try {
    // a pasta escolhida tem de existir (pen drive removido, pasta apagada): o programa não a recria
    if (!(await stat(pastaCopias)).isDirectory()) throw new Error('a pasta de cópias não é uma pasta');
    await mkdir(destino, { recursive: true });
    for (const n of await readdir(destino)) if (n.endsWith('.parcial')) await tentarAssinc('espelho', () => removerAssinc(join(destino, n)));
    await copiarConferindoAssinc(join(pastaBackups, `${r.id}.sqlite`), join(destino, `${r.id}.sqlite`), r.sha256);
    try {
      await gravarRegistroAssinc(destino, r);
    } catch (e) {
      await tentarAssinc('espelho', () => removerAssinc(join(destino, `${r.id}.sqlite`)));
      throw e;
    }
    await sincronizarPastaAssinc(destino);
  } catch (e) {
    registrarErro('espelho', e);
    return MENSAGENS_BACKUP.espelho;
  }
  await apagarRotacionados(destino, agora, r.id);
  return undefined;
}

// --- criar ----------------------------------------------------------------------------------------------------------

/**
 * Nome de um backup tirado da própria cópia: o `.parcial` tem um nome provisório (`<data>-<motivo>-<sorteio>`, que a
 * limpeza de `*.parcial` alcança), e o id `<data>-e<n>-<motivo>` só se decide na conferência, com o último evento que
 * está na cópia (revisão da Tarefa 2, I1).
 */
function nomePelaCopia(pastasId: (string | null)[], pastaBackups: string, agora: Date, motivo: MotivoBackup) {
  let escolhido: { id: string; evento: number } | null = null;
  return {
    provisorio: join(pastaBackups, `${carimbo(agora)}-${motivo}-${randomUUID().slice(0, 8)}.sqlite`),
    final(c: { evento?: number | null }): string {
      if (typeof c.evento !== 'number') throw new ErroBackup('conferencia', MENSAGENS_BACKUP.conferencia);
      const id = idLivre(pastasId, `${carimbo(agora)}-e${c.evento}-${motivo}`);
      escolhido = { id, evento: c.evento };
      return join(pastaBackups, `${id}.sqlite`);
    },
    escolhido(): { id: string; evento: number } {
      if (!escolhido) throw new ErroBackup('conferencia', MENSAGENS_BACKUP.conferencia);
      return escolhido;
    },
  };
}

export type OpcoesBackup = {
  /** Pasta visível de cópias (preferência `pastaCopias`); o espelho vai para `<pastaCopias>/<idProjeto>/`. */
  pastaCopias?: string | null;
  /** Padrão: o nome da pasta do projeto. */
  idProjeto?: string;
  agora?: Date;
  /** Bytes livres na pasta (padrão: `fs.statfsSync`); para os testes de disco cheio. */
  espacoLivre?: (pasta: string) => number;
};

/**
 * Backup conferido do banco aberto (`banco` é a conexão de escrita; nenhum lote pode estar no meio, porque é a mesma
 * thread). Com menos de 2× o tamanho do banco livre, falha com `espaco` sem gravar nada. Falha do espelho não invalida
 * o backup: volta em `avisoEspelho`.
 */
export async function criarBackup(
  banco: Banco,
  pastaProjeto: string,
  motivo: MotivoBackup,
  opcoes: OpcoesBackup = {},
): Promise<{ info: BackupInfo; avisoEspelho?: string }> {
  const agora = opcoes.agora ?? new Date();
  const pastaBackups = join(pastaProjeto, PASTA_BACKUPS);
  const pastaEspelho = opcoes.pastaCopias ? join(opcoes.pastaCopias, opcoes.idProjeto ?? basename(pastaProjeto)) : null;
  let registro: Registro;
  try {
    mkdirSync(pastaBackups, { recursive: true });
    conferirEspaco(pastaBackups, tamanhoDoBanco(banco), opcoes.espacoLivre);
    // o evento do nome e do .json sai da própria cópia (revisão da Tarefa 2, I1): o nome nunca fala de um evento que ela
    // não tem, mesmo que um lote entre durante a conferência
    const nome = nomePelaCopia([pastaBackups, pastaEspelho], pastaBackups, agora, motivo);
    // depois da cópia (síncrona de propósito, em backupPara), tudo é assíncrono: o rename com novas tentativas, o .json com
    // o sync do arquivo, a rotação e o espelho não seguram o laço do principal (revisão final da Etapa 4, A-M2)
    const r = await backupPara(banco, nome.provisorio, { conferir: conferirCopia, renomear: renomearAssinc, nomeFinal: nome.final });
    if (!r.integro) throw new ErroBackup('conferencia', MENSAGENS_BACKUP.conferencia);
    const { id, evento } = nome.escolhido();
    registro = { formato: 1, id, criadoEm: agora.toISOString(), evento, motivo, bytes: (await stat(r.destino)).size, sha256: r.sha256, protegido: PROTEGIDOS_PELO_NOME.has(motivo) };
    // queda entre o rename e o .json deixa um .sqlite órfão: limparSobras recria o .json na próxima abertura
    await gravarRegistroAssinc(pastaBackups, registro);
  } catch (e) {
    const erro = comoErroBackup(e);
    registrarErro(`backup ${motivo}`, e === erro ? erro : e);
    throw erro;
  }
  await apagarRotacionados(pastaBackups, agora, registro.id);
  const avisoEspelho = pastaEspelho && opcoes.pastaCopias ? await espelhar(pastaBackups, registro, opcoes.pastaCopias, pastaEspelho, agora) : undefined;
  return avisoEspelho ? { info: paraInfo(registro), avisoEspelho } : { info: paraInfo(registro) };
}

// --- sobras ---------------------------------------------------------------------------------------------------------

/** `.json` de uma cópia órfã que passa na conferência (no próprio processo; órfãs só sobram de uma queda). */
function recriarRegistro(pastaBackups: string, id: string, partes: PartesId): void {
  const c = conferirArquivo(join(pastaBackups, `${id}.sqlite`));
  if (!c.integro || c.evento !== partes.evento) {
    console.error(`[backup] cópia sem .json ${id} não passou na conferência; fica como está`);
    return;
  }
  gravarRegistro(pastaBackups, {
    formato: 1, id, criadoEm: partes.data.toISOString(), evento: c.evento, motivo: partes.motivo, bytes: c.bytes, sha256: c.sha256,
    protegido: PROTEGIDOS_PELO_NOME.has(partes.motivo),
  });
}

/**
 * Antes de qualquer conexão abrir `projeto.sqlite` (abrir o projeto, restaurar): resolve a sobra de uma restauração
 * morta no meio. Com o `.restaurando` e o diário posto de lado, o rename final não aconteceu e o diário é do banco
 * que está no lugar: ele volta para o lado do banco (que o SQLite desfaz ao abrir) e o `.restaurando` sai. Só o
 * diário posto de lado: o rename aconteceu, e ele é do banco antigo; sai sem ser aplicado. Só o `.restaurando`: sai.
 * Em `leitura` nada se grava: com sobra pendente, devolve `false` (a abertura recusa com `sem-acesso` em vez de ler
 * páginas pela metade). Também devolve `false` quando não dá para resolver (arquivo preso, ou um diário no lugar e
 * outro posto de lado ao mesmo tempo).
 */
export function recuperarRestauracaoInterrompida(pastaProjeto: string, modo: 'escrita' | 'leitura'): boolean {
  const banco = join(pastaProjeto, ARQUIVO_BANCO);
  const restaurando = `${banco}.restaurando`;
  const diario = `${banco}-journal`;
  const diarioAParte = `${diario}.restaurando`;
  const temRestaurando = existsSync(restaurando);
  const temDiarioAParte = existsSync(diarioAParte);
  if (!temRestaurando && !temDiarioAParte) return true;
  if (modo === 'leitura') return false;
  try {
    if (temDiarioAParte) {
      if (temRestaurando) {
        if (existsSync(diario)) {
          console.error('[backup] restauração interrompida com um diário no lugar e outro posto de lado; o banco não é aberto');
          return false;
        }
        renomearComTentativas(diarioAParte, diario);
        sincronizarPasta(pastaProjeto);
      } else removerComTentativas(diarioAParte);
    }
    removerComTentativas(restaurando);
    return true;
  } catch (e) {
    registrarErro('restauração interrompida', e);
    return false;
  }
}

/**
 * Ao abrir para escrita, com o banco já aberto: apaga `backups/*.parcial` e o `projeto.sqlite.restaurando` que
 * sobraram de uma queda e recria o `.json` de um `.sqlite` órfão que passe na conferência (a cópia `danificado` nunca
 * é tratada como órfã). O diário posto de lado por uma restauração interrompida é resolvido antes de abrir o banco
 * (`recuperarRestauracaoInterrompida`); se ainda estiver ali, nem ele nem o `.restaurando` são tocados, porque o
 * diário nunca pode voltar para o lado de um banco aberto.
 */
export function limparSobras(pastaProjeto: string): void {
  const banco = join(pastaProjeto, ARQUIVO_BANCO);
  if (existsSync(`${banco}-journal.restaurando`)) console.error('[backup] diário posto de lado com o banco aberto; fica para a próxima abertura');
  else removerComTentativas(`${banco}.restaurando`);
  const pastaBackups = join(pastaProjeto, PASTA_BACKUPS);
  for (const n of lerNomes(pastaBackups)) if (n.endsWith('.parcial')) tentar('sobras', () => removerComTentativas(join(pastaBackups, n)));
  const nomes = new Set(lerNomes(pastaBackups));
  for (const n of nomes) {
    if (!n.endsWith('.sqlite')) continue;
    const id = n.slice(0, -'.sqlite'.length);
    const partes = partesDoId(id);
    if (!partes || partes.motivo === 'danificado' || nomes.has(`${id}.json`)) continue;
    tentar('sobras', () => recriarRegistro(pastaBackups, id, partes));
  }
}

// --- cópia com o projeto fechado ------------------------------------------------------------------------------------

type OpcoesFechado = {
  agora?: Date;
  espacoLivre?: (pasta: string) => number;
  /** Rename dos passos 2 e 3 da restauração (padrão: `renomearComTentativas`); para os testes de falha no rename. */
  renomear?: (de: string, para: string) => void;
};

/**
 * Cópia por uma conexão aberta só para ela (`VACUUM INTO`); `null` quando o banco não abre ou não se lê (então vale a
 * cópia crua). Banco em uso por outro processo é recusado: copiar o arquivo enquanto alguém grava não serve.
 */
async function copiaPorConexao(arquivoBanco: string, pastaBackups: string, agora: Date, espacoLivre: OpcoesFechado['espacoLivre']): Promise<Registro | null> {
  const motivo = 'antes-restauracao';
  let banco: Banco;
  try {
    banco = abrirBanco(arquivoBanco, { somenteLeitura: true });
  } catch (e) {
    const recusa = recusaDoBanco(e);
    if (recusa) throw recusa;
    return null;
  }
  try {
    let tamanho: number;
    try {
      ultimoEvento(banco); // o banco se lê (senão, a cópia crua); o evento do nome sai da própria cópia
      tamanho = tamanhoDoBanco(banco);
    } catch (e) {
      const recusa = recusaDoBanco(e);
      if (recusa) throw recusa;
      return null;
    }
    conferirEspaco(pastaBackups, tamanho, espacoLivre);
    const nome = nomePelaCopia([pastaBackups], pastaBackups, agora, motivo);
    let r: { integro: boolean; sha256: string; destino: string };
    try {
      r = await backupPara(banco, nome.provisorio, { conferir: conferirCopia, renomear: renomearComTentativas, nomeFinal: nome.final });
    } catch (e) {
      // a conexão já leu o banco: o que falha aqui é gravar a cópia (o `.parcial`), não acessar o banco. Só banco em uso
      // continua `em-uso`, e banco danificado no meio da cópia continua levando à cópia crua; disco cheio é `espaco`
      const tipo = classificarFalhaDoBanco(e);
      if (tipo === 'danificado') return null;
      if (tipo === 'em-uso') throw new ErroBackup('disco', MENSAGENS_BACKUP.emUso);
      const comum = comoErroBackup(e);
      if (comum.codigo === 'espaco') throw comum;
      registrarErro('antes-restauracao', e);
      throw new ErroBackup('disco', MENSAGENS_BACKUP.antesRestauracao);
    }
    if (!r.integro) return null;
    const { id, evento } = nome.escolhido();
    const registro: Registro = { formato: 1, id, criadoEm: agora.toISOString(), evento, motivo, bytes: statSync(r.destino).size, sha256: r.sha256, protegido: true };
    gravarRegistro(pastaBackups, registro);
    return registro;
  } finally {
    banco.fechar();
  }
}

/** Cópia crua do arquivo como `<data>-e0-danificado`, protegida, sem conferência; `sha256` do arquivo bruto. */
function copiaCrua(arquivoBanco: string, pastaBackups: string, agora: Date, espacoLivre: OpcoesFechado['espacoLivre']): Registro {
  conferirEspaco(pastaBackups, statSync(arquivoBanco).size, espacoLivre);
  const id = idLivre([pastaBackups], `${carimbo(agora)}-e0-danificado`);
  const { sha256, bytes } = sha256DoArquivoSync(arquivoBanco);
  copiarConferindo(arquivoBanco, join(pastaBackups, `${id}.sqlite`), sha256);
  sincronizarPasta(pastaBackups);
  const registro: Registro = { formato: 1, id, criadoEm: agora.toISOString(), evento: 0, motivo: 'danificado', bytes, sha256, protegido: true };
  gravarRegistro(pastaBackups, registro);
  return registro;
}

/**
 * Cópia do banco do projeto fechado, para a restauração: `antes-restauracao` por uma conexão só de leitura; se o banco
 * não abre (ou o motivo pedido é `danificado`), cópia crua `danificado`. O `projeto.sqlite-journal` que existir é
 * copiado junto (`<id>.sqlite-journal`): com ele, a cópia crua volta ao estado de antes da transação interrompida.
 */
export async function copiarBancoFechado(pastaProjeto: string, motivo: 'antes-restauracao' | 'danificado', opcoes: OpcoesFechado = {}): Promise<BackupInfo> {
  const agora = opcoes.agora ?? new Date();
  const arquivoBanco = join(pastaProjeto, ARQUIVO_BANCO);
  const pastaBackups = join(pastaProjeto, PASTA_BACKUPS);
  try {
    mkdirSync(pastaBackups, { recursive: true });
    let registro = motivo === 'antes-restauracao' ? await copiaPorConexao(arquivoBanco, pastaBackups, agora, opcoes.espacoLivre) : null;
    registro ??= copiaCrua(arquivoBanco, pastaBackups, agora, opcoes.espacoLivre);
    const diario = `${arquivoBanco}-journal`;
    if (existsSync(diario)) copiarConferindo(diario, join(pastaBackups, `${registro.id}.sqlite-journal`), null);
    return paraInfo(registro);
  } catch (e) {
    const comum = comoErroBackup(e);
    registrarErro(`cópia ${motivo}`, e === comum ? comum : e);
    // o projeto está fechado para restaurar: "o trabalho continua" seria falso. Falha ao gravar a cópia (o `.parcial`
    // da cópia crua ou do diário) diz isso, com o espaço livre como o motivo mais provável
    if (comum.message === MENSAGENS_BACKUP.disco) throw new ErroBackup('disco', MENSAGENS_BACKUP.gravarCopia);
    throw comum;
  }
}

// --- banco montado fora do projeto ----------------------------------------------------------------------------------

export type OpcoesGuardar = {
  /** O SHA-256 que a cópia tem de ter (o anotado ao fim da conferência da reconstrução). */
  sha256?: string;
  agora?: Date;
  espacoLivre?: (pasta: string) => number;
};

/**
 * Guarda como backup protegido um banco que já está num arquivo fora do projeto (v1.9: o banco montado pela
 * reconstrução, `reconstrucao`, que `reconstruir.substituir` guarda antes de restaurá-lo; contrato 3.5 e 4). Com 2× o
 * tamanho livre, copia para `<id>.sqlite.parcial` (`<data>-e<evento>-reconstrucao`), faz o fsync e confere a cópia numa
 * thread à parte (`integrity_check`, último evento e SHA-256): só com `ok`, o último evento igual a `evento` e, com
 * `sha256`, o SHA-256 igual, ela ganha o nome final e o `.json` (protegido). Sem rotação nem espelho (como o
 * `antes-restauracao`). Qualquer falha não deixa nada em `backups/` e sobe como `ErroBackup`.
 */
export async function guardarComoBackup(pastaProjeto: string, arquivo: string, motivo: 'reconstrucao', evento: number, opcoes: OpcoesGuardar = {}): Promise<BackupInfo> {
  const agora = opcoes.agora ?? new Date();
  const pastaBackups = join(pastaProjeto, PASTA_BACKUPS);
  let sobra: string | null = null;
  try {
    mkdirSync(pastaBackups, { recursive: true });
    conferirEspaco(pastaBackups, statSync(arquivo).size, opcoes.espacoLivre);
    const id = idLivre([pastaBackups], `${carimbo(agora)}-e${evento}-${motivo}`);
    const final = join(pastaBackups, `${id}.sqlite`);
    const parcial = `${final}.parcial`;
    sobra = parcial;
    removerComTentativas(parcial);
    // antivírus ou indexador segurando o arquivo: novas tentativas, sem segurar o laço
    await copiarAssinc(arquivo, parcial);
    sincronizarArquivo(parcial);
    const c = await conferirCopia(parcial);
    if (!c.integro || c.evento !== evento || (opcoes.sha256 !== undefined && c.sha256 !== opcoes.sha256))
      throw new ErroBackup('conferencia', MENSAGENS_BACKUP.conferencia);
    if (existsSync(final)) throw new ErroBackup('disco', MENSAGENS_BACKUP.disco);
    renomearComTentativas(parcial, final);
    sobra = final;
    sincronizarPasta(pastaBackups);
    const registro: Registro = { formato: 1, id, criadoEm: agora.toISOString(), evento, motivo, bytes: c.bytes, sha256: c.sha256, protegido: true };
    gravarRegistro(pastaBackups, registro);
    sobra = null;
    return paraInfo(registro);
  } catch (e) {
    const resto = sobra;
    if (resto) tentar(`backup ${motivo}`, () => removerComTentativas(resto));
    const erro = comoErroBackup(e);
    registrarErro(`backup ${motivo}`, e === erro ? erro : e);
    throw erro;
  }
}

// --- restaurar e exportar -------------------------------------------------------------------------------------------

/** O registro do backup `id` (validado pela regex e resolvido contra a lista, nunca concatenado cru). */
function resolver(pastaBackups: string, id: string): Registro {
  if (typeof id !== 'string' || !ID_BACKUP.test(id)) throw new ErroBackup('invalido', MENSAGENS_BACKUP.naoEncontrado);
  const r = registrosDaPasta(pastaBackups).find((x) => x.id === id);
  if (!r) throw new ErroBackup('invalido', MENSAGENS_BACKUP.naoEncontrado);
  return r;
}

function shaDoArquivo(caminho: string): string {
  try {
    return sha256DoArquivoSync(caminho).sha256;
  } catch (e) {
    throw comoErroBackup(e);
  }
}

/** Backup que pode ser restaurado: existe na lista, não é `danificado` e o SHA-256 do arquivo confere com o `.json`. */
function conferirEscolhido(pastaBackups: string, id: string): Registro {
  const r = resolver(pastaBackups, id);
  if (r.motivo === 'danificado') throw new ErroBackup('invalido', MENSAGENS_BACKUP.danificado);
  if (shaDoArquivo(join(pastaBackups, `${r.id}.sqlite`)) !== r.sha256) throw new ErroBackup('conferencia', MENSAGENS_BACKUP.shaDiferente);
  return r;
}

/** Confere, sem mexer em nada, se o backup `id` pode ser restaurado (para recusar antes de fechar o projeto). */
export async function conferirBackup(pastaProjeto: string, id: string): Promise<BackupInfo> {
  return paraInfo(conferirEscolhido(join(pastaProjeto, PASTA_BACKUPS), id));
}

/** Linha de `diario/restauracoes.log` (só acréscimo): `<ISO>\t<autor>\t<id do backup>\t<id do antes-restauracao>`. */
function registrarRestauracao(pastaProjeto: string, agora: Date, autor: string, id: string, idAntes: string): void {
  // tabulação e quebra de linha no nome quebrariam a linha do registro
  const nome = autor.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  const linha = `${agora.toISOString()}\t${nome}\t${id}\t${idAntes}\n`;
  try {
    const pasta = join(pastaProjeto, 'diario');
    mkdirSync(pasta, { recursive: true });
    const fd = openSync(join(pasta, 'restauracoes.log'), 'a');
    try {
      writeSync(fd, linha);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch (e) {
    registrarErro('restauracoes.log', e); // a restauração já aconteceu: a falha do registro não a desfaz
  }
}

/** Diário sem banco ao lado (banco ausente): guardado em `backups/` antes de sair do lugar. */
function guardarDiarioSemBanco(pastaBackups: string, diario: string, agora: Date): void {
  mkdirSync(pastaBackups, { recursive: true });
  const base = `${carimbo(agora)}-diario-sem-banco`;
  const existentes = new Set(lerNomes(pastaBackups));
  let nome = `${base}.sqlite-journal`;
  for (let k = 2; existentes.has(nome); k++) nome = `${base}-${k}.sqlite-journal`;
  copiarConferindo(diario, join(pastaBackups, nome), null);
}

/**
 * Restaura o backup `id` com o projeto fechado (contrato 3.5): confere o backup (antes de mexer em qualquer coisa),
 * faz o `antes-restauracao` (ou a cópia `danificado`; pulado sem `projeto.sqlite`), copia o backup para
 * `projeto.sqlite.restaurando` com fsync e confere de novo o SHA-256, põe de lado o diário do banco antigo, renomeia
 * por cima de `projeto.sqlite` e acrescenta a linha em `diario/restauracoes.log`. Reabrir e zerar a pilha ficam com
 * quem chama. Uma queda em qualquer ponto deixa o banco de antes ou o restaurado, nunca misturado (ver
 * `recuperarRestauracaoInterrompida`, que quem abre o projeto chama antes de abrir o banco).
 */
export async function restaurarBackup(
  pastaProjeto: string,
  id: string,
  autor: string,
  opcoes: OpcoesFechado = {},
): Promise<{ antes: BackupInfo | null }> {
  const agora = opcoes.agora ?? new Date();
  const pastaBackups = join(pastaProjeto, PASTA_BACKUPS);
  const escolhido = conferirEscolhido(pastaBackups, id);
  // a cópia antes-restauracao abre o banco: uma restauração anterior morta no meio se resolve antes
  if (!recuperarRestauracaoInterrompida(pastaProjeto, 'escrita')) throw new ErroBackup('sem-acesso', MENSAGENS_BACKUP.semAcesso);
  const arquivoBanco = join(pastaProjeto, ARQUIVO_BANCO);
  const diario = `${arquivoBanco}-journal`;

  // 1. cópia do banco atual
  let antes: BackupInfo | null = null;
  if (existsSync(arquivoBanco)) antes = await copiarBancoFechado(pastaProjeto, 'antes-restauracao', { agora, ...(opcoes.espacoLivre ? { espacoLivre: opcoes.espacoLivre } : {}) });
  else if (existsSync(diario)) {
    try {
      guardarDiarioSemBanco(pastaBackups, diario, agora);
    } catch (e) {
      throw comoErroBackup(e);
    }
  }

  // 2 e 3. cópia conferida ao lado do banco, e o rename por cima
  const restaurando = `${arquivoBanco}.restaurando`;
  const diarioAParte = `${diario}.restaurando`;
  const renomear = opcoes.renomear ?? renomearComTentativas;
  // o diário ficou posto de lado sem o rename final: o .restaurando tem de ficar, senão a recuperação toma o diário
  // pelo do banco antigo já trocado e o apaga (o par .restaurando + diário de lado diz "rename não feito")
  let diarioPresoDeLado = false;
  try {
    removerComTentativas(restaurando);
    // antivírus ou indexador segurando o backup recém-conferido: novas tentativas (contrato 3.5), sem segurar o laço
    await copiarAssinc(join(pastaBackups, `${escolhido.id}.sqlite`), restaurando);
    sincronizarArquivo(restaurando);
    if (sha256DoArquivoSync(restaurando).sha256 !== escolhido.sha256) throw new ErroBackup('conferencia', MENSAGENS_BACKUP.shaDiferente);
    // o diário do banco antigo nunca fica ao lado do restaurado (o SQLite o aplicaria ao banco novo); a cópia dele já
    // está com o antes-restauracao/danificado
    const temDiario = existsSync(diario);
    if (temDiario) renomear(diario, diarioAParte);
    try {
      renomear(restaurando, arquivoBanco);
    } catch (e) {
      if (temDiario) {
        try {
          renomear(diarioAParte, diario);
        } catch (volta) {
          diarioPresoDeLado = true;
          registrarErro('restauração (volta do diário)', volta);
        }
      }
      throw e;
    }
    sincronizarPasta(pastaProjeto);
    if (temDiario) tentar('restauração', () => removerComTentativas(diarioAParte));
  } catch (e) {
    if (!diarioPresoDeLado) tentar('restauração', () => removerComTentativas(restaurando));
    const erro = comoErroBackup(e);
    registrarErro('restauração', e === erro ? erro : e);
    throw erro;
  }

  // 4. registro
  registrarRestauracao(pastaProjeto, agora, autor, escolhido.id, antes?.id ?? '');
  return { antes };
}

/**
 * Copia o arquivo do backup `id` para `destino` (escolhido no diálogo do principal, ou o gancho de teste). A gravação
 * segue a regra dos arquivos exportados (contrato 4, "Nome de arquivo exportado", v1.9): a cópia assíncrona vai para
 * `<destino>.parcial` e só então ganha o nome final, por um rename com novas tentativas assíncronas; numa falha, o
 * `.parcial` sai e um arquivo anterior com o mesmo nome fica intacto. `copiar` troca a cópia (para os testes de falha).
 */
export async function exportarBackup(
  pastaProjeto: string,
  id: string,
  destino: string,
  opcoes: { copiar?: (de: string, para: string) => Promise<void> } = {},
): Promise<void> {
  const pastaBackups = join(pastaProjeto, PASTA_BACKUPS);
  const r = resolver(pastaBackups, id);
  // a cópia danificado só vale com o diário ao lado: exportada sozinha, enganaria
  if (r.motivo === 'danificado') throw new ErroBackup('invalido', MENSAGENS_BACKUP.exportarDanificado);
  const origem = join(pastaBackups, `${r.id}.sqlite`);
  const copiar = opcoes.copiar ?? copiarAssinc;
  try {
    await gravarComParcial(destino, (parcial) => copiar(origem, parcial));
  } catch (e) {
    registrarErro('exportar', e);
    throw new ErroBackup('disco', 'Não foi possível exportar o backup.');
  }
}
