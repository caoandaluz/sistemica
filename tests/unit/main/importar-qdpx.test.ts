// Importar o QDPX devolvido pelo ATLAS.ti (contrato 2.10, v1.9; Tarefa 9). O projeto fictício do QDPX (`criarProjetoQdpx`,
// Tarefa 8) e voltas sintéticas: o `ida-ficticio.qdpx` mexido por script como o ATLAS.ti faria. A análise (`analisarQdpx`)
// lê o arquivo, refaz a ida a partir do estado no evento da marca (os GUIDs e os trechos que foram exportados), casa
// documentos, códigos e codificações (GUID primeiro, depois nome ou trecho) e compara em três vias. Só acréscimo e
// retirada de código, renomeação e código novo viram itens; o resto vira aviso ou erro do item, sem texto de comentário
// nem o `name` de uma seleção [I14]. Aplicar é um lote só, desfazível num passo, e reconstruir continua igual.
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { Alvo } from '../../../src/compartilhado/tipos';
import { lerMarca } from '../../../src/exportar/modelo';
import { montarQdpx, paraLF, pontosAte, zipQdpx } from '../../../src/exportar/qdpx';
import { abrirBanco, copiaInstantanea, type Banco } from '../../../src/main/db/abrir';
import { aplicarLote } from '../../../src/main/db/motor';
import { Pilha } from '../../../src/main/db/pilha';
import { conferirReconstrucao } from '../../../src/main/db/reconstruir';
import { analisarQdpx, analisarQdpxLido } from '../../../src/main/importar/analisar';
import { aplicarImportacao } from '../../../src/main/importar/aplicar';
import { AVISOS, type AnaliseGuardada, type ItemComOperacoes } from '../../../src/main/importar/comparar';
import { lerQdpx, limparNomeUsuario } from '../../../src/main/importar/ler-qdpx';
import { AVISOS_QDPX, ERROS_QDPX, MENSAGENS_VOLTA, type CasamentosQdpx } from '../../../src/main/importar/qdpx-para-arquivo';
import { ALVO_DIFICIL, ALVO_ESTRANHO_1, criarProjetoQdpx, ID_PROJETO_QDPX, TEXTO_DIFICIL_QDPX, TEXTO_ESTRANHO_1 } from '../../apoio/fazer-qdpx';
import { codificacaoXml, G, guidNovo, selecaoXml, trechoDe, VoltaQdpx } from '../../apoio/volta-qdpx';
import { limparTemporarias, temporaria } from '../../temporarias';
import { contexto, gravarGuid, guidDe } from './projeto-teste';

type Projeto = { pasta: string; banco: Banco };
const abertos: Banco[] = [];
let modelo = '';
beforeAll(() => {
  const pasta = temporaria(join(tmpdir(), 'sis-qdpx-modelo-'));
  criarProjetoQdpx(pasta).fechar();
  modelo = join(pasta, 'projeto');
}, 60_000);
afterAll(() => {
  for (const b of abertos.splice(0)) {
    try {
      b.fechar();
    } catch {
      /* já fechado */
    }
  }
  limparTemporarias();
});

/** Uma cópia nova do projeto fictício do QDPX (no evento da marca da ida). */
function projeto(): Projeto {
  const pasta = join(temporaria(join(tmpdir(), 'sis-qdpx-')), 'projeto');
  cpSync(modelo, pasta, { recursive: true });
  const banco = abrirBanco(join(pasta, 'projeto.sqlite'));
  abertos.push(banco);
  return { pasta, banco };
}

async function analisar(p: Projeto, bytes: Buffer | VoltaQdpx, nome = 'volta.qdpx'): Promise<AnaliseGuardada> {
  const dir = mkdtempSync(join(tmpdir(), 'sis-qdpx-analise-'));
  copiaInstantanea(p.banco, join(dir, 'copia.sqlite'));
  const b = bytes instanceof VoltaQdpx ? await bytes.bytes() : bytes;
  const r = await analisarQdpx({ bytes: b, nomeArquivo: nome, pastaProjeto: p.pasta, copiaViva: join(dir, 'copia.sqlite'), destinoBase: join(dir, 'base.sqlite') });
  if ('recusa' in r) throw new Error(`recusou: ${r.recusa}`);
  return r;
}
async function aplicar(p: Projeto, a: AnaliseGuardada, ids = a.itens.map((i) => i.id)) {
  const r = await aplicarImportacao(p.banco, a, new Set(ids), contexto(), { criarBackup: async () => undefined, projetoAberto: () => true });
  if ('recusa' in r) throw new Error(`recusou: ${r.recusa}`);
  return r;
}

const L = (id: string): Alvo => ({ video: 'L', id });
const E = (id: string): Alvo => ({ video: 'E', id });
const texto = (b: Banco, a: Alvo) => (b.prepare('SELECT texto FROM comentario WHERE video = ? AND id = ?').get(a.video, a.id) as { texto: string }).texto;
const aplicacao = (b: Banco, a: Alvo, codigo: string) =>
  Number((b.prepare('SELECT id FROM aplicacao WHERE video = ? AND comentario = ? AND codigo = ? AND ativa = 1 ORDER BY id').get(a.video, a.id, codigo) as { id: number }).id);
const ativa = (b: Banco, id: number) => Number((b.prepare('SELECT ativa FROM aplicacao WHERE id = ?').get(id) as { ativa: number }).ativa) === 1;
const resumo = (it: ItemComOperacoes) => [it.id, it.tipo, it.situacao, it.marcado];
const doc = (a: Alvo) => G('documento', `${a.video}:${a.id}`);
const sel = (a: Alvo, ini: number, fim: number) => G('selecao', `trecho:${a.video}:${a.id}:${ini}-${fim}`);
const cod = (aplicacaoId: number) => G('selecao', `codificacao:${aplicacaoId}`);
const igual = { igual: true, diferencas: [] };

/** O usuário de teste que o ATLAS.ti acrescenta (o nome vai no motivo). */
const PESSOA = { guid: guidNovo(900), nome: 'Pessoa de teste' };
const comPessoa = (v: VoltaQdpx) => v.naSecao('Users', [`<User guid="${PESSOA.guid}" name="${PESSOA.nome}"/>`]);

