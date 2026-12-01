// A entrada da thread dos trabalhos nos testes de unidade: um .cjs que carrega o tsx, o gancho de `?raw`
// (`importar-raw.mjs`: o esquema do banco, que `criar.ts` e `migracoes.ts` importam assim e o Vite embute no app) e só
// então o arquivo .ts do trabalhador. Sem o gancho, a thread cai ao carregar um trabalho que chega ao esquema do banco
// (o pacote do projeto confere a cadeia e os tetos do pacote, de módulos que importam `criar.ts`).
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const exigir = createRequire(import.meta.url);
const AQUI = dirname(fileURLToPath(import.meta.url));

/** Grava `<pasta>/trabalhador.cjs`, que carrega `arquivoTs` na thread, e devolve o caminho dele. */
export function bootDoTrabalhador(pasta: string, arquivoTs: string): string {
  const boot = join(pasta, 'trabalhador.cjs');
  writeFileSync(
    boot,
    [exigir.resolve('tsx/cjs'), join(AQUI, 'importar-raw.mjs'), arquivoTs].map((m) => `require(${JSON.stringify(m)});`).join('\n') + '\n',
  );
  return boot;
}
