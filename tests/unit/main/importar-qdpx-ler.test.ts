// O leitor do QDPX devolvido pelo ATLAS.ti (contrato 2.10, v1.9; Tarefa 9), na memória: o `ida-ficticio.qdpx` (Tarefa 8,
// fictício) e voltas sintéticas mexidas por script. O leitor só devolve a estrutura: documentos (com o resumo do texto,
// nunca o texto), códigos com o pai, seleções com as codificações, usuários (com o nome limpo e cortado), conjuntos de
// códigos, notas e a marca (da nota, da descrição do conjunto "Sistemica" ou da do `Project`). O `name` de uma seleção
// (o ATLAS.ti põe ali o trecho) nunca é guardado [I14]. As recusas (zip ou XML hostil, sem marca, outra versão) voltam
// como dado.
import { createHash } from 'node:crypto';
import { serialize } from 'node:v8';
import { describe, expect, test } from 'vitest';
import { ErroLeituraXml } from '../../../src/main/importar/ler-xlsx';
import { lerQdpx, limparNomeUsuario, MENSAGENS_QDPX, TETOS_QDPX, type QdpxLido } from '../../../src/main/importar/ler-qdpx';
import { ErroZip } from '../../../src/main/importar/zip-seguro';
import { paraLF } from '../../../src/exportar/qdpx';
import { ID_PROJETO_QDPX, TEXTO_DIFICIL_QDPX, TEXTO_ESTRANHO_1 } from '../../apoio/fazer-qdpx';
import { codificacaoXml, G, guidNovo, selecaoXml, USUARIO_IDA, VoltaQdpx } from '../../apoio/volta-qdpx';
import { declararTamanhoNoZip, trocarNomeNoZip, zipGuardado, zipNaMemoria } from '../../apoio/zip-hostil';

const MARCA = { idProjeto: ID_PROJETO_QDPX, ultimoEvento: 19 };
const hash = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

async function ler(v: VoltaQdpx | Buffer, idProjeto?: string): Promise<QdpxLido> {
  const r = await lerQdpx(Buffer.isBuffer(v) ? v : await v.bytes(), idProjeto ? { idProjeto } : {});
  if ('recusa' in r) throw new Error(`recusou: ${r.recusa}`);
  return r;
}
async function recusa(v: VoltaQdpx | Buffer | Promise<Buffer>, idProjeto?: string): Promise<string> {
  const b = v instanceof VoltaQdpx ? await v.bytes() : await v;
  const r = await lerQdpx(b, idProjeto ? { idProjeto } : {});
  if (!('recusa' in r)) throw new Error('não recusou');
  return r.recusa;
}

