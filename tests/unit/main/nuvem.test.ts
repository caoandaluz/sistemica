import { describe, expect, test } from 'vitest';
import { pastaEmNuvem } from '../../../src/main/projeto/nuvem';

// Pasta em nuvem (contrato 1 e 1.8, b): pelo caminho, sem diferenciar maiúsculas.

describe('pastaEmNuvem', () => {
  test('caminhos sob pastas sincronizadas', () => {
    expect(pastaEmNuvem('C:\\Users\\a\\OneDrive\\x', 'win32')).toBe(true);
    expect(pastaEmNuvem('/Users/a/Library/CloudStorage/GoogleDrive-a/x', 'darwin')).toBe(true);
    expect(pastaEmNuvem('C:\\Users\\a\\OneDrive - Empresa\\Documentos\\x', 'win32')).toBe(true);
    expect(pastaEmNuvem('G:\\My Drive\\x', 'win32')).toBe(true);
    expect(pastaEmNuvem('G:\\Meu Drive\\x', 'win32')).toBe(true);
    expect(pastaEmNuvem('C:\\Users\\a\\Google Drive\\x', 'win32')).toBe(true);
    expect(pastaEmNuvem('C:\\Users\\a\\iCloudDrive\\x', 'win32')).toBe(false);
    expect(pastaEmNuvem('C:\\Users\\a\\iCloud Drive\\x', 'win32')).toBe(true);
    expect(pastaEmNuvem('/Users/a/Library/Mobile Documents/com~apple~CloudDocs/x', 'darwin')).toBe(true);
    expect(pastaEmNuvem('C:\\Users\\a\\dropbox\\x', 'win32')).toBe(true);
    expect(pastaEmNuvem('/Users/a/Dropbox (Pessoal)/x', 'darwin')).toBe(true);
    expect(pastaEmNuvem('c:/users/a/onedrive/x', 'win32')).toBe(true);
  });

  test('pastas locais não são nuvem', () => {
    expect(pastaEmNuvem('C:\\Users\\a\\AppData\\Local\\Sistemica\\projetos\\x', 'win32')).toBe(false);
    expect(pastaEmNuvem('/Users/a/Library/Application Support/Sistemica/projetos/x', 'darwin')).toBe(false);
    expect(pastaEmNuvem('D:\\Pesquisa\\Meu OneDrive antigo\\x', 'win32')).toBe(false);
    expect(pastaEmNuvem('/home/a/dropboxes/x', 'linux')).toBe(false);
  });
});
