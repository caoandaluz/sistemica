// Instalação do pacote do projeto (contrato 1 e 1.5). O .zip é entrada não confiável: a lista central é conferida
// inteira (nomes, quantidade, tamanhos declarados) antes de extrair qualquer coisa; a extração conta os bytes reais e
// calcula o SHA-256 de cada arquivo; nenhum caminho é montado a partir do nome de uma entrada, só pela lista fechada.
// (v1.9; D4 = A) Pacote com o trabalho: `trabalho/info.json` e `trabalho/projeto.sqlite` vêm juntos; `midia/` segue o
// `comVideos` do info.json à risca. O banco trazido nunca vira o `projeto.sqlite`: ele é extraído para
// `.instalando/trabalho/`, conferido e o banco do projeto é montado pela origem da `.instalando`, sem confiança
// (`montarTrazido`: no app, a thread dos trabalhos); a pasta `trabalho/` sai antes do nome final.
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import yauzl from 'yauzl';
import { removerPastaAssinc, renomearAssinc } from '../tentativas';
import { Manifesto } from '../../origem/manifesto';
import { sincronizarArquivoAssinc, sincronizarPastaAssinc } from '../db/abrir';
import { criarBancoDaOrigem } from '../db/criar';
import { montarTrazidoNaThread } from './bancoTrazido-na-thread';
import type { EntradaBancoTrazido, ResultadoBancoTrazido } from './bancoTrazido-entrada';
import { gravarInstalacaoAssinc, videoInstalado } from './instalacao';
import { ARQUIVOS_ORIGEM, InfoPacoteZ, TETOS, type InfoPacote } from './pacote-formato';
import { conferirEntradas, nomeVisivel, RecusaZip, rotuloBytes } from '../importar/zip-seguro';

const MiB = 1024 * 1024;
const GiB = 1024 * MiB;

// a lista fechada da origem e os tetos (uma fonte só, também para a exportação) ficam em pacote-formato.ts
export { ARQUIVOS_ORIGEM, TETOS } from './pacote-formato';

type Video = 'L' | 'E';
const INFO = 'trabalho/info.json';
const BANCO = 'trabalho/projeto.sqlite';
type Destino = { tipo: 'manifesto' } | { tipo: 'origem'; nome: string } | { tipo: 'video'; video: Video } | { tipo: 'info' } | { tipo: 'banco' };

/** Lista fechada: nome exato da entrada no zip → o que ela é. Nada fora daqui é aceito. */
const LISTA = new Map<string, Destino>([
  ['manifesto.json', { tipo: 'manifesto' }],
  ...ARQUIVOS_ORIGEM.map((nome): [string, Destino] => [`origem/${nome}`, { tipo: 'origem', nome }]),
  ['midia/video-L.mp4', { tipo: 'video', video: 'L' }],
  ['midia/video-E.mp4', { tipo: 'video', video: 'E' }],
  // v1.9: o pacote com o trabalho (as duas juntas, ou nenhuma)
  [INFO, { tipo: 'info' }],
  [BANCO, { tipo: 'banco' }],
]);
const PASTAS = new Set(['origem/', 'midia/', 'trabalho/']);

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
 * Erro do disco (e não do pacote): código de sistema (ENOSPC, EPERM, EBUSY…) ou SQLite sem permissão, ocupado, preso,
 * sem memória, sem conseguir ler ou gravar, sem espaço ou sem abrir o arquivo (PERM, BUSY, LOCKED, NOMEM, IOERR, FULL,
 * CANTOPEN; o código primário fica nos 8 bits de baixo). Vale também para o erro que vem da thread dos trabalhos, que
 * traz só a classe, o `code` e o `errcode` (revisão dos Steps 4 a 6, Important 1).
 */
const PRIMARIOS_DE_DISCO = new Set([3, 5, 6, 7, 10, 13, 14]);
function erroDeDisco(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  const { code, errcode } = e as { code?: unknown; errcode?: unknown };
  if (typeof errcode === 'number') return PRIMARIOS_DE_DISCO.has(errcode & 0xff);
  return typeof code === 'string' && /^E[A-Z]+$/.test(code);
}

const TETO_DO_TIPO: Readonly<Record<Destino['tipo'], number>> = {
  manifesto: TETOS.manifesto, origem: TETOS.origem, video: TETOS.video, info: TETOS.info, banco: TETOS.banco,
};
const tetoDe = (d: Destino) => TETO_DO_TIPO[d.tipo];

let fila: Promise<unknown> = Promise.resolve();

