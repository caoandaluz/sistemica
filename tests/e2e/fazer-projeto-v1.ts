// Uso (pelo ponta a ponta da migração): node --import tsx --import tests/unit/main/importar-raw.mjs
//   tests/e2e/fazer-projeto-v1.ts <pacote.zip> <raiz dos projetos>
// Instala o pacote como a Etapa 2 instalava: o mesmo `instalarPacote`, com o banco criado pelo caminho da v1
// (`criarBancoDaOrigem(pasta, agora, 1)`: `esquema.sql`, `user_version = 1`, só o lote de `projeto.criar`), sem
// nenhuma gravação da Etapa 3 (nem sugestão de atores, nem esquema proposto). Imprime só o id do projeto.
// Roda fora do Playwright porque `src/main/db/migracoes.ts` importa o esquema com `?raw` (o gancho `importar-raw.mjs`).
import { instalarPacote } from '../../src/main/projeto/pacote';
import { criarBancoDaOrigem } from '../../src/main/db/criar';

const [zip, raiz] = process.argv.slice(2);
if (!zip || !raiz) {
  console.error('Uso: fazer-projeto-v1.ts <pacote.zip> <raiz dos projetos>');
  process.exit(2);
}
void instalarPacote(zip, raiz, { criarBanco: (pasta) => criarBancoDaOrigem(pasta, '2026-11-28T12:00:00.000Z', 1) })
  .then((r) => {
    if ('erro' in r || !('idProjeto' in r)) throw new Error(`o pacote não instalou: ${JSON.stringify(r)}`);
    console.log(r.idProjeto);
  })
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  });
