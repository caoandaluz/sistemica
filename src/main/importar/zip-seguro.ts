// Leitura segura de zip (contrato 2.9, tetos e zip hostil [I7]; S7), para o xlsx e o QDPX importados, com a regra da lista
// comum ao pacote do projeto (`conferirEntradas`, que `pacote.ts` também usa). O arquivo é entrada não confiável:
// - a lista inteira é conferida antes de descompactar qualquer coisa: quantidade de entradas, nome (sem `..`, sem caminho
//   absoluto, sem letra de unidade, sem barra invertida, sem caractere de controle), entrada repetida, duas iguais sem
//   diferenciar maiúsculas, entrada cifrada, método que não é guardado nem deflate e os tamanhos declarados;
// - cada entrada é descompactada contando os bytes reais e para no primeiro byte acima do teto da entrada, do total ou do
//   tamanho que ela declara (bomba de zip);
// - XML, `.rels` e `.qde` com `<!DOCTYPE`/`<!ENTITY`, com BOM ou cara de UTF-16/UTF-32, declarados em outra codificação
//   que não UTF-8, ou com bytes que não são UTF-8, recusam;
// - nenhum nome de entrada vira caminho no disco: tudo fica na memória.
// Recusa é `RecusaZip` (mensagem em português, só com nomes de entrada, nunca o conteúdo); zip que não se lê é `ErroZip`,
// cuja mensagem é fixa (da thread só atravessam a classe e o código). `remontarZip` monta o zip que o leitor de planilha
// recebe, só com as entradas conferidas.
import { isUtf8 } from 'node:buffer';
import yauzl from 'yauzl';
import yazl from 'yazl';

const KiB = 1024;
const MiB = 1024 * KiB;
const GiB = 1024 * MiB;

/** Tetos do xlsx importado (contrato 2.9) [I7]. O do arquivo (64 MiB) é conferido por quem lê o arquivo do disco. */
export const TETOS_XLSX = { entradas: 256, porArquivo: 128 * MiB, total: 256 * MiB } as const;
/** O arquivo importado, no disco, até isto (contrato 2.9). */
export const TETO_ARQUIVO = 64 * MiB;

/** Arquivo recusado por uma regra do contrato: a mensagem (em português, sem conteúdo do arquivo) vai para a tela. */
export class RecusaZip extends Error {
  override name = 'RecusaZip';
  readonly code = 'ERECUSAZIP';
}

/** O arquivo não é um zip legível (assinatura, diretório central, dados corrompidos). Mensagem fixa. */
export class ErroZip extends Error {
  override name = 'ErroZip';
  readonly code = 'EZIP';
  constructor() {
    super('O arquivo não é um zip legível.');
  }
}

/** Uma entrada da lista central, como a regra comum a vê. */
export type EntradaListada = { nome: string; cifrada: boolean; metodo: number; tamanho: number };
/** Tetos da lista: quantidade de entradas e, se dados, os tamanhos declarados (por entrada e no total). */
export type TetosLista = { entradas: number; porArquivo?: number; total?: number };

export const rotuloBytes = (n: number): string => (n >= GiB ? `${n / GiB} GiB` : n >= MiB ? `${n / MiB} MiB` : `${n / KiB} KiB`);

/** Nome de entrada para uma mensagem: entre aspas, cortado em 120 caracteres, controles trocados por "?". */
export const nomeVisivel = (nome: string): string =>
  `"${(nome.length > 120 ? `${nome.slice(0, 120)}…` : nome).replace(/[\u0000-\u001f\u007f]/g, '?')}"`;

/** Nome que nunca sai da pasta: sem `..`, sem `/` no começo, sem letra de unidade, sem `\`, sem controle, não vazio. */
export function nomeSeguro(nome: string): boolean {
  return (
    nome.length > 0 &&
    !nome.includes('\\') &&
    !nome.startsWith('/') &&
    !/^[A-Za-z]:/.test(nome) &&
    !nome.split('/').includes('..') &&
    !/[\u0000-\u001f\u007f]/.test(nome)
  );
}

/**
 * A regra comum da lista central (contrato 1.5 e 2.9) [I7]: lança `RecusaZip` na primeira entrada que não passa.
 * `rotulo` começa as frases sobre o arquivo inteiro ("O arquivo", "O pacote").
 */
