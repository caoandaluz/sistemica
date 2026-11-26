// Uso: npx tsx scripts/empacotar-projeto.ts --projeto <pasta do projeto> --destino <arquivo .zip>
// Monta o pacote (contrato 1.5) a partir de uma pasta de projeto (contrato 1): manifesto.json, os arquivos de
// origem/ que o manifesto lista e os dois vídeos, sem compressão. O destino fica FORA do repositório.
import { closeSync, createWriteStream, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import yazl from 'yazl';
import { Manifesto } from '../src/origem/manifesto';

const REPOSITORIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function dentroDoRepositorio(alvo: string): boolean {
  const relativo = path.relative(REPOSITORIO, alvo);
  return relativo === '' || (!relativo.startsWith('..') && !path.isAbsolute(relativo));
}

function conferirTamanho(arquivo: string, bytes: number, rotulo: string): void {
  let tamanho: number;
  try {
    tamanho = statSync(arquivo).size;
  } catch {
    throw new Error(`Falta ${rotulo} na pasta do projeto.`);
  }
  if (tamanho !== bytes) throw new Error(`${rotulo}: ${tamanho} bytes, o manifesto diz ${bytes}.`);
}

/** Empacota a pasta do projeto em `destinoZip` (escreve em `.parcial` e só então dá o nome final). */
export async function empacotarProjeto(pastaProjeto: string, destinoZip: string): Promise<void> {
  const pasta = path.resolve(pastaProjeto);
  const destino = path.resolve(destinoZip);
  // dado real nunca entra no repositório
  if (dentroDoRepositorio(destino)) throw new Error(`Destino dentro do repositório (${REPOSITORIO}); use uma pasta fora dele.`);
  if (existsSync(destino)) throw new Error(`O destino já existe: ${destino}`);

  const manifesto = Manifesto.parse(JSON.parse(readFileSync(path.join(pasta, 'manifesto.json'), 'utf8')));
  const zip = new yazl.ZipFile();
  zip.addFile(path.join(pasta, 'manifesto.json'), 'manifesto.json');
  zip.addEmptyDirectory('origem/');
  for (const nome of Object.keys(manifesto.origem).sort()) {
    if (!/^[A-Za-z0-9._-]+$/.test(nome)) throw new Error(`Nome de arquivo de origem recusado: ${nome}`);
    const arquivo = path.join(pasta, 'origem', nome);
    conferirTamanho(arquivo, manifesto.origem[nome]!.bytes, `origem/${nome}`);
    zip.addFile(arquivo, `origem/${nome}`, { compress: true });
  }
  zip.addEmptyDirectory('midia/');
  for (const video of ['L', 'E'] as const) {
    const nome = `video-${video}.mp4`;
    if (manifesto.midia[video].arquivo !== nome) throw new Error(`O manifesto chama o vídeo ${video} de ${manifesto.midia[video].arquivo}; esperava ${nome}.`);
    const arquivo = path.join(pasta, 'midia', nome);
    conferirTamanho(arquivo, manifesto.midia[video].bytes, `midia/${nome}`);
    zip.addFile(arquivo, `midia/${nome}`, { compress: false }); // vídeo já é comprimido
  }
  zip.end();

  mkdirSync(path.dirname(destino), { recursive: true });
  const parcial = `${destino}.parcial`;
  rmSync(parcial, { force: true });
  try {
    await pipeline(zip.outputStream, createWriteStream(parcial, { flags: 'wx' }));
    const fd = openSync(parcial, 'r+');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(parcial, destino);
  } catch (e) {
    rmSync(parcial, { force: true });
    throw e;
  }
}

function argumento(nome: string): string {
  const i = process.argv.indexOf(`--${nome}`);
  const valor = i >= 0 ? process.argv[i + 1] : undefined;
  if (!valor) {
    console.error(`Uso: npx tsx scripts/empacotar-projeto.ts --projeto <pasta> --destino <arquivo .zip>\nFalta --${nome}.`);
    process.exit(2);
  }
  return valor;
}

const executadoDireto = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDireto) {
  const projeto = argumento('projeto');
  const destino = path.resolve(argumento('destino'));
  const inicio = performance.now();
  empacotarProjeto(projeto, destino).then(
    () => {
      const mb = statSync(destino).size / (1024 * 1024);
      console.log('Pacote:', destino);
      console.log('Tamanho:', `${mb.toFixed(1)} MiB`, '| tempo:', `${((performance.now() - inicio) / 1000).toFixed(1)} s`);
    },
    (e: unknown) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    },
  );
}
