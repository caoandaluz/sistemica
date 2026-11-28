// Pasta em nuvem (contrato 1 e 1.8, b): o projeto sob OneDrive, Google Drive, iCloud Drive ou Dropbox abre só em
// leitura, porque a sincronização mexe nos arquivos do SQLite. Só pelo caminho: o atributo de arquivo de nuvem do
// Windows não aparece em `fs.statSync`, e o programa não tem como lê-lo sem dependência nativa (limitação registrada).

const NOMES = ['onedrive', 'google drive', 'googledrive', 'my drive', 'meu drive', 'icloud drive', 'mobile documents', 'dropbox', 'cloudstorage'];

/**
 * Algum segmento do caminho é uma pasta de nuvem, sem diferenciar maiúsculas: o nome exato, ou o nome seguido de
 * espaço, hífen ou parêntese (`OneDrive - Empresa`, `GoogleDrive-conta`, `Dropbox (Pessoal)`).
 */
export function pastaEmNuvem(caminho: string, plataforma: NodeJS.Platform = process.platform): boolean {
  const segmentos = caminho.split(plataforma === 'win32' ? /[\\/]+/ : /\/+/);
  return segmentos.some((s) => {
    const seg = s.toLowerCase();
    return NOMES.some((n) => seg === n || (seg.startsWith(n) && /^[\s(-]/.test(seg.slice(n.length))));
  });
}
