// QDPX hostil no processo isolado (contrato 2.10 e 4.3; Review Focus 4; Tarefa 9): cada forma roda como no app, num
// processo à parte (`rodarIsolado` com a tarefa `ler-qdpx` de verdade, por `child_process.fork` no lugar do
// `utilityProcess`), e o teste exige a `Recusa` (ou um resultado pequeno) e que o processo do vitest siga. DTD/ENTITY,
// bomba de zip (um .txt e o total), `../`, UTF-16, texto gigante, aninhamento fundo, elementos demais e amplificação (o
// mesmo .txt e o mesmo usuário de nome enorme repetidos).
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { NOME_LIDA_IMPORTAR, TAREFA_LER_QDPX } from '../../../src/main/importar/analisar-entrada';
import { lerResultadoQdpx, MENSAGENS_QDPX, TETOS_QDPX, type ResultadoLeituraQdpx } from '../../../src/main/importar/ler-qdpx';
import { configurarIsolado, iniciarPorFork, rodarIsolado } from '../../../src/main/trabalho/isolado';
import { limparTemporarias, temporaria } from '../../temporarias';
import { ID_PROJETO_QDPX } from '../../apoio/fazer-qdpx';
import { guidNovo, VoltaQdpx } from '../../apoio/volta-qdpx';
import { declararTamanhoNoZip, trocarNomeNoZip, zipNaMemoria } from '../../apoio/zip-hostil';
import { bootDoTrabalhador } from './boot-trabalhador';

const AQUI = dirname(fileURLToPath(import.meta.url));
const pastas: string[] = [];
beforeAll(() => {
  const entrada = join(AQUI, '..', '..', '..', 'src', 'main', 'trabalho', 'isolado-filho.ts');
  configurarIsolado({ iniciar: iniciarPorFork(bootDoTrabalhador(temporaria(join(tmpdir(), 'sis-qdpx-hostil-boot-')), entrada)), heapMb: 1024, prazoMs: 120_000 });
});
afterAll(() => {
  configurarIsolado({ iniciar: null });
  for (const p of pastas) rmSync(p, { recursive: true, force: true });
  limparTemporarias();
});

let tamanhoDoResultado = 0;
/** A leitura isolada, como no app: o processo à parte lê o arquivo e grava o resultado. */
async function lerIsolado(bytes: Buffer, idProjeto = ID_PROJETO_QDPX): Promise<ResultadoLeituraQdpx> {
  const dir = mkdtempSync(join(tmpdir(), 'sis-qdpx-hostil-'));
  pastas.push(dir);
  writeFileSync(join(dir, 'hostil.qdpx'), bytes);
  await rodarIsolado(TAREFA_LER_QDPX, { caminhoArquivo: join(dir, 'hostil.qdpx'), destino: join(dir, NOME_LIDA_IMPORTAR), idProjeto });
  tamanhoDoResultado = statSync(join(dir, NOME_LIDA_IMPORTAR)).size;
  return lerResultadoQdpx(join(dir, NOME_LIDA_IMPORTAR));
}
const xml = (corpo: string) => `<?xml version="1.0" encoding="utf-8"?>\n${corpo}`;
const MARCA = (id = 'p') => `<Description>{"v":1,"idProjeto":"${id}","ultimoEvento":1,"hashUltimoEvento":"${'0'.repeat(64)}"}</Description>`;
const soQde = (qde: string | Buffer) => zipNaMemoria([{ nome: 'project.qde', dados: qde }]);
const recusa = (r: ResultadoLeituraQdpx) => ('recusa' in r ? r.recusa : null);

