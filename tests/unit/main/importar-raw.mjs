// Gancho de carga dos processos filhos dos testes, rodados com `node --import tsx --import <este arquivo>`: importa
// `arquivo?raw` como o texto do arquivo, como o Vite faz no app e no Vitest. Sem ele, os filhos não carregam os
// módulos que leem o esquema do banco assim (`src/main/db/migracoes.ts`).
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const CRU = '?raw';

registerHooks({
  resolve(especificador, contexto, proximo) {
    if (especificador.endsWith(CRU)) return { url: new URL(especificador, contexto.parentURL).href, format: 'module', shortCircuit: true };
    return proximo(especificador, contexto);
  },
  load(url, contexto, proximo) {
    if (url.endsWith(CRU)) {
      const arquivo = new URL(url);
      arquivo.search = '';
      return { format: 'module', source: `export default ${JSON.stringify(readFileSync(fileURLToPath(arquivo), 'utf8'))};`, shortCircuit: true };
    }
    return proximo(url, contexto);
  },
});