describe('volta sem mudança', () => {
  test('a ida relida → zero itens, zero avisos, zero erros', async () => {
    const p = projeto();
    const a = await analisar(p, await VoltaQdpx.de());
    expect(a).toMatchObject({ formato: 'qdpx', arquivo: 'volta.qdpx', itens: [], avisos: [], erros: [] });
    expect(a.marca).toEqual({ idProjeto: ID_PROJETO_QDPX, ultimoEvento: 19, hashUltimoEvento: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(a.eventoAtual).toBe(19);
  });

  test('a quebra final que o ATLAS.ti acrescenta em todo .txt, uma seleção sem Coding a mais: zero itens e zero avisos', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    for (const [nome, b] of v.entradas) if (nome.endsWith('.txt')) v.entradas.set(nome, Buffer.concat([b, Buffer.from('\n')]));
    v.dentro('TextSource', doc(L('C0001')), selecaoXml(guidNovo(1), 2, 9, []));
    expect(await analisar(p, v)).toMatchObject({ itens: [], avisos: [], erros: [] });
  });

  test('Sources/ com outra caixa e os .txt com outros nomes (o caminho interno acompanha): zero itens', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    let n = 0;
    for (const nome of [...v.entradas.keys()].filter((x) => x.endsWith('.txt'))) {
      const guid = nome.slice('sources/'.length, -'.txt'.length);
      const novo = `Texto-${++n}.TXT`;
      v.entradas.set(`Sources/${novo}`, v.entradas.get(nome)!);
      v.entradas.delete(nome);
      v.trocar(`internal://${guid}.txt`, `internal://${novo.toLowerCase()}`);
    }
    expect(await analisar(p, v)).toMatchObject({ itens: [], avisos: [], erros: [] });
  });

  test('GUIDs em minúsculas e com chaves: casam do mesmo jeito (zero itens)', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    v.qde = v.qde.replace(/"([0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12})"/g, (_, g: string) => `"{${g.toLowerCase()}}"`);
    expect(await analisar(p, v)).toMatchObject({ itens: [], avisos: [], erros: [] });
  });

  test('o ATLAS.ti trocou todos os GUIDs: documentos pelo rótulo, códigos pelo nome, codificações pelo trecho → zero itens', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    let n = 1000;
    const novos = new Map<string, string>();
    v.qde = v.qde.replace(/"([0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12})"/g, (_, g: string) => {
      if (!novos.has(g)) novos.set(g, guidNovo(n++));
      return `"${novos.get(g)!}"`;
    });
    // os .txt continuam com o nome antigo (o caminho interno é só um nome, e a troca acima não o pega)
    expect(await analisar(p, v)).toMatchObject({ itens: [], avisos: [], erros: [] });
  });

  test('Coding direto no documento (o documento inteiro) no lugar da seleção 0–total: zero itens', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    const total = pontosAte(paraLF(TEXTO_DIFICIL_QDPX).texto, paraLF(TEXTO_DIFICIL_QDPX).texto.length);
    const inteira = sel(ALVO_DIFICIL, 0, total);
    const codificacoes = v.elemento('PlainTextSelection', inteira).slice(1, -1);
    v.remover('PlainTextSelection', inteira).dentro('TextSource', doc(ALVO_DIFICIL), codificacoes);
    expect(await analisar(p, v)).toMatchObject({ itens: [], avisos: [], erros: [] });
  });

  test('documento com nome trocado e GUID novo: não é nosso (aviso), e o nosso falta (aviso, nada retirado)', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    v.atributo('TextSource', doc(L('C0001')), 'name', 'Outro documento').atributo('TextSource', doc(L('C0001')), 'guid', guidNovo(5));
    const a = await analisar(p, v);
    expect(a.itens).toEqual([]);
    expect(a.avisos).toEqual([`${AVISOS_QDPX.documentoFalta} (1): Laje C0001.`, `${AVISOS_QDPX.documentoDesconhecido} (1): documento 1 do arquivo.`]);
  });
});

