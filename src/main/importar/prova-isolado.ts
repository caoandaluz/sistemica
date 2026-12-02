// A prova do processo isolado da leitura, para a fumaça do instalador (revisão da Tarefa 7): no app empacotado, o
// processo começa de dentro do app.asar, roda a leitura na thread com o limite de memória e responde. Um arquivo que não
// é zip (gravado numa pasta temporária, apagada no fim) volta como o erro do leitor, `EZIP`; o processo que não começa
// ou cai volta como `EISOLADO`. Sem Electron (o app configura quem inicia o processo).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rodarIsolado } from '../trabalho/isolado';
import { NOME_LIDA_IMPORTAR, TAREFA_LER_XLSX } from './analisar-entrada';

/** O código do erro que a leitura isolada de um arquivo que não é zip devolve (`EZIP` quando tudo funciona). */
export async function provaIsolado(): Promise<string> {
  const pasta = mkdtempSync(join(tmpdir(), 'sistemica-fumaca-'));
  try {
    const arquivo = join(pasta, 'nao-e-planilha.xlsx');
    writeFileSync(arquivo, 'isto não é um zip');
    await rodarIsolado(TAREFA_LER_XLSX, { caminhoArquivo: arquivo, destino: join(pasta, NOME_LIDA_IMPORTAR), idProjeto: 'fumaca-sem-projeto' });
    return 'sem-erro';
  } catch (e) {
    const x = (e ?? {}) as { code?: unknown; name?: unknown };
    return typeof x.code === 'string' ? x.code : String(x.name);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
}
