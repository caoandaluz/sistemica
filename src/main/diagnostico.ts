// Diagnóstico (contrato 4, v1.10; E4): o zip que o pesquisador manda ao desenvolvedor quando algo dá errado. Leva
// `diagnostico.json` (versões, sistema e, com um projeto aberto, só números e estados) e, do projeto aberto, os registros
// do diário (`erros.log`, `erros.log.1`, `restauracoes.log`); sem projeto aberto, os da última abertura que falhou nesta
// sessão (`ultimaFalhaAbertura`, só o id e o código do erro). Nunca leva texto de comentário, transcrição, citação,
// anotação, nome do usuário, preferências, caminho de arquivo nem nome de código: o JSON é montado campo a campo, e da
// linha de `restauracoes.log` sai o nome de quem restaurou. As contagens e a cadeia são lidas numa cópia instantânea
// (`VACUUM INTO`), como as exportações, numa pasta `sistemica-trabalho-<pid>-` (que a varredura da partida e da saída
// também apaga) apagada no fim em qualquer caso; o `quick_check` roda na conexão do projeto, porque a cópia é reescrita
// página a página e não diria nada do arquivo do projeto. Se ler os números falhar, o zip sai assim mesmo, com eles
// nulos e `leitura: 'falhou'`. Funciona sem projeto, com projeto aberto e em só leitura (nada é gravado na pasta do
// projeto).
import { existsSync, readFileSync, rmSync, statfsSync } from 'node:fs';
import { release, totalmem } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { app } from 'electron';
import yazl from 'yazl';
import { dataLocal } from '../compartilhado/datas';
import type { Diagnostico, VideoId } from '../compartilhado/tipos';
import { ID_BACKUP, listarBackups } from './backup/backups';
import { abrirBanco, copiaInstantanea, type Banco } from './db/abrir';
import type { Filtro } from './exportar/canais';
import { conferirCadeia } from './projeto/checagens';
import { pastaDoTrabalho } from './trabalho/temporarios';

/** O filtro do diálogo de salvar do diagnóstico. */
export const FILTRO_DIAGNOSTICO: Filtro = { name: 'Diagnóstico do Sistemica', extensions: ['zip'] };

/** A mensagem quando o diagnóstico não pôde ser montado (antes do diálogo). */
export const MENSAGEM_DIAGNOSTICO = 'Não foi possível montar o diagnóstico. Feche e abra o programa e tente de novo.';

/** `Sistemica - diagnostico - AAAA-MM-DD` (sem extensão; a data no fuso local). */
export function nomeSugeridoDiagnostico(agora: Date): string {
  return `Sistemica - diagnostico - ${dataLocal(agora)}`;
}

/** A última abertura de projeto que falhou nesta sessão: o id, o código `erro` da resposta e a pasta (para o diário). */
export type FalhaAbertura = { idProjeto: string; erro: string; pasta: string };

/** O projeto aberto, como o principal o tem (`ProjetoAberto` serve); `idProjeto` e os vídeos, se o principal souber. */
export type ProjetoDoDiagnostico = {
  pasta: string;
  banco: Banco;
  somenteLeitura: boolean;
  motivo?: string;
  idProjeto?: string;
  videoDisponivel?: Record<VideoId, boolean>;
};

type Registro = { nome: string; dados: Buffer };
type Numeros = Pick<NonNullable<Diagnostico['projeto']>, 'comentarios' | 'aplicacoes' | 'lotes' | 'ultimoEvento' | 'cadeia'>;

const ID_PROJETO = /^[a-z0-9-]{8,64}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const MIB = 1024 * 1024;
const GIB = 1024 * MIB;
/** Os registros do diário que vão no zip, na ordem; só os que existem. */
const REGISTROS = ['erros.log', 'erros.log.1', 'restauracoes.log'] as const;

const numero = (b: Banco, sql: string): number => Number(Object.values(b.prepare(sql).get() as Record<string, unknown>)[0] ?? 0);

/** Só a classe do erro, para o console (a mensagem pode citar caminho). */
const classe = (e: unknown): string => {
  const n = (e as { name?: unknown } | null)?.name;
  return typeof n === 'string' ? n : 'falha sem classe';
};

function versaoSqlite(): string {
  const db = new DatabaseSync(':memory:');
  try {
    return String((db.prepare('SELECT sqlite_version() AS v').get() as { v: unknown }).v);
  } finally {
    db.close();
  }
}

