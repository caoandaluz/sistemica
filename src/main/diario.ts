// `diario/erros.log` da pasta do projeto (contrato 1): só acréscimo, rotativo, sem texto de comentário. Cada linha é
// `<ISO>\t<onde>\t<o quê>`, em que "o quê" é a classe e o código de um erro (nunca a mensagem, que pode citar caminho
// ou conteúdo) ou um fato fixo escrito pelo programa. Passou de `TAMANHO_MAXIMO`, o arquivo vira `erros.log.1` (o
// anterior sai) e um novo começa. Nunca lança: o registro não pode atrapalhar o que falhou.
import { closeSync, fsyncSync, mkdirSync, openSync, renameSync, rmSync, statSync, writeSync } from 'node:fs';
import { join } from 'node:path';

export const TAMANHO_MAXIMO = 256 * 1024;

/** Só a classe e o código do erro (`SqliteError (ERR_SQLITE_ERROR) /19`). */
export function classeECodigo(e: unknown): string {
  const x = e as { name?: unknown; code?: unknown; errcode?: unknown } | null;
  const nome = typeof x?.name === 'string' ? x.name : 'falha sem classe';
  return `${nome}${typeof x?.code === 'string' ? ` (${x.code})` : ''}${typeof x?.errcode === 'number' ? ` /${x.errcode}` : ''}`;
}

/** Acrescenta a linha em `<pasta>/diario/erros.log`: `oQue` é um erro (só classe e código) ou um fato fixo. */
export function registrarNoDiario(pastaProjeto: string, onde: string, oQue: unknown, agora: Date = new Date()): void {
  const limpo = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  const texto = typeof oQue === 'string' ? oQue : classeECodigo(oQue);
  const linha = `${agora.toISOString()}\t${limpo(onde)}\t${limpo(texto)}\n`;
  try {
    const pasta = join(pastaProjeto, 'diario');
    mkdirSync(pasta, { recursive: true });
    const arquivo = join(pasta, 'erros.log');
    try {
      if (statSync(arquivo).size > TAMANHO_MAXIMO) {
        rmSync(`${arquivo}.1`, { force: true });
        renameSync(arquivo, `${arquivo}.1`);
      }
    } catch {
      /* ainda não existe (ou preso: acrescenta assim mesmo) */
    }
    const fd = openSync(arquivo, 'a');
    try {
      writeSync(fd, linha);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch (e) {
    console.error(`[diario] erros.log não foi gravado: ${classeECodigo(e)}`);
  }
}
