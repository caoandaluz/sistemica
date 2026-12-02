// Trabalho `pacote-projeto` (contrato 1.5, "Pacote com o trabalho", e 4, v1.9; D4 = A): roda na thread dos trabalhos
// fora da janela e é o único que grava em fluxo, no `.parcial` cujo caminho o principal passa (o principal é dono do
// `.parcial`, da cópia instantânea e da pasta do trabalho, e dá o nome final). Antes de gravar qualquer byte, confere
// tudo o que faria o pacote não reabrir: a cópia instantânea do banco (até 512 MiB, `integrity_check`, cadeia de hash),
// o manifesto do projeto, os tamanhos da origem e dos vídeos, o teto total do pacote e o espaço livre na pasta de
// destino. Depois monta o zip na ordem do contrato (`manifesto.json`, `origem/*`, `midia/*` só com os vídeos,
// `trabalho/info.json`, `trabalho/projeto.sqlite`), com os vídeos sem compressão e o resto com deflate, e confere o
// SHA-256 de cada arquivo da origem e de cada vídeo contra o manifesto enquanto o lê. O banco vivo nunca é lido como
// arquivo (A2): o que vai em `trabalho/projeto.sqlite` é a cópia instantânea da pasta do trabalho. Recusa volta como dado
// (`{ recusa }`, em português, sem texto de comentário): da thread só atravessam a classe e o código de um erro.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, type ReadStream, type WriteStream } from 'node:fs';
import { readFile, stat, statfs } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline as encadear, PassThrough, Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import yazl from 'yazl';
import { ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { VideoId } from '../../compartilhado/tipos';
import { lerMarca, type Marca } from '../../exportar/modelo';
import { Manifesto } from '../../origem/manifesto';
import { abrirBanco, sincronizarArquivo } from '../db/abrir';
import { ErroCancelado, pararSeCancelado, type CtxTrabalho } from '../trabalho/erros';
import { conferirEstruturaDoBanco } from './bancoTrazido';
import { conferirCadeia } from './checagens';
import { mensagemVideoIndisponivel, NOME_COPIA_PACOTE, TrabalhoPacoteZ, type ResultadoPacote } from './exportarPacote-entrada';
import { ARQUIVOS_ORIGEM, InfoPacoteZ, TETOS } from './pacote-formato';

const MiB = 1024 * 1024;
/** Intervalo mínimo entre dois avisos de progresso enquanto o zip é gravado. */
const PROGRESSO_MS = 100;

export const MENSAGENS_PACOTE = {
  banco: 'O banco do projeto passa de 512 MiB, o teto do pacote. O pacote não foi gerado.',
  integridade: 'A cópia do banco do projeto não passou na conferência de integridade. O pacote não foi gerado.',
  cadeia: 'O registro de mudanças deste projeto não confere; um pacote feito agora não reabriria. Restaure um backup antes de exportar.',
  manifesto: 'O arquivo de descrição deste projeto (manifesto.json) está ausente ou foi alterado. O pacote não foi gerado.',
  origem: (nome: string) => `O arquivo origem/${nome} deste projeto não confere com o manifesto. O pacote não foi gerado.`,
  tetoOrigem: (nome: string) => `O arquivo origem/${nome} deste projeto passa do teto de 64 MiB do pacote. O pacote não foi gerado.`,
  tetoVideo: (v: VideoId) => `O vídeo ${ROTULO_VIDEO[v]} deste projeto passa do teto de 2 GiB do pacote. Exporte o pacote sem os vídeos.`,
  video: (v: VideoId) => `O vídeo ${ROTULO_VIDEO[v]} deste projeto não confere com o manifesto. Exporte o pacote sem os vídeos.`,
  copia: 'A cópia do banco mudou durante a exportação. Tente de novo.',
  total: (comVideos: boolean) => `O pacote passaria do teto de 3 GiB. ${comVideos ? 'Exporte o pacote sem os vídeos.' : 'O pacote não foi gerado.'}`,
  espaco: (bytes: number) => `Falta espaço livre na pasta escolhida: o pacote precisa de cerca de ${Math.ceil(bytes / 1_000_000)} MB.`,
} as const;

/** O que o trabalho recebe: a pasta do projeto (só para os arquivos de origem e os vídeos), a cópia e o `.parcial`. */
export type OpcoesPacote = { pastaProjeto: string; copiaBanco: string; destinoParcial: string; comVideos: boolean; versao: string; exportadoEm: string };

/** Para os testes: quanto há de livre numa pasta (padrão: `statfs`). */
export type DependenciasPacote = { espacoLivre?: (pasta: string) => Promise<number> };

/** Recusa em português que nasce dentro da thread; vira `{ recusa }` (dado), nunca atravessa como erro. */
class ErroRecusa extends Error {}

/**
 * Um arquivo do projeto (manifesto, origem, vídeo) que não se lê (revisão dos Steps 1 a 3, M3): o principal mostra
 * "Não foi possível ler os arquivos do projeto", e não a mensagem do destino. Atravessa a thread pela classe e pelo código.
 */
export class ErroLeitura extends Error {
  override name = 'ErroLeitura';
  readonly code = 'ELEITURA';
  constructor() {
    super('Um arquivo do projeto não se lê.');
  }
}

/** Marca um erro de leitura de um arquivo do projeto (os da recusa e do cancelamento passam como estão). */
function deLeitura(e: unknown): unknown {
  return e instanceof ErroRecusa || e instanceof ErroCancelado || e instanceof ErroLeitura ? e : new ErroLeitura();
}

type Entrada =
  | { nome: string; dados: Buffer }
  | { nome: string; arquivo: string; bytes: number; sha256: string | null; comprimir: boolean; recusa: string };

/**
 * Os tetos do contrato 1.5 que a volta confere, conferidos já na ida: a cópia do banco até 512 MiB e o pacote inteiro
 * (descompactado) até 3 GiB. `null` quando passa.
 */
export function recusaPorTamanho(t: { banco: number; total: number }, comVideos: boolean): string | null {
  if (t.banco > TETOS.banco) return MENSAGENS_PACOTE.banco;
  if (t.total > TETOS.total) return MENSAGENS_PACOTE.total(comVideos);
  return null;
}

/** A cópia instantânea: `integrity_check`, a cadeia de hash e a marca (o último evento e o hash dele). */
function conferirCopia(copia: string): { marca: Marca } | { recusa: string } {
  const b = abrirBanco(copia, { somenteLeitura: true });
  try {
    const linhas = b.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[];
    if (linhas.length !== 1 || linhas[0]?.integrity_check !== 'ok') return { recusa: MENSAGENS_PACOTE.integridade };
    // a parte barata da conferência que a volta faz no banco trazido (revisão dos Steps 1 a 3, M5): um banco fora da
    // estrutura do programa é recusado aqui, e não no outro computador
    const estrutura = conferirEstruturaDoBanco(b, {}, 'O banco do projeto');
    if (!estrutura.ok) return { recusa: `${estrutura.motivo} O pacote não foi gerado.` };
    if (!conferirCadeia(b).ok) return { recusa: MENSAGENS_PACOTE.cadeia };
    return { marca: lerMarca(b) };
  } finally {
    b.fechar();
  }
}

/** Tamanho de um arquivo comum, ou `null` se não existe (ou não é arquivo). */
async function tamanhoDe(arquivo: string): Promise<number | null> {
  try {
    const s = await stat(arquivo);
    return s.isFile() ? s.size : null;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw deLeitura(e);
  }
}

/** Os bytes do `manifesto.json` do projeto, se ele passa no esquema e é deste projeto; senão `null`. */
async function lerManifesto(pasta: string, idProjeto: string): Promise<{ bytes: Buffer; m: Manifesto } | null> {
  const arquivo = join(pasta, 'manifesto.json');
  const tam = await tamanhoDe(arquivo);
  if (tam === null || tam > TETOS.manifesto) return null;
  const bytes = await readFile(arquivo).catch((e: unknown) => Promise.reject(deLeitura(e)));
  let dados: unknown;
  try {
    dados = JSON.parse(bytes.toString('utf8').replace(/^﻿/, ''));
  } catch {
    return null;
  }
  const r = Manifesto.safeParse(dados);
  if (!r.success || r.data.idProjeto !== idProjeto) return null;
  return { bytes, m: r.data };
}

/** Os arquivos da origem e (com `comVideos`) os vídeos, conferidos pelo tamanho que o manifesto diz. */
async function arquivosDoProjeto(pasta: string, m: Manifesto, comVideos: boolean): Promise<Entrada[] | { recusa: string }> {
  const noManifesto = Object.keys(m.origem).sort();
  const lista = [...ARQUIVOS_ORIGEM].sort();
  if (noManifesto.length !== lista.length || noManifesto.some((n, i) => n !== lista[i])) return { recusa: MENSAGENS_PACOTE.manifesto };
  const entradas: Entrada[] = [];
  for (const nome of ARQUIVOS_ORIGEM) {
    const esperado = m.origem[nome]!;
    const arquivo = join(pasta, 'origem', nome);
    if (esperado.bytes > TETOS.origem) return { recusa: MENSAGENS_PACOTE.tetoOrigem(nome) };
    if ((await tamanhoDe(arquivo)) !== esperado.bytes) return { recusa: MENSAGENS_PACOTE.origem(nome) };
    entradas.push({ nome: `origem/${nome}`, arquivo, bytes: esperado.bytes, sha256: esperado.sha256, comprimir: true, recusa: MENSAGENS_PACOTE.origem(nome) });
  }
  if (!comVideos) return entradas;
  for (const v of ['L', 'E'] as const) {
    const esperado = m.midia[v];
    const nome = `video-${v}.mp4`;
    if (esperado.arquivo !== nome) return { recusa: MENSAGENS_PACOTE.manifesto };
    const arquivo = join(pasta, 'midia', nome);
    if (esperado.bytes > TETOS.video) return { recusa: MENSAGENS_PACOTE.tetoVideo(v) };
    if ((await tamanhoDe(arquivo)) !== esperado.bytes) return { recusa: mensagemVideoIndisponivel(v) };
    // vídeo já é comprimido: vai sem compressão (store)
    entradas.push({ nome: `midia/${nome}`, arquivo, bytes: esperado.bytes, sha256: esperado.sha256, comprimir: false, recusa: MENSAGENS_PACOTE.video(v) });
  }
  return entradas;
}

async function espacoLivrePadrao(pasta: string): Promise<number> {
  const s = await statfs(pasta);
  return Number(s.bavail) * Number(s.bsize);
}

/**
 * Conta os bytes de um arquivo enquanto ele passa para o zip, calcula o SHA-256 (quando há um esperado) e, no fim, confere
 * tamanho e SHA-256; o que não confere vira `ErroRecusa`. `aoLer` avança o progresso e olha o pedido de cancelar.
 */
function medidor(e: { bytes: number; sha256: string | null; recusa: string }, aoLer: (n: number) => void): Transform {
  const hash = e.sha256 ? createHash('sha256') : null;
  let lidos = 0;
  return new Transform({
    transform(pedaco: Buffer, _codificacao, pronto) {
      try {
        aoLer(pedaco.length);
        lidos += pedaco.length;
        if (lidos > e.bytes) throw new ErroRecusa(e.recusa);
        hash?.update(pedaco);
        pronto(null, pedaco);
      } catch (erro) {
        pronto(erro as Error);
      }
    },
    flush(pronto) {
      pronto(lidos !== e.bytes || (hash !== null && hash.digest('hex') !== e.sha256) ? new ErroRecusa(e.recusa) : null);
    },
  });
}

/** Espera o fluxo de arquivo fechar o descritor (na hora, se já fechou). */
const fechado = (s: ReadStream | WriteStream): Promise<void> =>
  s.closed ? Promise.resolve() : new Promise((pronto) => (s as NodeJS.EventEmitter).once('close', () => pronto()));

/**
 * Grava o zip das `entradas`, na ordem, em `destino` (criado aqui, `wx`). Numa falha (recusa, cancelamento, erro de
 * disco), para de abrir arquivos, fecha tudo o que abriu (o `.parcial` e as leituras: a thread terminada não fecha os
 * descritores que abriu) e só então relança.
 */
async function escreverZip(entradas: readonly Entrada[], destino: string, mtime: Date, aoLer: (n: number) => void): Promise<void> {
  const zip = new yazl.ZipFile();
  const saida = zip.outputStream as Readable;
  const leituras = new Set<ReadStream>();
  let parado = false;
  let falhar!: (e: unknown) => void;
  const falha = new Promise<never>((_, rej) => {
    falhar = rej;
  });
  falha.catch(() => undefined);
  zip.on('error', (e: unknown) => falhar(e));
  for (const e of entradas) {
    if ('dados' in e) {
      zip.addBuffer(e.dados, e.nome, { compress: true, mtime });
      continue;
    }
    zip.addReadStreamLazy(e.nome, { compress: e.comprimir, size: e.bytes, mtime }, (devolver) => {
      if (parado) return devolver(new Error('parado'), new PassThrough()); // o yazl para no erro
      const leitura = createReadStream(e.arquivo);
      leituras.add(leitura);
      leitura.once('close', () => leituras.delete(leitura));
      const m = medidor(e, aoLer);
      // erro da leitura do arquivo (não da recusa nem do cancelamento, que vêm do medidor) sobe como ErroLeitura
      encadear(leitura, m, (erro) => {
        if (erro) falhar(deLeitura(erro));
      });
      devolver(null, m);
    });
  }
  zip.end();
  const escrita = createWriteStream(destino, { flags: 'wx' });
  try {
    await Promise.race([pipeline(saida, escrita), falha]);
    await fechado(escrita);
  } catch (erro) {
    parado = true;
    saida.destroy();
    escrita.destroy();
    for (const l of leituras) l.destroy();
    await Promise.all([fechado(escrita), ...[...leituras].map(fechado)]);
    throw erro;
  }
}

/**
 * Monta o pacote do projeto em `o.destinoParcial` (contrato 1.5). Progresso em bytes lidos, com `total` a soma das
 * entradas descompactadas: `(0, total)` depois das conferências, um aviso a cada 100 ms e `(total, total)` no fim; o
 * pedido de cancelar é olhado antes de gravar e a cada pedaço lido (`ErroCancelado`). Recusa: `{ recusa }`, sem gravar
 * nada quando vem das conferências de antes; no meio da gravação (um arquivo que não confere), com o `.parcial` fechado
 * para o principal apagar.
 */
export async function montarPacoteDoProjeto(
  o: OpcoesPacote,
  ctx: Pick<CtxTrabalho, 'progresso' | 'cancelado'>,
  d: DependenciasPacote = {},
): Promise<ResultadoPacote> {
  pararSeCancelado(ctx);
  const banco = (await stat(o.copiaBanco)).size;
  if (banco > TETOS.banco) return { recusa: MENSAGENS_PACOTE.banco };
  const copia = conferirCopia(o.copiaBanco);
  if ('recusa' in copia) return copia;
  const { marca } = copia;
  // as conferências da cópia e dos arquivos podem demorar (integrity_check, cadeia, stat): cada uma zera o prazo de
  // inatividade da fila (revisão dos Steps 1 a 3, M1)
  ctx.progresso(0, null);

  const manifesto = await lerManifesto(o.pastaProjeto, marca.idProjeto);
  if (!manifesto) return { recusa: MENSAGENS_PACOTE.manifesto };
  const arquivos = await arquivosDoProjeto(o.pastaProjeto, manifesto.m, o.comVideos);
  if (!Array.isArray(arquivos)) return arquivos;
  ctx.progresso(0, null);

  const info = InfoPacoteZ.parse({
    formato: 1, versaoPrograma: o.versao, exportadoEm: o.exportadoEm, comVideos: o.comVideos, idProjeto: marca.idProjeto, ultimoEvento: marca.ultimoEvento,
    hashUltimoEvento: marca.hashUltimoEvento,
  });
  const entradas: Entrada[] = [
    { nome: 'manifesto.json', dados: manifesto.bytes },
    ...arquivos,
    { nome: 'trabalho/info.json', dados: Buffer.from(`${JSON.stringify(info, null, 2)}\n`, 'utf8') },
    { nome: 'trabalho/projeto.sqlite', arquivo: o.copiaBanco, bytes: banco, sha256: null, comprimir: true, recusa: MENSAGENS_PACOTE.copia },
  ];
  const total = entradas.reduce((s, e) => s + ('dados' in e ? e.dados.length : e.bytes), 0);
  const grande = recusaPorTamanho({ banco, total }, o.comVideos);
  if (grande) return { recusa: grande };

  // o zip descompactado, mais a folga do deflate sobre dado que não comprime e dos cabeçalhos
  const necessario = total + Math.ceil(total / 1000) + MiB;
  let livre: number | null;
  try {
    livre = await (d.espacoLivre ?? espacoLivrePadrao)(dirname(o.destinoParcial));
  } catch {
    livre = null; // o sistema não informa: segue (a gravação falha sozinha se faltar)
  }
  if (livre !== null && Number.isFinite(livre) && livre < necessario) return { recusa: MENSAGENS_PACOTE.espaco(necessario) };

  ctx.progresso(0, total);
  pararSeCancelado(ctx);
  let feito = entradas.reduce((s, e) => s + ('dados' in e ? e.dados.length : 0), 0);
  let ultimoAviso = Date.now();
  const aoLer = (n: number) => {
    pararSeCancelado(ctx);
    feito += n;
    const agora = Date.now();
    if (agora - ultimoAviso >= PROGRESSO_MS) {
      ultimoAviso = agora;
      ctx.progresso(Math.min(feito, total), total);
    }
  };
  try {
    await escreverZip(entradas, o.destinoParcial, new Date(o.exportadoEm), aoLer);
  } catch (e) {
    if (e instanceof ErroRecusa) return { recusa: e.message };
    throw e;
  }
  sincronizarArquivo(o.destinoParcial);
  ctx.progresso(total, total);
  return { ok: true, bytes: (await stat(o.destinoParcial)).size, marca };
}

/** O trabalho: a entrada do principal (zod estrito) e a cópia instantânea que ele pôs na pasta do trabalho. */
export async function trabalhoPacoteProjeto(entrada: unknown, ctx: CtxTrabalho): Promise<ResultadoPacote> {
  const e = TrabalhoPacoteZ.parse(entrada);
  return montarPacoteDoProjeto({ ...e, copiaBanco: join(ctx.pastaTemp, NOME_COPIA_PACOTE) }, ctx);
}
