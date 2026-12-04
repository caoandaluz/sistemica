// Leitura segura de zip (contrato 2.9, tetos e zip hostil [I7]; Review Focus 4), comum ao xlsx, ao QDPX e às regras do
// pacote do projeto: a lista inteira é conferida antes de descompactar (quantidade, nomes, repetidas, iguais sem
// diferenciar maiúsculas, cifradas, método, tamanhos declarados); cada entrada é contada nos bytes reais e para no teto;
// o XML não pode declarar DTD nem vir em outra codificação que não UTF-8. Recusa vira `RecusaZip` (mensagem em português,
// só com nomes de entrada); zip ilegível vira `ErroZip` (só classe e código saem dele).
import { describe, expect, test } from 'vitest';
import { conferirEntradas, conferirXml, ErroZip, lerZip, RecusaZip, remontarZip, TETOS_XLSX, type EntradaListada } from '../../../src/main/importar/zip-seguro';
import { TETOS } from '../../../src/main/projeto/pacote-formato';
import { cifrarNoZip, declararTamanhoNoZip, metodoNoZip, trocarNomeNoZip, zipComMuitasEntradas, zipNaMemoria } from '../../apoio/zip-hostil';

const KiB = 1024;
const MiB = 1024 * KiB;
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<raiz><a>texto</a></raiz>';
const PEQUENOS = { entradas: 10, porArquivo: 1 * MiB, total: 2 * MiB };

async function recusa(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof RecusaZip) return e.message;
    throw e;
  }
  throw new Error('não recusou');
}

const listada = (nome: string, m: Partial<EntradaListada> = {}): EntradaListada => ({ nome, cifrada: false, metodo: 8, tamanho: 10, ...m });

describe('lerZip: o caminho normal', () => {
  test('devolve os bytes de cada arquivo (pastas não entram) e confere o XML', async () => {
    const zip = await zipNaMemoria([
      { nome: 'xl/', pasta: true },
      { nome: 'xl/workbook.xml', dados: XML },
      { nome: 'xl/_rels/workbook.xml.rels', dados: XML, comprimir: false },
      { nome: 'xl/media/imagem.png', dados: Buffer.from([1, 2, 3]) },
    ]);
    const m = await lerZip(zip, TETOS_XLSX);
    expect([...m.keys()]).toEqual(['xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/media/imagem.png']);
    expect(m.get('xl/workbook.xml')!.toString('utf8')).toBe(XML);
    expect([...m.get('xl/media/imagem.png')!]).toEqual([1, 2, 3]);
  });

  test('ignorar: a entrada pedida não volta; o XML ignorado ainda é conferido (DTD recusa)', async () => {
    const zip = await zipNaMemoria([
      { nome: 'a.xml', dados: XML },
      { nome: 'b.bin', dados: Buffer.alloc(100) },
    ]);
    const m = await lerZip(zip, { ...TETOS_XLSX, ignorar: (n) => n === 'b.bin' });
    expect([...m.keys()]).toEqual(['a.xml']);
    const comDtd = await zipNaMemoria([
      { nome: 'a.xml', dados: XML },
      { nome: 'ignorado.xml', dados: '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e "x">]><x>&e;</x>' },
    ]);
    expect(await recusa(lerZip(comDtd, { ...TETOS_XLSX, ignorar: (n) => n === 'ignorado.xml' }))).toMatch(/ignorado\.xml.*DTD/);
  });

  test('porNome (Tarefa 9): o teto de cada entrada pelo nome, nos bytes reais (o .txt do QDPX até 1 MiB)', async () => {
    const porNome = (n: string) => (n.endsWith('.txt') ? 1 * KiB : 1 * MiB);
    const zip = await zipNaMemoria([
      { nome: 'project.qde', dados: Buffer.alloc(100 * KiB, 0x20) },
      { nome: 'sources/a.txt', dados: Buffer.alloc(1 * KiB, 0x61) },
    ]);
    expect((await lerZip(zip, { ...PEQUENOS, porNome })).size).toBe(2);
    const grande = await zipNaMemoria([{ nome: 'sources/a.txt', dados: Buffer.alloc(1 * KiB + 1, 0x61) }]);
    expect(await recusa(lerZip(grande, { ...PEQUENOS, porNome }))).toBe('"sources/a.txt" passa do teto de 1 KiB.');
  });

  test('ignoradasForaDosTetos (Tarefa 9): o binário ignorado nunca é descompactado, e o tamanho que ele declara não conta', async () => {
    // um .docx que declara um tamanho enorme (e descompacta menos): se fosse lido, daria recusa
    const zip = declararTamanhoNoZip(
      await zipNaMemoria([
        { nome: 'a.xml', dados: XML },
        { nome: 'sources/gigante.docx', dados: Buffer.alloc(64 * KiB, 0x61) },
      ]),
      'sources/gigante.docx',
      0xfffffff0,
    );
    const ignorar = (n: string) => n.endsWith('.docx');
    expect(await recusa(lerZip(zip, { ...PEQUENOS, ignorar }))).toMatch(/gigante\.docx/);
    expect([...(await lerZip(zip, { ...PEQUENOS, ignorar, ignoradasForaDosTetos: true })).keys()]).toEqual(['a.xml']);
  });

  test("caixa 'minusculas': as chaves do mapa em minúsculas", async () => {
    const zip = await zipNaMemoria([{ nome: 'Sources/Doc.TXT', dados: 'x' }]);
    expect([...(await lerZip(zip, { ...TETOS_XLSX, caixa: 'minusculas' })).keys()]).toEqual(['sources/doc.txt']);
  });

  test('UTF-8 com BOM e sem declaração valem', async () => {
    const zip = await zipNaMemoria([
      { nome: 'a.xml', dados: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(XML)]) },
      { nome: 'b.xml', dados: '<raiz/>' },
      { nome: 'c.xml', dados: "<?xml version='1.0' encoding='utf-8'?><raiz/>" },
    ]);
    expect((await lerZip(zip, TETOS_XLSX)).size).toBe(3);
  });

  test('remontarZip: o zip remontado devolve as mesmas entradas, na ordem dada', async () => {
    const entradas = new Map([
      ['xl/workbook.xml', Buffer.from(XML)],
      ['xl/worksheets/sheet1.xml', Buffer.from('<worksheet/>')],
    ]);
    const m = await lerZip(await remontarZip(entradas), TETOS_XLSX);
    expect([...m.keys()]).toEqual([...entradas.keys()]);
    for (const [k, v] of entradas) expect(m.get(k)!.equals(v)).toBe(true);
  });
});