/** O `idProjeto` do manifesto, só se tiver o formato de id (nunca outro texto do arquivo). */
function idDoManifesto(pasta: string): string | null {
  try {
    const m = JSON.parse(readFileSync(join(pasta, 'manifesto.json'), 'utf8').replace(/^﻿/, '')) as { idProjeto?: unknown };
    return typeof m.idProjeto === 'string' && ID_PROJETO.test(m.idProjeto) ? m.idProjeto : null;
  } catch {
    return null;
  }
}

function espacoLivreMiB(pasta: string): number | null {
  try {
    const s = statfsSync(pasta);
    return Math.floor((Number(s.bavail) * Number(s.bsize)) / MIB);
  } catch {
    return null;
  }
}

function quickCheck(b: Banco): 'ok' | 'falhou' {
  try {
    const r = b.prepare('PRAGMA quick_check').all() as { quick_check?: unknown }[];
    return r.length === 1 && r[0]?.quick_check === 'ok' ? 'ok' : 'falhou';
  } catch {
    return 'falhou';
  }
}

/** `user_version` (do cabeçalho, na conexão do projeto); `null` se nem isso se lê. */
function versaoDoBanco(b: Banco): number | null {
  try {
    return Number(b.pragma('user_version') ?? 0);
  } catch {
    return null;
  }
}

/** Os números lidos do banco `b` (a cópia instantânea, ou a conexão do projeto se a cópia não saiu). */
function numerosDoBanco(b: Banco): Numeros {
  return {
    comentarios: numero(b, 'SELECT count(*) FROM comentario'),
    aplicacoes: numero(b, 'SELECT count(*) FROM aplicacao WHERE ativa = 1'),
    lotes: numero(b, 'SELECT count(*) FROM lote'),
    ultimoEvento: numero(b, 'SELECT coalesce(max(n), 0) FROM evento'),
    cadeia: conferirCadeia(b).ok ? 'ok' : 'quebrada',
  };
}

/**
 * Lê os números do projeto numa cópia instantânea, numa pasta `sistemica-trabalho-<pid>-` dentro de `base` (padrão: a
 * temporária do sistema; nunca a pasta do projeto), apagada aqui mesmo em qualquer caso; uma que fique presa sai na
 * varredura da saída ou da próxima partida. Se a cópia não sair (disco cheio, banco que o `VACUUM INTO` não lê), lê na
 * própria conexão. Se a leitura falhar, `null`: o diagnóstico sai sem os números. Tudo síncrono: o projeto não fecha no
 * meio.
 */
