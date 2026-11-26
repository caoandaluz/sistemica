// Falha (código 1) se algum arquivo versionado puder ser dado real da pesquisa:
// extensão de dado ou mais de 2 MB fora de tests/fixtures/, ou o padrão de autor real em qualquer arquivo fora de tests/fixtures/.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

const EXT = /\.(sqlite|sqlite-.*|db|jsonl|xlsx|qdpx|csv|ods|zip|mp4|m4a|webm|sistemica)$/i;
const AUTOR_REAL = /autor_\d{4}/;
const LIMITE = 2 * 1024 * 1024;
const LIBERADO = (f) => f.startsWith('tests/fixtures/');
// arquivos que citam o padrão só como regra (este script, o plano e o desenho)
const CITAM_PADRAO = new Set(['scripts/checar-dados.mjs']);
const CITAM_PADRAO_PASTA = /^docs\//;

const arquivos = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
const problemas = [];
for (const f of arquivos) {
  if (LIBERADO(f)) continue;
  if (EXT.test(f)) problemas.push(`${f}: extensão de dado`);
  let tam = 0;
  try {
    tam = statSync(f).size;
  } catch {
    continue; // apagado na árvore de trabalho
  }
  if (tam > LIMITE) problemas.push(`${f}: ${(tam / 1048576).toFixed(1)} MB`);
  if (CITAM_PADRAO.has(f) || CITAM_PADRAO_PASTA.test(f) || tam > LIMITE) continue;
  const texto = readFileSync(f).toString('latin1');
  if (AUTOR_REAL.test(texto)) problemas.push(`${f}: contém o padrão de autor real`);
}
// e nada de autor real nem nos fixtures
for (const f of arquivos.filter(LIBERADO)) {
  if (AUTOR_REAL.test(readFileSync(f).toString('latin1'))) problemas.push(`${f}: fixture com o padrão de autor real`);
}

if (problemas.length) {
  console.error('Possíveis dados reais no repositório:\n' + problemas.map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}
console.log(`checar-dados: ${arquivos.length} arquivos versionados, nenhum problema.`);
