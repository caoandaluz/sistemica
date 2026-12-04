// Falha (código 1) se um teste de ponta a ponta usar um atalho só do Windows: `'Control+…'` ou `'Meta+…'` numa tecla
// (`press`), ou `'Control'`/`'Meta'` em `modifiers: [...]`. No macOS, Ctrl+clique é o clique secundário e Ctrl+A num
// campo vai ao começo da linha; os testes usam `ControlOrMeta` (Ctrl no Windows, Cmd no Mac), que o programa aceita
// (ele olha `ctrlKey || metaKey`). Exceção só com o comentário `// atalho-ok: <motivo>` na mesma linha ou na de cima.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const TECLA = /(['"`])(Control|Meta)\+/;
const MODIFICADOR = /modifiers\s*:\s*\[[^\]]*(['"`])(Control|Meta)\1/;
const EXCECAO = /\/\/\s*atalho-ok:\s*\S/;

/** Os problemas de um arquivo: `arquivo:linha: trecho`. */
export function conferirTexto(arquivo, texto) {
  const linhas = texto.split(/\r?\n/);
  const problemas = [];
  linhas.forEach((linha, i) => {
    if (!TECLA.test(linha) && !MODIFICADOR.test(linha)) return;
    if (EXCECAO.test(linha) || (i > 0 && EXCECAO.test(linhas[i - 1]) && /^\s*\/\//.test(linhas[i - 1]))) return;
    problemas.push(`${arquivo}:${i + 1}: ${linha.trim()}`);
  });
  return problemas;
}

/** Os problemas de todos os `.ts` de `pasta` (e subpastas). */
export function conferirPasta(pasta, base = pasta) {
  const problemas = [];
  for (const e of readdirSync(pasta, { withFileTypes: true })) {
    const caminho = join(pasta, e.name);
    if (e.isDirectory()) problemas.push(...conferirPasta(caminho, base));
    else if (/\.(ts|mts|js|mjs)$/.test(e.name)) problemas.push(...conferirTexto(relative(base, caminho).replaceAll('\\', '/'), readFileSync(caminho, 'utf8')));
  }
  return problemas;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const pasta = process.argv[2] ?? join('tests', 'e2e');
  const problemas = conferirPasta(pasta).map((p) => `${pasta.replaceAll('\\', '/')}/${p}`);
  if (problemas.length > 0) {
    console.error('Atalho só do Windows nos testes de ponta a ponta (use ControlOrMeta, ou // atalho-ok: <motivo>):');
    for (const p of problemas) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log('OK: nenhum atalho só do Windows em tests/e2e');
}
