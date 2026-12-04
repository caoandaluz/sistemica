// Arquivos hostis de memória (revisão da Tarefa 7, Critical): as formas que derrubavam o processo inteiro com uma falta de
// memória fatal do V8 na thread (estilos com milhões de `<xf/>`, uma aba inchada fora de `sheetData` com um caractere fora
// do Latin-1, milhões de trechos `<r/>` num texto em linha ou compartilhado, textos compartilhados enormes). A leitura
// roda aqui como no app: num processo isolado (`rodarIsolado` com a entrada de verdade, por `child_process.fork`). Os
// tetos recusam cada uma antes do ExcelJS; se um teto faltar e o processo isolado cair, o teste falha (ErroIsolado), sem
// derrubar o vitest. Cada arquivo tem poucas centenas de KiB comprimido.
import { mkdtempSync, openSync, closeSync, ftruncateSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { MENSAGEM_OUTRO_PROJETO, NOME_LIDA_IMPORTAR, TAREFA_LER_XLSX } from '../../../src/main/importar/analisar-entrada';
import { lerResultado, TETO_RESULTADO, type ResultadoLeitura } from '../../../src/main/importar/ler-arquivo';
import { MENSAGENS_XLSX, TETOS_LEITURA } from '../../../src/main/importar/ler-xlsx';
import { configurarIsolado, iniciarPorFork, rodarIsolado } from '../../../src/main/trabalho/isolado';
import { limparTemporarias, temporaria } from '../../temporarias';
import { zipNaMemoria } from '../../apoio/zip-hostil';
import { bootDoTrabalhador } from './boot-trabalhador';

const AQUI = dirname(fileURLToPath(import.meta.url));
const pastas: string[] = [];
beforeAll(() => {
  const entrada = join(AQUI, '..', '..', '..', 'src', 'main', 'trabalho', 'isolado-filho.ts');
  configurarIsolado({ iniciar: iniciarPorFork(bootDoTrabalhador(temporaria(join(tmpdir(), 'sis-hostil-boot-')), entrada)), heapMb: 1024, prazoMs: 120_000 });
});
afterAll(() => {
  configurarIsolado({ iniciar: null });
  for (const p of pastas) rmSync(p, { recursive: true, force: true });
  limparTemporarias();
});

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const rep = (s: string, n: number) => Buffer.alloc(Buffer.byteLength(s) * n, s);
const LIVRO = `${H}<workbook xmlns="${NS}" xmlns:r="${NS_R}"><sheets><sheet name="Comentários" sheetId="1" r:id="rId1"/></sheets></workbook>`;
const RELACOES = `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${NS_R}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;
const PROJETO = 'projeto-hostil-1';
const ABA = `${H}<worksheet xmlns="${NS}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>ID</t></is></c></row></sheetData></worksheet>`;

/** Um xlsx mínimo (livro, relações, uma aba Comentários) com as partes trocadas. */
function xlsx(partes: { aba?: Buffer | string; estilos?: Buffer; textos?: Buffer }): Promise<Buffer> {
  return zipNaMemoria([
    { nome: 'xl/workbook.xml', dados: LIVRO },
    { nome: 'xl/_rels/workbook.xml.rels', dados: RELACOES },
    ...(partes.estilos ? [{ nome: 'xl/styles.xml', dados: partes.estilos }] : []),
    ...(partes.textos ? [{ nome: 'xl/sharedStrings.xml', dados: partes.textos }] : []),
    { nome: 'xl/worksheets/sheet1.xml', dados: partes.aba ?? ABA },
  ]);
}

/** A leitura isolada, como no app: o processo à parte lê o arquivo e grava o resultado. */
async function lerIsolado(bytes: Buffer, idProjeto = PROJETO): Promise<ResultadoLeitura> {
  const dir = mkdtempSync(join(tmpdir(), 'sis-hostil-'));
  pastas.push(dir);
  writeFileSync(join(dir, 'hostil.xlsx'), bytes);
  await rodarIsolado(TAREFA_LER_XLSX, { caminhoArquivo: join(dir, 'hostil.xlsx'), destino: join(dir, NOME_LIDA_IMPORTAR), idProjeto });
  ultimoResultado = statSync(join(dir, NOME_LIDA_IMPORTAR)).size;
  return lerResultado(join(dir, NOME_LIDA_IMPORTAR));
}
let ultimoResultado = 0;

describe('formas da revisão, no processo isolado (cada uma recusada pelos tetos)', { timeout: 120_000 }, () => {
  test('estilos com 8 milhões de <xf/> (o arquivo da revisão abortava o processo) → Recusa pelos estilos', async () => {
    const estilos = Buffer.concat([Buffer.from(`${H}<styleSheet xmlns="${NS}"><cellXfs>`), rep('<xf/>', 8_000_000), Buffer.from('</cellXfs></styleSheet>')]);
    const bytes = await xlsx({ estilos });
    expect(bytes.length).toBeLessThan(400 * 1024);
    expect(await lerIsolado(bytes)).toEqual({ recusa: MENSAGENS_XLSX.estilosDemais });
  });

  test('estilos com milhões de fontes → Recusa pelos estilos', async () => {
    const estilos = Buffer.concat([Buffer.from(`${H}<styleSheet xmlns="${NS}"><fonts>`), rep('<font><b/><sz val="1"/></font>', 1_000_000), Buffer.from('</fonts></styleSheet>')]);
    expect(await lerIsolado(await xlsx({ estilos }))).toEqual({ recusa: MENSAGENS_XLSX.estilosDemais });
  });

  test('estilos com <xf/> + aba inchada com 40 MiB fora de sheetData e um caractere fora do Latin-1 → Recusa pelos estilos', async () => {
    const estilos = Buffer.concat([Buffer.from(`${H}<styleSheet xmlns="${NS}"><cellXfs>`), rep('<xf/>', 3_000_000), Buffer.from('</cellXfs></styleSheet>')]);
    const aba = Buffer.concat([Buffer.from(`${H}<worksheet xmlns="${NS}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>ID€</t></is></c></row></sheetData><extLst><ext uri="x">`), rep('€', 13_000_000), Buffer.from('</ext></extLst></worksheet>')]);
    expect(await lerIsolado(await xlsx({ estilos, aba }))).toEqual({ recusa: MENSAGENS_XLSX.estilosDemais });
  });

  test('a aba inchada sozinha: o que está fora de sheetData não chega ao ExcelJS (a leitura vai até o fim e recusa só pela falta da marca)', async () => {
    const aba = Buffer.concat([Buffer.from(`${H}<worksheet xmlns="${NS}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>ID€</t></is></c></row></sheetData><extLst><ext uri="x">`), rep('€', 13_000_000), Buffer.from('</ext></extLst></worksheet>')]);
    configurarIsolado({ heapMb: 192 });
    try {
      expect(await lerIsolado(await xlsx({ aba }))).toEqual({ recusa: MENSAGENS_XLSX.semMarca });
    } finally {
      configurarIsolado({ heapMb: 1024 });
    }
  });

  test('5 milhões de trechos <r/> num texto em linha (a forma da revisão tinha 25 milhões) → Recusa', async () => {
    const aba = Buffer.concat([Buffer.from(`${H}<worksheet xmlns="${NS}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is>`), rep('<r/>', 5_000_000), Buffer.from('</is></c></row></sheetData></worksheet>')]);
    expect(await lerIsolado(await xlsx({ aba }))).toEqual({ recusa: MENSAGENS_XLSX.textoComTrechosDemais });
    const enorme = Buffer.concat([Buffer.from(`${H}<worksheet xmlns="${NS}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is>`), rep('<r/>', 25_000_000), Buffer.from('</is></c></row></sheetData></worksheet>')]);
    expect(await lerIsolado(await xlsx({ aba: enorme }))).toEqual({ recusa: MENSAGENS_XLSX.parteGrande('A aba Comentários') });
  });

  test('trechos demais num texto compartilhado, e textos compartilhados acima de 48 MiB → Recusa', async () => {
    const textos = Buffer.concat([Buffer.from(`${H}<sst xmlns="${NS}"><si>`), rep('<r><t>a</t></r>', 100_000), Buffer.from('</si></sst>')]);
    expect(await lerIsolado(await xlsx({ textos }))).toEqual({ recusa: MENSAGENS_XLSX.textoComTrechosDemais });
    const um = `<si><t>€${'a'.repeat(32_700)}</t></si>`;
    const grandes = Buffer.concat([Buffer.from(`${H}<sst xmlns="${NS}">`), rep(um, 1_600), Buffer.from('</sst>')]);
    expect(await lerIsolado(await xlsx({ textos: grandes }))).toEqual({ recusa: 'A parte dos textos compartilhados passa de 48 MiB.' });
  });

  test('elementos demais numa aba (fora das células) → Recusa', async () => {
    const aba = Buffer.concat([Buffer.from(`${H}<worksheet xmlns="${NS}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>ID</t></is></c></row></sheetData><extLst>`), rep('<x/>', 6_000_000), Buffer.from('</extLst></worksheet>')]);
    expect(await lerIsolado(await xlsx({ aba }))).toEqual({ recusa: MENSAGENS_XLSX.elementosDemais('Comentários') });
  });
});

describe('o resultado da leitura isolada tem teto (revisão R1)', { timeout: 120_000 }, () => {
  /**
   * A forma da revisão: um texto compartilhado de 32.701 caracteres (com um fora do Latin-1) que 5.000 linhas × 4 colunas
   * apontam. No processo isolado ele custa uma cópia só, mas a serialização do resultado o grava uma vez por célula
   * (1,2 GiB), e a thread da análise ficava sem memória ao lê-lo. O arquivo tem ~50 KiB e a marca na forma certa.
   */
  async function ampliada(colunas: number): Promise<Buffer> {
    const col = (n: number) => String.fromCharCode(64 + n);
    const livro = `${H}<workbook xmlns="${NS}" xmlns:r="${NS_R}"><sheets><sheet name="Comentários" sheetId="1" r:id="rId1"/><sheet name="_sistemica" sheetId="2" r:id="rId2"/></sheets></workbook>`;
    const rels = `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${NS_R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${NS_R}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${NS_R}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`;
    const sst = `${H}<sst xmlns="${NS}"><si><t>€${'a'.repeat(32_700)}</t></si></sst>`;
    const linhas: string[] = [];
    for (let r = 1; r <= 5_000; r++) {
      const cels: string[] = [];
      for (let c = 1; c <= colunas; c++) cels.push(`<c r="${col(c)}${r}" t="s"><v>0</v></c>`);
      linhas.push(`<row r="${r}">${cels.join('')}</row>`);
    }
    const aba = `${H}<worksheet xmlns="${NS}"><sheetData>${linhas.join('')}</sheetData></worksheet>`;
    const em = (ref: string, t: string) => `<c r="${ref}" t="inlineStr"><is><t>${t}</t></is></c>`;
    const marca = `${H}<worksheet xmlns="${NS}"><sheetData><row r="1">${em('A1', 'idProjeto')}${em('B1', PROJETO)}</row><row r="2">${em('A2', 'ultimoEvento')}<c r="B2"><v>5</v></c></row><row r="3">${em('A3', 'hashUltimoEvento')}${em('B3', 'a'.repeat(64))}</row></sheetData></worksheet>`;
    return zipNaMemoria([
      { nome: 'xl/workbook.xml', dados: livro },
      { nome: 'xl/_rels/workbook.xml.rels', dados: rels },
      { nome: 'xl/sharedStrings.xml', dados: sst },
      { nome: 'xl/worksheets/sheet1.xml', dados: aba },
      { nome: 'xl/worksheets/sheet2.xml', dados: marca },
    ]);
  }

  test('um texto compartilhado em 5.000 linhas × 4 colunas (o resultado teria 1,2 GiB) → Recusa pelo texto, com o resultado pequeno', async () => {
    const bytes = await ampliada(4);
    expect(bytes.length).toBeLessThan(200 * 1024);
    expect(await lerIsolado(bytes)).toEqual({ recusa: MENSAGENS_XLSX.textoDemais });
    expect(ultimoResultado).toBeLessThan(64 * 1024);
  });

  test('a marca de outro projeto é recusada no processo isolado, antes das abas de dados e de gravar o resultado', async () => {
    expect(await lerIsolado(await ampliada(4), 'outro-projeto-1')).toEqual({ recusa: MENSAGEM_OUTRO_PROJETO });
    expect(ultimoResultado).toBeLessThan(64 * 1024);
  });

  test('a thread confere o tamanho do resultado antes de desserializar: acima do teto → Recusa', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sis-hostil-'));
    pastas.push(dir);
    const arquivo = join(dir, NOME_LIDA_IMPORTAR);
    const fd = openSync(arquivo, 'w');
    try {
      ftruncateSync(fd, TETO_RESULTADO + 1);
    } finally {
      closeSync(fd);
    }
    expect(lerResultado(arquivo)).toEqual({ recusa: MENSAGENS_XLSX.textoDemais });
    expect(readdirSync(dir)).toEqual([NOME_LIDA_IMPORTAR]);
    // um resultado legítimo cabe: o texto no teto (até 2 bytes por caractere) mais uma folga larga por célula. Medido: 63,8
    // milhões de caracteres fora do Latin-1 deram um resultado de 121,7 MiB, e a thread ficou em 134 MiB depois de lê-lo
    expect(TETOS_LEITURA.texto * 2 + TETOS_LEITURA.celulas * 64).toBeLessThan(TETO_RESULTADO);
  });
});
