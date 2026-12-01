// A leitura do arquivo importado, no processo isolado (revisão da Tarefa 7, Critical; contrato 2.9 e 4): lê o arquivo
// do caminho que o principal passa (o tamanho conferido antes, até 64 MiB), calcula o SHA-256, lê a planilha
// (`lerPlanilhaExportada`) e grava o resultado (as células normalizadas e a marca, ou a recusa) com a serialização do V8
// no arquivo que o principal indica, na pasta do trabalho. O principal não lê esse resultado: a thread da análise o lê
// (assim, nenhum dado grande atravessa o laço do principal). Avisa também se o arquivo parece aberto noutro programa (o
// arquivo de trava do Excel ou do LibreOffice ao lado).
// O resultado tem teto (revisão R1): o texto somado das abas de dados (`TETOS_LEITURA.texto`, na leitura) e, na thread,
// o tamanho do arquivo do resultado, conferido antes de desserializar (`TETO_RESULTADO`). A marca de outro projeto é
// recusada aqui, antes das abas de dados e de gravar o resultado.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { deserialize, serialize } from 'node:v8';
import type { CtxIsolado } from '../trabalho/isolado-servir';
import { EntradaLerXlsxZ } from './analisar-entrada';
import { lerPlanilhaExportada, MENSAGENS_XLSX, type PlanilhaLida } from './ler-xlsx';
import { rotuloBytes, TETO_ARQUIVO } from './zip-seguro';

export { NOME_LIDA_IMPORTAR, TAREFA_LER_XLSX } from './analisar-entrada';

/** O que a leitura isolada grava: a planilha lida (com o SHA-256 e se o arquivo parece aberto noutro programa) ou a recusa. */
export type ResultadoLeitura = { recusa: string } | { sha256: string; lida: PlanilhaLida; aberto: boolean };

/**
 * O maior resultado que a thread da análise desserializa, em bytes. Com o teto de texto da leitura (64 milhões de
 * caracteres, até 2 bytes cada) e os de células e linhas, um resultado legítimo fica bem abaixo disso.
 */
export const TETO_RESULTADO = 256 * 1024 * 1024;

/** O arquivo passa do teto (contrato 2.9). */
export const mensagemArquivoGrande = () => `O arquivo passa de ${rotuloBytes(TETO_ARQUIVO)}; só a planilha exportada pelo Sistemica pode ser importada.`;

/** Lê o arquivo do disco, até o teto (o tamanho é conferido antes de ler). */
function lerArquivo(caminho: string): Promise<Buffer | { recusa: string }> {
  return lerArquivoDoDisco(caminho, TETO_ARQUIVO, mensagemArquivoGrande());
}

/** Lê um arquivo do disco até `teto` bytes (o tamanho é conferido antes de ler); acima, `{ recusa: mensagem }` (Tarefa 9: o QDPX). */
export async function lerArquivoDoDisco(caminho: string, teto: number, mensagem: string): Promise<Buffer | { recusa: string }> {
  const fd = await open(caminho, 'r');
  try {
    const { size } = await fd.stat();
    if (size > teto) return { recusa: mensagem };
    const b = Buffer.alloc(size);
    let lidos = 0;
    while (lidos < size) {
      const { bytesRead } = await fd.read(b, lidos, size - lidos, lidos);
      if (bytesRead === 0) break;
      lidos += bytesRead;
    }
    return lidos === size ? b : b.subarray(0, lidos);
  } finally {
    await fd.close();
  }
}

/**
 * O arquivo parece aberto noutro programa: ao lado dele, o arquivo de trava do Excel (`~$<nome>`, ou `~$` no lugar dos
 * dois primeiros caracteres) ou do LibreOffice (`.~lock.<nome>#`). Mudanças ainda não salvas nele não entram.
 */
export function pareceAberto(caminho: string): boolean {
  const pasta = dirname(caminho);
  const nome = basename(caminho);
  return [`~$${nome}`, `~$${nome.slice(2)}`, `.~lock.${nome}#`].some((t) => {
    try {
      return existsSync(join(pasta, t));
    } catch {
      return false;
    }
  });
}

/** A tarefa isolada: lê o arquivo e grava o resultado em `destino`. Arquivo que não se lê sobe como erro com código. */
export async function lerXlsxIsolado(entrada: unknown, ctx: CtxIsolado): Promise<{ ok: true }> {
  const e = EntradaLerXlsxZ.parse(entrada);
  // as fases: o arquivo, o zip, a passada em fluxo, o ExcelJS (lerPlanilhaExportada avisa depois de cada uma das três)
  const FASES = 4;
  let passo = 0;
  ctx.progresso(0, FASES);
  const bytes = await lerArquivo(e.caminhoArquivo);
  ctx.progresso(++passo, FASES);
  let saida: ResultadoLeitura;
  if (!Buffer.isBuffer(bytes)) saida = bytes;
  else {
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const r = await lerPlanilhaExportada(bytes, () => ctx.progresso(Math.min(++passo, FASES), FASES), { idProjeto: e.idProjeto });
    saida = 'recusa' in r ? r : { sha256, lida: r, aberto: pareceAberto(e.caminhoArquivo) };
  }
  writeFileSync(e.destino, serialize(saida));
  return { ok: true };
}

/** O resultado gravado pela leitura isolada (na thread da análise); acima de `TETO_RESULTADO`, recusa sem desserializar. */
export function lerResultado(caminho: string): ResultadoLeitura {
  if (statSync(caminho).size > TETO_RESULTADO) return { recusa: MENSAGENS_XLSX.textoDemais };
  return deserialize(readFileSync(caminho)) as ResultadoLeitura;
}
