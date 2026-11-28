// Instalação do pacote do projeto (contrato 1 e 1.5). O .zip é entrada não confiável: a lista central é conferida
// inteira (nomes, quantidade, tamanhos declarados) antes de extrair qualquer coisa; a extração conta os bytes reais e
// calcula o SHA-256 de cada arquivo; nenhum caminho é montado a partir do nome de uma entrada, só pela lista fechada.
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import yauzl from 'yauzl';
import { renomearComTentativas } from '../backup/backups';
import { Manifesto } from '../../origem/manifesto';
import { sincronizarArquivo, sincronizarPasta } from '../db/abrir';
import { criarBancoDaOrigem } from '../db/criar';
import { gravarInstalacao, videoInstalado } from './instalacao';

const MiB = 1024 * 1024;
const GiB = 1024 * MiB;

/** Tetos do contrato 1.5, nos bytes descompactados de fato. O do manifesto é nosso (o contrato só o põe no total). */
export const TETOS = { entradas: 64, manifesto: 1 * MiB, origem: 64 * MiB, video: 2 * GiB, total: 3 * GiB } as const;

export const ARQUIVOS_ORIGEM = [
  'corpus_comentarios.csv', 'mestre.jsonl', 'mestre.csv', 'codigos.json', 'mapa-dos-videos.json', 'transcricao-L.json',
  'transcricao-E.json', 'momentos-nao-casados.json', 'grupos-verificar.json', 'livro-de-codigos.md',
] as const;

type Video = 'L' | 'E';
type Destino = { tipo: 'manifesto' } | { tipo: 'origem'; nome: string } | { tipo: 'video'; video: Video };

/** Lista fechada: nome exato da entrada no zip → o que ela é. Nada fora daqui é aceito. */
const LISTA = new Map<string, Destino>([
  ['manifesto.json', { tipo: 'manifesto' }],
  ...ARQUIVOS_ORIGEM.map((nome): [string, Destino] => [`origem/${nome}`, { tipo: 'origem', nome }]),
  ['midia/video-L.mp4', { tipo: 'video', video: 'L' }],
  ['midia/video-E.mp4', { tipo: 'video', video: 'E' }],
]);
const PASTAS = new Set(['origem/', 'midia/']);

/** `ja-instalado` traz o `idProjeto` já instalado, para a interface oferecer abri-lo. `detalhe` sempre em português. */
export type ResultadoInstalacao =
  | { idProjeto: string }
  | { erro: 'ja-instalado'; detalhe: string; idProjeto: string }
  | { erro: 'invalido'; detalhe: string };

/** Pacote recusado: vira `{ erro: 'invalido' }`. Outros erros (disco cheio, permissão) sobem como estão. */
class ErroPacote extends Error {}

/** Mensagens do yauzl sobre o nome da entrada (em inglês): viram o motivo em português, com o nome. */
const NOME_RECUSADO_YAUZL = /^(?:invalid characters in fileName|absolute path|invalid relative path): ([\s\S]*)$/;

/**
 * Erro do disco (e não do pacote): código de sistema (ENOSPC, EPERM, EBUSY…) ou SQLite sem espaço, sem conseguir ler
 * ou gravar, ou sem abrir o arquivo (FULL, IOERR, CANTOPEN; o código primário fica nos 8 bits de baixo).
 */
function erroDeDisco(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  const { code, errcode } = e as { code?: unknown; errcode?: unknown };
  if (typeof errcode === 'number') return [10, 13, 14].includes(errcode & 0xff);
  return typeof code === 'string' && /^E[A-Z]+$/.test(code);
}

const rotuloBytes = (n: number) => (n >= GiB ? `${n / GiB} GiB` : `${n / MiB} MiB`);
/** Nome de entrada para o detalhe: entre aspas, cortado em 120 caracteres, caracteres de controle trocados por "?". */
const nomeVisivel = (nome: string) => `"${(nome.length > 120 ? `${nome.slice(0, 120)}…` : nome).replace(/[\u0000-\u001f\u007f]/g, '?')}"`;
const tetoDe = (d: Destino) => (d.tipo === 'manifesto' ? TETOS.manifesto : d.tipo === 'origem' ? TETOS.origem : TETOS.video);

let fila: Promise<unknown> = Promise.resolve();

export type OpcoesInstalacao = {
  /**
   * Cria o banco na pasta provisória (padrão: `criarBancoDaOrigem`, síncrono). O processo principal passa a versão
   * que roda numa thread à parte (`criarBancoEmTrabalhador`), para a janela não parar de responder. O erro precisa
   * trazer `code`/`errcode` como o original: é por eles que erro de disco se separa de origem ruim.
   */
  criarBanco?: (pasta: string) => unknown;
};

