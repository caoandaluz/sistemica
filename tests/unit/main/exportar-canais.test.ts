// Canais de exportar (contrato 4, v1.8): `exportar.tabela` (xlsx ou csv com o recorte no título e no rodapé) e
// `exportar.grafico` (PNG em base64 cru). O nome é saneado pelo principal; o destino vem do diálogo ou do gancho de teste
// `SISTEMICA_EXPORTAR_PARA`. A decodificação do PNG (no app, `nativeImage`) entra por uma interface pequena, trocada aqui
// por uma imitação; o `nativeImage` de verdade é conferido no e2e (`tests/e2e/exportar.spec.ts`).
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import ExcelJS from 'exceljs';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { campo } from '../../../src/exportar/csv';
import {
  destinoDoDialogo, destinoNaPasta, ExportarGraficoZ, FILTROS, ExportarTabelaZ, exportarGrafico, exportarTabela, forcarExtensao, LIMITE_PNG, nomeAba, prepararPng,
  sanearNome, type DecodificarPng, type EntradaTabela, type EscolherDestino,
} from '../../../src/main/exportar/canais';

const pastas: string[] = [];
afterAll(() => {
  for (const p of pastas) rmSync(p, { recursive: true, force: true });
});
function pasta(): string {
  const p = mkdtempSync(join(tmpdir(), 'sis-exportar-'));
  pastas.push(p);
  return p;
}

/** Escolhe sempre `<pasta>/<nome>` e guarda os nomes pedidos. */
function escolhaEm(p: string): EscolherDestino & { nomes: string[] } {
  const nomes: string[] = [];
  const f = async (nome: string) => {
    nomes.push(nome);
    return join(p, nome);
  };
  return Object.assign(f, { nomes });
}

const tabela = (extra: Partial<EntradaTabela> = {}): EntradaTabela => ({
  nome: 'Contagens por categoria',
  formato: 'xlsx',
  titulo: 'Contagens — os dois vídeos, com R17, ativo: Proposta, evento 12, 29/11/2026',
  rodape: 'Recorte: os dois vídeos, com R17, ativo: Proposta, evento 12, 29/11/2026',
  colunas: ['Categoria', '=1+1', '@x', 'Total'],
  linhas: [
    ['Economia', '=1+1', '@x', 3.5],
    ['-2', '+55 11', null, 0],
    ['a;b "c"\nd', 'Ação 👨‍👩‍👧', '', -1],
  ],
  ...extra,
});

