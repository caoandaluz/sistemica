// Zips montados na memória para os testes de leitura segura (contrato 2.9, tetos [I7]; Review Focus 4): o yazl monta o
// zip, e as funções abaixo mexem nos bytes para fazer o que ele não deixa (nome com `..`, barra invertida, entrada
// cifrada, tamanho declarado menor do que o real, método de compressão desconhecido). Sem dados da pesquisa.
import { crc32 } from 'node:zlib';
import yazl from 'yazl';

export type EntradaMemoria = { nome: string; dados: Buffer | string; comprimir?: boolean } | { nome: string; pasta: true };

/** O zip das entradas, na ordem dada (o yazl não recusa nome repetido). */
export function zipNaMemoria(entradas: readonly EntradaMemoria[]): Promise<Buffer> {
  const zip = new yazl.ZipFile();
  for (const e of entradas) {
    if ('pasta' in e) zip.addEmptyDirectory(e.nome);
    else zip.addBuffer(Buffer.isBuffer(e.dados) ? e.dados : Buffer.from(e.dados, 'utf8'), e.nome, { compress: e.comprimir ?? true });
  }
  zip.end();
  return new Promise((res, rej) => {
    const partes: Buffer[] = [];
    zip.outputStream.on('data', (c: Buffer) => partes.push(c));
    zip.outputStream.on('error', rej);
    zip.outputStream.on('end', () => res(Buffer.concat(partes)));
  });
}

/**
 * Um zip com `n` entradas vazias (`e0`, `e1`…), guardadas, montado à mão (o yazl leva minutos com 100 mil entradas), com o
 * fim de diretório ZIP64 (mais de 65.535 entradas).
 */
export function zipComMuitasEntradas(n: number): Buffer {
  return zipGuardado(Array.from({ length: n }, (_, i) => ({ nome: `e${i}`, dados: Buffer.alloc(0) })));
}

/**
 * (Tarefa 9) Um zip com as entradas dadas, guardadas (sem compressão), montado à mão como `zipComMuitasEntradas`: rápido
 * com dezenas de milhares de entradas.
 */
export function zipGuardado(entradas: readonly { nome: string; dados: Buffer }[]): Buffer {
  const n = entradas.length;
  const locais: Buffer[] = [];
  const centrais: Buffer[] = [];
  let pos = 0;
  for (const e of entradas) {
    const nome = Buffer.from(e.nome, 'utf8');
    const crc = crc32(e.dados);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt16LE(20, 4);
    l.writeUInt16LE(0x0800, 6);
    l.writeUInt16LE(0x21, 12);
    l.writeUInt32LE(crc, 14);
    l.writeUInt32LE(e.dados.length, 18);
    l.writeUInt32LE(e.dados.length, 22);
    l.writeUInt16LE(nome.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(0x21, 14);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(e.dados.length, 20);
    c.writeUInt32LE(e.dados.length, 24);
    c.writeUInt16LE(nome.length, 28);
    c.writeUInt32LE(pos, 42);
    locais.push(l, nome, e.dados);
    centrais.push(c, nome);
    pos += 30 + nome.length + e.dados.length;
  }
  const central = Buffer.concat(centrais);
  const z64 = Buffer.alloc(56);
  z64.writeUInt32LE(0x06064b50, 0);
  z64.writeBigUInt64LE(44n, 4);
  z64.writeUInt16LE(45, 12);
  z64.writeUInt16LE(45, 14);
  z64.writeBigUInt64LE(BigInt(n), 24);
  z64.writeBigUInt64LE(BigInt(n), 32);
  z64.writeBigUInt64LE(BigInt(central.length), 40);
  z64.writeBigUInt64LE(BigInt(pos), 48);
  const localizador = Buffer.alloc(20);
  localizador.writeUInt32LE(0x07064b50, 0);
  localizador.writeBigUInt64LE(BigInt(pos + central.length), 8);
  localizador.writeUInt32LE(1, 16);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(0xffff, 8);
  fim.writeUInt16LE(0xffff, 10);
  fim.writeUInt32LE(0xffffffff, 12);
  fim.writeUInt32LE(0xffffffff, 16);
  return Buffer.concat([...locais, central, z64, localizador, fim]);
}

/** Cada entrada do diretório central: a posição dela e a do cabeçalho local. */
function entradas(buf: Buffer): { nome: string; central: number; local: number }[] {
  const fim = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = buf.readUInt32LE(fim + 16);
  const total = buf.readUInt16LE(fim + 10);
  const r: { nome: string; central: number; local: number }[] = [];
  for (let k = 0; k < total; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('diretório central inesperado');
    const tamNome = buf.readUInt16LE(p + 28), tamExtra = buf.readUInt16LE(p + 30), tamComent = buf.readUInt16LE(p + 32);
    r.push({ nome: buf.toString('utf8', p + 46, p + 46 + tamNome), central: p, local: buf.readUInt32LE(p + 42) });
    p += 46 + tamNome + tamExtra + tamComent;
  }
  return r;
}

function achar(buf: Buffer, nome: string) {
  const e = entradas(buf).find((x) => x.nome === nome);
  if (!e) throw new Error(`entrada não encontrada: ${nome}`);
  return e;
}

/** Troca um nome por outro de mesmo tamanho (no diretório central e no cabeçalho local). */
export function trocarNomeNoZip(zip: Buffer, de: string, para: string): Buffer {
  const a = Buffer.from(de, 'utf8'), b = Buffer.from(para, 'utf8');
  if (a.length !== b.length) throw new Error('os nomes precisam ter o mesmo tamanho');
  const buf = Buffer.from(zip);
  const e = achar(buf, de);
  b.copy(buf, e.central + 46);
  b.copy(buf, e.local + 30);
  return buf;
}

/** O tamanho descompactado declarado de uma entrada passa a ser `tamanho` (o zip mente). */
export function declararTamanhoNoZip(zip: Buffer, nome: string, tamanho: number): Buffer {
  const buf = Buffer.from(zip);
  const e = achar(buf, nome);
  buf.writeUInt32LE(tamanho, e.central + 24);
  buf.writeUInt32LE(tamanho, e.local + 22);
  return buf;
}

/** Liga o bit de entrada cifrada (bit 0 do campo de opções) de uma entrada. */
export function cifrarNoZip(zip: Buffer, nome: string): Buffer {
  const buf = Buffer.from(zip);
  const e = achar(buf, nome);
  buf.writeUInt16LE(buf.readUInt16LE(e.central + 8) | 1, e.central + 8);
  buf.writeUInt16LE(buf.readUInt16LE(e.local + 6) | 1, e.local + 6);
  return buf;
}

/** Troca o método de compressão declarado de uma entrada. */
export function metodoNoZip(zip: Buffer, nome: string, metodo: number): Buffer {
  const buf = Buffer.from(zip);
  const e = achar(buf, nome);
  buf.writeUInt16LE(metodo, e.central + 10);
  buf.writeUInt16LE(metodo, e.local + 8);
  return buf;
}