/**
 * Instala o pacote `zip` em `<raiz>/<idProjeto>`: extrai para `<idProjeto>.instalando`, cria o banco lá e só então
 * renomeia. Qualquer falha apaga a `.instalando`. Duas instalações ao mesmo tempo correm uma depois da outra.
 */
export function instalarPacote(zip: string, raiz: string, opcoes: OpcoesInstalacao = {}): Promise<ResultadoInstalacao> {
  const vez = fila.then(() => instalar(zip, raiz, opcoes));
  fila = vez.catch(() => undefined);
  return vez;
}

async function instalar(zip: string, raiz: string, opcoes: OpcoesInstalacao): Promise<ResultadoInstalacao> {
  let arquivo: yauzl.ZipFile;
  try {
    arquivo = await abrirZip(zip);
  } catch (e) {
    if (erroDeDisco(e)) throw e; // arquivo preso ou sem permissão: falha, não pacote ruim
    return { erro: 'invalido', detalhe: 'O arquivo não é um pacote .zip legível.' };
  }
  try {
    return await instalarDe(arquivo, raiz, opcoes.criarBanco ?? criarBancoDaOrigem);
  } catch (e) {
    if (e instanceof ErroPacote) return { erro: 'invalido', detalhe: e.message };
    throw e;
  } finally {
    arquivo.close();
  }
}

function abrirZip(zip: string): Promise<yauzl.ZipFile> {
  return new Promise((res, rej) =>
    yauzl.open(
      zip,
      // strictFileNames: barra invertida é erro (sem ela, o yauzl a trocaria por '/'); o yauzl também recusa
      // caminho absoluto e '..', o que se soma à conferência própria abaixo
      { lazyEntries: true, validateEntrySizes: true, autoClose: false, strictFileNames: true, decodeStrings: true },
      (erro, z) => (erro ? rej(erro) : res(z)),
    ),
  );
}

function nomeSeguro(nome: string): boolean {
  return (
    nome.length > 0 &&
    !nome.includes('\\') &&
    !nome.startsWith('/') &&
    !/^[A-Za-z]:/.test(nome) &&
    !nome.split('/').includes('..') &&
    !/[\u0000-\u001f]/.test(nome)
  );
}

/** Lê o diretório central inteiro e recusa antes de extrair: nome fora da lista, repetido, cifrado, acima do teto. */
function lerLista(z: yauzl.ZipFile): Promise<Map<string, yauzl.Entry>> {
  if (z.entryCount > TETOS.entradas)
    return Promise.reject(new ErroPacote(`O pacote tem ${z.entryCount} entradas; o máximo é ${TETOS.entradas}.`));
  return new Promise((res, rej) => {
    const arquivos = new Map<string, yauzl.Entry>();
    const pastas = new Set<string>();
    let total = 0;
    let acabou = false;
    const falhar = (e: unknown) => {
      if (acabou) return;
      acabou = true;
      if (e instanceof ErroPacote || erroDeDisco(e)) return rej(e);
      const nome = e instanceof Error ? NOME_RECUSADO_YAUZL.exec(e.message)?.[1] : undefined;
      rej(new ErroPacote(nome !== undefined ? `Entrada com caminho recusado: ${nomeVisivel(nome)}.` : 'O pacote tem uma entrada ilegível.'));
    };
    z.on('error', falhar); // fica até o fim: sem ouvinte, um 'error' derrubaria o processo
    z.on('entry', (e: yauzl.Entry) => {
      if (acabou) return;
      try {
        const nome = e.fileName;
        if (!nomeSeguro(nome)) throw new ErroPacote(`Entrada com caminho recusado: ${nomeVisivel(nome)}.`);
        if (arquivos.has(nome) || pastas.has(nome)) throw new ErroPacote(`Entrada repetida: ${nomeVisivel(nome)}.`);
        if (nome.endsWith('/')) {
          if (!PASTAS.has(nome)) throw new ErroPacote(`Pasta fora da lista do pacote: ${nomeVisivel(nome)}.`);
          if (e.uncompressedSize !== 0) throw new ErroPacote(`Pasta com conteúdo: ${nomeVisivel(nome)}.`);
          pastas.add(nome);
        } else {
          const d = LISTA.get(nome);
          if (!d) throw new ErroPacote(`Entrada fora da lista do pacote: ${nomeVisivel(nome)}.`);
          if (e.isEncrypted()) throw new ErroPacote(`Entrada cifrada: ${nome}.`);
          if (e.compressionMethod !== 0 && e.compressionMethod !== 8) throw new ErroPacote(`Compressão não aceita em ${nome}.`);
          if (e.uncompressedSize > tetoDe(d)) throw new ErroPacote(`${nome} passa do teto de ${rotuloBytes(tetoDe(d))}.`);
          total += e.uncompressedSize;
          if (total > TETOS.total) throw new ErroPacote(`O pacote passa do teto total de ${rotuloBytes(TETOS.total)}.`);
          arquivos.set(nome, e);
        }
      } catch (erro) {
        falhar(erro);
        return;
      }
      z.readEntry();
    });
    z.on('end', () => {
      if (acabou) return;
      acabou = true;
      res(arquivos);
    });
    z.readEntry();
  });
}