describe('nome do arquivo', () => {
  it('troca separadores e reservados por _, tira pontos e espaços das pontas e força a extensão', () => {
    expect(sanearNome('../a\\b:c', 'xlsx')).toBe('_a_b_c.xlsx');
    expect(sanearNome('a*b?c"d<e>f|g\x01h\x1f', 'csv')).toBe('a_b_c_d_e_f_g_h_.csv');
    expect(sanearNome('  .. Tabela ..  ', 'png')).toBe('Tabela.png');
  });

  it('nome reservado do Windows ganha _ na frente, sem diferenciar maiúsculas, também antes de um ponto', () => {
    expect(sanearNome('con', 'xlsx')).toBe('_con.xlsx');
    expect(sanearNome('LPT9', 'csv')).toBe('_LPT9.csv');
    expect(sanearNome('Com1.dados', 'png')).toBe('_Com1.dados.png');
    expect(sanearNome('CONSOLE', 'xlsx')).toBe('CONSOLE.xlsx');
    expect(sanearNome('COM0', 'xlsx')).toBe('COM0.xlsx');
  });

  it('os dígitos sobrescritos ¹²³ também fazem COM e LPT reservados', () => {
    expect(sanearNome('COM¹', 'xlsx')).toBe('_COM¹.xlsx');
    expect(sanearNome('lpt³.dados', 'csv')).toBe('_lpt³.dados.csv');
    expect(sanearNome('COM⁴', 'png')).toBe('COM⁴.png');
    expect(nomeAba('Com²')).toBe('_Com²');
  });

  it('vazio (ou só pontos e espaços) vira Sistemica-exportacao', () => {
    expect(sanearNome('', 'xlsx')).toBe('Sistemica-exportacao.xlsx');
    expect(sanearNome(' . .. ', 'csv')).toBe('Sistemica-exportacao.csv');
    expect(sanearNome('..', 'png')).toBe('Sistemica-exportacao.png');
  });

  it('corta em 80 grafemas antes de tirar as pontas e de pôr o _: o corte não deixa ponto, espaço nem nome reservado', () => {
    expect(sanearNome('a'.repeat(100), 'xlsx')).toBe(`${'a'.repeat(80)}.xlsx`);
    expect(sanearNome(`${'a'.repeat(79)}.${'b'.repeat(10)}`, 'xlsx')).toBe(`${'a'.repeat(79)}.xlsx`);
    expect(sanearNome(`${'a'.repeat(78)}  b`, 'csv')).toBe(`${'a'.repeat(78)}.csv`);
    expect(sanearNome(`CON${' '.repeat(77)}x`, 'csv')).toBe('_CON.csv');
    // por grafema: o acento combinado e a bandeira não se partem
    const e = 'e\u0301';
    expect(sanearNome(e.repeat(90), 'png')).toBe(`${e.repeat(80)}.png`);
    expect(sanearNome('🇧🇷'.repeat(90), 'png')).toBe(`${'🇧🇷'.repeat(60)}.png`);
  });

  it('não passa de 240 unidades UTF-16 antes da extensão, sem partir grafema', () => {
    const familia = '👨‍👩‍👧'; // 8 unidades
    const n = sanearNome(familia.repeat(80), 'xlsx');
    expect(n).toBe(`${familia.repeat(30)}.xlsx`);
  });

  it('a extensão do formato é forçada: a que já está fica, outra fica no nome', () => {
    expect(sanearNome('tabela.xlsx', 'xlsx')).toBe('tabela.xlsx');
    expect(sanearNome('tabela.XLSX', 'xlsx')).toBe('tabela.xlsx');
    expect(sanearNome('tabela.csv', 'xlsx')).toBe('tabela.csv.xlsx');
    expect(sanearNome('grafico.png.exe', 'png')).toBe('grafico.png.exe.png');
  });

  it('diálogo: a extensão forçada que leva a um arquivo que já existe pergunta antes de substituir', async () => {
    const perguntas: string[] = [];
    const perguntar = (resposta: boolean) => async () => {
      perguntas.push('?');
      return resposta;
    };
    const existe = (c: string) => c === join('C:', 'x', 'tabela.xlsx');
    // a extensão já estava: o próprio diálogo perguntou, nada mais
    expect(await destinoDoDialogo(join('C:', 'x', 'tabela.xlsx'), 'xlsx', perguntar(false), existe)).toBe(join('C:', 'x', 'tabela.xlsx'));
    // mudou, e o novo caminho não existe: sem pergunta
    expect(await destinoDoDialogo(join('C:', 'x', 'outra'), 'xlsx', perguntar(false), existe)).toBe(join('C:', 'x', 'outra.xlsx'));
    expect(perguntas).toHaveLength(0);
    // mudou para um que existe: pergunta; Cancelar não dá destino, Substituir dá
    expect(await destinoDoDialogo(join('C:', 'x', 'tabela'), 'xlsx', perguntar(false), existe)).toBeNull();
    expect(await destinoDoDialogo(join('C:', 'x', 'tabela'), 'xlsx', perguntar(true), existe)).toBe(join('C:', 'x', 'tabela.xlsx'));
    expect(perguntas).toHaveLength(2);
  });

  it('backup.exportar: .sqlite forçado no nome e no caminho do diálogo, com o filtro do banco (contrato 4, passo 6)', async () => {
    expect(sanearNome('20261128-140509-e3-manual', 'sqlite')).toBe('20261128-140509-e3-manual.sqlite');
    expect(sanearNome('copia.SQLITE', 'sqlite')).toBe('copia.sqlite');
    expect(FILTROS.sqlite).toEqual({ name: 'Banco do Sistemica', extensions: ['sqlite'] });
    const existe = (c: string) => c === join('C:', 'x', 'copia.sqlite');
    expect(await destinoDoDialogo(join('C:', 'x', 'copia'), 'sqlite', async () => false, existe)).toBeNull();
    expect(await destinoDoDialogo(join('C:', 'x', 'copia'), 'sqlite', async () => true, existe)).toBe(join('C:', 'x', 'copia.sqlite'));
  });

  it('caminho escolhido no diálogo ganha a extensão se não a tiver', () => {
    expect(forcarExtensao(join('C:', 'x', 'tabela'), 'xlsx')).toBe(join('C:', 'x', 'tabela.xlsx'));
    expect(forcarExtensao(join('C:', 'x', 'tabela.CSV'), 'csv')).toBe(join('C:', 'x', 'tabela.CSV'));
    expect(forcarExtensao(join('C:', 'x', 'g.jpg'), 'png')).toBe(join('C:', 'x', 'g.jpg.png'));
  });
});