describe('a ida lida de volta', () => {
  test('marca, documentos (com o resumo do texto), códigos com o pai, seleções, codificações, usuário, conjuntos e nota', async () => {
    const l = await ler(await VoltaQdpx.de(), ID_PROJETO_QDPX);
    expect(l.marca).toMatchObject(MARCA);
    expect(l.marca.hashUltimoEvento).toMatch(/^[0-9a-f]{64}$/);
    expect(l.documentos).toHaveLength(48);
    const c0010 = l.documentos.find((d) => d.nome === 'Eduardo C0010')!;
    expect(c0010.guid).toBe(G('documento', 'E:C0010'));
    const t10 = paraLF(TEXTO_DIFICIL_QDPX).texto;
    expect(c0010.texto).toEqual({ hash: hash(t10), hashSemQuebra: null, hashLF: hash(t10), hashNFC: hash(t10.normalize('NFC')), pontos: [...t10].length, unidades: t10.length });
    // o texto que termina com LF: o resumo sem a quebra final também vai
    const c0013 = l.documentos.find((d) => d.nome === 'Eduardo C0013')!;
    const t13 = paraLF(TEXTO_ESTRANHO_1).texto;
    expect(c0013.texto).toMatchObject({ hash: hash(t13), hashSemQuebra: hash(t13.slice(0, -1)), hashLF: hash(t13.slice(0, -1)), hashNFC: hash(t13.slice(0, -1).normalize('NFC')) });
    expect(l.codigos).toHaveLength(50);
    const decreto = l.codigos.find((c) => c.guid === G('codigo', 'DECRETO'))!;
    expect(decreto).toMatchObject({ nome: 'Decreto', codificavel: true });
    expect(l.codigos[decreto.pai!]).toMatchObject({ guid: G('codigo', 'super:Institucional'), nome: 'Institucional', codificavel: false, pai: null });
    expect(l.selecoes).toHaveLength(79);
    expect(l.selecoes.reduce((n, s) => n + s.codificacoes.length, 0)).toBe(80);
    const dupla = l.selecoes.find((s) => s.codificacoes.length === 2)!;
    expect(l.documentos[dupla.documento]!.nome).toBe('Eduardo C0010');
    expect(dupla.codificacoes.map((c) => c.codigo)).toEqual([G('codigo', 'DECRETO'), G('codigo', 'ACOMPANHAR')]);
    expect(dupla.codificacoes.every((c) => c.usuario === 0)).toBe(true);
    expect(l.usuarios).toEqual([{ guid: USUARIO_IDA, nome: 'Sistemica' }]);
    expect(l.conjuntos.map((s) => s.nome)).toEqual(expect.arrayContaining(['Temas do vídeo (R17)', 'Sistemica', 'Vídeo: Laje']));
    expect(l.notas).toEqual([{ guid: G('nota', 'sistemica'), nome: 'Sistemica' }]);
    expect(l.outrosDocumentos).toBe(0);
  });

  test('a seleção sem codificação vem sem codificações; a faixa em pontos de código', async () => {
    const l = await ler(await VoltaQdpx.de());
    const livre = l.selecoes.find((s) => s.guid === G('selecao', 'trecho:L:C0003:0-6'))!;
    expect(livre).toMatchObject({ faixa: { ini: 0, fim: 6 }, codificacoes: [] });
  });
});