export function conferirEntradas(lista: readonly EntradaListada[], t: TetosLista, rotulo = 'O arquivo'): void {
  if (lista.length > t.entradas) throw new RecusaZip(`${rotulo} tem ${lista.length} entradas; o máximo é ${t.entradas}.`);
  const vistos = new Set<string>();
  const semCaixa = new Map<string, string>();
  let total = 0;
  for (const e of lista) {
    if (!nomeSeguro(e.nome)) throw new RecusaZip(`Entrada com caminho recusado: ${nomeVisivel(e.nome)}.`);
    if (vistos.has(e.nome)) throw new RecusaZip(`Entrada repetida: ${nomeVisivel(e.nome)}.`);
    vistos.add(e.nome);
    const chave = e.nome.toLowerCase();
    const outro = semCaixa.get(chave);
    if (outro !== undefined) throw new RecusaZip(`Entradas com o mesmo nome a menos de maiúsculas: ${nomeVisivel(outro)} e ${nomeVisivel(e.nome)}.`);
    semCaixa.set(chave, e.nome);
    if (e.cifrada) throw new RecusaZip(`Entrada cifrada: ${nomeVisivel(e.nome)}.`);
    if (e.metodo !== 0 && e.metodo !== 8) throw new RecusaZip(`Compressão não aceita em ${nomeVisivel(e.nome)}.`);
    if (t.porArquivo !== undefined && e.tamanho > t.porArquivo) throw new RecusaZip(`${nomeVisivel(e.nome)} passa do teto de ${rotuloBytes(t.porArquivo)}.`);
    total += e.tamanho;
    if (t.total !== undefined && total > t.total) throw new RecusaZip(`${rotulo} passa do teto total de ${rotuloBytes(t.total)}.`);
  }
}

/** XML, `.rels` e `.qde`: as entradas cujo texto é conferido (contrato 2.9). */
export const ehXml = (nome: string): boolean => /\.(xml|rels|qde)$/i.test(nome);

const ABRE_DTD = [Buffer.from('<!DOCTYPE'), Buffer.from('<!ENTITY')];

/** `<!DOCTYPE` ou `<!ENTITY` em qualquer ponto, sem diferenciar maiúsculas, procurado nos bytes (sem montar o texto). */
function temDtd(b: Buffer): boolean {
  for (let i = b.indexOf(0x3c); i >= 0 && i < b.length - 1; i = b.indexOf(0x3c, i + 1)) {
    if (b[i + 1] !== 0x21) continue;
    for (const marca of ABRE_DTD) {
      if (i + marca.length > b.length) continue;
      let igual = true;
      for (let k = 2; k < marca.length && igual; k++) igual = (b[i + k]! | 0x20) === (marca[k]! | 0x20);
      if (igual) return true;
    }
  }
  return false;
}

/** Uma entrada XML com `<!DOCTYPE`/`<!ENTITY` (contrato 2.9) → `RecusaZip`. Outros nomes passam. */
export function conferirDtd(nome: string, b: Buffer): void {
  if (ehXml(nome) && temDtd(b)) throw new RecusaZip(`${nomeVisivel(nome)} declara uma DTD (<!DOCTYPE ou <!ENTITY), o que não é aceito.`);
}

/**
 * Uma entrada XML que vai ser lida tem de estar em UTF-8 (contrato 2.9): com ou sem BOM; nunca UTF-16 ou UTF-32, nem bytes
 * que não são UTF-8; declarada como UTF-8 se houver declaração. Senão, `RecusaZip`. (Revisão da Tarefa 7, Fable M6: só
 * as partes que a leitura usa; uma parte que ninguém lê, como um `customXml` em UTF-16, não recusa o arquivo.)
 */