function abrirLeitura(z: yauzl.ZipFile, e: yauzl.Entry): Promise<Readable> {
  return new Promise((res, rej) =>
    z.openReadStream(e, (erro, fluxo) => (erro ? rej(new ErroPacote(`${e.fileName} ilegível no zip.`)) : res(fluxo))),
  );
}

/**
 * Conta os bytes reais de uma entrada (para no primeiro byte acima do teto ou do que o manifesto diz) e calcula o
 * SHA-256. Erro de leitura do zip (inclusive tamanho diferente do declarado) vira `ErroPacote`.
 */
function contador(nome: string, teto: number, esperado: number | null, restante: number) {
  const hash = createHash('sha256');
  const estado = { bytes: 0, sha256: '' };
  async function* contar(fonte: AsyncIterable<Buffer>): AsyncGenerator<Buffer> {
    try {
      for await (const pedaco of fonte) {
        estado.bytes += pedaco.length;
        if (estado.bytes > teto) throw new ErroPacote(`${nome} passa do teto de ${rotuloBytes(teto)}.`);
        if (esperado !== null && estado.bytes > esperado) throw new ErroPacote(`${nome} é maior do que o manifesto diz.`);
        if (estado.bytes > restante) throw new ErroPacote(`O pacote passa do teto total de ${rotuloBytes(TETOS.total)}.`);
        hash.update(pedaco);
        yield pedaco;
      }
    } catch (e) {
      throw e instanceof ErroPacote || erroDeDisco(e) ? e : new ErroPacote(`${nome} ilegível no zip.`);
    }
    estado.sha256 = hash.digest('hex');
  }
  return { contar, estado };
}

async function lerParaMemoria(z: yauzl.ZipFile, e: yauzl.Entry, teto: number): Promise<Buffer> {
  const { contar } = contador(e.fileName, teto, null, TETOS.total);
  const partes: Buffer[] = [];
  for await (const pedaco of contar(await abrirLeitura(z, e))) partes.push(pedaco);
  return Buffer.concat(partes);
}

async function extrair(
  z: yauzl.ZipFile, e: yauzl.Entry, destino: string, teto: number, esperado: number, restante: number,
): Promise<{ bytes: number; sha256: string }> {
  const leitura = await abrirLeitura(z, e);
  const { contar, estado } = contador(e.fileName, teto, esperado, restante);
  const escrita = createWriteStream(destino, { flags: 'wx' });
  try {
    // o fluxo do zip entra só pelo contador: assim todo erro de leitura (inclusive tamanho diferente do declarado,
    // apontado pelo yauzl) chega como ErroPacote, e não como erro solto do pipeline
    await pipeline(contar(leitura), escrita);
  } catch (erro) {
    leitura.destroy();
    // no Windows, apagar a provisória com o arquivo ainda aberto falharia: espera o fechamento
    if (!escrita.closed) await new Promise<void>((res) => escrita.once('close', () => res()));
    throw erro;
  }
  sincronizarArquivo(destino);
  return estado;
}