describe('as mudanças do ATLAS.ti (Step 1 com uma volta sintética)', () => {
  /** Acrescentar, retirar (uma das duas do trecho duplo), renomear, código novo num trecho parcial depois do emoji e da bandeira, memo. */
  async function voltaComMudancas(p: Projeto): Promise<{ v: VoltaQdpx; ids: { acomp: number; decreto: number }; trecho: { ini: number; fim: number } }> {
    const v = await VoltaQdpx.de();
    comPessoa(v);
    const acomp = aplicacao(p.banco, ALVO_DIFICIL, 'ACOMPANHAR');
    const decreto = aplicacao(p.banco, ALVO_DIFICIL, 'DECRETO');
    // retirar: a codificação ACOMPANHAR do trecho duplo (a DECRETO fica)
    v.remover('Coding', cod(acomp));
    // acrescentar: SEG na seleção de Laje C0001
    v.dentro('PlainTextSelection', sel(L('C0001'), 0, 24), codificacaoXml(guidNovo(1), G('codigo', 'SEG'), PESSOA.guid));
    // renomear
    v.atributo('Code', G('codigo', 'DECRETO'), 'name', 'Decreto renomeado');
    // código novo, num trecho parcial depois do emoji e da bandeira
    const trecho = trechoDe(TEXTO_DIFICIL_QDPX, 'alguém pergunta pelo reajuste');
    v.naSecao('Codes', [`<Code guid="${guidNovo(2)}" name="Teste reajuste" isCodable="true"/>`]);
    v.dentro('TextSource', doc(ALVO_DIFICIL), selecaoXml(guidNovo(3), trecho.ini, trecho.fim, [{ guid: guidNovo(4), codigo: guidNovo(2), usuario: PESSOA.guid }]));
    // memo
    v.naSecao('Notes', [`<Note guid="${guidNovo(6)}" name="Memo de teste" creatingUser="${PESSOA.guid}"><PlainTextContent>memo</PlainTextContent></Note>`]);
    return { v, ids: { acomp, decreto }, trecho };
  }

  test('exatamente quatro mudanças (o código novo em dois itens ligados por dependeDe) e um aviso pelo memo; a citação parcial exata; o motivo com o usuário', async () => {
    const p = projeto();
    const { v, ids } = await voltaComMudancas(p);
    const a = await analisar(p, v);
    expect(a.erros).toEqual([]);
    expect(a.avisos).toEqual([`${AVISOS_QDPX.memos} (1): memo 1 do arquivo.`]);
    expect(a.itens.map(resumo)).toEqual([
      ['codigo:ATLAS-1:criar', 'codigo.criar', 'muda', true],
      ['codigo:DECRETO:renomear', 'categoria.renomear', 'muda', true],
      [expect.stringMatching(/^nova:\d+$/), 'codigo.adicionar', 'muda', true],
      [`aplicacao:${ids.acomp}:remover`, 'codigo.remover', 'muda', true],
      [expect.stringMatching(/^nova:\d+$/), 'codigo.adicionar', 'muda', true],
    ]);
    const [criar, renomear, acrescentar, retirar, nova] = a.itens as [ItemComOperacoes, ItemComOperacoes, ItemComOperacoes, ItemComOperacoes, ItemComOperacoes];
    expect(criar.operacoes).toEqual([{ tipo: 'codigo.criar', id: 'ATLAS-1', nome: 'Teste reajuste', supercategoria: 'Novos do ATLAS.ti' }]);
    expect(criar.guids).toEqual([{ tipo: 'codigo', chave: 'ATLAS-1', guid: guidNovo(2) }]);
    expect(criar.motivo).toBe('ATLAS.ti: Pessoa de teste');
    expect(renomear.operacoes).toEqual([{ tipo: 'categoria.renomear', codigo: 'DECRETO', nome: 'Decreto renomeado' }]);
    expect(retirar.operacoes).toEqual([{ tipo: 'codigo.remover', alvo: ALVO_DIFICIL, aplicacaoId: ids.acomp }]);
    expect(acrescentar.operacoes).toEqual([
      { tipo: 'codigo.adicionar', alvo: L('C0001'), codigo: 'SEG', citacao: [...texto(p.banco, L('C0001'))].slice(0, 24).join(''), fonte: 'especialista', camada: 'literal' },
    ]);
    expect(acrescentar.motivo).toBe('ATLAS.ti: Pessoa de teste');
    expect(acrescentar.guids).toEqual([{ tipo: 'selecao', codificacaoNova: true, guid: guidNovo(1) }, { tipo: 'usuario', chave: 'Pessoa de teste', guid: PESSOA.guid }]);
    expect(nova.operacoes).toEqual([{ tipo: 'codigo.adicionar', alvo: ALVO_DIFICIL, codigo: 'ATLAS-1', citacao: 'alguém pergunta pelo reajuste', fonte: 'especialista', camada: 'literal' }]);
    expect(nova.dependeDe).toEqual(['codigo:ATLAS-1:criar']);
    expect(nova.motivo).toBe('ATLAS.ti: Pessoa de teste');
  });

  test('aplicar: um lote, um passo de desfazer; os GUIDs do ATLAS.ti gravados; reconstruir igual; a mesma volta de novo → zero itens', async () => {
    const p = projeto();
    const { v, ids, trecho } = await voltaComMudancas(p);
    const a = await analisar(p, v);
    const pilha = new Pilha();
    const r = await aplicar(p, a);
    pilha.registrar(r.lote, r.descricao, p.banco);
    expect(r.descricao).toBe('Importação do QDPX (volta.qdpx)');
    expect(ativa(p.banco, ids.acomp)).toBe(false);
    expect(ativa(p.banco, ids.decreto)).toBe(true);
    expect((p.banco.prepare("SELECT nome, supercategoria, ativo FROM codigo WHERE id = 'ATLAS-1'").get() as object)).toEqual({ nome: 'Teste reajuste', supercategoria: 'Novos do ATLAS.ti', ativo: 1 });
    const nova = aplicacao(p.banco, ALVO_DIFICIL, 'ATLAS-1');
    expect(guidDe(p.banco, 'selecao', `codificacao:${nova}`)).toBe(guidNovo(4).toLowerCase());
    expect(guidDe(p.banco, 'selecao', `trecho:E:C0010:${trecho.ini}-${trecho.fim}`)).toBe(guidNovo(3).toLowerCase());
    expect(guidDe(p.banco, 'codigo', 'ATLAS-1')).toBe(guidNovo(2).toLowerCase());
    expect(guidDe(p.banco, 'usuario', 'Pessoa de teste')).toBe(PESSOA.guid.toLowerCase());
    const motivos = p.banco.prepare("SELECT DISTINCT motivo FROM evento WHERE lote = ? AND tipo = 'codigo.adicionar'").all(r.lote) as { motivo: string }[];
    expect(motivos).toEqual([{ motivo: 'ATLAS.ti: Pessoa de teste' }]);
    expect(conferirReconstrucao(p.pasta, p.banco)).toEqual(igual);
    // a exportação seguinte não recusa e leva os GUIDs do ATLAS.ti (código, Coding e seleção novos)
    const ida2 = montarQdpx(p.banco, lerMarca(p.banco));
    for (const g of [guidNovo(2), guidNovo(3), guidNovo(4)]) expect(ida2.qde).toContain(`"${g}"`);
    // a mesma volta de novo: nada a fazer (só avisos de que já estava); a segunda volta do mesmo projeto do ATLAS.ti é avisada
    const de_novo = await analisar(p, v);
    expect(de_novo.itens).toEqual([]);
    expect(de_novo.erros).toEqual([]);
    expect(de_novo.avisos).toContain(`${AVISOS_QDPX.segundaVolta} (2): Laje C0001, Eduardo C0010.`);
    // um Ctrl+Z desfaz a importação inteira
    pilha.desfazer(p.banco, contexto());
    expect(ativa(p.banco, ids.acomp)).toBe(true);
    expect(guidDe(p.banco, 'codigo', 'ATLAS-1')).toBeNull();
    expect(conferirReconstrucao(p.pasta, p.banco)).toEqual(igual);
  });

  test('reaproveitar ATLAS-<n>: importar, Ctrl+Z, Ctrl+Y, Ctrl+Z e importar de novo → o mesmo ATLAS-1 volta (codigo.criar reativa); reconstruir igual', async () => {
    const p = projeto();
    const { v } = await voltaComMudancas(p);
    const pilha = new Pilha();
    const a1 = await analisar(p, v);
    const r1 = await aplicar(p, a1);
    pilha.registrar(r1.lote, r1.descricao, p.banco);
    pilha.desfazer(p.banco, contexto());
    pilha.refazer(p.banco, contexto());
    pilha.desfazer(p.banco, contexto());
    expect((p.banco.prepare("SELECT ativo FROM codigo WHERE id = 'ATLAS-1'").get() as { ativo: number }).ativo).toBe(0);
    const a2 = await analisar(p, v);
    expect(a2.erros).toEqual([]);
    expect(a2.itens.find((i) => i.tipo === 'codigo.criar')).toMatchObject({ id: 'codigo:ATLAS-1:criar', codigo: 'ATLAS-1' });
    const r2 = await aplicar(p, a2);
    expect(r2.lote).toBeGreaterThan(0);
    expect((p.banco.prepare("SELECT nome, ativo FROM codigo WHERE id = 'ATLAS-1'").get() as object)).toEqual({ nome: 'Teste reajuste', ativo: 1 });
    expect(p.banco.prepare("SELECT count(*) AS n FROM codigo WHERE id LIKE 'ATLAS-%'").get()).toEqual({ n: 1 });
    expect(conferirReconstrucao(p.pasta, p.banco)).toEqual(igual);
  });

  test('o ATLAS-<n> desativado com outro nome, casado pelo GUID guardado, é reaproveitado com o nome novo (reaproveita)', async () => {
    const p = projeto();
    aplicarLote(p.banco, { descricao: 'x', operacoes: [{ tipo: 'codigo.criar', id: 'ATLAS-1', nome: 'Nome antigo', supercategoria: 'Novos do ATLAS.ti' }] }, contexto());
    gravarGuid(p.banco, 'codigo', 'ATLAS-1', guidNovo(2).toLowerCase());
    p.banco.prepare("UPDATE codigo SET ativo = 0 WHERE id = 'ATLAS-1'").run(); // como um codigo.criar desfeito
    const ida = montarQdpx(p.banco, lerMarca(p.banco));
    const v = await VoltaQdpx.de(Buffer.from(await zipQdpx(ida, new Date('2026-12-01T00:00:00Z'))));
    v.naSecao('Codes', [`<Code guid="${guidNovo(2)}" name="Nome novo" isCodable="true"/>`]);
    const a = await analisar(p, v);
    expect(a.erros).toEqual([]);
    expect(a.itens.map(resumo)).toEqual([['codigo:ATLAS-1:criar', 'codigo.criar', 'muda', true]]);
    expect(a.itens[0]!.operacoes).toEqual([{ tipo: 'codigo.criar', id: 'ATLAS-1', nome: 'Nome novo', supercategoria: 'Novos do ATLAS.ti' }]);
  });

  test('usuário com caracteres de controle e mais de 80 grafemas → motivo e chave usuario de qdpx_guid com o mesmo nome limpo e cortado', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    const bruto = `Pessoa&#9;longa\u0085 ${'é'.repeat(120)}`;
    const limpo = limparNomeUsuario(`Pessoa\tlonga\u0085 ${'é'.repeat(120)}`);
    expect([...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(limpo)]).toHaveLength(80);
    v.naSecao('Users', [`<User guid="${PESSOA.guid}" name="${bruto}"/>`]);
    v.dentro('PlainTextSelection', sel(L('C0001'), 0, 24), codificacaoXml(guidNovo(1), G('codigo', 'SEG'), PESSOA.guid));
    const a = await analisar(p, v);
    expect(a.itens).toHaveLength(1);
    expect(a.itens[0]!.motivo).toBe(`ATLAS.ti: ${limpo}`);
    const r = await aplicar(p, a);
    expect(p.banco.prepare("SELECT DISTINCT motivo FROM evento WHERE lote = ? AND tipo <> 'importacao.aplicar'").all(r.lote)).toEqual([{ motivo: `ATLAS.ti: ${limpo}` }]);
    expect(guidDe(p.banco, 'usuario', limpo)).toBe(PESSOA.guid.toLowerCase());
  });
});

