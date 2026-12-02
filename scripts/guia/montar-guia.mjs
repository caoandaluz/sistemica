// Monta o guia do Sistemica: fotografa as ilustrações (docs/guia/ilustracoes.html) com o Edge sem tela, troca os
// marcadores do modelo (docs/guia/guia.html) pelas imagens em `data:` e pela versão do package.json, e imprime o PDF.
//
//   node scripts/guia/montar-guia.mjs <pasta-telas> <saida>
//
// <pasta-telas>: as capturas de tests/e2e/guia-telas.spec.ts (pacote fictício), <nome>.png.
// <saida>: recebe ilus/<id>.png, "Guia do Sistemica <versao>.html" e "Guia do Sistemica <versao>.pdf".
// Variáveis opcionais: SISTEMICA_EDGE (caminho do msedge.exe) e SISTEMICA_GUIA_PERFIL (pasta do perfil do Edge).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const EDGE = process.env.SISTEMICA_EDGE ?? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PERFIL = process.env.SISTEMICA_GUIA_PERFIL ?? join(tmpdir(), 'sistemica-guia-edge');

function sair(msg) {
  console.error(`montar-guia: ${msg}`);
  process.exit(1);
}

const [pastaTelas, saida] = process.argv.slice(2).map((p) => (p ? resolve(p) : p));
if (!pastaTelas || !saida) sair('uso: node scripts/guia/montar-guia.mjs <pasta-telas> <saida>');
if (!existsSync(pastaTelas)) sair(`a pasta das telas não existe: ${pastaTelas}`);
if (!existsSync(EDGE)) sair(`Edge não encontrado em ${EDGE} (use SISTEMICA_EDGE)`);
// a saída fica fora do repositório (as imagens do guia nunca entram no git); conferido antes de criar qualquer pasta,
// pelo ancestral mais próximo que já existe
let existente = saida;
while (!existsSync(existente)) existente = dirname(existente);
const dentro = relative(realpathSync(RAIZ), join(realpathSync(existente), relative(existente, saida)));
if (!dentro.startsWith('..') && !/^[a-zA-Z]:/.test(dentro)) sair('a pasta de saída tem de ficar fora do repositório');
mkdirSync(join(saida, 'ilus'), { recursive: true });

const versao = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version;
const modelo = readFileSync(join(RAIZ, 'docs', 'guia', 'guia.html'), 'utf8');
const ilustracoes = join(RAIZ, 'docs', 'guia', 'ilustracoes.html');
const fonteIlus = readFileSync(ilustracoes, 'utf8');

function edge(args) {
  const r = spawnSync(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${PERFIL}`, ...args], { encoding: 'utf8', timeout: 120_000 });
  if (r.error) sair(`o Edge falhou: ${r.error.message}`);
}

function alturaDoQuadro(id) {
  const m = new RegExp(`id="${id}"[^>]*style="height:(\\d+)px"`).exec(fonteIlus);
  if (!m) sair(`ilustração sem quadro ou sem altura: ${id}`);
  return Number(m[1]);
}

const dataPng = (arquivo) => `data:image/png;base64,${readFileSync(arquivo).toString('base64')}`;
const faltando = [];

let html = modelo.replace(/\{\{versao\}\}/g, versao);
html = html.replace(/\{\{ilus:([a-z0-9-]+)\}\}/g, (_, id) => {
  const png = join(saida, 'ilus', `${id}.png`);
  rmSync(png, { force: true }); // um PNG velho nunca passa por novo se o Edge falhar em silêncio
  edge([`--screenshot=${png}`, `--window-size=760,${alturaDoQuadro(id)}`, `${pathToFileURL(ilustracoes).href}#${id}`]);
  if (!existsSync(png) || statSync(png).size === 0) {
    faltando.push(`ilus:${id}`);
    return '';
  }
  return `<img alt="ilustração" src="${dataPng(png)}">`;
});
html = html.replace(/\{\{tela:([a-z0-9-]+)\}\}/g, (_, nome) => {
  const png = join(pastaTelas, `${nome}.png`);
  if (!existsSync(png)) {
    faltando.push(`tela:${nome}`);
    return '';
  }
  return `<img alt="tela do Sistemica" src="${dataPng(png)}">`;
});
if (faltando.length) sair(`imagens que faltam: ${faltando.join(', ')}`);
if (/\{\{[^}]*\}\}/.test(html)) sair('sobrou marcador sem troca no modelo');

const nome = `Guia do Sistemica ${versao}`;
const arquivoHtml = join(saida, `${nome}.html`);
const arquivoPdf = join(saida, `${nome}.pdf`);
writeFileSync(arquivoHtml, html);
edge([`--print-to-pdf=${arquivoPdf}`, '--no-pdf-header-footer', pathToFileURL(arquivoHtml).href]);
if (!existsSync(arquivoPdf) || statSync(arquivoPdf).size === 0) sair('o PDF não foi gerado');
console.log(`ok: ${arquivoHtml} (${statSync(arquivoHtml).size} B); ${arquivoPdf} (${statSync(arquivoPdf).size} B)`);