describe('QDPX hostil no processo isolado: recusado, e o principal segue', { timeout: 180_000 }, () => {
  test('a ida do fixture passa pelo processo isolado (o caminho normal)', async () => {
    const r = await lerIsolado(await (await VoltaQdpx.de()).bytes());
    expect('lido' in r && r.lido.documentos.length).toBe(48);
  });

  test('DTD/ENTITY e UTF-16', async () => {
    expect(recusa(await lerIsolado(await soQde(xml('<!DOCTYPE Project [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;">]><Project>&b;</Project>'))))).toMatch(/DTD/);
    expect(recusa(await lerIsolado(await soQde(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('<Project/>', 'utf16le')]))))).toMatch(/UTF-8/);
  });

  test('bomba de zip: o .txt que descompacta além do declarado; o total acima de 512 MiB; o project.qde acima de 64 MiB', async () => {
    const v = await VoltaQdpx.de();
    const [txt] = [...v.entradas.keys()].filter((n) => n.endsWith('.txt'));
    v.entradas.set(txt!, Buffer.alloc(8 * 1024 * 1024, 0x61));
    expect(recusa(await lerIsolado(declararTamanhoNoZip(await v.bytes(), txt!, 10)))).toMatch(/\.txt/);
    const total = await zipNaMemoria([
      { nome: 'project.qde', dados: xml(`<Project>${MARCA()}</Project>`) },
      ...Array.from({ length: 520 }, (_, i) => ({ nome: `sources/t${i}.txt`, dados: Buffer.alloc(TETOS_QDPX.txt, 0x61) })),
    ]);
    expect(recusa(await lerIsolado(total))).toMatch(/teto total de 512 MiB/);
    expect(recusa(await lerIsolado(await soQde(Buffer.alloc(TETOS_QDPX.qde + 1, 0x20))))).toMatch(/project\.qde/);
  });

  test('../ no nome de uma entrada', async () => {
    const fora = trocarNomeNoZip(await zipNaMemoria([{ nome: 'zz/x.txt', dados: 'x' }, { nome: 'project.qde', dados: '<Project/>' }]), 'zz/x.txt', '../x.txt');
    expect(recusa(await lerIsolado(fora))).toMatch(/caminho recusado/);
  });

  test('texto gigante em linha, aninhamento fundo e elementos demais', async () => {
    const grande = `<Project><Sources><TextSource guid="${guidNovo(1)}" name="Laje C0001"><PlainTextContent>${'a'.repeat(TETOS_QDPX.textoEmLinha + 1)}</PlainTextContent></TextSource></Sources></Project>`;
    expect(recusa(await lerIsolado(await soQde(xml(grande))))).toBe(MENSAGENS_QDPX.textoGrande);
    const fundo = Buffer.concat([Buffer.from('<Project><CodeBook><Codes>'), Buffer.alloc('<Code>'.length * 100_000, '<Code>'), Buffer.from('</Codes></CodeBook></Project>')]);
    expect(recusa(await lerIsolado(await soQde(fundo)))).toBe(MENSAGENS_QDPX.fundo);
    const muitos = Buffer.concat([Buffer.from('<Project><Notes>'), Buffer.alloc('<x/>'.length * 6_000_000, '<x/>'), Buffer.from('</Notes></Project>')]);
    expect(recusa(await lerIsolado(await soQde(muitos)))).toBe(MENSAGENS_QDPX.elementos);
  });

  test('amplificação: 19.999 documentos no mesmo .txt de 1 MiB e 300.000 codificações de um usuário de nome enorme → o resultado fica pequeno', async () => {
    const usuario = guidNovo(2);
    const docs = Array.from({ length: TETOS_QDPX.documentos - 1 }, (_, i) => `<TextSource guid="${guidNovo(10 + i)}" name="${'N'.repeat(300)}" plainTextPath="internal://um.txt"/>`).join('');
    const codificacoes = `<Coding creatingUser="${usuario}"><CodeRef targetGUID="${guidNovo(3)}"/></Coding>`.repeat(300_000);
    const qde = xml(
      `<Project><Users><User guid="${usuario}" name="${'U'.repeat(1_000_000)}"/></Users><Sources>${docs}<TextSource guid="${guidNovo(4)}" name="x"><PlainTextSelection startPosition="0" endPosition="1">${codificacoes}</PlainTextSelection></TextSource></Sources>${MARCA(ID_PROJETO_QDPX)}</Project>`,
    );
    const r = await lerIsolado(await zipNaMemoria([{ nome: 'project.qde', dados: qde }, { nome: 'sources/um.txt', dados: Buffer.alloc(TETOS_QDPX.txt, 0x61) }]));
    expect('lido' in r && r.lido.documentos.length).toBe(TETOS_QDPX.documentos);
    expect('lido' in r && r.lido.selecoes[0]!.codificacoes.length).toBe(300_000);
    // o nome do usuário vai uma vez só, cortado (sem isso, 300.000 cópias de 1 MB); cada codificação custa ~85 bytes no
    // resultado, e o teto de 400.000 codificações o mantém bem abaixo do teto do resultado (256 MiB)
    expect('lido' in r && r.lido.usuarios[0]!.nome.length).toBeLessThanOrEqual(TETOS_QDPX.nomeUsuario);
    expect(tamanhoDoResultado).toBeLessThan(48 * 1024 * 1024);
  });

  test('documentos, seleções ou codificações acima do teto → Recusa', async () => {
    const codificacoes = '<Coding><CodeRef targetGUID="x"/></Coding>'.repeat(TETOS_QDPX.codificacoes + 1);
    const qde = xml(`<Project><Sources><TextSource name="x"><PlainTextSelection startPosition="0" endPosition="1">${codificacoes}</PlainTextSelection></TextSource></Sources></Project>`);
    expect(recusa(await lerIsolado(await soQde(qde)))).toBe(MENSAGENS_QDPX.demais('codificações', TETOS_QDPX.codificacoes));
  });
});
