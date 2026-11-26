// Pacotes de teste: o projeto fictício preparado uma vez por arquivo de teste, empacotado pela mesma função do
// script (`scripts/empacotar-projeto.ts`), e zips montados à mão (com yazl) para os casos malformados.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import yazl from 'yazl';
import { prepararProjeto } from '../../../src/origem/preparar';
import { fixture, RAIZ_FICTICIO, VIDEO_TESTE } from '../origem/fixture';

let modelo: string | null = null;

/** Pasta do projeto fictício (contrato 1, sem banco), preparada uma vez por arquivo de teste. */
export function projetoFicticio(): string {
  if (modelo) return modelo;
  const pasta = join(mkdtempSync(join(tmpdir(), 'sis-pacote-modelo-')), 'projeto');
  prepararProjeto(
    {
      pesquisa: RAIZ_FICTICIO,
      caminhos: {
        corpus: fixture('corpus_comentarios.csv'),
        mestre: fixture('mestre.jsonl'),
        mapa: fixture('mapa-dos-videos.json'),
        mestreCsv: fixture('mestre.csv'),
        livro: fixture('livro-de-codigos.md'),
        divergencias: fixture('divergencias-concordancia.json'),
        transcricao: { L: fixture('transcricoes/L.md'), E: fixture('transcricoes/E.md') },
        video: { L: VIDEO_TESTE, E: VIDEO_TESTE },
      },
    },
    pasta,
  );
  modelo = pasta;
  return pasta;
}

// `scripts/` fica fora do tsconfig.node.json (projeto composto): um import estático daria TS6307. O especificador em
// variável faz o tsc não seguir o arquivo; o vitest o carrega normalmente. Com `scripts/**/*` no include, volta a ser
// `import { empacotarProjeto } from '../../../scripts/empacotar-projeto'`.
const SCRIPT_EMPACOTAR = '../../../scripts/empacotar-projeto';
type ModuloEmpacotar = { empacotarProjeto: (pastaProjeto: string, destinoZip: string) => Promise<void> };

/** Empacota o projeto fictício em `destino` (pela função do script). */
export async function pacoteFicticio(destino: string): Promise<string> {
  mkdirSync(dirname(destino), { recursive: true });
  const { empacotarProjeto } = (await import(/* @vite-ignore */ SCRIPT_EMPACOTAR)) as ModuloEmpacotar;
  await empacotarProjeto(projetoFicticio(), destino);
  return destino;
}

export type EntradaZip = { nome: string; dados: Buffer; comprimir?: boolean } | { nome: string; pasta: true };

/** As entradas de um pacote válido do projeto fictício, em memória, para variar nos testes. */
export function entradasDoProjeto(pasta = projetoFicticio()): EntradaZip[] {
  const entradas: EntradaZip[] = [{ nome: 'manifesto.json', dados: readFileSync(join(pasta, 'manifesto.json')) }];
  for (const sub of ['origem', 'midia'])
    for (const nome of readdirSync(join(pasta, sub)).sort())
      entradas.push({ nome: `${sub}/${nome}`, dados: readFileSync(join(pasta, sub, nome)), comprimir: sub === 'origem' });
  return entradas;
}

export function manifestoDe(entradas: EntradaZip[]): Record<string, unknown> & { origem: Record<string, { sha256: string; bytes: number }> } {
  const e = entradas.find((x) => x.nome === 'manifesto.json');
  if (!e || 'pasta' in e) throw new Error('sem manifesto');
  return JSON.parse(e.dados.toString('utf8'));
}

/** Troca (ou acrescenta) uma entrada pelo nome. */
export function comEntrada(entradas: EntradaZip[], nova: EntradaZip): EntradaZip[] {
  const i = entradas.findIndex((x) => x.nome === nova.nome);
  return i < 0 ? [...entradas, nova] : entradas.map((x, j) => (j === i ? nova : x));
}

export function comManifesto(entradas: EntradaZip[], m: unknown): EntradaZip[] {
  return comEntrada(entradas, { nome: 'manifesto.json', dados: Buffer.from(JSON.stringify(m, null, 2)) });
}

export function montarZip(destino: string, entradas: EntradaZip[]): Promise<string> {
  mkdirSync(dirname(destino), { recursive: true });
  const zip = new yazl.ZipFile();
  for (const e of entradas) {
    if ('pasta' in e) zip.addEmptyDirectory(e.nome);
    else zip.addBuffer(e.dados, e.nome, { compress: e.comprimir ?? true });
  }
  zip.end();
  return new Promise((res, rej) => {
    const partes: Buffer[] = [];
    zip.outputStream.on('data', (c: Buffer) => partes.push(c));
    zip.outputStream.on('error', rej);
    zip.outputStream.on('end', () => {
      writeFileSync(destino, Buffer.concat(partes));
      res(destino);
    });
  });
}

/**
 * Troca um nome de entrada por outro de mesmo tamanho, nos bytes do zip (cabeçalho local e diretório central).
 * Serve para nomes que o yazl recusa montar (`../x`, `/x`, `C:/x`, barra invertida).
 */
export function trocarNome(zip: string, de: string, para: string): void {
  const a = Buffer.from(de, 'utf8'), b = Buffer.from(para, 'utf8');
  if (a.length !== b.length) throw new Error('os nomes precisam ter o mesmo tamanho');
  const buf = readFileSync(zip);
  let n = 0;
  for (let i = buf.indexOf(a); i >= 0; i = buf.indexOf(a, i + a.length)) {
    b.copy(buf, i);
    n++;
  }
  if (n !== 2) throw new Error(`esperava o nome 2 vezes no zip, achei ${n}`);
  writeFileSync(zip, buf);
}

/** Muda o tamanho descompactado declarado de uma entrada no diretório central e no cabeçalho local (o zip mente). */
export function declararTamanho(zip: string, nome: string, tamanho: number): void {
  const buf = readFileSync(zip);
  const fim = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = buf.readUInt32LE(fim + 16);
  const total = buf.readUInt16LE(fim + 10);
  let achou = false;
  for (let k = 0; k < total; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('diretório central inesperado');
    const tamNome = buf.readUInt16LE(p + 28), tamExtra = buf.readUInt16LE(p + 30), tamComent = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    if (buf.toString('utf8', p + 46, p + 46 + tamNome) === nome) {
      buf.writeUInt32LE(tamanho, p + 24);
      buf.writeUInt32LE(tamanho, local + 22);
      achou = true;
    }
    p += 46 + tamNome + tamExtra + tamComent;
  }
  if (!achou) throw new Error(`entrada não encontrada: ${nome}`);
  writeFileSync(zip, buf);
}

/** Lista recursiva (caminhos relativos com '/'), em ordem. */
export function arvore(pasta: string): string[] {
  const saida: string[] = [];
  const andar = (p: string) => {
    let nomes: string[];
    try {
      nomes = readdirSync(p);
    } catch {
      return;
    }
    for (const n of nomes) {
      const c = join(p, n);
      saida.push(relative(pasta, c).split('\\').join('/'));
      if (statSync(c).isDirectory()) andar(c);
    }
  };
  andar(pasta);
  return saida.sort();
}

export function limparAjuda(): void {
  if (modelo) rmSync(dirname(modelo), { recursive: true, force: true });
  modelo = null;
}