describe('nome da aba', () => {
  it('mesma troca, mais [ e ], sem apóstrofo nas pontas, sem extensão', () => {
    expect(nomeAba('../a\\b:c')).toBe('_a_b_c');
    expect(nomeAba('[Tabela] 1')).toBe('_Tabela_ 1');
    expect(nomeAba("'citação'")).toBe('citação');
    expect(nomeAba(" ' . 'x' . ' ")).toBe('x');
    expect(nomeAba('tabela.xlsx')).toBe('tabela.xlsx');
  });

  it('reservado ganha _; vazio vira Dados', () => {
    expect(nomeAba('nul')).toBe('_nul');
    expect(nomeAba('History')).toBe('_History');
    expect(nomeAba('')).toBe('Dados');
    expect(nomeAba("''")).toBe('Dados');
    expect(nomeAba('[]')).toBe('__');
  });

  it('corta em 31 (grafemas e unidades UTF-16) e tira de novo as pontas', () => {
    expect(nomeAba('a'.repeat(40))).toBe('a'.repeat(31));
    expect(nomeAba(`${'a'.repeat(30)} 'b`)).toBe('a'.repeat(30));
    expect(nomeAba(`${'a'.repeat(30)}'b`)).toBe('a'.repeat(30));
    expect(nomeAba(`AUX${' '.repeat(28)}b`)).toBe('_AUX');
    expect(nomeAba('🇧🇷'.repeat(20))).toBe('🇧🇷'.repeat(7));
    // o _ do reservado não faz passar de 31
    const r = nomeAba(`CON.${'b'.repeat(40)}`);
    expect(r).toBe(`_CON.${'b'.repeat(26)}`);
    expect(r.length).toBe(31);
  });
});

describe('exportar.tabela: entrada', () => {
  const ok = (t: unknown) => ExportarTabelaZ.safeParse(t).success;

  it('aceita os limites', () => {
    expect(ok(tabela())).toBe(true);
    const cols = Array.from({ length: 100 }, (_, i) => `c${i}`);
    expect(ok(tabela({ colunas: cols, linhas: Array.from({ length: 5000 }, () => cols.map(() => 1)) }))).toBe(true);
    expect(ok(tabela({ colunas: ['a'.repeat(200)], linhas: [['x'.repeat(500)]], titulo: 't'.repeat(300), rodape: 'r'.repeat(300) }))).toBe(true);
    expect(ok(tabela({ formato: 'csv' }))).toBe(true);
  });

  it('recusa 5.001 linhas, 101 colunas, célula de 501 caracteres, NaN e infinito', () => {
    expect(ok(tabela({ colunas: ['a'], linhas: Array.from({ length: 5001 }, () => [1]) }))).toBe(false);
    const cols = Array.from({ length: 101 }, (_, i) => `c${i}`);
    expect(ok(tabela({ colunas: cols, linhas: [cols.map(() => 1)] }))).toBe(false);
    expect(ok(tabela({ colunas: ['a'], linhas: [['x'.repeat(501)]] }))).toBe(false);
    expect(ok(tabela({ colunas: ['a'], linhas: [[Number.NaN]] }))).toBe(false);
    expect(ok(tabela({ colunas: ['a'], linhas: [[Number.POSITIVE_INFINITY]] }))).toBe(false);
  });

  it('nome até 1.000 caracteres, nos dois canais', () => {
    expect(ok(tabela({ nome: 'n'.repeat(1000) }))).toBe(true);
    expect(ok(tabela({ nome: 'n'.repeat(1001) }))).toBe(false);
    expect(ExportarGraficoZ.safeParse({ nome: 'n'.repeat(1000), png: 'AAAA' }).success).toBe(true);
    expect(ExportarGraficoZ.safeParse({ nome: 'n'.repeat(1001), png: 'AAAA' }).success).toBe(false);
  });

  it('recusa linha com número errado de células, cabeçalho, título ou rodapé longos, formato, tipo e chave a mais', () => {
    expect(ok(tabela({ colunas: ['a', 'b'], linhas: [['x']] }))).toBe(false);
    expect(ok(tabela({ colunas: ['a'], linhas: [['x', 'y']] }))).toBe(false);
    expect(ok(tabela({ colunas: ['a'.repeat(201)], linhas: [] }))).toBe(false);
    expect(ok(tabela({ titulo: 't'.repeat(301) }))).toBe(false);
    expect(ok(tabela({ rodape: 'r'.repeat(301) }))).toBe(false);
    expect(ok({ ...tabela(), formato: 'ods' })).toBe(false);
    expect(ok(tabela({ colunas: ['a'], linhas: [[true as never]] }))).toBe(false);
    expect(ok(tabela({ colunas: ['a'], linhas: [[{ formula: '1+1' } as never]] }))).toBe(false);
    expect(ok({ ...tabela(), caminho: 'C:\\x.xlsx' })).toBe(false);
    expect(ok(undefined)).toBe(false);
  });
});

