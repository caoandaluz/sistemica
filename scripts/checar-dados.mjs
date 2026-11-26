// Falha (código 1) se algum arquivo versionado puder ser dado real da pesquisa:
// extensão de dado ou mais de 2 MB fora de tests/fixtures/, ou o padrão de autor real em qualquer arquivo fora de tests/fixtures/.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

const EXT = /\.(sqlite|sqlite-.*|db|jsonl|xlsx|qdpx|csv|ods|zip|mp4|m4a|webm|mov|mkv|avi|mp3|wav|sistemica|parcial|criando)$/i;
// nomes de arquivos de origem que só existem numa pasta de projeto (contrato 1)
const NOME_DE_ORIGEM = /(^|\/)(transcricao-[LE]\.json|codigos\.json|grupos-verificar\.json|momentos-nao-casados\.json|manifesto\.json|mapa-dos-videos\.json)$/;
const AUTOR_REAL = /autor_\d{4}/;
const LIMITE = 2 * 1024 * 1024;
const LIBERADO = (f) => f.startsWith('tests/fixtures/');
// só este script cita o padrão; os documentos são conferidos como qualquer arquivo (revisão, achado 12)
const CITAM_PADRAO = new Set(['scripts/checar-dados.mjs']);

const arquivos = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
const problemas = [];
for (const f of arquivos) {
  if (LIBERADO(f)) continue;
  if (EXT.test(f)) problemas.push(`${f}: extensão de dado`);
  if (NOME_DE_ORIGEM.test(f)) problemas.push(`${f}: nome de arquivo de origem de projeto`);
  let tam = 0;
  try {
    tam = statSync(f).size;
  } catch {
    continue; // apagado na árvore de trabalho
  }
  if (tam > LIMITE) problemas.push(`${f}: ${(tam / 1048576).toFixed(1)} MB`);
  if (CITAM_PADRAO.has(f) || tam > LIMITE) continue;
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