describe('a marca vem de três lugares (contrato 2.10)', () => {
  const nota = G('nota', 'sistemica');
  const conjunto = G('conjunto', 'codigos:sistemica');
  const json = (o: object) => JSON.stringify(o);
  const semDescricaoDoConjunto = (v: VoltaQdpx) => v.trocar(/(<Set guid="[^"]+" name="Sistemica">)\s*<Description>[^<]*<\/Description>/, '$1');
  const semDescricaoDoProjeto = (v: VoltaQdpx) => v.trocar(/\n {2}<Description>[^<]*<\/Description>/, '');

  test('a nota como .txt em sources/ (plainTextPath, como o ATLAS.ti grava), sem PlainTextContent', async () => {
    const v = await VoltaQdpx.de();
    const marca = v.elemento('Note', nota).join('\n').match(/<PlainTextContent>([^<]*)<\/PlainTextContent>/)![1]!;
    v.remover('Note', nota).naSecao('Notes', [`<Note guid="${nota}" name="Sistemica" plainTextPath="internal://${nota}.txt"/>`]);
    v.entradas.set(`sources/${nota}.txt`, Buffer.from(`﻿${marca}\n`, 'utf8'));
    semDescricaoDoConjunto(v);
    semDescricaoDoProjeto(v);
    expect((await ler(v)).marca).toMatchObject(MARCA);
  });

  test('sem a nota: da descrição do conjunto "Sistemica"; sem as duas: da Description do Project; sem nenhuma: Recusa', async () => {
    const v = await VoltaQdpx.de();
    v.remover('Note', nota);
    expect((await ler(v)).marca).toMatchObject(MARCA);
    semDescricaoDoConjunto(v);
    expect((await ler(v)).marca).toMatchObject(MARCA);
    semDescricaoDoProjeto(v);
    expect(await recusa(v)).toBe(MENSAGENS_QDPX.semMarca);
  });

  test('a nota renomeada vale pelo GUID; a marca sem "v" vale 1; outra versão → Recusa; marca estragada cai na próxima', async () => {
    const base = await VoltaQdpx.de();
    const marca = JSON.parse(base.qde.match(/<Description>([^<]*)<\/Description>\n<\/Project>/)![1]!) as Record<string, unknown>;
    const comMarca = async (texto: string) => {
      const v = await VoltaQdpx.de();
      v.remover('Note', nota).naSecao('Notes', [`<Note guid="${nota}" name="Outro nome">`, `  <PlainTextContent>${texto}</PlainTextContent>`, '</Note>']);
      return v;
    };
    const { v: _v, ...semV } = marca;
    expect((await ler(await comMarca(json(semV)), ID_PROJETO_QDPX)).marca).toMatchObject(MARCA);
    expect(await recusa(await comMarca(json({ ...marca, v: 2 })), ID_PROJETO_QDPX)).toBe(MENSAGENS_QDPX.versao);
    // sem o projeto, a nota com outro nome não é achada: vale a descrição do conjunto
    expect((await ler(await comMarca(json({ ...marca, v: 2 })))).marca).toMatchObject(MARCA);
    // a nota estragada (o ATLAS.ti mexeu nela): vale a descrição do conjunto
    expect((await ler(await comMarca('{"v":1,"idProjeto":'), ID_PROJETO_QDPX)).marca).toMatchObject(MARCA);
  });

  test('marca de outro projeto → Recusa já na leitura', async () => {
    expect(await lerQdpx(await (await VoltaQdpx.de()).bytes(), { idProjeto: 'outro-projeto' })).toEqual({ recusa: 'Este arquivo foi exportado de outro projeto.' });
  });
});

describe('o que o ATLAS.ti pode mudar na forma', () => {
  test('sources/ com outra caixa, nomes internos trocados e .txt com BOM: lidos, com o mesmo resumo do texto', async () => {
    const ida = await ler(await VoltaQdpx.de());
    const v = await VoltaQdpx.de();
    const doc = G('documento', 'E:C0010');
    const texto = v.texto(doc);
    v.entradas.delete(VoltaQdpx.fonte(doc));
    v.entradas.set('Sources/OutroNome.TXT', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(texto, 'utf8')]));
    v.atributo('TextSource', doc, 'plainTextPath', 'internal://outronome.txt');
    const l = await ler(v);
    expect(l.documentos.find((d) => d.guid === doc)!.texto).toEqual(ida.documentos.find((d) => d.guid === doc)!.texto);
  });

  test('o texto no próprio project.qde (PlainTextContent) vale como o .txt', async () => {
    const v = await VoltaQdpx.de();
    const doc = G('documento', 'L:C0001');
    const texto = v.texto(doc);
    v.entradas.delete(VoltaQdpx.fonte(doc));
    v.trocar(` plainTextPath="internal://${doc}.txt"`, '');
    v.dentro('TextSource', doc, [`<PlainTextContent>${texto.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</PlainTextContent>`]);
    expect((await ler(v)).documentos.find((d) => d.guid === doc)!.texto).toMatchObject({ hash: hash(texto), hashSemQuebra: null });
  });

  test('o .txt que não é UTF-8 ou que falta: o documento vem sem texto (a análise o pula)', async () => {
    const v = await VoltaQdpx.de();
    v.mudarTexto(G('documento', 'L:C0001'), Buffer.from([0xff, 0xfe, 0x41, 0x00]));
    v.entradas.delete(VoltaQdpx.fonte(G('documento', 'L:C0002')));
    const l = await ler(v);
    expect(l.documentos.find((d) => d.nome === 'Laje C0001')!.texto).toBeNull();
    expect(l.documentos.find((d) => d.nome === 'Laje C0002')!.texto).toBeNull();
  });

  test('Coding direto no TextSource (o documento inteiro) e duas seleções com a mesma faixa', async () => {
    const v = await VoltaQdpx.de();
    const doc = G('documento', 'L:C0020');
    v.dentro('TextSource', doc, codificacaoXml(guidNovo(1), G('codigo', 'SEG')));
    v.dentro('TextSource', G('documento', 'L:C0001'), selecaoXml(guidNovo(2), 0, 24, [{ guid: guidNovo(3), codigo: G('codigo', 'SEG') }]));
    const l = await ler(v);
    const inteiro = l.selecoes.find((s) => s.codificacoes[0]?.guid === guidNovo(1))!;
    expect(inteiro).toMatchObject({ guid: null, faixa: 'inteiro' });
    expect(l.documentos[inteiro.documento]!.guid).toBe(doc);
    expect(l.selecoes.filter((s) => l.documentos[s.documento]!.nome === 'Laje C0001').map((s) => s.faixa)).toEqual([{ ini: 0, fim: 24 }, { ini: 0, fim: 24 }]);
  });

  test('GUIDs em minúsculas e com chaves: normalizados (maiúsculas, sem chaves); GUID fora da forma vira null', async () => {
    const v = await VoltaQdpx.de();
    v.qde = v.qde.replace(/"([0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12})"/g, (_, g: string) => `"{${g.toLowerCase()}}"`);
    const ida = await ler(await VoltaQdpx.de());
    const l = await ler(v);
    expect(l.codigos.map((c) => c.guid)).toEqual(ida.codigos.map((c) => c.guid));
    expect(l.selecoes).toEqual(ida.selecoes);
    v.atributo('Code', `{${G('codigo', 'DECRETO').toLowerCase()}}`, 'guid', 'nao-e-guid');
    expect((await ler(v)).codigos.find((c) => c.nome === 'Decreto')!.guid).toBeNull();
  });

  test('posições que não são inteiros: a seleção vem com a faixa inválida (a análise dá erro do item)', async () => {
    const v = await VoltaQdpx.de();
    v.atributo('PlainTextSelection', G('selecao', 'trecho:L:C0001:0-24'), 'endPosition', '-3');
    expect((await ler(v)).selecoes.find((s) => s.guid === G('selecao', 'trecho:L:C0001:0-24'))!.faixa).toBe('invalida');
  });

  test('memo novo, documento que não é de texto: vêm contados; o .docx é ignorado sem descompactar', async () => {
    const v = await VoltaQdpx.de();
    v.naSecao('Notes', [`<Note guid="${guidNovo(9)}" name="Memo do pesquisador"><PlainTextContent>texto do memo</PlainTextContent></Note>`]);
    v.naSecao('Sources', [`<PDFSource guid="${guidNovo(10)}" name="Um PDF" path="internal://x.pdf"/>`]);
    const docx = declararTamanhoNoZip(await v.bytes([{ nome: 'sources/gigante.docx', dados: Buffer.alloc(64 * 1024, 0x61) }]), 'sources/gigante.docx', 0xfffffff0);
    const l = await ler(docx);
    expect(l.notas.map((n) => n.nome)).toEqual(['Sistemica', 'Memo do pesquisador']);
    expect(l.outrosDocumentos).toBe(1);
  });
});