describe('exportar.tabela: arquivo', () => {
  it('xlsx: relê título, cabeçalho, linhas e rodapé; =1+1 e @x são texto, também no cabeçalho; nenhuma fórmula', async () => {
    const p = pasta();
    const escolher = escolhaEm(p);
    const t = tabela({ nome: '../Contagens:Laje' });
    expect(await exportarTabela(t, escolher)).toEqual({ ok: true });
    expect(escolher.nomes).toEqual(['_Contagens_Laje.xlsx']);
    expect(readdirSync(p)).toEqual(['_Contagens_Laje.xlsx']);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(join(p, '_Contagens_Laje.xlsx'));
    expect(wb.worksheets).toHaveLength(1);
    const ws = wb.worksheets[0]!;
    expect(ws.name).toBe('_Contagens_Laje');
    const valores = (n: number) => (ws.getRow(n).values as unknown[]).slice(1);
    expect(ws.getCell(1, 1).value).toBe(t.titulo);
    expect(valores(2)).toEqual(['Categoria', '=1+1', '@x', 'Total']);
    expect(valores(3)).toEqual(['Economia', '=1+1', '@x', 3.5]);
    expect(valores(4)).toEqual(['-2', '+55 11', undefined, 0]);
    expect(valores(5)).toEqual(['a;b "c"\nd', 'Ação 👨‍👩‍👧', undefined, -1]);
    expect(ws.getCell(6, 1).value).toBe(t.rodape);
    expect(ws.rowCount).toBe(6);
    ws.eachRow((linha) =>
      linha.eachCell((c) => {
        expect(c.formula).toBeUndefined();
        expect([ExcelJS.ValueType.String, ExcelJS.ValueType.Number]).toContain(c.type);
      }),
    );
    expect(ws.getCell(2, 2).type).toBe(ExcelJS.ValueType.String);
    expect(ws.getCell(3, 3).type).toBe(ExcelJS.ValueType.String);
    expect(ws.getCell(3, 4).type).toBe(ExcelJS.ValueType.Number);
  });

  it('csv: UTF-8 com BOM, ;, CRLF, apóstrofo de PERIGOSO nas células, nos cabeçalhos, no título e no rodapé', async () => {
    const p = pasta();
    const escolher = escolhaEm(p);
    const t = tabela({ formato: 'csv', nome: 'Contagens', titulo: '=TITULO', rodape: '@rodape' });
    expect(await exportarTabela(t, escolher)).toEqual({ ok: true });
    expect(escolher.nomes).toEqual(['Contagens.csv']);
    const bytes = readFileSync(join(p, 'Contagens.csv'));
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const texto = bytes.subarray(3).toString('utf8');
    expect(texto.endsWith('\r\n')).toBe(true);
    expect(texto.split('\r\n')).toEqual([
      "'=TITULO",
      "Categoria;'=1+1;'@x;Total",
      "Economia;'=1+1;'@x;3,5",
      "'-2;'+55 11;;0",
      '"a;b ""c""\nd";Ação 👨‍👩‍👧;;-1',
      "'@rodape",
      '',
    ]);
  });

  it('csv com ;: número não inteiro com vírgula decimal, inteiro igual (o mesmo campo() do csv mestre)', () => {
    expect(campo(4.5, ';', true)).toBe('4,5');
    expect(campo(-0.25, ';', true)).toBe('-0,25');
    expect(campo(12, ';', true)).toBe('12');
    expect(campo(-3, ';', true)).toBe('-3');
    expect(campo({ formula: 'A1/2', valor: 4.5 }, ';', true)).toBe('4,5');
    // com a vírgula como separador, o ponto continua
    expect(campo(4.5, ',', true)).toBe('4.5');
  });

  it('o nome vai saneado e com a extensão do formato; cancelar o diálogo não grava nada', async () => {
    const p = pasta();
    const escolher = escolhaEm(p);
    await exportarTabela(tabela({ formato: 'csv', nome: 'aux' }), escolher);
    expect(escolher.nomes).toEqual(['_aux.csv']);
    const cancelado: EscolherDestino = async () => null;
    expect(await exportarTabela(tabela(), cancelado)).toEqual({ erro: 'cancelado' });
  });

  it('o gancho grava na pasta dada com o nome saneado; nada fica de .parcial', async () => {
    const p = pasta();
    expect(await exportarTabela(tabela({ nome: '..\\..\\fora' }), destinoNaPasta(p))).toEqual({ ok: true });
    expect(readdirSync(p)).toEqual(['_.._fora.xlsx']);
  });
});