export function conferirUtf8(nome: string, b: Buffer): void {
  const naoUtf8 = () => new RecusaZip(`${nomeVisivel(nome)} não está em UTF-8.`);
  const [b0, b1, b2, b3] = [b[0], b[1], b[2], b[3]];
  if ((b0 === 0xff && b1 === 0xfe) || (b0 === 0xfe && b1 === 0xff) || (b0 === 0 && b1 === 0 && b2 === 0xfe && b3 === 0xff)) throw naoUtf8();
  if ((b0 === 0x3c && b1 === 0) || (b0 === 0 && b1 === 0x3c) || (b0 === 0 && b1 === 0 && b2 === 0 && b3 === 0x3c)) throw naoUtf8();
  if (!isUtf8(b)) throw naoUtf8();
  const inicio = b.subarray(0, 512).toString('utf8').replace(/^﻿/, '');
  const declaracao = /^<\?xml\b([^?]*)\?>/.exec(inicio);
  const codificacao = declaracao ? /\bencoding\s*=\s*(["'])(.*?)\1/i.exec(declaracao[1]!) : null;
  if (codificacao && !/^utf-?8$/i.test(codificacao[2]!.trim())) throw naoUtf8();
}

/** As duas conferências de uma entrada XML (UTF-8, depois DTD). Outros nomes passam sem conferência. */
export function conferirXml(nome: string, b: Buffer): void {
  if (!ehXml(nome)) return;
  conferirUtf8(nome, b);
  conferirDtd(nome, b);
}

/** Mensagens do yauzl sobre o nome da entrada (em inglês): viram a recusa em português, com o nome. */
const NOME_RECUSADO_YAUZL = /^(?:invalid characters in fileName|absolute path|invalid relative path): ([\s\S]*)$/;
/** O yauzl conferindo o tamanho declarado (`validateEntrySizes`). */
const TAMANHO_YAUZL = /too (?:many|few) bytes in the stream/;

function abrir(b: Buffer): Promise<yauzl.ZipFile> {
  return new Promise((res, rej) =>
    yauzl.fromBuffer(
      b,
      // strictFileNames: barra invertida é erro (sem ela, o yauzl a trocaria por '/'); validateEntrySizes: o yauzl para
      // quando a entrada descompacta mais (ou menos) do que declara
      { lazyEntries: true, validateEntrySizes: true, autoClose: false, strictFileNames: true, decodeStrings: true },
      (erro, z) => (erro || !z ? rej(new ErroZip()) : res(z)),
    ),
  );
}

/** A lista central inteira (sem descompactar); nome recusado pelo yauzl vira `RecusaZip`, o resto `ErroZip`. */
function listar(z: yauzl.ZipFile): Promise<yauzl.Entry[]> {
  return new Promise((res, rej) => {
    const lista: yauzl.Entry[] = [];
    let acabou = false;
    const falhar = (e: unknown) => {
      if (acabou) return;
      acabou = true;
      const nome = e instanceof Error ? NOME_RECUSADO_YAUZL.exec(e.message)?.[1] : undefined;
      rej(nome !== undefined ? new RecusaZip(`Entrada com caminho recusado: ${nomeVisivel(nome)}.`) : new ErroZip());
    };
    z.on('error', falhar); // fica até o fim: sem ouvinte, um 'error' derrubaria a thread
    z.on('entry', (e: yauzl.Entry) => {
      if (acabou) return;
      lista.push(e);
      z.readEntry();
    });
    z.on('end', () => {
      if (acabou) return;
      acabou = true;
      res(lista);
    });
    z.readEntry();
  });
}

function abrirLeitura(z: yauzl.ZipFile, e: yauzl.Entry): Promise<NodeJS.ReadableStream & { destroy(): void }> {
  return new Promise((res, rej) =>
    z.openReadStream(e, (erro, fluxo) => (erro || !fluxo ? rej(new ErroZip()) : res(fluxo as NodeJS.ReadableStream & { destroy(): void }))),
  );
}

/** Descompacta uma entrada contando os bytes reais: para no primeiro byte acima do teto dela ou do que resta do total. */
async function lerEntrada(z: yauzl.ZipFile, e: yauzl.Entry, porArquivo: number, restante: number, totalTeto: number, rotulo: string): Promise<Buffer> {
  const fluxo = await abrirLeitura(z, e);
  const partes: Buffer[] = [];
  let bytes = 0;
  try {
    for await (const pedaco of fluxo as AsyncIterable<Buffer>) {
      bytes += pedaco.length;
      if (bytes > porArquivo) throw new RecusaZip(`${nomeVisivel(e.fileName)} passa do teto de ${rotuloBytes(porArquivo)}.`);
      if (bytes > restante) throw new RecusaZip(`${rotulo} passa do teto total de ${rotuloBytes(totalTeto)}.`);
      partes.push(pedaco);
    }
  } catch (erro) {
    fluxo.destroy();
    if (erro instanceof RecusaZip) throw erro;
    if (erro instanceof Error && TAMANHO_YAUZL.test(erro.message)) throw new RecusaZip(`${nomeVisivel(e.fileName)} descompacta mais (ou menos) do que declara.`);
    throw new ErroZip();
  }
  return Buffer.concat(partes, bytes);
}

export type OpcoesLerZip = {
  /** Até quantas entradas (arquivos e pastas). */
  entradas: number;
  /** Cada entrada descompactada até isto (bytes reais). */
  porArquivo: number;
  /** Todas as entradas descompactadas até isto (bytes reais). */
  total: number;
  /**
   * Entradas de que o leitor não precisa: não voltam no mapa. Uma entrada XML ignorada ainda é descompactada (contando
   * os bytes) e conferida (DTD, UTF-8); as outras ignoradas nem são descompactadas.
   */
  ignorar?: (nome: string) => boolean;
  /** `'minusculas'`: as chaves do mapa em minúsculas (duas iguais sem diferenciar maiúsculas já foram recusadas). */
  caixa?: 'minusculas';
  /** Começa as frases sobre o arquivo inteiro (padrão: "O arquivo"). */
  rotulo?: string;
  /**
   * `false`: o UTF-8 não é conferido aqui (só a DTD); quem lê confere as partes que usa (`conferirUtf8`). Padrão: todo XML.
   */
  utf8?: boolean;
  /**
   * (Tarefa 9, QDPX) O teto de cada entrada pelo nome (bytes reais), no lugar de `porArquivo`: o `.txt` até 1 MiB e o
   * `project.qde` até 64 MiB. Nunca acima de `porArquivo`, que continua valendo para os tamanhos declarados.
   */
  porNome?: (nome: string) => number;
  /**
   * (Tarefa 9, QDPX) As entradas ignoradas que não são XML (nunca descompactadas, como o `.docx`) ficam fora dos tetos de
   * tamanho declarado (por entrada e no total): só o que é lido conta.
   */
  ignoradasForaDosTetos?: true;
  /**
   * (Revisão da Tarefa 9, Fable M4) Teto das entradas lidas (as não ignoradas, sem as pastas), com a mensagem da recusa: o
   * teto de `entradas` vale para a lista inteira, e este, só para o que é descompactado.
   */
  lidas?: { teto: number; mensagem: string };
};

/**
 * Lê o zip da memória (contrato 2.9) [I7]: a lista central conferida inteira antes de descompactar (`conferirEntradas`,
 * com os tamanhos declarados), depois cada arquivo descompactado com os bytes reais contados e o XML conferido
 * (`conferirXml`). Devolve os bytes de cada arquivo (as pastas não entram), na ordem do zip. Lança `RecusaZip` ou
 * `ErroZip`.
 */
export async function lerZip(bytes: Uint8Array, t: OpcoesLerZip): Promise<Map<string, Buffer>> {
  const rotulo = t.rotulo ?? 'O arquivo';
  const z = await abrir(Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  try {
    // antes de listar: 100 mil entradas não chegam a ser lidas
    if (z.entryCount > t.entradas) throw new RecusaZip(`${rotulo} tem ${z.entryCount} entradas; o máximo é ${t.entradas}.`);
    const lista = await listar(z);
    // o binário ignorado nunca é descompactado: com `ignoradasForaDosTetos`, o tamanho que ele declara não conta
    const foraDosTetos = (nome: string) => t.ignoradasForaDosTetos === true && !ehXml(nome) && (t.ignorar?.(nome) ?? false);
    conferirEntradas(
      lista.map((e) => ({ nome: e.fileName, cifrada: e.isEncrypted(), metodo: e.compressionMethod, tamanho: foraDosTetos(e.fileName) ? 0 : e.uncompressedSize })),
      t,
      rotulo,
    );
    if (t.lidas && lista.filter((e) => !e.fileName.endsWith('/') && !(t.ignorar?.(e.fileName) ?? false)).length > t.lidas.teto) throw new RecusaZip(t.lidas.mensagem);
    const saida = new Map<string, Buffer>();
    let total = 0;
    for (const e of lista) {
      if (e.fileName.endsWith('/')) continue;
      const ignorada = t.ignorar?.(e.fileName) ?? false;
      const xml = ehXml(e.fileName);
      if (ignorada && !xml) continue;
      const teto = t.porNome ? Math.min(t.porNome(e.fileName), t.porArquivo) : t.porArquivo;
      const dados = await lerEntrada(z, e, teto, t.total - total, t.total, rotulo);
      total += dados.length;
      if (xml) {
        if (t.utf8 !== false) conferirUtf8(e.fileName, dados);
        conferirDtd(e.fileName, dados);
      }
      if (!ignorada) saida.set(t.caixa === 'minusculas' ? e.fileName.toLowerCase() : e.fileName, dados);
    }
    return saida;
  } finally {
    z.close();
  }
}

/** Um zip novo (entradas guardadas, sem compressão), na ordem dada: o que o leitor de planilha recebe (contrato 2.9). */
export function remontarZip(entradas: Iterable<readonly [string, Buffer]>): Promise<Buffer> {
  const zip = new yazl.ZipFile();
  for (const [nome, dados] of entradas) zip.addBuffer(dados, nome, { compress: false });
  zip.end();
  return new Promise((res, rej) => {
    const partes: Buffer[] = [];
    zip.outputStream.on('data', (c: Buffer) => partes.push(c));
    zip.outputStream.on('error', rej);
    zip.outputStream.on('end', () => res(Buffer.concat(partes)));
  });
}