describe('o que nunca vira retirada (contrato 2.10) [I1]', () => {
  test('documento ausente → um aviso com a contagem e nenhuma retirada', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    v.remover('TextSource', doc(L('C0001'))).remover('TextSource', doc(L('C0002')));
    const a = await analisar(p, v);
    expect(a.itens).toEqual([]);
    expect(a.avisos).toEqual([`${AVISOS_QDPX.documentoFalta} (2): Laje C0001, Laje C0002.`]);
  });

  test('documento com texto diferente → aviso e pulado (nem retirada, nem acréscimo)', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    const l1 = aplicacao(p.banco, L('C0001'), 'ELOGIO-VIDEO');
    v.mudarTexto(doc(L('C0001')), 'outro texto, mexido no ATLAS.ti');
    v.remover('Coding', cod(l1));
    v.dentro('TextSource', doc(L('C0001')), selecaoXml(guidNovo(1), 0, 5, [{ guid: guidNovo(2), codigo: G('codigo', 'SEG') }]));
    const a = await analisar(p, v);
    expect(a.itens).toEqual([]);
    expect(a.avisos).toEqual([`${AVISOS_QDPX.textoDiferente} (1): Laje C0001.`]);
  });

  test('código nosso apagado no ATLAS.ti (com as codificações) → aviso, nenhuma retirada', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    const g = G('codigo', 'ELOGIO-VIDEO');
    v.qde = v.qde.replace(new RegExp(` *<Coding guid="[^"]+" creatingUser="[^"]+">\\n *<CodeRef targetGUID="${g}"/>\\n *</Coding>\\n`, 'g'), '');
    v.remover('Code', g);
    v.qde = v.qde.replace(new RegExp(` *<MemberCode targetGUID="${g}"/>\\n`, 'g'), '');
    const a = await analisar(p, v);
    expect(a.itens).toEqual([]);
    expect(a.avisos).toEqual([`${AVISOS_QDPX.codigoApagado} (1): código ELOGIO-VIDEO.`]);
  });

  test('pai de supercategoria fora do arquivo (apagado com os filhos na raiz, ou pasta esvaziada) → aviso, e a retirada nos códigos dele vem desmarcada', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    const pai = G('codigo', 'super:Institucional');
    const decreto = v.elemento('Code', G('codigo', 'DECRETO'));
    v.remover('Code', pai).naSecao('Codes', decreto);
    v.remover('Coding', cod(aplicacao(p.banco, ALVO_DIFICIL, 'DECRETO')));
    const a = await analisar(p, v);
    expect(a.itens.map((i) => [i.tipo, i.alvo, i.codigo, i.marcado])).toEqual([['codigo.remover', ALVO_DIFICIL, 'DECRETO', false]]);
    expect(a.avisos).toEqual([`${AVISOS_QDPX.paiApagado} (1): supercategoria Institucional.`]);
  });

  test('conjunto R17 apagado → aviso, nenhuma retirada R17; com o conjunto, a codificação R17 apagada é retirada', async () => {
    const p = projeto();
    const r17 = p.banco.prepare("SELECT id, video, comentario FROM aplicacao WHERE camada = 'r17' AND ativa = 1 AND codigo = 'CUSTO-OBRA' ORDER BY id").get() as { id: number; video: 'L' | 'E'; comentario: string };
    const v = await VoltaQdpx.de();
    v.remover('Coding', cod(r17.id));
    const com = await analisar(p, v);
    expect(com.itens.map(resumo)).toEqual([[`aplicacao:${r17.id}:remover`, 'codigo.remover', 'muda', true]]);
    v.remover('Set', G('conjunto', 'codigos:r17'));
    const sem = await analisar(p, v);
    expect(sem.itens).toEqual([]);
    expect(sem.avisos).toEqual([`${AVISOS_QDPX.r17Apagado} (1): Temas do vídeo (R17).`]);
  });

  test('sem conjunto R17 na volta quando a ida não tinha nenhum: nenhum aviso, e a retirada vale', async () => {
    const p = projeto();
    const r17 = (p.banco.prepare("SELECT id, video, comentario FROM aplicacao WHERE camada = 'r17' AND ativa = 1").all() as { id: number; video: 'L' | 'E'; comentario: string }[]).map((x) => ({
      tipo: 'codigo.remover' as const, alvo: { video: x.video, id: x.comentario }, aplicacaoId: Number(x.id),
    }));
    expect(r17.length).toBeGreaterThan(0);
    aplicarLote(p.banco, { descricao: 'sem R17', operacoes: r17 }, contexto());
    const ida = montarQdpx(p.banco, lerMarca(p.banco));
    expect(ida.qde).not.toContain('Temas do vídeo (R17)');
    const v = await VoltaQdpx.de(Buffer.from(await zipQdpx(ida, new Date('2026-12-01T00:00:00Z'))));
    expect(await analisar(p, v)).toMatchObject({ itens: [], avisos: [], erros: [] });
    const l1 = aplicacao(p.banco, L('C0001'), 'ELOGIO-VIDEO');
    v.remover('Coding', cod(l1));
    expect((await analisar(p, v)).itens.map(resumo)).toEqual([[`aplicacao:${l1}:remover`, 'codigo.remover', 'muda', true]]);
  });
});