describe('lerZip: recusas (Review Focus 4)', () => {
  test('257 entradas no xlsx (o teto é 256)', async () => {
    const zip = await zipNaMemoria(Array.from({ length: 257 }, (_, i) => ({ nome: `e${i}.txt`, dados: 'x' })));
    expect(await recusa(lerZip(zip, TETOS_XLSX))).toBe('O arquivo tem 257 entradas; o máximo é 256.');
    const cabem = await zipNaMemoria(Array.from({ length: 256 }, (_, i) => ({ nome: `e${i}.txt`, dados: 'x' })));
    expect((await lerZip(cabem, TETOS_XLSX)).size).toBe(256);
  });

  test('100 mil entradas: recusa antes de listar', async () => {
    const zip = zipComMuitasEntradas(100_000);
    // o zip é bom: com o teto acima, a lista inteira se lê
    expect((await lerZip(zip, { ...TETOS_XLSX, entradas: 100_000 })).size).toBe(100_000);
    expect(await recusa(lerZip(zip, TETOS_XLSX))).toBe('O arquivo tem 100000 entradas; o máximo é 256.');
  });

  test('descompacta além do tamanho declarado (pequeno): para no primeiro byte a mais', async () => {
    const zip = declararTamanhoNoZip(await zipNaMemoria([{ nome: 'bomba.xml', dados: Buffer.alloc(5 * MiB, 0x20) }]), 'bomba.xml', 100);
    expect(await recusa(lerZip(zip, PEQUENOS))).toMatch(/bomba\.xml/);
  });

  test('bomba de zip com o tamanho verdadeiro declarado: recusa pela lista, antes de descompactar', async () => {
    const zip = await zipNaMemoria([{ nome: 'bomba.xml', dados: Buffer.alloc(5 * MiB, 0x20) }]);
    expect(zip.length).toBeLessThan(64 * KiB);
    expect(await recusa(lerZip(zip, PEQUENOS))).toBe('"bomba.xml" passa do teto de 1 MiB.');
  });

  test('o total descompactado passa do teto (declarado e real)', async () => {
    const tres = await zipNaMemoria([0, 1, 2].map((i) => ({ nome: `p${i}.bin`, dados: Buffer.alloc(900 * KiB, i) })));
    expect(await recusa(lerZip(tres, PEQUENOS))).toBe('O arquivo passa do teto total de 2 MiB.');
    // o total declarado mente (cabe), o real passa
    let mente = tres;
    for (const i of [0, 1, 2]) mente = declararTamanhoNoZip(mente, `p${i}.bin`, 10);
    expect(await recusa(lerZip(mente, PEQUENOS))).toMatch(/p\d\.bin|teto total/);
  });

  for (const [caso, de, para] of [
    ['../x', 'aa/x.xml', '../x.xml'],
    ['/x', 'xx.xml', '/x.xml'],
    ['a\\b', 'a_b.xml', 'a\\b.xml'],
    ['C:/x', 'CC/x.xml', 'C:/x.xml'],
  ] as const)
    test(`caminho recusado: ${caso}`, async () => {
      const zip = trocarNomeNoZip(await zipNaMemoria([{ nome: 'ok.xml', dados: XML }, { nome: de, dados: XML }]), de, para);
      expect(await recusa(lerZip(zip, TETOS_XLSX))).toMatch(/^Entrada com caminho recusado: /);
    });

  test('entrada repetida', async () => {
    const zip = await zipNaMemoria([{ nome: 'xl/workbook.xml', dados: XML }, { nome: 'xl/workbook.xml', dados: '<outro/>' }]);
    expect(await recusa(lerZip(zip, TETOS_XLSX))).toBe('Entrada repetida: "xl/workbook.xml".');
  });

  test('A.xml e a.xml (iguais sem diferenciar maiúsculas)', async () => {
    const zip = await zipNaMemoria([{ nome: 'xl/A.xml', dados: XML }, { nome: 'xl/a.xml', dados: XML }]);
    expect(await recusa(lerZip(zip, TETOS_XLSX))).toBe('Entradas com o mesmo nome a menos de maiúsculas: "xl/A.xml" e "xl/a.xml".');
  });

  test('entrada cifrada (recusa pela lista, sem tentar ler)', async () => {
    const zip = cifrarNoZip(await zipNaMemoria([{ nome: 'ok.xml', dados: XML }, { nome: 'segredo.xml', dados: XML }]), 'segredo.xml');
    expect(await recusa(lerZip(zip, TETOS_XLSX))).toBe('Entrada cifrada: "segredo.xml".');
  });

  test('método de compressão que não é guardado nem deflate', async () => {
    const zip = metodoNoZip(await zipNaMemoria([{ nome: 'b.xml', dados: XML }]), 'b.xml', 12);
    expect(await recusa(lerZip(zip, TETOS_XLSX))).toBe('Compressão não aceita em "b.xml".');
  });

  test('<!DOCTYPE e <!ENTITY, em XML e em .rels', async () => {
    for (const [nome, dados] of [
      ['a.xml', '<?xml version="1.0"?><!DOCTYPE raiz SYSTEM "http://exemplo.invalid/x.dtd"><raiz/>'],
      ['b.xml', '<?xml version="1.0"?>\n<raiz><!ENTITY x "y"></raiz>'],
      ['_rels/.rels', '<!doctype Relationships><Relationships/>'],
    ] as const) {
      const zip = await zipNaMemoria([{ nome, dados }]);
      expect(await recusa(lerZip(zip, TETOS_XLSX))).toBe(`"${nome}" declara uma DTD (<!DOCTYPE ou <!ENTITY), o que não é aceito.`);
    }
  });

  test('XML em UTF-16 (com BOM ou sem), declarado em outra codificação ou com bytes que não são UTF-8', async () => {
    const utf16 = Buffer.from(`\uFEFF${XML.replace('UTF-8', 'UTF-16')}`, 'utf16le');
    const utf16SemBom = Buffer.from('<?xml version="1.0"?><raiz/>', 'utf16le');
    const utf16be = Buffer.from(utf16).swap16();
    const latin1 = Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><raiz>ação</raiz>', 'latin1');
    const semDeclarar = Buffer.from('<raiz>ação</raiz>', 'latin1');
    for (const [nome, dados] of [['a.xml', utf16], ['b.xml', utf16SemBom], ['c.xml', utf16be], ['d.xml', latin1], ['e.xml', semDeclarar]] as const) {
      const zip = await zipNaMemoria([{ nome, dados }]);
      expect(await recusa(lerZip(zip, TETOS_XLSX))).toBe(`"${nome}" não está em UTF-8.`);
    }
  });

  test('não é zip: ErroZip, com código e sem o conteúdo', async () => {
    const lixo = Buffer.from('isto não é um zip, CADEIA-RECONHECIVEL-ZIP');
    let erro: unknown;
    try {
      await lerZip(lixo, TETOS_XLSX);
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(ErroZip);
    expect(erro).toMatchObject({ name: 'ErroZip', code: 'EZIP' });
    expect(String((erro as Error).message)).not.toContain('CADEIA');
  });
});

describe('conferirEntradas (a regra comum ao pacote do projeto) e conferirXml', () => {
  test('65 entradas com o teto do pacote (64): recusa com o rótulo dado', () => {
    const lista = Array.from({ length: 65 }, (_, i) => listada(`origem/${i}.csv`));
    expect(() => conferirEntradas(lista, { entradas: TETOS.entradas }, 'O pacote')).toThrow('O pacote tem 65 entradas; o máximo é 64.');
    expect(() => conferirEntradas(lista.slice(0, 64), { entradas: TETOS.entradas }, 'O pacote')).not.toThrow();
  });

  test('cada regra da lista', () => {
    const t = { entradas: 10 };
    const casos: [EntradaListada[], string][] = [
      [[listada('../x')], 'Entrada com caminho recusado: "../x".'],
      [[listada('a/../../x')], 'Entrada com caminho recusado: "a/../../x".'],
      [[listada('/x')], 'Entrada com caminho recusado: "/x".'],
      [[listada('a\\b')], 'Entrada com caminho recusado: "a\\b".'],
      [[listada('C:/x')], 'Entrada com caminho recusado: "C:/x".'],
      [[listada('')], 'Entrada com caminho recusado: "".'],
      [[listada('a\u0001b')], 'Entrada com caminho recusado: "a?b".'],
      [[listada('x'), listada('x')], 'Entrada repetida: "x".'],
      [[listada('Pasta/X.xml'), listada('pasta/x.XML')], 'Entradas com o mesmo nome a menos de maiúsculas: "Pasta/X.xml" e "pasta/x.XML".'],
      [[listada('c', { cifrada: true })], 'Entrada cifrada: "c".'],
      [[listada('m', { metodo: 14 })], 'Compressão não aceita em "m".'],
    ];
    for (const [lista, msg] of casos) expect(() => conferirEntradas(lista, t)).toThrow(new RecusaZip(msg));
    expect(() => conferirEntradas([listada('a', { tamanho: 2 * MiB + 1 })], { entradas: 10, porArquivo: 2 * MiB })).toThrow('"a" passa do teto de 2 MiB.');
    expect(() => conferirEntradas([listada('a', { tamanho: MiB }), listada('b', { tamanho: MiB + 1 })], { entradas: 10, total: 2 * MiB })).toThrow(
      'O arquivo passa do teto total de 2 MiB.',
    );
    // nome longo aparece cortado
    expect(() => conferirEntradas([listada(`../${'a'.repeat(300)}`)], t)).toThrow(/^Entrada com caminho recusado: "\.\.\/a{117}…"\.$/);
  });

  test('conferirXml só olha XML, .rels e .qde (outros nomes passam)', () => {
    const dtd = Buffer.from('<!DOCTYPE x><x/>');
    expect(() => conferirXml('a.xml', dtd)).toThrow(RecusaZip);
    expect(() => conferirXml('a.rels', dtd)).toThrow(RecusaZip);
    expect(() => conferirXml('projeto.qde', dtd)).toThrow(RecusaZip);
    expect(() => conferirXml('A.XML', dtd)).toThrow(RecusaZip);
    expect(() => conferirXml('a.txt', dtd)).not.toThrow();
    expect(() => conferirXml('a.xml', Buffer.from(XML))).not.toThrow();
  });
});
