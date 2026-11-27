// Instalador "com projeto" (Windows): o instalador NSIS comum mais o pacote do projeto da pesquisa em
// resources/projeto/Sistemica-projeto.zip e uma página com a caixa "Começar com o projeto da pesquisa".
// Só roda nesta máquina, à mão: o pacote tem os dados reais e nunca vai para o git nem para o GitHub (o CI segue
// fazendo só os instaladores comuns). Ver docs/decisoes/instaladores.md.
//
// Uso: npm run instalador:projeto -- <pacote.zip> [--saida <pasta>]
//   (faz antes o `electron-vite build`)
// Saída padrão: <pasta temporária do sistema>/release-projeto (com TMP=D:\sistemica-tmp, D:\sistemica-tmp\release-projeto).
// O pacote e a saída precisam ficar fora do repositório.
const { spawnSync } = require('node:child_process');
const { existsSync, realpathSync, statSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { basename, dirname, isAbsolute, join, relative, resolve } = require('node:path');

const RAIZ = resolve(__dirname, '..');

/** A lista padrão do electron-builder (NsisTarget) mais `.zip`: a opção substitui a padrão, não se soma a ela. */
const PRE_COMPRIMIDOS = ['.avi', '.mov', '.m4v', '.mp4', '.m4p', '.qt', '.mkv', '.webm', '.vmdk', '.zip'];

/**
 * Caminho real de `p` mesmo que ele (ou parte dele) ainda não exista: o real do ancestral mais próximo que existe,
 * mais o resto. Assim um atalho ou junção que leve para dentro do repositório é visto.
 */
function caminhoReal(p) {
  const resto = [];
  let atual = resolve(p);
  while (!existsSync(atual)) {
    const pai = dirname(atual);
    if (pai === atual) return resolve(p);
    resto.unshift(basename(atual));
    atual = pai;
  }
  return join(realpathSync.native(atual), ...resto);
}

function parar(mensagem) {
  console.error(`instalador:projeto: ${mensagem}`);
  process.exit(1);
}

/** `alvo` dentro do repositório (ou igual a ele)? */
function dentroDoRepositorio(alvo) {
  const rel = relative(realpathSync.native(RAIZ), alvo);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function lerArgumentos(argv) {
  let zip;
  let saida = join(tmpdir(), 'release-projeto');
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--saida') {
      if (!argv[i + 1]) parar('falta a pasta depois de --saida.');
      saida = argv[++i];
    } else if (!zip) zip = argv[i];
    else parar(`argumento a mais: ${argv[i]}`);
  }
  return { zip, saida: resolve(saida) };
}

async function principal() {
  if (process.platform !== 'win32') parar('só no Windows (o instalador NSIS com o projeto é feito nesta máquina, nunca no CI).');
  const { zip, saida } = lerArgumentos(process.argv.slice(2));
  if (!zip) parar('informe o pacote do projeto: npm run instalador:projeto -- <caminho do pacote .zip>');
  const caminho = resolve(zip);
  if (!existsSync(caminho)) parar(`pacote não encontrado: ${caminho}`);
  const info = statSync(caminho);
  if (!info.isFile() || info.size === 0) parar(`não é um arquivo com conteúdo: ${caminho}`);
  if (!/\.zip$/i.test(caminho)) parar(`o pacote precisa ser um .zip: ${caminho}`);
  const real = realpathSync.native(caminho);
  if (dentroDoRepositorio(real)) parar('o pacote está dentro do repositório; deixe-o fora (os dados nunca entram no git).');
  if (dentroDoRepositorio(caminhoReal(saida))) parar(`a saída precisa ficar fora do repositório: ${saida}`);

  // a build (out/) feita aqui, e não com `&&` no script do npm: no Windows, o npm 11 estraga o argumento com espaço
  // ("Pesquisa Rafa") quando o script tem `&&`
  const vite = spawnSync(process.execPath, [join(RAIZ, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js'), 'build'], { cwd: RAIZ, stdio: 'inherit' });
  if (vite.status !== 0) parar('a build (electron-vite build) falhou.');

  console.log(`instalador:projeto: pacote ${(info.size / 1048576).toFixed(1)} MiB; saída em ${saida}`);
  const { build, Platform, Arch } = require('electron-builder');
  const inicio = Date.now();
  // o objeto se soma ao electron-builder.yml (as listas são concatenadas): fusíveis (afterPack), asar com integridade,
  // vídeo da fumaça e o resto ficam como no instalador comum
  const arquivos = await build({
    projectDir: RAIZ,
    targets: Platform.WINDOWS.createTarget(['nsis'], Arch.x64),
    publish: 'never',
    config: {
      directories: { output: saida },
      extraResources: [{ from: real, to: 'projeto/Sistemica-projeto.zip' }],
      win: { artifactName: 'Sistemica-${version}-win-x64-com-projeto.${ext}' },
      nsis: {
        oneClick: false,
        perMachine: false,
        allowElevation: false,
        allowToChangeInstallationDirectory: false,
        include: 'build/installer-projeto.nsh',
        installerLanguages: ['pt_BR'],
        language: '1046',
        // o zip fica fora do 7z do aplicativo (já vem comprimido; recomprimir só gastaria tempo)
        preCompressedFileExtensions: PRE_COMPRIMIDOS,
      },
    },
  });
  const exe = arquivos.find((f) => /-com-projeto\.exe$/.test(f));
  if (!exe) parar(`o electron-builder não gerou o instalador esperado (${arquivos.join(', ')}).`);
  console.log(`instalador:projeto: ${exe} (${(statSync(exe).size / 1048576).toFixed(1)} MiB) em ${Math.round((Date.now() - inicio) / 1000)} s`);
}

principal().catch((e) => parar(e instanceof Error ? e.message : String(e)));