function lerNumeros(p: ProjetoDoDiagnostico, base?: string): Numeros | null {
  let pasta: string | null = null;
  let copia: Banco | null = null;
  try {
    try {
      pasta = pastaDoTrabalho(base);
      const arquivo = join(pasta, 'diagnostico-copia.sqlite');
      copiaInstantanea(p.banco, arquivo);
      copia = abrirBanco(arquivo, { somenteLeitura: true });
    } catch (e) {
      console.error(`[diagnostico.exportar] cópia instantânea não saiu: ${classe(e)}`);
    }
    try {
      return numerosDoBanco(copia ?? p.banco);
    } catch (e) {
      console.error(`[diagnostico.exportar] leitura dos números falhou: ${classe(e)}`);
      return null;
    }
  } finally {
    try {
      copia?.fechar();
    } catch {
      /* já fechada */
    }
    if (pasta) {
      try {
        rmSync(pasta, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
      } catch (e) {
        // presa: a varredura dos temporários (o prefixo leva o pid) a apaga na saída ou na próxima partida
        console.error(`[diagnostico.exportar] pasta da cópia não saiu agora: ${classe(e)}`);
      }
    }
  }
}

/** `restauracoes.log` sem o nome de quem restaurou: `<ISO>\t-\t<id do backup>\t<id do antes-restauracao>`. */
export function restauracoesSemNome(texto: string): string {
  const linhas = texto.split('\n');
  const fim = linhas[linhas.length - 1] === '' ? linhas.pop() : undefined;
  const saida = linhas.map((l) => {
    const campos = l.replace(/\r$/, '').split('\t');
    const [quando] = campos;
    const id = campos[campos.length - 2];
    const idAntes = campos[campos.length - 1];
    if (campos.length < 4 || !quando || !ISO.test(quando) || !id || !idAntes || !ID_BACKUP.test(id) || !ID_BACKUP.test(idAntes)) return '(linha fora do formato)';
    return `${quando}\t-\t${id}\t${idAntes}`;
  });
  return saida.join('\n') + (fim !== undefined ? '\n' : '');
}

/** Os registros do diário da pasta `pasta` que existirem, com o `restauracoes.log` sem o nome de quem restaurou. */
function registrosDoDiario(pasta: string): Registro[] {
  const registros: Registro[] = [];
  for (const nome of REGISTROS) {
    const arquivo = join(pasta, 'diario', nome);
    if (!existsSync(arquivo)) continue;
    let dados: Buffer;
    try {
      dados = readFileSync(arquivo);
    } catch {
      continue; // preso por outro programa: vai sem ele
    }
    registros.push({ nome: `diario/${nome}`, dados: nome === 'restauracoes.log' ? Buffer.from(restauracoesSemNome(dados.toString('utf8')), 'utf8') : dados });
  }
  return registros;
}

/** O projeto aberto, já lido (a leitura do banco acontece aqui, toda síncrona). */
function lerProjeto(p: ProjetoDoDiagnostico, base?: string): NonNullable<Diagnostico['projeto']> {
  const numeros = lerNumeros(p, base);
  let backups: NonNullable<Diagnostico['projeto']>['backups'] = [];
  try {
    backups = listarBackups(p.pasta).map((b) => ({ motivo: b.motivo, evento: b.evento, bytes: b.bytes }));
  } catch {
    /* pasta de backups ilegível: o diagnóstico sai sem a lista */
  }
  return {
    idProjeto: p.idProjeto ?? idDoManifesto(p.pasta),
    userVersion: versaoDoBanco(p.banco),
    somenteLeitura: p.somenteLeitura,
    motivoSomenteLeitura: p.somenteLeitura ? (p.motivo ?? null) : null,
    comentarios: numeros?.comentarios ?? null,
    aplicacoes: numeros?.aplicacoes ?? null,
    lotes: numeros?.lotes ?? null,
    ultimoEvento: numeros?.ultimoEvento ?? null,
    cadeia: numeros?.cadeia ?? null,
    quickCheck: numeros ? quickCheck(p.banco) : null,
    leitura: numeros ? 'ok' : 'falhou',
    videos: { L: videoDisponivel(p, 'L'), E: videoDisponivel(p, 'E') },
    backups,
    espacoLivreMiB: espacoLivreMiB(p.pasta),
  };
}

/** O conteúdo de `diagnostico.json` (o projeto já lido; a função não toca no banco). */
function montarJson(agora: Date, ultimaFalhaAbertura: Diagnostico['ultimaFalhaAbertura'], projeto: Diagnostico['projeto']): Diagnostico {
  return {
    formato: 1,
    geradoEm: agora.toISOString(),
    programa: app.getVersion(),
    electron: process.versions.electron ?? null,
    sqlite: versaoSqlite(),
    sistema: process.platform,
    arquitetura: process.arch,
    versaoSistema: release(),
    memoriaGiB: Math.round((totalmem() / GIB) * 10) / 10,
    idioma: app.getLocale(),
    ultimaFalhaAbertura,
    projeto,
  };
}

/**
 * Os bytes do zip do diagnóstico: `diagnostico.json` e os registros do diário que existirem, do projeto aberto ou, sem
 * ele, do projeto da última abertura que falhou. Lê o banco antes de qualquer espera (o projeto pode fechar depois);
 * nunca grava na pasta do projeto. `pastaTemporaria`: onde fica a pasta da cópia instantânea (padrão: a do sistema).
 */
export async function montarDiagnostico(o: {
  projeto: ProjetoDoDiagnostico | null;
  agora: Date;
  ultimaFalhaAbertura?: FalhaAbertura | null;
  pastaTemporaria?: string;
}): Promise<Uint8Array> {
  const falha = o.ultimaFalhaAbertura ?? null;
  const projeto = o.projeto ? lerProjeto(o.projeto, o.pastaTemporaria) : null;
  const registros = o.projeto ? registrosDoDiario(o.projeto.pasta) : falha ? registrosDoDiario(falha.pasta) : [];
  const ultimaFalhaAbertura = falha ? { idProjeto: falha.idProjeto, erro: falha.erro } : null;

  const zip = new yazl.ZipFile();
  const mtime = o.agora;
  zip.addBuffer(Buffer.from(`${JSON.stringify(montarJson(o.agora, ultimaFalhaAbertura, projeto), null, 2)}\n`, 'utf8'), 'diagnostico.json', { compress: true, mtime });
  for (const r of registros) zip.addBuffer(r.dados, r.nome, { compress: true, mtime });
  zip.end();
  const partes: Buffer[] = [];
  for await (const parte of zip.outputStream) partes.push(parte as Buffer);
  return new Uint8Array(Buffer.concat(partes));
}

function videoDisponivel(p: ProjetoDoDiagnostico, v: VideoId): boolean {
  if (p.videoDisponivel) return p.videoDisponivel[v] === true;
  return existsSync(join(p.pasta, 'midia', `video-${v}.mp4`));
}