export type OpcoesInstalacao = {
  /**
   * Cria o banco na pasta provisória (padrão: `criarBancoDaOrigem`, síncrono). O processo principal passa a versão
   * que roda numa thread à parte (`criarBancoEmTrabalhador`), para a janela não parar de responder. O erro precisa
   * trazer `code`/`errcode` como o original: é por eles que erro de disco se separa de origem ruim.
   */
  criarBanco?: (pasta: string) => unknown;
  /**
   * (v1.9) Confere o banco trazido num pacote com o trabalho e monta o banco do projeto pela origem da pasta provisória.
   * Padrão: a thread dos trabalhos (`montarTrazidoNaThread`; revisão dos Steps 4 a 6, Fable M3: nunca no processo
   * principal); a recusa volta como dado, e erro de disco ou thread que nem começou sobem com o código (falha). O pacote
   * embutido passa a mesma, com a thread interrompida como falha.
   */
  montarTrazido?: (e: EntradaBancoTrazido) => Promise<ResultadoBancoTrazido>;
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
    return await instalarDe(arquivo, raiz, opcoes.criarBanco ?? criarBancoDaOrigem, opcoes.montarTrazido ?? ((e) => montarTrazidoNaThread(e)));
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

/**
 * Lê o diretório central inteiro e recusa antes de extrair: primeiro a regra comum da lista (`conferirEntradas`, a mesma
 * do xlsx e do QDPX importados [I7]: nome que sai da pasta, repetido, igual a outro sem diferenciar maiúsculas, cifrado,
 * método de compressão), depois a lista fechada do pacote (nome e pasta fora da lista, teto de cada tipo e o total).
 * Devolve os arquivos e as entradas de pasta.
 */
function lerLista(z: yauzl.ZipFile): Promise<{ arquivos: Map<string, yauzl.Entry>; pastas: Set<string> }> {
  if (z.entryCount > TETOS.entradas)
    return Promise.reject(new ErroPacote(`O pacote tem ${z.entryCount} entradas; o máximo é ${TETOS.entradas}.`));
  return new Promise((res, rej) => {
    const lidas: yauzl.Entry[] = [];
    let acabou = false;
    const falhar = (e: unknown) => {
      if (acabou) return;
      acabou = true;
      // a recusa da regra comum vem antes: o código dela (ERECUSAZIP) tem a forma de um código de sistema
      if (e instanceof RecusaZip) return rej(new ErroPacote(e.message));
      if (e instanceof ErroPacote || erroDeDisco(e)) return rej(e);
      const nome = e instanceof Error ? NOME_RECUSADO_YAUZL.exec(e.message)?.[1] : undefined;
      rej(new ErroPacote(nome !== undefined ? `Entrada com caminho recusado: ${nomeVisivel(nome)}.` : 'O pacote tem uma entrada ilegível.'));
    };
    z.on('error', falhar); // fica até o fim: sem ouvinte, um 'error' derrubaria o processo
    z.on('entry', (e: yauzl.Entry) => {
      if (acabou) return;
      lidas.push(e);
      z.readEntry();
    });
    z.on('end', () => {
      if (acabou) return;
      try {
        conferirEntradas(
          lidas.map((e) => ({ nome: e.fileName, cifrada: e.isEncrypted(), metodo: e.compressionMethod, tamanho: e.uncompressedSize })),
          { entradas: TETOS.entradas },
          'O pacote',
        );
        const arquivos = new Map<string, yauzl.Entry>();
        const pastas = new Set<string>();
        let total = 0;
        for (const e of lidas) {
          const nome = e.fileName;
          if (nome.endsWith('/')) {
            if (!PASTAS.has(nome)) throw new ErroPacote(`Pasta fora da lista do pacote: ${nomeVisivel(nome)}.`);
            if (e.uncompressedSize !== 0) throw new ErroPacote(`Pasta com conteúdo: ${nomeVisivel(nome)}.`);
            pastas.add(nome);
            continue;
          }
          const d = LISTA.get(nome);
          if (!d) throw new ErroPacote(`Entrada fora da lista do pacote: ${nomeVisivel(nome)}.`);
          if (e.uncompressedSize > tetoDe(d)) throw new ErroPacote(`${nome} passa do teto de ${rotuloBytes(tetoDe(d))}.`);
          total += e.uncompressedSize;
          if (total > TETOS.total) throw new ErroPacote(`O pacote passa do teto total de ${rotuloBytes(TETOS.total)}.`);
          arquivos.set(nome, e);
        }
        acabou = true;
        res({ arquivos, pastas });
      } catch (erro) {
        falhar(erro);
      }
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

/**
 * Extrai a entrada para `destino` contando os bytes; com `sincronizar`, o fsync do arquivo (assíncrono: o laço do
 * principal continua livre). O banco trazido provisório não leva fsync: ele é apagado antes do rename final.
 */
async function extrair(
  z: yauzl.ZipFile, e: yauzl.Entry, destino: string, teto: number, esperado: number, restante: number, sincronizar = true,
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
  if (sincronizar) await sincronizarArquivoAssinc(destino);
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
    if (d.tipo !== 'origem' && d.tipo !== 'video') continue; // os de trabalho/ não estão no manifesto
    if (e.uncompressedSize !== esperadoDe(m, d).bytes) throw new ErroPacote(`${nome}: o tamanho no zip difere do manifesto.`);
  }
}

function esperadoDe(m: Manifesto, d: Extract<Destino, { tipo: 'origem' | 'video' }>): { bytes: number; sha256: string } {
  return d.tipo === 'origem' ? m.origem[d.nome]! : m.midia[d.video];
}

/**
 * Pacote com o trabalho (contrato 1.5, v1.9): as duas entradas de `trabalho/` vêm juntas; o `info.json` (até 1 MiB)
 * passa no zod estrito e é deste projeto; `midia/` segue o `comVideos` à risca (com os vídeos, os dois têm de vir; sem
 * eles, nenhuma entrada de `midia/`). Devolve o info.json, ou `null` sem `trabalho/`.
 */
async function lerTrabalho(z: yauzl.ZipFile, arquivos: Map<string, yauzl.Entry>, pastas: Set<string>, m: Manifesto): Promise<InfoPacote | null> {
  const info = arquivos.get(INFO);
  const banco = arquivos.get(BANCO);
  if (!info && !banco) return null;
  if (!info || !banco) throw new ErroPacote('O pacote traz só uma das duas entradas de trabalho/ (info.json e projeto.sqlite).');
  const bytes = await lerParaMemoria(z, info, TETOS.info);
  let dados: unknown;
  try {
    dados = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  } catch {
    throw new ErroPacote('trabalho/info.json não é JSON válido.');
  }
  const r = InfoPacoteZ.safeParse(dados);
  if (!r.success) throw new ErroPacote('trabalho/info.json fora do formato.');
  if (r.data.idProjeto !== m.idProjeto) throw new ErroPacote('trabalho/info.json é de outro projeto (o idProjeto difere do manifesto).');
  if (r.data.comVideos) {
    for (const v of ['L', 'E'] as const)
      if (!arquivos.has(`midia/video-${v}.mp4`)) throw new ErroPacote(`O pacote diz que traz os vídeos, mas falta midia/video-${v}.mp4.`);
  } else if (pastas.has('midia/') || [...arquivos.keys()].some((n) => n.startsWith('midia/'))) {
    throw new ErroPacote('O pacote diz que não traz os vídeos, mas tem entradas em midia/.');
  }
  return r.data;
}

async function instalarDe(
  z: yauzl.ZipFile,
  raiz: string,
  criarBanco: (pasta: string) => unknown,
  montarTrazido: (e: EntradaBancoTrazido) => Promise<ResultadoBancoTrazido>,
): Promise<ResultadoInstalacao> {
  const { arquivos, pastas } = await lerLista(z);
  const entradaManifesto = arquivos.get('manifesto.json');
  if (!entradaManifesto) throw new ErroPacote('O pacote não tem manifesto.json.');
  const bytesManifesto = await lerParaMemoria(z, entradaManifesto, TETOS.manifesto);
  const m = lerManifesto(bytesManifesto);
  conferirComManifesto(m, arquivos);
  const trabalho = await lerTrabalho(z, arquivos, pastas, m);

  // idProjeto passou pela regex do manifesto ([a-z0-9-]{8,64}): seguro como nome de pasta
  const final = join(raiz, m.idProjeto);
  const jaInstalado: ResultadoInstalacao = { erro: 'ja-instalado', detalhe: 'Este projeto já está instalado neste computador.', idProjeto: m.idProjeto };
  if (existsSync(final)) return jaInstalado;

  const provisoria = join(raiz, `${m.idProjeto}.instalando`);
  mkdirSync(raiz, { recursive: true });
  await removerPastaAssinc(provisoria); // sobra de uma instalação interrompida
  let pronto = false;
  emInstalacao.add(provisoria);
  try {
    mkdirSync(provisoria);
    mkdirSync(join(provisoria, 'origem'));
    mkdirSync(join(provisoria, 'midia'));
    if (trabalho) mkdirSync(join(provisoria, 'trabalho'));
    const trazido = join(provisoria, 'trabalho', 'projeto.sqlite');
    let total = bytesManifesto.length;
    for (const [nome, e] of arquivos) {
      const d = LISTA.get(nome)!;
      if (d.tipo === 'manifesto' || d.tipo === 'info') continue;
      if (d.tipo === 'banco') {
        // o banco trazido não está no manifesto: só os bytes contados (até 512 MiB), conferido depois
        const r = await extrair(z, e, trazido, TETOS.banco, e.uncompressedSize, TETOS.total - total, false);
        total += r.bytes;
        continue;
      }
      const destino = d.tipo === 'origem' ? join(provisoria, 'origem', d.nome) : join(provisoria, 'midia', `video-${d.video}.mp4`);
      const esperado = esperadoDe(m, d);
      const r = await extrair(z, e, destino, tetoDe(d), esperado.bytes, TETOS.total - total);
      total += r.bytes;
      if (r.bytes !== esperado.bytes || r.sha256 !== esperado.sha256) throw new ErroPacote(`${nome} não confere com o manifesto (SHA-256).`);
    }
    const arqManifesto = join(provisoria, 'manifesto.json');
    await writeFile(arqManifesto, bytesManifesto, { flag: 'wx' });
    await sincronizarArquivoAssinc(arqManifesto);

    if (trabalho) {
      // o banco do projeto é montado pela origem e pelo registro do trazido, sem confiança; o trazido nunca é adotado
      let r: ResultadoBancoTrazido;
      try {
        r = await montarTrazido({ pastaProjeto: provisoria, trazido, destino: join(provisoria, 'projeto.sqlite'), info: trabalho, idProjeto: m.idProjeto });
      } catch (e) {
        if (erroDeDisco(e)) throw e;
        throw new ErroPacote('O banco de trabalho do pacote não se lê.');
      }
      if ('recusa' in r) throw new ErroPacote(r.recusa);
      await removerPastaAssinc(join(provisoria, 'trabalho'));
    } else {
      try {
        await criarBanco(provisoria);
      } catch (e) {
        // só a origem ruim é pacote recusado; disco cheio ou sem permissão sobem como falha
        if (erroDeDisco(e)) throw e;
        throw new ErroPacote('A origem do pacote não cria o banco do projeto. Peça um pacote novo a quem o enviou.');
      }
    }

    // tamanho e data dos vídeos instalados, para a conferência rápida ao abrir (contrato 1.6); o rename da pasta
    // mantém a data dos arquivos
    await gravarInstalacaoAssinc(provisoria, { formato: 1, videos: { L: videoInstalado(provisoria, 'L'), E: videoInstalado(provisoria, 'E') } });

    if (existsSync(final)) return jaInstalado;
    await renomearAssinc(provisoria, final); // antivírus ou indexador segurando a pasta recém-criada (EPERM/EBUSY)
    await sincronizarPastaAssinc(raiz);
    pronto = true;
    return { idProjeto: m.idProjeto };
  } finally {
    try {
      if (!pronto) await removerPastaAssinc(provisoria);
    } finally {
      emInstalacao.delete(provisoria);
    }
  }
}

/** As pastas `.instalando` das instalações em andamento neste processo (`varrerInstalacoes` não as toca). */
const emInstalacao = new Set<string>();

/**
 * Na partida (revisão dos Steps 4 a 6, Opus M5): apaga as pastas `<idProjeto>.instalando` que sobraram de uma instalação
 * interrompida por uma queda (uma delas pode ter o banco trazido de um pacote, com o texto dos comentários). Só pastas,
 * só com esse sufixo, e nunca a de uma instalação em andamento. Devolve quantas apagou; nunca lança (uma presa fica para
 * a próxima partida, e a próxima instalação do mesmo projeto a apaga antes de começar).
 */
export function varrerInstalacoes(raiz: string): number {
  let nomes: string[];
  try {
    nomes = readdirSync(raiz);
  } catch {
    return 0;
  }
  let apagadas = 0;
  for (const nome of nomes) {
    if (!nome.endsWith('.instalando')) continue;
    const caminho = join(raiz, nome);
    if (emInstalacao.has(caminho)) continue;
    try {
      if (!statSync(caminho).isDirectory()) continue;
      rmSync(caminho, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
      apagadas++;
    } catch {
      /* presa: a próxima partida tenta de novo */
    }
  }
  return apagadas;
}
