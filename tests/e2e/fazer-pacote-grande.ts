// Uso (testes de ponta a ponta e scripts de medição): npx tsx tests/e2e/fazer-pacote-grande.ts <destino.zip>
// Gera o pacote sintético grande (4.335 comentários fictícios). Roda fora do Playwright pelo mesmo motivo de fazer-pacote.ts.
import { gerarPacoteGrande } from '../apoio/projeto-grande';

const destino = process.argv[2];
if (!destino) {
  console.error('Uso: npx tsx tests/e2e/fazer-pacote-grande.ts <destino.zip>');
  process.exit(2);
}
void gerarPacoteGrande(destino)
  .then((r) => console.log(`${r.comentarios} comentários (L ${r.porVideo.L}, E ${r.porVideo.E}) em ${destino}`))
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  });