describe('o name das seleções e os usuários [I14]', () => {
  test('o name e a Description de uma seleção, com uma cadeia reconhecível, não aparecem em nada que o leitor devolve', async () => {
    const v = await VoltaQdpx.de();
    const sel = G('selecao', 'trecho:L:C0001:0-24');
    v.atributo('PlainTextSelection', sel, 'name', 'CADEIA-RECONHECIVEL-QDPX-9Z');
    v.dentro('PlainTextSelection', sel, ['<Description>CADEIA-RECONHECIVEL-QDPX-9Z</Description>']);
    const l = await ler(v);
    expect(JSON.stringify(l)).not.toContain('CADEIA-RECONHECIVEL');
    expect(serialize(l).includes(Buffer.from('CADEIA-RECONHECIVEL'))).toBe(false);
  });

  test('o nome do usuário do ATLAS.ti: sem caracteres de controle, cortado em 80 grafemas; vazio vira "sem nome"', async () => {
    expect(limparNomeUsuario(' Pessoa\u0000 de\u0007 teste\u007f\u0085 ')).toBe('Pessoa de teste');
    expect(limparNomeUsuario('👍🏽'.repeat(100))).toBe('👍🏽'.repeat(80));
    expect(limparNomeUsuario('\u0001\u0002  ')).toBe('sem nome');
    // (Opus M3) os controles de direção e de formato também saem
    expect(limparNomeUsuario('‮Pessoa‎ de⁦ teste⁩­​')).toBe('Pessoa de teste');
    // um grafema enorme (base + 2.000 marcas): o nome fica dentro do teto de unidades
    expect(limparNomeUsuario(`a${'́'.repeat(2_000)}`).length).toBeLessThanOrEqual(TETOS_QDPX.nomeUsuario);
    const v = await VoltaQdpx.de();
    // no XML 1.0, os controles possíveis num atributo são a tabulação, o LF e o CR (por referência) e os C1 (U+0080–U+009F)
    v.naSecao('Users', [`<User guid="${guidNovo(20)}" name="Pessoa&#10;de&#9;teste\u0085 ${'x'.repeat(100)}"/>`]);
    const l = await ler(v);
    expect(l.usuarios[1]).toEqual({ guid: guidNovo(20), nome: limparNomeUsuario(`Pessoa\nde\tteste\u0085 ${'x'.repeat(100)}`) });
    expect(l.usuarios[1]!.nome).toBe(`Pessoadeteste ${'x'.repeat(66)}`);
  });
});