/** PNG mínimo válido (RGBA, transparente), feito à mão: assinatura, IHDR, IDAT e IEND. */
function png(largura: number, altura: number): Buffer {
  const pedaco = (tipo: string, dados: Buffer) => {
    const t = Buffer.from(tipo, 'latin1');
    const tam = Buffer.alloc(4);
    tam.writeUInt32BE(dados.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, dados])));
    return Buffer.concat([tam, t, dados, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largura, 0);
  ihdr.writeUInt32BE(altura, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const cru = Buffer.alloc((largura * 4 + 1) * altura);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pedaco('IHDR', ihdr),
    pedaco('IDAT', deflateSync(cru)),
    pedaco('IEND', Buffer.alloc(0)),
  ]);
}

const REGRAVADO = Buffer.from('png regravado pela imitação');

/** Imitação de `nativeImage.createFromBuffer`: tamanho e vazio dados; `toPNG` devolve `REGRAVADO`. */
function imitacao(o: { largura?: number; altura?: number; vazia?: boolean } = {}): DecodificarPng & { chamadas: number } {
  const f = Object.assign(
    (bytes: Buffer) => {
      f.chamadas++;
      const largura = o.largura ?? bytes.readUInt32BE(16);
      const altura = o.altura ?? bytes.readUInt32BE(20);
      return { isEmpty: () => o.vazia ?? false, getSize: () => ({ width: largura, height: altura }), toPNG: () => REGRAVADO };
    },
    { chamadas: 0 },
  );
  return f;
}

