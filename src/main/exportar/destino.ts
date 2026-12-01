// Destino dos arquivos exportados (contrato 4, "Nome de arquivo exportado", v1.9). Todo arquivo de saída é gravado num
// `.parcial` ao lado e só então ganha o nome final, por um rename com novas tentativas assíncronas em `EPERM`/`EBUSY`
// (5 × 200 ms, sem segurar o laço do principal); numa falha ou num cancelamento o `.parcial` sai, nada fica no destino
// e um arquivo anterior com o mesmo nome fica intacto. A pasta inicial dos diálogos de salvar é a preferência
// `pastaExportacao` ou, sem ela, `Documentos/Sistemica` (contrato 2.4). Sem import do Electron: quem chama passa a pasta
// de documentos.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { removerAssinc, renomearAssinc } from '../tentativas';
import { registrarLonga } from '../trabalho/longas';

/**
 * Grava `escrever(parcial)` em `<destino>.parcial` e dá o nome final. Um `.parcial` que sobrou de antes sai primeiro.
 * Numa falha (da escrita ou do rename), tenta apagar o `.parcial` (sem deixar essa limpeza esconder o erro) e relança o
 * erro original. `escrever` pode ser um trabalho fora da janela que grava o `.parcial` em fluxo: a promessa dele só
 * termina depois que a thread saiu, então a limpeza nunca corre com o arquivo ainda aberto por ela.
 *
 * A gravação inteira (o trabalho, se houver, e a parte do principal: escrita, rename e limpeza) é uma operação longa
 * (contrato 4, v1.9: a saída espera "os trabalhos e as gravações em andamento" por até 10 s); `o.cancelar` é o que a
 * saída chama no prazo (cancelar o trabalho de dentro). Uma gravação sem trabalho não se cancela: a saída a espera.
 */
export function gravarComParcial(destino: string, escrever: (parcial: string) => void | Promise<void>, o: { cancelar?: () => void } = {}): Promise<void> {
  return registrarLonga('gravação de arquivo', gravar(destino, escrever), o.cancelar);
}

async function gravar(destino: string, escrever: (parcial: string) => void | Promise<void>): Promise<void> {
  await mkdir(dirname(destino), { recursive: true });
  const parcial = `${destino}.parcial`;
  await removerAssinc(parcial);
  try {
    await escrever(parcial);
    await renomearAssinc(parcial, destino);
  } catch (e) {
    try {
      await removerAssinc(parcial);
    } catch {
      /* a limpeza é o melhor esforço: vale o erro original */
    }
    throw e;
  }
}

/** Grava `bytes` (a saída pequena de um trabalho, transferida da thread) em `destino`, pelo `.parcial`. */
export function gravarBytes(destino: string, bytes: Uint8Array): Promise<void> {
  return gravarComParcial(destino, (parcial) => writeFile(parcial, bytes));
}

/** Pasta inicial do diálogo de salvar das exportações: `pastaExportacao`, ou `<documentos>/Sistemica`. */
export function pastaInicialDoDialogo(prefs: { pastaExportacao?: string | null }, documentos: string): string {
  return prefs.pastaExportacao ?? join(documentos, 'Sistemica');
}
