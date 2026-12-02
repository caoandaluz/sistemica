// Leitura de um .zip nos testes (unidade e ponta a ponta; sem `import.meta`, serve ao Playwright): as entradas na ordem
// do diretório central, com o nome, o método de compressão (0 = store, 8 = deflate) e os bytes descompactados.
import yauzl from 'yauzl';

export type EntradaLida = { nome: string; metodo: number; dados: Buffer };

export function lerZip(arquivo: string): Promise<EntradaLida[]> {
  return new Promise((res, rej) => {
    yauzl.open(arquivo, { lazyEntries: true, validateEntrySizes: true, decodeStrings: true }, (erro, z) => {
      if (erro || !z) return rej(erro ?? new Error('zip ilegível'));
      const saida: EntradaLida[] = [];
      z.on('error', rej);
      z.on('end', () => res(saida));
      z.on('entry', (e: yauzl.Entry) => {
        if (e.fileName.endsWith('/')) {
          saida.push({ nome: e.fileName, metodo: e.compressionMethod, dados: Buffer.alloc(0) });
          z.readEntry();
          return;
        }
        z.openReadStream(e, (er, s) => {
          if (er || !s) return rej(er ?? new Error('entrada ilegível'));
          const partes: Buffer[] = [];
          s.on('data', (c: Buffer) => partes.push(c));
          s.on('error', rej);
          s.on('end', () => {
            saida.push({ nome: e.fileName, metodo: e.compressionMethod, dados: Buffer.concat(partes) });
            z.readEntry();
          });
        });
      });
      z.readEntry();
    });
  });
}