describe('o que vira aviso ou erro do item', () => {
  test('codificação num código-pai → aviso; codificação nova num código R17 → aviso; código novo filho de "Temas do vídeo (R17)" → aviso, não criado', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    v.dentro('PlainTextSelection', sel(L('C0001'), 0, 24), [
      ...codificacaoXml(guidNovo(1), G('codigo', 'super:Custo')),
      ...codificacaoXml(guidNovo(2), G('codigo', 'r17:CUSTO-OBRA')),
      ...codificacaoXml(guidNovo(3), guidNovo(50)),
    ]);
    v.dentro('Code', G('codigo', 'pai-r17'), [`<Code guid="${guidNovo(50)}" name="Novo R17" isCodable="true"/>`]);
    const a = await analisar(p, v);
    expect(a.itens).toEqual([]);
    expect(a.erros).toEqual([]);
    expect(a.avisos).toEqual([
      `${AVISOS_QDPX.codigoNovoR17} (1): código novo 51 do arquivo.`,
      `${AVISOS_QDPX.codificacaoEmPai} (1): Laje C0001.`,
      `${AVISOS_QDPX.codificacaoR17} (2): Laje C0001, Laje C0001.`,
    ]);
  });

  test('renomeações: variante R17, pai de supercategoria e "Temas do vídeo (R17)" → aviso; nome terminado em " (R17)" → erro do item', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    v.atributo('Code', G('codigo', 'r17:CUSTO-OBRA'), 'name', 'Outro R17');
    v.atributo('Code', G('codigo', 'super:Custo'), 'name', 'Custos');
    v.atributo('Code', G('codigo', 'pai-r17'), 'name', 'Temas');
    v.atributo('Code', G('codigo', 'SEG'), 'name', 'Segurança (r17)');
    const a = await analisar(p, v);
    expect(a.itens).toEqual([]);
    expect(a.avisos).toEqual([`${AVISOS_QDPX.paiRenomeado} (3): supercategoria Custo, Temas do vídeo (R17), variante Custo da obra (R17).`]);
    expect(a.erros).toEqual(['código SEG: o nome do código não pode terminar em " (R17)".']);
  });

  test('código novo dentro de um pai nosso → na supercategoria dele; na raiz → "Novos do ATLAS.ti"', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    v.dentro('Code', G('codigo', 'super:Custo'), [`<Code guid="${guidNovo(1)}" name="Custo novo" isCodable="true"/>`]);
    v.naSecao('Codes', [`<Code guid="${guidNovo(2)}" name="Solto" isCodable="true"/>`]);
    // dentro de um código nosso (não de um pai): a supercategoria dele
    v.dentro('Code', G('codigo', 'DECRETO'), [`<Code guid="${guidNovo(3)}" name="Sob o decreto" isCodable="true"/>`]);
    const a = await analisar(p, v);
    expect(a.itens.map((i) => i.operacoes[0])).toEqual([
      { tipo: 'codigo.criar', id: 'ATLAS-1', nome: 'Custo novo', supercategoria: 'Custo' },
      { tipo: 'codigo.criar', id: 'ATLAS-2', nome: 'Sob o decreto', supercategoria: 'Institucional' },
      { tipo: 'codigo.criar', id: 'ATLAS-3', nome: 'Solto', supercategoria: 'Novos do ATLAS.ti' },
    ]);
    // sem codificação, não se sabe quem criou o código: sem motivo
    expect(a.itens.map((i) => i.motivo)).toEqual([undefined, undefined, undefined]);
  });

  test('seleção redimensionada, casada pelo GUID da codificação → nada, aviso com a contagem', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    v.atributo('PlainTextSelection', sel(L('C0001'), 0, 24), 'endPosition', '20');
    const a = await analisar(p, v);
    expect(a.itens).toEqual([]);
    expect(a.avisos).toEqual([`${AVISOS_QDPX.redimensionada} (1): Laje C0001.`]);
  });

  test('posições além do nosso texto: o fim limitado ao texto (a quebra final); a seleção toda fora → erro do item; nunca RangeError', async () => {
    const p = projeto();
    const t = paraLF(texto(p.banco, L('C0001'))).texto;
    const total = pontosAte(t, t.length);
    const v = await VoltaQdpx.de();
    v.mudarTexto(doc(L('C0001')), `${t}\n`);
    v.dentro('TextSource', doc(L('C0001')), [
      ...selecaoXml(guidNovo(1), 3, total + 1, [{ guid: guidNovo(2), codigo: G('codigo', 'SEG') }]),
      ...selecaoXml(guidNovo(3), total + 1, total + 5, [{ guid: guidNovo(4), codigo: G('codigo', 'PRESO') }]),
      ...selecaoXml(guidNovo(5), 9, 4, [{ guid: guidNovo(6), codigo: G('codigo', 'PRESO') }]),
    ]);
    const a = await analisar(p, v);
    expect(a.itens.map((i) => i.operacoes[0])).toEqual([
      { tipo: 'codigo.adicionar', alvo: L('C0001'), codigo: 'SEG', citacao: [...texto(p.banco, L('C0001'))].slice(3).join(''), fonte: 'especialista', camada: 'literal' },
    ]);
    expect(a.erros).toEqual([`Laje C0001: ${ERROS_QDPX.foraDoTexto}.`, `Laje C0001: ${ERROS_QDPX.foraDoTexto}.`]);
  });

  test('duas seleções com a mesma faixa: a codificação que já está → nada; uma nova → um item', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    v.dentro('TextSource', doc(L('C0001')), [
      ...selecaoXml(guidNovo(1), 0, 24, [
        { guid: guidNovo(2), codigo: G('codigo', 'ELOGIO-VIDEO') },
        { guid: guidNovo(3), codigo: G('codigo', 'SEG') },
      ]),
    ]);
    v.dentro('PlainTextSelection', sel(L('C0001'), 0, 24), codificacaoXml(guidNovo(4), G('codigo', 'SEG')));
    const a = await analisar(p, v);
    expect(a.itens.map((i) => [i.tipo, i.codigo])).toEqual([['codigo.adicionar', 'SEG']]);
  });

  test('texto que aparece antes no mesmo comentário: aviso (a próxima ida marcaria a primeira ocorrência)', async () => {
    const p = projeto();
    const lf = paraLF(TEXTO_ESTRANHO_1).texto;
    // "e depois" aparece primeiro na linha do segundo alvo; esta é a da linha do quinto
    const i = lf.indexOf('e depois o quinto alvo');
    const ini = pontosAte(lf, i);
    const v = await VoltaQdpx.de();
    v.dentro('TextSource', doc(E('C0013')), [
      ...selecaoXml(guidNovo(1), ini, ini + 'e depois'.length, [{ guid: guidNovo(2), codigo: G('codigo', 'SEG') }]),
      ...selecaoXml(guidNovo(3), ini, ini + 'e depois o quinto alvo'.length, [{ guid: guidNovo(4), codigo: G('codigo', 'PRESO') }]),
    ]);
    const a = await analisar(p, v);
    expect(a.itens.map((i) => [i.codigo, i.operacoes[0] && 'citacao' in i.operacoes[0] ? i.operacoes[0].citacao : null])).toEqual([
      ['SEG', 'e depois'],
      ['PRESO', 'e depois o quinto alvo'],
    ]);
    expect(a.avisos).toEqual([`${AVISOS_QDPX.primeiraOcorrencia} (1): Eduardo C0013.`]);
  });

  test('codificação com um código que não está no arquivo, ou num documento que não é nosso → aviso', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    v.dentro('PlainTextSelection', sel(L('C0001'), 0, 24), codificacaoXml(guidNovo(1), guidNovo(99)));
    v.naSecao('Sources', [`<TextSource guid="${guidNovo(2)}" name="Documento do ATLAS.ti">`, ...selecaoXml(guidNovo(3), 0, 3, [{ guid: guidNovo(4), codigo: G('codigo', 'SEG') }]), '</TextSource>']);
    const a = await analisar(p, v);
    expect(a.itens).toEqual([]);
    expect(a.avisos).toEqual([`${AVISOS_QDPX.documentoDesconhecido} (1): documento 49 do arquivo.`, `${AVISOS_QDPX.codigoSemCodigo} (1): Laje C0001.`]);
  });

  test('o casamento pelo GUID exige o mesmo código: a codificação passada para outro código é retirada de um e acréscimo do outro', async () => {
    const p = projeto();
    const acomp = aplicacao(p.banco, ALVO_DIFICIL, 'ACOMPANHAR');
    const v = await VoltaQdpx.de();
    v.trocar(new RegExp(`(<Coding guid="${cod(acomp)}"[^>]*>\\n\\s*<CodeRef targetGUID=")${G('codigo', 'ACOMPANHAR')}`), `$1${G('codigo', 'SEG')}`);
    const a = await analisar(p, v);
    expect(a.itens.map((i) => [i.tipo, i.codigo])).toEqual([['codigo.remover', 'ACOMPANHAR'], ['codigo.adicionar', 'SEG']]);
    expect(a.itens[1]!.operacoes[0]).toMatchObject({ citacao: 'a tarifa nova pesa no mês' });
  });

  test('citação nova que atravessa o CRLF do texto original e outra até o fim do documento: as citações exatas, sem aviso', async () => {
    const p = projeto();
    const lf = paraLF(TEXTO_DIFICIL_QDPX).texto;
    const total = pontosAte(lf, lf.length);
    const atravessa = trechoDe(TEXTO_DIFICIL_QDPX, 'do bairro.\nNa segunda');
    const fim16 = paraLF(texto(p.banco, E('C0016'))).texto;
    const v = await VoltaQdpx.de();
    v.dentro('TextSource', doc(ALVO_DIFICIL), selecaoXml(guidNovo(1), atravessa.ini, atravessa.fim, [{ guid: guidNovo(2), codigo: G('codigo', 'SEG') }]));
    v.dentro('TextSource', doc(ALVO_DIFICIL), selecaoXml(guidNovo(3), total - 10, total, [{ guid: guidNovo(4), codigo: G('codigo', 'PRESO') }]));
    v.dentro('TextSource', doc(E('C0016')), selecaoXml(guidNovo(5), pontosAte(fim16, fim16.length) - 20, pontosAte(fim16, fim16.length), [{ guid: guidNovo(6), codigo: G('codigo', 'SEG') }]));
    const a = await analisar(p, v);
    expect(a.erros).toEqual([]);
    expect(a.avisos).toEqual([]);
    const citacoes = a.itens.map((i) => (i.operacoes[0] as { citacao: string }).citacao);
    expect(citacoes).toEqual(['do bairro.\r\nNa segunda', 'só com LF.', [...texto(p.banco, E('C0016'))].slice(-20).join('')]);
    expect(citacoes[2]).toMatch(/ {3}$/);
  });

  test('o casamento pelo GUID ignora aplicação inativa e cai para (documento, código, trecho)', async () => {
    const p = projeto();
    // uma aplicação SEG em Laje C0001 com um GUID do ATLAS.ti guardado, retirada antes da exportação
    const r = aplicarLote(
      p.banco,
      { descricao: 'x', operacoes: [{ tipo: 'codigo.adicionar', alvo: L('C0001'), codigo: 'SEG', citacao: [...texto(p.banco, L('C0001'))].slice(0, 24).join(''), fonte: 'especialista', camada: 'literal' }] },
      contexto(),
    );
    const seg = Number((p.banco.prepare('SELECT id FROM aplicacao WHERE id >= 1000000 ORDER BY id DESC LIMIT 1').get() as { id: number }).id);
    expect(r.lote).toBeGreaterThan(0);
    gravarGuid(p.banco, 'selecao', `codificacao:${seg}`, guidNovo(7).toLowerCase());
    aplicarLote(p.banco, { descricao: 'y', operacoes: [{ tipo: 'codigo.remover', alvo: L('C0001'), aplicacaoId: seg }] }, contexto());
    const ida = montarQdpx(p.banco, lerMarca(p.banco));
    const v = await VoltaQdpx.de(Buffer.from(await zipQdpx(ida, new Date('2026-12-01T00:00:00Z'))));
    // a volta traz a codificação com aquele GUID no mesmo trecho: não casa com a aplicação inativa; é um acréscimo
    v.dentro('PlainTextSelection', sel(L('C0001'), 0, 24), codificacaoXml(guidNovo(7), G('codigo', 'SEG')));
    const a = await analisar(p, v);
    expect(a.itens.map((i) => [i.tipo, i.codigo])).toEqual([['codigo.adicionar', 'SEG']]);
  });

  test('o name de uma seleção com uma cadeia reconhecível nunca aparece em aviso, erro ou item [I14]', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    v.atributo('PlainTextSelection', sel(L('C0001'), 0, 24), 'name', 'CADEIA-RECONHECIVEL-SEL-4K');
    v.dentro('TextSource', doc(L('C0002')), selecaoXml(guidNovo(1), 900, 905, [{ guid: guidNovo(2), codigo: G('codigo', 'SEG') }], ' name="CADEIA-RECONHECIVEL-SEL-4K"'));
    v.dentro('TextSource', doc(L('C0003')), selecaoXml(guidNovo(3), 1, 4, [{ guid: guidNovo(4), codigo: G('codigo', 'SEG') }], ' name="CADEIA-RECONHECIVEL-SEL-4K"'));
    v.naSecao('Codes', [`<Code guid="${guidNovo(5)}" name="CADEIA-RECONHECIVEL-SEL-4K (R17)" isCodable="true"/>`]);
    const a = await analisar(p, v);
    expect(a.erros.length + a.avisos.length + a.itens.length).toBeGreaterThan(0);
    expect(JSON.stringify({ avisos: a.avisos, erros: a.erros, ids: a.itens.map((i) => i.id) })).not.toContain('CADEIA');
  });
});

