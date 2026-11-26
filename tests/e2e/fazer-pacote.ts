// Uso (pelos testes de ponta a ponta): npx tsx tests/e2e/fazer-pacote.ts <destino.zip>
// Roda fora do Playwright porque a preparação e o empacotamento usam import.meta (módulos ES), que o carregador de
// testes do Playwright não aceita neste pacote CommonJS.
import { limparAjuda, pacoteFicticio } from '../unit/main/ajuda-pacote';

const destino = process.argv[2];
if (!destino) {
  console.error('Uso: npx tsx tests/e2e/fazer-pacote.ts <destino.zip>');
  process.exit(2);
}
void pacoteFicticio(destino)
  .then(() => limparAjuda())
  .catch((e: unknown) => {
    limparAjuda();
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  });