describe('arquivo hostil (Review Focus 4): recusado, sem nada do conteúdo', () => {
  const xml = (corpo: string) => `<?xml version="1.0" encoding="utf-8"?>\n${corpo}`;
  const soQde = (qde: string | Buffer) => zipNaMemoria([{ nome: 'project.qde', dados: qde }]);

  test('<!DOCTYPE e <!ENTITY no project.qde', async () => {
    expect(await recusa(soQde(xml('<!DOCTYPE Project [<!ENTITY e "x">]><Project>&e;</Project>')))).toMatch(/DTD/);
    expect(await recusa(soQde(xml('<!ENTITY e "x"><Project/>')))).toMatch(/DTD/);
  });

  test('project.qde em UTF-16 (com BOM ou sem) ou declarado em outra codificação', async () => {
    expect(await recusa(soQde(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('<Project/>', 'utf16le')])))).toMatch(/UTF-8/);
    expect(await recusa(soQde(Buffer.from('<Project/>', 'utf16le')))).toMatch(/UTF-8/);
    expect(await recusa(soQde('<?xml version="1.0" encoding="ISO-8859-1"?><Project/>'))).toMatch(/UTF-8/);
  });

  test('20.001 entradas lidas, entradas demais no zip, ../x, entrada repetida e sem project.qde', async () => {
    const qde = { nome: 'project.qde', dados: Buffer.from('<Project/>') };
    const txt = (n: number) => Array.from({ length: n }, (_, i) => ({ nome: `sources/e${i}.txt`, dados: Buffer.alloc(0) }));
    expect(await recusa(zipGuardado([qde, ...txt(TETOS_QDPX.entradas)]))).toBe(MENSAGENS_QDPX.entradasLidas);
    // (Fable M4) os .docx não contam no teto das lidas: 19.999 textos e um .docx para cada passam (sem marca, recusa só por ela)
    const docx = Array.from({ length: TETOS_QDPX.entradas - 1 }, (_, i) => ({ nome: `sources/e${i}.docx`, dados: Buffer.alloc(0) }));
    expect(await recusa(zipGuardado([qde, ...txt(TETOS_QDPX.entradas - 1), ...docx]))).toBe(MENSAGENS_QDPX.semMarca);
    expect(await recusa(zipGuardado([qde, ...Array.from({ length: TETOS_QDPX.entradasNoZip }, (_, i) => ({ nome: `outros/e${i}.bin`, dados: Buffer.alloc(0) }))]))).toBe(
      `O arquivo tem ${TETOS_QDPX.entradasNoZip + 1} entradas; o máximo é ${TETOS_QDPX.entradasNoZip}.`,
    );
    const fora = trocarNomeNoZip(await zipNaMemoria([{ nome: 'zz/x.txt', dados: 'x' }, { nome: 'project.qde', dados: '<Project/>' }]), 'zz/x.txt', '../x.txt');
    expect(await recusa(fora)).toMatch(/caminho recusado/);
    expect(await recusa(zipNaMemoria([{ nome: 'sources/a.txt', dados: 'x' }, { nome: 'sources/a.txt', dados: 'y' }]))).toMatch(/repetida/);
    expect(await recusa(zipNaMemoria([{ nome: 'outro.qde', dados: '<Project/>' }]))).toBe(MENSAGENS_QDPX.semProjeto);
  });

  test('bomba de zip: .txt que passa de 1 MiB e project.qde que passa de 64 MiB, nos bytes reais', async () => {
    const v = await VoltaQdpx.de();
    v.mudarTexto(G('documento', 'L:C0001'), Buffer.alloc(TETOS_QDPX.txt + 1, 0x61));
    expect(await recusa(v)).toMatch(/passa do teto de 1 MiB/);
    const qde = declararTamanhoNoZip(await soQde(Buffer.alloc(TETOS_QDPX.qde + 1, 0x20)), 'project.qde', 100);
    expect(await recusa(qde)).toMatch(/project\.qde/);
  });

  test('aninhamento fundo, elementos demais e texto em linha acima de 1 MiB', async () => {
    const fundo = `<Project><CodeBook><Codes>${'<Code guid="x" name="n" isCodable="true">'.repeat(TETOS_QDPX.profundidade)}${'</Code>'.repeat(TETOS_QDPX.profundidade)}</Codes></CodeBook></Project>`;
    expect(await recusa(soQde(xml(fundo)))).toBe(MENSAGENS_QDPX.fundo);
    const muitos = Buffer.concat([Buffer.from('<Project><Notes>'), Buffer.alloc('<x/>'.length * (TETOS_QDPX.elementos + 1), '<x/>'), Buffer.from('</Notes></Project>')]);
    expect(await recusa(soQde(muitos))).toBe(MENSAGENS_QDPX.elementos);
    const grande = `<Project><Sources><TextSource guid="${guidNovo(1)}" name="Laje C0001"><PlainTextContent>${'a'.repeat(TETOS_QDPX.textoEmLinha + 1)}</PlainTextContent></TextSource></Sources></Project>`;
    expect(await recusa(soQde(xml(grande)))).toBe(MENSAGENS_QDPX.textoGrande);
  });

  test('amplificação: 5.000 documentos apontando para o mesmo .txt de 1 MiB, com nomes longos → o resultado fica pequeno', async () => {
    const docs = Array.from({ length: 5_000 }, (_, i) => `<TextSource guid="${guidNovo(100 + i)}" name="${'N'.repeat(5_000)}" plainTextPath="internal://um.txt"/>`).join('');
    const qde = xml(`<Project><Sources>${docs}</Sources><Description>{"v":1,"idProjeto":"p","ultimoEvento":1,"hashUltimoEvento":"${'0'.repeat(64)}"}</Description></Project>`);
    const bytes = await zipNaMemoria([{ nome: 'project.qde', dados: qde }, { nome: 'sources/um.txt', dados: Buffer.alloc(TETOS_QDPX.txt, 0x61) }]);
    const l = await ler(bytes);
    expect(l.documentos).toHaveLength(5_000);
    expect(serialize(l).length).toBeLessThan(5 * 1024 * 1024);
  });

  test('XML mal formado (com uma cadeia reconhecível): ErroLeituraXml, sem a cadeia; não é zip: ErroZip', async () => {
    let erro: unknown;
    try {
      await lerQdpx(await soQde(xml('<Project><Sources>CADEIA-RECONHECIVEL-QX</Fonte></Project>')));
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(ErroLeituraXml);
    expect(String((erro as Error).message) + String((erro as Error).stack)).not.toContain('CADEIA');
    await expect(lerQdpx(Buffer.from('isto não é um zip'))).rejects.toBeInstanceOf(ErroZip);
  });
});