describe('ida e base', () => {
  test('o projeto andou depois da exportação: a base é montada na marca; a retirada já feita à mão → aviso, nada', async () => {
    const p = projeto();
    const acomp = aplicacao(p.banco, ALVO_DIFICIL, 'ACOMPANHAR');
    aplicarLote(p.banco, { descricao: 'à mão', operacoes: [{ tipo: 'codigo.remover', alvo: ALVO_DIFICIL, aplicacaoId: acomp }] }, contexto());
    const v = await VoltaQdpx.de();
    v.remover('Coding', cod(acomp));
    const a = await analisar(p, v);
    expect(a.marca.ultimoEvento).toBe(19);
    expect(a.eventoAtual).toBe(20);
    expect(a.itens).toEqual([]);
    expect(a.avisos).toEqual([`${AVISOS.jaRetirada} (1): Eduardo C0010.`]);
  });
});

describe('correções da revisão da Tarefa 9', () => {
  /** A ida de um projeto mexido (o fixture não tem o caso), como VoltaQdpx. */
  const idaDe = async (p: Projeto) => VoltaQdpx.de(Buffer.from(await zipQdpx(montarQdpx(p.banco, lerMarca(p.banco)), new Date('2026-12-01T00:00:00Z'))));
  const adicionar = (p: Projeto, alvo: Alvo, codigo: string, citacao: string) =>
    aplicarLote(p.banco, { descricao: 'x', operacoes: [{ tipo: 'codigo.adicionar', alvo, codigo, citacao, fonte: 'especialista', camada: 'literal' }] }, contexto());

  describe('codificação da volta descartada antes do casamento nunca vira retirada (Opus I1)', () => {
    test('endPosition="24.0" (posição que não é inteiro): erro do item, e a codificação casada pelo GUID fica', async () => {
      const p = projeto();
      const v = await VoltaQdpx.de();
      v.atributo('PlainTextSelection', sel(L('C0001'), 0, 24), 'endPosition', '24.0');
      const a = await analisar(p, v);
      expect(a.itens).toEqual([]);
      expect(a.erros).toEqual([`Laje C0001: ${ERROS_QDPX.faixaInvalida}.`]);
    });

    test('endPosition="0" (seleção vazia): erro do item, e a codificação casada pelo GUID fica', async () => {
      const p = projeto();
      const v = await VoltaQdpx.de();
      v.atributo('PlainTextSelection', sel(L('C0001'), 0, 24), 'endPosition', '0');
      const a = await analisar(p, v);
      expect(a.itens).toEqual([]);
      expect(a.erros).toEqual([`Laje C0001: ${ERROS_QDPX.foraDoTexto}.`]);
    });

    test('o código SEG com um guid que não é GUID (o CodeRef não resolve): a codificação fica, e o documento não tem retirada', async () => {
      const p = projeto();
      const v = await VoltaQdpx.de();
      v.atributo('Code', G('codigo', 'SEG'), 'guid', 'nao-e-guid');
      const a = await analisar(p, v);
      expect(a.itens).toEqual([]);
      expect(a.avisos).toEqual([`${AVISOS_QDPX.codigoSemCodigo} (1): Laje C0026.`]);
      // um documento com uma codificação de código que não resolve e outra apagada: a retirada vem desmarcada, com o aviso
      const w = await VoltaQdpx.de();
      const l1 = aplicacao(p.banco, L('C0001'), 'ELOGIO-VIDEO');
      w.remover('Coding', cod(l1));
      w.dentro('TextSource', doc(L('C0001')), codificacaoXml(guidNovo(1), guidNovo(77)));
      const b = await analisar(p, w);
      expect(b.itens.map(resumo)).toEqual([[`aplicacao:${l1}:remover`, 'codigo.remover', 'muda', false]]);
      expect(b.avisos).toEqual([`${AVISOS_QDPX.codigoSemCodigo} (1): Laje C0001.`]);
    });

    test('documento com uma codificação num código-pai e outra apagada (Opus, re-check): a retirada vem desmarcada, com o aviso', async () => {
      const p = projeto();
      const v = await VoltaQdpx.de();
      const l1 = aplicacao(p.banco, L('C0001'), 'ELOGIO-VIDEO');
      v.remover('Coding', cod(l1));
      v.dentro('TextSource', doc(L('C0001')), codificacaoXml(guidNovo(1), G('codigo', 'super:Custo')));
      const a = await analisar(p, v);
      expect(a.itens.map(resumo)).toEqual([[`aplicacao:${l1}:remover`, 'codigo.remover', 'muda', false]]);
      expect(a.avisos).toEqual([`${AVISOS_QDPX.codificacaoEmPai} (1): Laje C0001.`]);
    });

    test('codificação com o GUID da ida passada para outro código e com posição inválida (Opus, re-check): a da ida fica; só o erro do item', async () => {
      const p = projeto();
      const v = await VoltaQdpx.de();
      const l1 = aplicacao(p.banco, L('C0001'), 'ELOGIO-VIDEO');
      v.trocar(new RegExp(`(<Coding guid="${cod(l1)}"[^>]*>\\n\\s*<CodeRef targetGUID=")${G('codigo', 'ELOGIO-VIDEO')}`), `$1${G('codigo', 'SEG')}`);
      v.atributo('PlainTextSelection', sel(L('C0001'), 0, 24), 'endPosition', 'x');
      const a = await analisar(p, v);
      expect(a.itens).toEqual([]);
      expect(a.erros).toEqual([`Laje C0001: ${ERROS_QDPX.faixaInvalida}.`]);
    });

    test('codificação de uma aplicação nossa passada para um código-pai: fica (pelo GUID), aviso, e o documento não tem retirada', async () => {
      const p = projeto();
      const v = await VoltaQdpx.de();
      const l1 = aplicacao(p.banco, L('C0001'), 'ELOGIO-VIDEO');
      v.trocar(new RegExp(`(<Coding guid="${cod(l1)}"[^>]*>\\n\\s*<CodeRef targetGUID=")${G('codigo', 'ELOGIO-VIDEO')}`), `$1${G('codigo', 'super:Avaliação')}`);
      const a = await analisar(p, v);
      expect(a.itens).toEqual([]);
      expect(a.avisos).toEqual([`${AVISOS_QDPX.codificacaoEmPai} (1): Laje C0001.`]);
    });
  });

  describe('a mesma citação em outro lugar do texto (Opus e Fable)', () => {
    test('DECRETO no primeiro "alvo" passado para o segundo: nem retirada nem acréscimo, aviso próprio', async () => {
      const p = projeto();
      adicionar(p, ALVO_ESTRANHO_1, 'DECRETO', 'alvo');
      const decreto = aplicacao(p.banco, ALVO_ESTRANHO_1, 'DECRETO');
      const v = await idaDe(p);
      v.remover('Coding', cod(decreto));
      const lf = paraLF(TEXTO_ESTRANHO_1).texto;
      const segundo = pontosAte(lf, lf.indexOf('alvo', lf.indexOf('alvo') + 1));
      v.dentro('TextSource', doc(ALVO_ESTRANHO_1), selecaoXml(guidNovo(1), segundo, segundo + 4, [{ guid: guidNovo(2), codigo: G('codigo', 'DECRETO') }]));
      const a = await analisar(p, v);
      expect(a.itens).toEqual([]);
      expect(a.avisos).toEqual([`${AVISOS_QDPX.mesmoTextoMovido} (1): Eduardo C0013.`]);
    });

    test.each([
      ['um espaço antes', -1, 0],
      ['um espaço depois', 0, 1],
    ])('DECRETO em "primeiro", redimensionado com %s e GUIDs novos (só espaço): nada muda, aviso; nunca a retirada sozinha (Fable)', async (_, antes, depois) => {
      const p = projeto();
      adicionar(p, ALVO_ESTRANHO_1, 'DECRETO', 'primeiro');
      const decreto = aplicacao(p.banco, ALVO_ESTRANHO_1, 'DECRETO');
      const lf = paraLF(TEXTO_ESTRANHO_1).texto;
      const ini = pontosAte(lf, lf.indexOf('primeiro'));
      const v = await idaDe(p);
      v.remover('PlainTextSelection', sel(ALVO_ESTRANHO_1, ini, ini + 8));
      v.dentro('TextSource', doc(ALVO_ESTRANHO_1), selecaoXml(guidNovo(1), ini + antes, ini + 8 + depois, [{ guid: guidNovo(2), codigo: G('codigo', 'DECRETO') }]));
      const a = await analisar(p, v);
      expect(a.itens).toEqual([]);
      expect(a.avisos).toEqual([`${AVISOS_QDPX.mesmoTextoMovido} (1): Eduardo C0013.`]);
      expect(ativa(p.banco, decreto)).toBe(true);
    });

    test('DECRETO em "primeiro" redimensionado para "primeiro alvo" com GUIDs novos: a retirada e o acréscimo, juntos', async () => {
      const p = projeto();
      adicionar(p, ALVO_ESTRANHO_1, 'DECRETO', 'primeiro');
      const lf = paraLF(TEXTO_ESTRANHO_1).texto;
      const ini = pontosAte(lf, lf.indexOf('primeiro'));
      const v = await idaDe(p);
      v.remover('PlainTextSelection', sel(ALVO_ESTRANHO_1, ini, ini + 8));
      v.dentro('TextSource', doc(ALVO_ESTRANHO_1), selecaoXml(guidNovo(1), ini, ini + 'primeiro alvo'.length, [{ guid: guidNovo(2), codigo: G('codigo', 'DECRETO') }]));
      const a = await analisar(p, v);
      expect(a.itens.map((i) => [i.tipo, i.codigo, i.marcado])).toEqual([['codigo.remover', 'DECRETO', true], ['codigo.adicionar', 'DECRETO', true]]);
      expect(a.itens[1]!.operacoes[0]).toMatchObject({ citacao: 'primeiro alvo' });
    });

    test('SEG em "e depois" de novo, numa ocorrência mais adiante (o código já está nesse texto): nada muda, aviso próprio', async () => {
      const p = projeto();
      adicionar(p, ALVO_ESTRANHO_1, 'SEG', 'e depois');
      const v = await idaDe(p);
      const lf = paraLF(TEXTO_ESTRANHO_1).texto;
      const ini = pontosAte(lf, lf.indexOf('e depois o quinto alvo'));
      v.dentro('TextSource', doc(ALVO_ESTRANHO_1), selecaoXml(guidNovo(1), ini, ini + 'e depois'.length, [{ guid: guidNovo(2), codigo: G('codigo', 'SEG') }]));
      const a = await analisar(p, v);
      expect(a.itens).toEqual([]);
      expect(a.avisos).toEqual([`${AVISOS_QDPX.jaNesseTexto} (1): Eduardo C0013.`]);
    });
  });

  test('amplificação da saída (Fable I2): 60.000 codificações novas no maior comentário → Recusa, sem montar os itens', async () => {
    const p = projeto();
    const l = p.banco.prepare("SELECT video, id, texto FROM comentario WHERE exclusao = '' ORDER BY length(texto) DESC LIMIT 1").get() as { video: 'L' | 'E'; id: string; texto: string };
    const lf = paraLF(l.texto).texto;
    const total = pontosAte(lf, lf.length);
    const v = await VoltaQdpx.de();
    const partes: string[] = [];
    let n = 0;
    let g = 10;
    fora: for (let ini = 0; ini < total; ini++)
      for (let fim = total; fim > ini; fim--) {
        partes.push(selecaoXml(guidNovo(g++), ini, fim, ['SEG', 'PRESO'].map((c) => ({ guid: guidNovo(g++), codigo: G('codigo', c) }))).join(''));
        n += 2;
        if (n >= 60_000) break fora;
      }
    v.dentro('TextSource', doc({ video: l.video, id: l.id }), [partes.join('')]);
    const t0 = Date.now();
    const dir = mkdtempSync(join(tmpdir(), 'sis-qdpx-analise-'));
    copiaInstantanea(p.banco, join(dir, 'copia.sqlite'));
    const r = await analisarQdpx({ bytes: await v.bytes(), nomeArquivo: 'v.qdpx', pastaProjeto: p.pasta, copiaViva: join(dir, 'copia.sqlite'), destinoBase: join(dir, 'base.sqlite') });
    expect(r).toEqual({ recusa: MENSAGENS_VOLTA.demais });
    expect(Date.now() - t0).toBeLessThan(60_000);
  }, 120_000);

  describe('nome que a próxima exportação recusaria (decisão do coordenador; Opus I3, Fable I3)', () => {
    test('código novo com o nome de uma supercategoria, de "Temas do vídeo (R17)" ou de "Novos do ATLAS.ti" (quando o arquivo cria códigos lá) → erro do item', async () => {
      const p = projeto();
      const v = await VoltaQdpx.de();
      v.naSecao('Codes', [
        `<Code guid="${guidNovo(1)}" name="custo" isCodable="true"/>`,
        `<Code guid="${guidNovo(2)}" name="Temas do Video (r17)" isCodable="true"/>`,
        `<Code guid="${guidNovo(3)}" name="Novos do ATLAS.ti" isCodable="true"/>`,
        `<Code guid="${guidNovo(4)}" name="Bom" isCodable="true"/>`,
      ]);
      const a = await analisar(p, v);
      expect(a.itens.map((i) => i.id)).toEqual(['codigo:ATLAS-4:criar']);
      expect(a.erros).toEqual([
        'código ATLAS-1: o nome é o de uma supercategoria ou de um código-pai no QDPX; a próxima exportação seria recusada.',
        'código ATLAS-2: o nome do código não pode terminar em " (R17)".',
        'código ATLAS-3: o nome é o de uma supercategoria ou de um código-pai no QDPX; a próxima exportação seria recusada.',
      ]);
    });

    test('renomear para o nome de uma supercategoria → erro do item; o inverso: um código já chamado "Novos do ATLAS.ti" e o primeiro código novo lá → erro', async () => {
      const p = projeto();
      aplicarLote(p.banco, { descricao: 'x', operacoes: [{ tipo: 'categoria.renomear', codigo: 'PRESO', nome: 'Novos do ATLAS.ti' }] }, contexto());
      const v = await idaDe(p);
      v.atributo('Code', G('codigo', 'SEG'), 'name', 'risco');
      v.naSecao('Codes', [`<Code guid="${guidNovo(1)}" name="Solto" isCodable="true"/>`]);
      const a = await analisar(p, v);
      expect(a.itens).toEqual([]);
      expect(a.erros).toEqual([
        'código ATLAS-1: a supercategoria "Novos do ATLAS.ti" tem o nome de um código; a próxima exportação seria recusada.',
        'código SEG: o nome é o de uma supercategoria ou de um código-pai no QDPX; a próxima exportação seria recusada.',
      ]);
    });
  });

  test('retiradas demais (Fable I6): acima de max(20, 10% das codificações exportadas nos documentos que conferem), todas vêm desmarcadas, com aviso', async () => {
    const p = projeto();
    const codings = (v: VoltaQdpx) => [...v.qde.matchAll(/<Coding guid="([0-9A-F-]+)"/g)];
    const v20 = await VoltaQdpx.de();
    for (const m of codings(v20).slice(0, 20)) v20.remover('Coding', m[1]!);
    const a20 = await analisar(p, v20);
    expect(a20.itens.filter((i) => i.tipo === 'codigo.remover').length).toBeGreaterThanOrEqual(20);
    expect(a20.itens.every((i) => i.marcado)).toBe(true);
    const v21 = await VoltaQdpx.de();
    for (const m of codings(v21).slice(0, 21)) v21.remover('Coding', m[1]!);
    const a21 = await analisar(p, v21);
    expect(a21.itens.length).toBeGreaterThan(20);
    expect(a21.itens.every((i) => i.tipo === 'codigo.remover' && i.situacao === 'muda' && !i.marcado)).toBe(true);
    expect(a21.avisos).toContainEqual(expect.stringMatching(new RegExp(`^${AVISOS_QDPX.retiradasDemais.replace(/[()]/g, '\\$&')} \\(1\\): 21 de \\d+ codificações\\.$`)));
  });

  test('a folga da posição (Opus M1, Fable M1): +0 com o texto igual; até +2 com a quebra final; além disso, erro do item', async () => {
    const p = projeto();
    const t = paraLF(texto(p.banco, L('C0001'))).texto;
    const total = pontosAte(t, t.length);
    const sel2 = (n: number, ini: number, fim: number) => selecaoXml(guidNovo(n), ini, fim, [{ guid: guidNovo(n + 1), codigo: G('codigo', 'SEG') }]);
    const igualTexto = await VoltaQdpx.de();
    igualTexto.dentro('TextSource', doc(L('C0001')), sel2(1, 3, total + 1));
    expect((await analisar(p, igualTexto)).erros).toEqual([`Laje C0001: ${ERROS_QDPX.foraDoTexto}.`]);
    const comQuebra = await VoltaQdpx.de();
    comQuebra.mudarTexto(doc(L('C0001')), `${t}\r\n`);
    comQuebra.dentro('TextSource', doc(L('C0001')), [...sel2(1, 3, total + 2), ...sel2(3, 5, total + 3)]);
    const a = await analisar(p, comQuebra);
    expect(a.itens.map((i) => (i.operacoes[0] as { citacao: string }).citacao)).toEqual([[...texto(p.banco, L('C0001'))].slice(3).join('')]);
    expect(a.erros).toEqual([`Laje C0001: ${ERROS_QDPX.foraDoTexto}.`]);
  });

  test('casamento pelo nome respeita o codificável (Opus M2): o código codificável "Custo" não toma o pai "Custo"', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    v.atributo('Code', G('codigo', 'super:Custo'), 'guid', guidNovo(1));
    v.trocar('    <Codes>\n', `    <Codes>\n      <Code guid="${guidNovo(2)}" name="Custo" isCodable="true"/>\n`);
    const a = await analisar(p, v);
    expect(a.avisos.filter((x) => x.startsWith(AVISOS_QDPX.paiApagado))).toEqual([]);
    expect(a.erros).toEqual(['código ATLAS-1: o nome é o de uma supercategoria ou de um código-pai no QDPX; a próxima exportação seria recusada.']);
  });

  test('renomear um código que hoje está desativado → erro do item (Fable M6)', async () => {
    const p = projeto();
    const pilha = new Pilha();
    const r = aplicarLote(p.banco, { descricao: 'x', operacoes: [{ tipo: 'codigo.criar', id: 'NOVO', nome: 'Código novo', supercategoria: 'Custo' }] }, contexto());
    pilha.registrar(r.lote, 'x', p.banco);
    const v = await idaDe(p);
    pilha.desfazer(p.banco, contexto()); // desativado depois da exportação
    v.atributo('Code', G('codigo', 'NOVO'), 'name', 'Outro nome');
    const a = await analisar(p, v);
    expect(a.itens).toEqual([]);
    expect(a.erros).toEqual(['código NOVO: o código NOVO está desativado.']);
  });

  test('texto diferente: os números dizem por quê (quebras, NFC ou outro), só contagens (Opus M6, Fable M2)', async () => {
    const p = projeto();
    const v = await VoltaQdpx.de();
    v.mudarTexto(doc(ALVO_ESTRANHO_1), paraLF(TEXTO_ESTRANHO_1).texto.normalize('NFC'));
    v.mudarTexto(doc(ALVO_DIFICIL), paraLF(TEXTO_DIFICIL_QDPX).texto.replace(/\n/g, '\r\n'));
    v.mudarTexto(doc(L('C0001')), 'outro texto');
    const dir = mkdtempSync(join(tmpdir(), 'sis-qdpx-analise-'));
    copiaInstantanea(p.banco, join(dir, 'copia.sqlite'));
    const lido = await lerQdpx(await v.bytes());
    if ('recusa' in lido) throw new Error(lido.recusa);
    let casamentos: CasamentosQdpx | null = null;
    const a = analisarQdpxLido(lido, '0'.repeat(64), { nomeArquivo: 'v.qdpx', pastaProjeto: p.pasta, copiaViva: join(dir, 'copia.sqlite'), destinoBase: join(dir, 'base.sqlite') }, { aoCasar: (c) => (casamentos = c) });
    expect(a).toMatchObject({ itens: [] });
    expect(casamentos).toMatchObject({
      documentos: { porGuid: 48, porRotulo: 0, desconhecidos: 0, faltam: 0 },
      textoDiferente: { quebras: 1, nfc: 1, outro: 1 },
      codificacoes: { porGuid: expect.any(Number), porTrecho: 0 },
    });
  });
});