describe('exportar.grafico', () => {
  const b64 = (b: Buffer) => b.toString('base64');

  it('entrada estrita: nome e png texto, nada a mais', () => {
    expect(ExportarGraficoZ.safeParse({ nome: 'g', png: 'AAAA' }).success).toBe(true);
    expect(ExportarGraficoZ.safeParse({ nome: 'g', png: 'AAAA', caminho: 'x' }).success).toBe(false);
    expect(ExportarGraficoZ.safeParse({ nome: 'g', png: 1 }).success).toBe(false);
    expect(ExportarGraficoZ.safeParse({ png: 'AAAA' }).success).toBe(false);
  });

  it('PNG válido é decodificado e regravado com toPNG (os bytes gravados são os regravados)', async () => {
    const p = pasta();
    const escolher = escolhaEm(p);
    const dec = imitacao();
    expect(await exportarGrafico({ nome: 'Gráfico: Laje', png: b64(png(4, 3)) }, escolher, dec)).toEqual({ ok: true });
    expect(dec.chamadas).toBe(1);
    expect(escolher.nomes).toEqual(['Gráfico_ Laje.png']);
    expect(readFileSync(join(p, 'Gráfico_ Laje.png'))).toEqual(REGRAVADO);
  });

  it('8.000 px por lado passa', () => {
    expect(prepararPng(b64(png(8000, 1)), imitacao())).toEqual({ bytes: REGRAVADO });
    expect(prepararPng(b64(png(1, 8000)), imitacao())).toEqual({ bytes: REGRAVADO });
  });

  it('bytes que não são PNG são recusados sem decodificar a imagem', async () => {
    const dec = imitacao();
    const escolher = escolhaEm(pasta());
    const r = await exportarGrafico({ nome: 'g', png: b64(Buffer.from('isto não é uma imagem png, só texto')) }, escolher, dec);
    expect(r).toHaveProperty('erro');
    expect(dec.chamadas).toBe(0);
    expect(escolher.nomes).toEqual([]); // recusado antes de abrir o diálogo
    expect(prepararPng('', dec)).toHaveProperty('erro');
    expect(prepararPng(b64(png(4, 3).subarray(0, 20)), dec)).toHaveProperty('erro');
    expect(dec.chamadas).toBe(0);
  });

  it('alfabeto estrito: prefixo data:, espaço, quebra de linha, - e _ do base64url, preenchimento errado', () => {
    const certo = b64(png(4, 3));
    const dec = imitacao();
    for (const errado of [
      `data:image/png;base64,${certo}`,
      ` ${certo}`,
      `${certo.slice(0, 40)}\n${certo.slice(40)}`,
      `${certo.slice(0, 8)}-${certo.slice(9)}`,
      `${certo.slice(0, 8)}_${certo.slice(9)}`,
      `${certo}=`,
      `${certo}A`,
      'AB=C',
      'A===',
    ]) {
      expect(prepararPng(errado, dec), errado.slice(0, 30)).toHaveProperty('erro');
    }
    expect(dec.chamadas).toBe(0);
  });

  it('PNG de 9.000 px é recusado (pelo cabeçalho, antes de decodificar, e pelo tamanho decodificado)', () => {
    const dec = imitacao();
    expect(prepararPng(b64(png(9000, 1)), dec)).toHaveProperty('erro');
    expect(prepararPng(b64(png(1, 9000)), dec)).toHaveProperty('erro');
    expect(dec.chamadas).toBe(0);
    const mentirosa = imitacao({ largura: 9000, altura: 10 });
    expect(prepararPng(b64(png(10, 10)), mentirosa)).toHaveProperty('erro');
    expect(mentirosa.chamadas).toBe(1);
  });

  it('imagem que decodifica vazia é recusada', () => {
    expect(prepararPng(b64(png(4, 3)), imitacao({ vazia: true }))).toHaveProperty('erro');
  });

  it(`texto acima de ${LIMITE_PNG.toLocaleString('pt-BR')} caracteres é recusado antes de decodificar`, () => {
    expect(LIMITE_PNG).toBe(8_000_000);
    const dec = imitacao();
    const de = vi.spyOn(Buffer, 'from');
    try {
      const r = prepararPng('A'.repeat(LIMITE_PNG + 4), dec);
      expect(r).toHaveProperty('erro');
      expect(de).not.toHaveBeenCalled();
    } finally {
      de.mockRestore();
    }
    expect(dec.chamadas).toBe(0);
    // no limite, o texto é decodificado (e recusado por não ser PNG, com outra mensagem)
    const noLimite = prepararPng('A'.repeat(LIMITE_PNG), dec);
    expect(noLimite).toHaveProperty('erro');
    expect(noLimite).not.toEqual(prepararPng('A'.repeat(LIMITE_PNG + 4), dec));
  });

  it('cancelar o diálogo não grava nada', async () => {
    expect(await exportarGrafico({ nome: 'g', png: b64(png(4, 3)) }, async () => null, imitacao())).toEqual({ erro: 'cancelado' });
  });
});