function lerManifesto(bytes: Buffer): Manifesto {
  let dados: unknown;
  try {
    dados = JSON.parse(bytes.toString('utf8').replace(/^﻿/, ''));
  } catch {
    throw new ErroPacote('manifesto.json não é JSON válido.');
  }
  const r = Manifesto.safeParse(dados);
  if (!r.success) {
    const resumo = r.error.issues.slice(0, 3).map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`).join('; ');
    throw new ErroPacote(`manifesto.json fora do formato (${resumo}).`);
  }
  return r.data;
}

/** O que o manifesto diz de cada arquivo da lista; confere que pacote e manifesto falam dos mesmos arquivos. */
function conferirComManifesto(m: Manifesto, arquivos: Map<string, yauzl.Entry>): void {
  const noManifesto = Object.keys(m.origem).sort();
  const lista = [...ARQUIVOS_ORIGEM].sort();
  if (noManifesto.length !== lista.length || noManifesto.some((n, i) => n !== lista[i]))
    throw new ErroPacote('O manifesto não lista exatamente os arquivos de origem do pacote.');
  for (const nome of ARQUIVOS_ORIGEM) if (!arquivos.has(`origem/${nome}`)) throw new ErroPacote(`Falta origem/${nome} no pacote.`);
  for (const v of ['L', 'E'] as const)
    if (m.midia[v].arquivo !== `video-${v}.mp4`) throw new ErroPacote(`O manifesto dá ao vídeo ${v} um nome fora da lista.`);
  for (const [nome, e] of arquivos) {
    const d = LISTA.get(nome)!;
    if (d.tipo === 'manifesto') continue;
    if (e.uncompressedSize !== esperadoDe(m, d).bytes) throw new ErroPacote(`${nome}: o tamanho no zip difere do manifesto.`);
  }
}

function esperadoDe(m: Manifesto, d: Exclude<Destino, { tipo: 'manifesto' }>): { bytes: number; sha256: string } {
  return d.tipo === 'origem' ? m.origem[d.nome]! : m.midia[d.video];
}

async function instalarDe(z: yauzl.ZipFile, raiz: string, criarBanco: (pasta: string) => unknown): Promise<ResultadoInstalacao> {
  const arquivos = await lerLista(z);
  const entradaManifesto = arquivos.get('manifesto.json');
  if (!entradaManifesto) throw new ErroPacote('O pacote não tem manifesto.json.');
  const bytesManifesto = await lerParaMemoria(z, entradaManifesto, TETOS.manifesto);
  const m = lerManifesto(bytesManifesto);
  conferirComManifesto(m, arquivos);

  // idProjeto passou pela regex do manifesto ([a-z0-9-]{8,64}): seguro como nome de pasta
  const final = join(raiz, m.idProjeto);
  const jaInstalado: ResultadoInstalacao = { erro: 'ja-instalado', detalhe: 'Este projeto já está instalado neste computador.', idProjeto: m.idProjeto };
  if (existsSync(final)) return jaInstalado;

  const provisoria = join(raiz, `${m.idProjeto}.instalando`);
  mkdirSync(raiz, { recursive: true });
  rmSync(provisoria, { recursive: true, force: true, maxRetries: 5 }); // sobra de uma instalação interrompida
  let pronto = false;
  try {
    mkdirSync(provisoria);
    mkdirSync(join(provisoria, 'origem'));
    mkdirSync(join(provisoria, 'midia'));
    let total = bytesManifesto.length;
    for (const [nome, e] of arquivos) {
      const d = LISTA.get(nome)!;
      if (d.tipo === 'manifesto') continue;
      const destino = d.tipo === 'origem' ? join(provisoria, 'origem', d.nome) : join(provisoria, 'midia', `video-${d.video}.mp4`);
      const esperado = esperadoDe(m, d);
      const r = await extrair(z, e, destino, tetoDe(d), esperado.bytes, TETOS.total - total);
      total += r.bytes;
      if (r.bytes !== esperado.bytes || r.sha256 !== esperado.sha256) throw new ErroPacote(`${nome} não confere com o manifesto (SHA-256).`);
    }
    const arqManifesto = join(provisoria, 'manifesto.json');
    writeFileSync(arqManifesto, bytesManifesto, { flag: 'wx' });
    sincronizarArquivo(arqManifesto);

    try {
      await criarBanco(provisoria);
    } catch (e) {
      // só a origem ruim é pacote recusado; disco cheio ou sem permissão sobem como falha
      if (erroDeDisco(e)) throw e;
      throw new ErroPacote('A origem do pacote não cria o banco do projeto. Peça um pacote novo a quem o enviou.');
    }

    // tamanho e data dos vídeos instalados, para a conferência rápida ao abrir (contrato 1.6); o rename da pasta
    // mantém a data dos arquivos
    gravarInstalacao(provisoria, { formato: 1, videos: { L: videoInstalado(provisoria, 'L'), E: videoInstalado(provisoria, 'E') } });

    if (existsSync(final)) return jaInstalado;
    renomearComTentativas(provisoria, final); // antivírus ou indexador segurando a pasta recém-criada (EPERM/EBUSY)
    sincronizarPasta(raiz);
    pronto = true;
    return { idProjeto: m.idProjeto };
  } finally {
    if (!pronto) rmSync(provisoria, { recursive: true, force: true, maxRetries: 5 });
  }
}
