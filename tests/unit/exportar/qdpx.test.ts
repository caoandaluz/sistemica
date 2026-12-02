// QDPX da ida (contrato 2.10, v1.9; C2, I13, D1): o `project.qde` relido com o `saxes`, sem datas (duas exportações do
// mesmo estado dão o mesmo arquivo), sem texto de comentário nem citação e com os nomes escapados; um documento por
// comentário elegível, com o texto só no `.txt` (UTF-8 sem BOM, só LF); uma `PlainTextSelection` por (documento,
// trecho) e uma `Coding` por código, com o GUID da aplicação de menor id; posições em pontos de código, `fim` exclusivo,
// no texto com LF; citação vazia ou ausente → documento inteiro; supercategorias como pais não codificáveis; a camada
// R17 como códigos `<nome> (R17)` sob "Temas do vídeo (R17)" e num conjunto com esse nome; `SEM` fora; conjuntos de
// documentos por vídeo, posição e estado; a marca na nota "Sistemica" e na descrição do conjunto de códigos
// "Sistemica"; todo GUID pela tabela de identidades, com o de `qdpx_guid` vencendo. E o trabalho `exportar-qdpx` (o zip).
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import zlib from 'node:zlib';
import { join } from 'node:path';
import { afterAll, describe, expect, test, vi } from 'vitest';
import yazl from 'yazl';
import type { Operacao } from '../../../src/compartilhado/operacoes';
import type { Alvo } from '../../../src/compartilhado/tipos';
import { ErroQdpx, guidCalculado, uuidV5, NAMESPACE_SISTEMICA } from '../../../src/exportar/guid';
import { lerMarca, type Marca } from '../../../src/exportar/modelo';
import {
  exportarQdpxDoBanco, indiceDosPontos, montarQdpx, paraLF, pontosAte, trechoDaCitacao, zipQdpx, type ResultadoQdpx,
} from '../../../src/exportar/qdpx';
import { EntradaQdpxZ, nomeSugeridoQdpx } from '../../../src/exportar/qdpx-entrada';
import type { Banco } from '../../../src/main/db/abrir';
import { aplicarLote } from '../../../src/main/db/motor';
import { Pilha } from '../../../src/main/db/pilha';
import { ErroCancelado } from '../../../src/main/trabalho/erros';
import { lerZip } from '../../apoio/ler-zip';
import { limparTemporarias, temporaria } from '../../temporarias';
import { contexto, GUID_A, GUID_B, gravarGuid, limparProjetos, novoProjeto } from '../main/projeto-teste';
import { filho, filhos, lerQde, todos, valores, type No } from './ler-qde';

afterAll(() => {
  limparProjetos();
  limparTemporarias();
});

/** Relê os bytes de um zip (gravados numa pasta temporária). */
async function lerZipDeBytes(bytes: Uint8Array) {
  const arquivo = join(temporaria(join(tmpdir(), 'sis-qdpx-zip-')), 'x.qdpx');
  writeFileSync(arquivo, bytes);
  return lerZip(arquivo);
}

const NS = 'urn:QDA-XML:project:1.0';
const L1: Alvo = { video: 'L', id: 'C0001' };
const E10: Alvo = { video: 'E', id: 'C0010' };

/** Texto fictício difícil: emoji, ZWJ, bandeira, CRLF, CR sozinho e LF; a citação de teste vem depois de tudo. */
const TEXTO_DIFICIL = 'Primeira 😀 linha da família 👨‍👩‍👧 (ZWJ).\r\nSegunda com bandeira 🇧🇷 depois do CRLF.\rTerceira depois do CR: o preço do ônibus subiu.\nQuarta com LF.';
const CITACAO_DEPOIS = 'o preço do ônibus subiu';

const lote = (b: Banco, operacoes: unknown[]) => aplicarLote(b, { descricao: 'teste do QDPX', operacoes: operacoes as Operacao[] }, contexto());
const adicionar = (alvo: Alvo, codigo: string, citacao: string) => ({ tipo: 'codigo.adicionar', alvo, codigo, citacao, fonte: 'especialista', camada: 'literal' });
const mudarTexto = (b: Banco, a: Alvo, texto: string) => b.prepare('UPDATE comentario SET texto = ? WHERE video = ? AND id = ?').run(texto, a.video, a.id);
const idsDe = (b: Banco, a: Alvo, codigo: string): number[] =>
  (b.prepare('SELECT id FROM aplicacao WHERE video = ? AND comentario = ? AND codigo = ? AND ativa = 1 ORDER BY id').all(a.video, a.id, codigo) as { id: number }[]).map((r) =>
    Number(r.id),
  );

type Lido = { r: ResultadoQdpx; raiz: No; marca: Marca };
function exportar(b: Banco): Lido {
  const marca = lerMarca(b);
  const r = montarQdpx(b, marca);
  return { r, raiz: lerQde(r.qde), marca };
}

const g = (marca: Marca, tipo: Parameters<typeof guidCalculado>[1], chave: string) => guidCalculado(marca.idProjeto, tipo, chave).toUpperCase();
const documentos = (raiz: No) => todos(raiz, 'TextSource');
const documento = (raiz: No, rotulo: string) => {
  const d = documentos(raiz).find((t) => t.atributos.name === rotulo);
  if (!d) throw new Error(`sem documento ${rotulo}`);
  return d;
};
const selecoes = (d: No) => filhos(d, 'PlainTextSelection');
const codigos = (raiz: No) => todos(filho(filho(raiz, 'CodeBook'), 'Codes'), 'Code');
const codigoPorNome = (raiz: No, nome: string) => {
  const c = codigos(raiz).find((x) => x.atributos.name === nome);
  if (!c) throw new Error(`sem código ${nome}`);
  return c;
};
const conjuntos = (raiz: No) => filhos(filho(raiz, 'Sets'), 'Set');
const conjunto = (raiz: No, nome: string) => {
  const s = conjuntos(raiz).find((x) => x.atributos.name === nome);
  if (!s) throw new Error(`sem conjunto ${nome}`);
  return s;
};
const alvosDe = (s: No, membro: string) => filhos(s, membro).map((m) => m.atributos.targetGUID);
/** As codificações de uma seleção como (GUID do código, GUID da codificação). */
const codificacoes = (s: No) => filhos(s, 'Coding').map((c) => ({ codigo: filho(c, 'CodeRef').atributos.targetGUID, guid: c.atributos.guid }));
const posicoes = (s: No) => [Number(s.atributos.startPosition), Number(s.atributos.endPosition)];

describe('paraLF, pontosAte, indiceDosPontos e trechoDaCitacao', () => {
  test('paraLF: CRLF e CR sozinho viram LF; o mapa leva a posição no texto com LF de volta ao original', () => {
    const original = 'a\r\nb\rc\nd';
    const { texto, mapa } = paraLF(original);
    expect(texto).toBe('a\nb\nc\nd');
    // cada posição (unidades UTF-16) do texto com LF, de 0 ao fim, no original
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(mapa)).toEqual([0, 1, 3, 4, 5, 6, 7, 8]);
    expect(original.slice(mapa(2), mapa(5))).toBe('b\rc');
    expect(() => mapa(8)).toThrow(RangeError);
    expect(() => mapa(-1)).toThrow(RangeError);
    expect(paraLF('sem quebra').texto).toBe('sem quebra');
  });

  test('pontosAte conta pontos de código (par substituto = um); indiceDosPontos é o inverso', () => {
    const t = 'a😀b👨‍👩‍👧c🇧🇷d';
    expect(pontosAte(t, 0)).toBe(0);
    expect(pontosAte(t, 1)).toBe(1);
    expect(pontosAte(t, 3)).toBe(2); // depois do 😀 (2 unidades)
    expect(pontosAte(t, t.length)).toBe([...t].length);
    for (let p = 0; p <= [...t].length; p++) expect(pontosAte(t, indiceDosPontos(t, p))).toBe(p);
    expect(indiceDosPontos(t, 2)).toBe(3);
    expect(() => indiceDosPontos(t, [...t].length + 1)).toThrow(RangeError);
  });

  test('trechoDaCitacao: primeira ocorrência exata em pontos (fim exclusivo); vazia ou ausente → documento inteiro', () => {
    const lf = paraLF(TEXTO_DIFICIL).texto;
    const total = [...lf].length;
    const t = trechoDaCitacao(lf, CITACAO_DEPOIS);
    const inicioUtf16 = lf.indexOf(CITACAO_DEPOIS);
    expect(t).toEqual({ ini: [...lf.slice(0, inicioUtf16)].length, fim: [...lf.slice(0, inicioUtf16)].length + [...CITACAO_DEPOIS].length, inteiro: false, como: 'exata' });
    // em pontos, não em unidades UTF-16: o emoji, a família com ZWJ e a bandeira vêm antes
    expect(t.ini).toBeLessThan(inicioUtf16);
    expect([...lf].slice(t.ini, t.fim).join('')).toBe(CITACAO_DEPOIS);
    expect(trechoDaCitacao(lf, '')).toEqual({ ini: 0, fim: total, inteiro: true, como: 'vazia' });
    expect(trechoDaCitacao(lf, 'não está no texto')).toEqual({ ini: 0, fim: total, inteiro: true, como: 'ausente' });
    // a citação também vira LF antes da busca: com CRLF, ela casa com o trecho que atravessa a quebra
    const atravessa = trechoDaCitacao(lf, '(ZWJ).\r\nSegunda');
    expect(atravessa.inteiro).toBe(false);
    expect([...lf].slice(atravessa.ini, atravessa.fim).join('')).toBe('(ZWJ).\nSegunda');
    // a primeira ocorrência
    expect(trechoDaCitacao('xx ab ab', 'ab')).toEqual({ ini: 3, fim: 5, inteiro: false, como: 'exata' });
  });

  test('paraLF tira um U+FEFF do começo (um leitor o tomaria por BOM): o texto do documento é sem ele, e o mapa soma 1', () => {
    const bom = String.fromCharCode(0xfeff);
    const original = `${bom}ab\r\nc`;
    const { texto, mapa } = paraLF(original);
    expect(texto).toBe('ab\nc');
    expect([0, 1, 2, 3, 4].map(mapa)).toEqual([1, 2, 3, 5, 6]);
    expect(original.slice(mapa(0), mapa(2))).toBe('ab');
    // só o do começo: um U+FEFF no meio fica
    expect(paraLF(`a${bom}b`).texto).toBe(`a${bom}b`);
    expect(paraLF(bom).texto).toBe('');
  });

  test('citação com metade de surrogate sem par: ausente (nunca uma posição no meio de um par)', () => {
    const t = 'a😀b';
    const total = [...t].length;
    expect(trechoDaCitacao(t, `${String.fromCharCode(0xde00)}b`)).toEqual({ ini: 0, fim: total, inteiro: true, como: 'ausente' });
    expect(trechoDaCitacao(t, `a${String.fromCharCode(0xd83d)}`)).toEqual({ ini: 0, fim: total, inteiro: true, como: 'ausente' });
    expect(trechoDaCitacao(t, '😀b')).toEqual({ ini: 1, fim: 3, inteiro: false, como: 'exata' });
  });

  test('o fim nunca passa do total de pontos do documento', () => {
    const r = trechoDaCitacao('abcdef', 'cdef', 3);
    expect(r.fim).toBe(3);
    expect(r.ini).toBeLessThanOrEqual(r.fim);
  });
});

describe('trechoDaCitacao: citação com reticências (por partes)', () => {
  const TEXTO = 'Um começo longo, depois um meio qualquer e enfim o final da frase.';
  const pts = (s: string) => [...s].length;
  const fimDe = (sub: string) => pts(TEXTO.slice(0, TEXTO.indexOf(sub) + sub.length));
  const iniDe = (sub: string) => pts(TEXTO.slice(0, TEXTO.indexOf(sub)));

  test('a exata vem primeiro; sem ela, as partes em volta das reticências, da primeira à última', () => {
    for (const c of [
      'Um começo longo ... o final da frase',
      'Um começo longo … o final da frase',
      'Um começo longo [...] o final da frase',
      'Um começo longo (…) o final da frase',
      'Um começo longo....o final da frase',
      'Um começo longo ... um meio qualquer ... o final da frase',
    ]) {
      expect(trechoDaCitacao(TEXTO, c), c).toEqual({ ini: 0, fim: fimDe('o final da frase'), inteiro: false, como: 'partes' });
    }
    // uma parte só: o trecho é ela
    expect(trechoDaCitacao(TEXTO, '... um meio qualquer ...')).toEqual({ ini: iniDe('um meio qualquer'), fim: fimDe('um meio qualquer'), inteiro: false, como: 'partes' });
    // o próprio texto tem reticências: a exata vale
    const comPontos = 'Ele disse... e saiu da sala.';
    expect(trechoDaCitacao(comPontos, 'disse... e saiu')).toEqual({ ini: 4, fim: 19, inteiro: false, como: 'exata' });
  });

  test('cada parte seguinte depois do fim da anterior; empate entre janelas: a mais à esquerda', () => {
    const t = 'aaa X bbb aaa Y bbb';
    expect(trechoDaCitacao(t, 'aaa ... bbb')).toEqual({ ini: 0, fim: 9, inteiro: false, como: 'partes' });
    expect(trechoDaCitacao(t, 'aaa Y ... bbb')).toEqual({ ini: 10, fim: 19, inteiro: false, como: 'partes' });
  });

  test('a janela mais curta: cada ocorrência da primeira parte é um começo, e fica a janela completa mais curta', () => {
    // da primeira ocorrência de "aaa" até "bbb" são 21 pontos; da segunda, 9
    const t = 'aaa x x x x aaa y bbb';
    expect(trechoDaCitacao(t, 'aaa ... bbb')).toEqual({ ini: 12, fim: 21, inteiro: false, como: 'partes' });
    // com três partes: a do meio também é procurada a partir de cada começo
    const t3 = 'abc 1 abc 2 def 3 ghi';
    expect(trechoDaCitacao(t3, 'abc ... def ... ghi')).toEqual({ ini: 6, fim: 21, inteiro: false, como: 'partes' });
    // um começo depois do qual uma parte falta não conta; a janela é a do começo que fecha
    const t4 = 'abc fim abc meio';
    expect(trechoDaCitacao(t4, 'abc ... fim')).toEqual({ ini: 0, fim: 7, inteiro: false, como: 'partes' });
  });

  test('as partes são aparadas antes da busca: espaços nas pontas da citação não impedem achar as partes', () => {
    expect(trechoDaCitacao(TEXTO, '  Um começo longo ... o final da frase  ')).toEqual({ ini: 0, fim: fimDe('o final da frase'), inteiro: false, como: 'partes' });
    expect(trechoDaCitacao(TEXTO, ' um meio qualquer ...')).toEqual({ ini: iniDe('um meio qualquer'), fim: fimDe('um meio qualquer'), inteiro: false, como: 'partes' });
  });

  test('parte fora de ordem, parte que falta ou só reticências: documento inteiro', () => {
    const total = pts(TEXTO);
    expect(trechoDaCitacao(TEXTO, 'o final da frase ... Um começo longo')).toEqual({ ini: 0, fim: total, inteiro: true, como: 'ausente' });
    expect(trechoDaCitacao(TEXTO, 'Um começo longo ... não está aqui')).toEqual({ ini: 0, fim: total, inteiro: true, como: 'ausente' });
    expect(trechoDaCitacao(TEXTO, '...')).toEqual({ ini: 0, fim: total, inteiro: true, como: 'ausente' });
    expect(trechoDaCitacao(TEXTO, ' [ … ] ')).toEqual({ ini: 0, fim: total, inteiro: true, como: 'ausente' });
  });

  test('parte com menos de 3 pontos de código: documento inteiro (o trecho pareceria preciso e estaria errado)', () => {
    const total = pts(TEXTO);
    expect(trechoDaCitacao(TEXTO, 'Um começo longo ... da')).toEqual({ ini: 0, fim: total, inteiro: true, como: 'curta' });
    expect(trechoDaCitacao(TEXTO, 'Um ... o final da frase')).toEqual({ ini: 0, fim: total, inteiro: true, como: 'curta' });
    // 3 pontos já valem
    expect(trechoDaCitacao(TEXTO, 'Um começo ... da frase').como).toBe('partes');
  });

  test('as partes também viram LF, e as posições são em pontos de código', () => {
    const t = 'x 😀 primeira linha\nsegunda 🇧🇷 linha';
    const r = trechoDaCitacao(t, 'primeira linha\r\n... linha');
    expect(r.como).toBe('partes');
    expect([...t].slice(r.ini, r.fim).join('')).toBe('primeira linha\nsegunda 🇧🇷 linha');
  });
});

describe('montarQdpx: o project.qde', () => {
  test('relido com o saxes: Project no espaço do QDA-XML, com Users, CodeBook, Sources, Notes, Sets e Description nessa ordem', () => {
    const { banco } = novoProjeto();
    const { r, raiz, marca } = exportar(banco);
    expect(r.qde.startsWith('<?xml version="1.0" encoding="utf-8"?>\n')).toBe(true);
    expect(raiz.nome).toBe('Project');
    expect(raiz.uri).toBe(NS);
    expect(raiz.filhos.map((f) => f.nome)).toEqual(['Users', 'CodeBook', 'Sources', 'Notes', 'Sets', 'Description']);
    const todosNos: No[] = [];
    const visitar = (n: No) => (todosNos.push(n), n.filhos.forEach(visitar));
    visitar(raiz);
    expect(todosNos.every((n) => n.uri === NS)).toBe(true);
    expect(raiz.atributos.name).toBe(`Sistemica - e${marca.ultimoEvento}`);
    expect(raiz.atributos.origin).toBe('Sistemica');
    // usuário "Sistemica", criador do projeto e de tudo o que leva criador
    const usuarios = filhos(filho(raiz, 'Users'), 'User');
    expect(usuarios.map((u) => u.atributos)).toEqual([{ guid: g(marca, 'usuario', 'Sistemica'), name: 'Sistemica' }]);
    expect(raiz.atributos.creatingUserGUID).toBe(g(marca, 'usuario', 'Sistemica'));
    for (const nome of ['TextSource', 'PlainTextSelection', 'Coding', 'Note']) {
      expect(todos(raiz, nome).every((n) => n.atributos.creatingUser === g(marca, 'usuario', 'Sistemica'))).toBe(true);
    }
    // só LF, sem BOM
    expect(r.qde.includes('\r')).toBe(false);
    expect(r.qde.charCodeAt(0)).not.toBe(0xfeff);
  });

  test('duas exportações do mesmo estado dão o mesmo project.qde, sem nenhuma data', () => {
    const { banco } = novoProjeto();
    const a = montarQdpx(banco, lerMarca(banco));
    const b = montarQdpx(banco, lerMarca(banco));
    expect(b.qde).toBe(a.qde);
    expect(b.fontes).toEqual(a.fontes);
    expect(a.qde).not.toMatch(/DateTime=/);
    expect(a.qde).not.toMatch(/\d{4}-\d\d-\d\dT\d\d:\d\d/);
    // e o estado novo dá outro (a marca mudou)
    lote(banco, [{ tipo: 'posicao.mudar', alvo: L1, valor: 'C' }]);
    expect(montarQdpx(banco, lerMarca(banco)).qde).not.toBe(a.qde);
  });

  test('sem texto de comentário nem citação: nenhum valor de atributo ou texto do XML contém um deles', () => {
    const { banco } = novoProjeto();
    mudarTexto(banco, E10, TEXTO_DIFICIL);
    lote(banco, [adicionar(E10, 'DECRETO', CITACAO_DEPOIS)]);
    const { raiz, r } = exportar(banco);
    const textos = (banco.prepare('SELECT texto FROM comentario').all() as { texto: string }[]).map((x) => x.texto);
    const citacoes = (banco.prepare("SELECT citacao FROM aplicacao WHERE citacao <> ''").all() as { citacao: string }[]).map((x) => x.citacao);
    const proibidos = [...textos, ...citacoes, ...textos.map((t) => paraLF(t).texto)].filter((t) => t.length >= 8);
    expect(proibidos.length).toBeGreaterThan(50);
    const vs = valores(raiz);
    for (const t of proibidos) {
      expect(vs.some((v) => v.includes(t))).toBe(false);
      expect(r.qde.includes(t)).toBe(false);
    }
    // nenhuma seleção leva `name` (o ATLAS.ti põe ali o trecho)
    expect(todos(raiz, 'PlainTextSelection').every((s) => !('name' in s.atributos))).toBe(true);
  });

  test('nomes com & < > " \' saem escapados e voltam iguais', () => {
    const { banco } = novoProjeto();
    const nome = `Código & <teste> "aspas" 'apóstrofo'`;
    const sup = `Super & "<x>"`;
    lote(banco, [{ tipo: 'codigo.criar', id: 'TESTE-ESCAPE', nome, supercategoria: sup }, adicionar(L1, 'TESTE-ESCAPE', '')]);
    const { r, raiz, marca } = exportar(banco);
    const c = codigoPorNome(raiz, nome);
    expect(c.atributos.guid).toBe(g(marca, 'codigo', 'TESTE-ESCAPE'));
    const pai = codigoPorNome(raiz, sup);
    expect(pai.atributos).toMatchObject({ guid: g(marca, 'codigo', `super:${sup}`), isCodable: 'false' });
    expect(filhos(pai, 'Code').map((x) => x.atributos.name)).toEqual([nome]);
    expect(r.qde).toContain('name="Código &amp; &lt;teste&gt; &quot;aspas&quot; &apos;apóstrofo&apos;"');
    expect(r.qde).toContain('name="Super &amp; &quot;&lt;x&gt;&quot;"');
  });

  test('nome com tabulação, quebra e caractere de controle: a quebra volta igual, o controle sai', () => {
    const { banco } = novoProjeto();
    banco.prepare("UPDATE codigo SET nome = ? WHERE id = 'DECRETO'").run('Decreto\tcom\ttab\r\ne quebra\u0001!');
    const { raiz } = exportar(banco);
    expect(codigos(raiz).some((c) => c.atributos.name === 'Decreto\tcom\ttab\r\ne quebra!')).toBe(true);
  });

  test('documentos = os comentários elegíveis, com o rótulo, na ordem (Laje, depois Eduardo, por id); o texto só no .txt, com LF', () => {
    const { banco } = novoProjeto();
    mudarTexto(banco, E10, TEXTO_DIFICIL);
    const { r, raiz, marca } = exportar(banco);
    const elegiveis = banco.prepare("SELECT video, id, texto FROM comentario WHERE exclusao = '' ORDER BY (video <> 'L'), id").all() as { video: 'L' | 'E'; id: string; texto: string }[];
    expect(elegiveis.length).toBe(48);
    const docs = documentos(raiz);
    expect(docs.map((d) => d.atributos.name)).toEqual(elegiveis.map((c) => `${c.video === 'L' ? 'Laje' : 'Eduardo'} ${c.id}`));
    expect(docs.some((d) => d.atributos.name === 'Laje C0019' || d.atributos.name === 'Eduardo C0019')).toBe(false); // os excluídos
    expect(r.fontes).toHaveLength(48);
    elegiveis.forEach((c, i) => {
      const guid = g(marca, 'documento', `${c.video}:${c.id}`);
      expect(docs[i]!.atributos.guid).toBe(guid);
      expect(docs[i]!.atributos.plainTextPath).toBe(`internal://${guid}.txt`);
      expect(r.fontes[i]).toEqual({ nome: `${guid}.txt`, texto: c.texto.replace(/\r\n?/g, '\n') });
      expect(r.fontes[i]!.texto.includes('\r')).toBe(false);
    });
    const dificil = r.fontes.find((f) => f.nome === `${g(marca, 'documento', 'E:C0010')}.txt`)!;
    expect(dificil.texto).toBe(paraLF(TEXTO_DIFICIL).texto);
    expect(r.contagens.documentos).toBe(48);
  });

  test('duas aplicações de códigos diferentes com a mesma citação: uma PlainTextSelection com duas Coding [C2]', () => {
    const { banco } = novoProjeto();
    mudarTexto(banco, E10, TEXTO_DIFICIL);
    lote(banco, [adicionar(E10, 'DECRETO', CITACAO_DEPOIS), adicionar(E10, 'ACOMPANHAR', CITACAO_DEPOIS)]);
    const [decreto] = idsDe(banco, E10, 'DECRETO');
    const [acompanhar] = idsDe(banco, E10, 'ACOMPANHAR');
    const { raiz, marca } = exportar(banco);
    const lf = paraLF(TEXTO_DIFICIL).texto;
    const { ini, fim } = trechoDaCitacao(lf, CITACAO_DEPOIS);
    const daCitacao = selecoes(documento(raiz, 'Eduardo C0010')).filter((s) => posicoes(s).join() === `${ini},${fim}`);
    expect(daCitacao).toHaveLength(1);
    expect(daCitacao[0]!.atributos.guid).toBe(g(marca, 'selecao', `trecho:E:C0010:${ini}-${fim}`));
    expect(codificacoes(daCitacao[0]!)).toEqual([
      { codigo: g(marca, 'codigo', 'DECRETO'), guid: g(marca, 'selecao', `codificacao:${decreto}`) },
      { codigo: g(marca, 'codigo', 'ACOMPANHAR'), guid: g(marca, 'selecao', `codificacao:${acompanhar}`) },
    ]);
  });

  test('duas aplicações do mesmo código no mesmo trecho: uma Coding, com o GUID da de menor aplicacaoId', () => {
    const { banco } = novoProjeto();
    mudarTexto(banco, E10, TEXTO_DIFICIL);
    // citação vazia e citação ausente caem as duas no documento inteiro; CRLF e LF na citação dão o mesmo trecho
    lote(banco, [
      adicionar(E10, 'DECRETO', 'não está no texto'),
      adicionar(E10, 'DECRETO', ''),
      adicionar(E10, 'ACOMPANHAR', '(ZWJ).\nSegunda'),
      adicionar(E10, 'ACOMPANHAR', '(ZWJ).\r\nSegunda'),
    ]);
    const decreto = idsDe(banco, E10, 'DECRETO');
    const acompanhar = idsDe(banco, E10, 'ACOMPANHAR');
    expect(decreto).toHaveLength(2);
    expect(acompanhar).toHaveLength(2);
    const { raiz, marca } = exportar(banco);
    const lf = paraLF(TEXTO_DIFICIL).texto;
    const ss = selecoes(documento(raiz, 'Eduardo C0010'));
    const inteiro = ss.find((s) => posicoes(s).join() === `0,${[...lf].length}`)!;
    const doDecreto = codificacoes(inteiro).filter((c) => c.codigo === g(marca, 'codigo', 'DECRETO'));
    expect(doDecreto).toEqual([{ codigo: g(marca, 'codigo', 'DECRETO'), guid: g(marca, 'selecao', `codificacao:${Math.min(...decreto)}`) }]);
    const t = trechoDaCitacao(lf, '(ZWJ).\nSegunda');
    const quebra = ss.find((s) => posicoes(s).join() === `${t.ini},${t.fim}`)!;
    expect(codificacoes(quebra)).toEqual([{ codigo: g(marca, 'codigo', 'ACOMPANHAR'), guid: g(marca, 'selecao', `codificacao:${Math.min(...acompanhar)}`) }]);
  });

  test('citação depois de emoji, bandeira e ZWJ: posições em pontos de código, fim exclusivo, no texto com LF', () => {
    const { banco } = novoProjeto();
    mudarTexto(banco, E10, TEXTO_DIFICIL);
    lote(banco, [adicionar(E10, 'DECRETO', CITACAO_DEPOIS)]);
    const { raiz, r, marca } = exportar(banco);
    const lf = r.fontes.find((f) => f.nome === `${g(marca, 'documento', 'E:C0010')}.txt`)!.texto;
    const s = selecoes(documento(raiz, 'Eduardo C0010')).find((x) => codificacoes(x).some((c) => c.codigo === g(marca, 'codigo', 'DECRETO')))!;
    const [ini, fim] = posicoes(s);
    expect([...lf].slice(ini, fim).join('')).toBe(CITACAO_DEPOIS);
    // em unidades UTF-16 a posição seria outra (o emoji, o ZWJ e a bandeira têm pares substitutos)
    expect(lf.slice(ini!, fim!)).not.toBe(CITACAO_DEPOIS);
  });

  test('citação vazia ou ausente: o documento inteiro (0 até o número de pontos do texto com LF)', () => {
    const { banco } = novoProjeto();
    mudarTexto(banco, E10, TEXTO_DIFICIL);
    lote(banco, [adicionar(E10, 'DECRETO', 'esta citação não está no texto')]);
    lote(banco, [adicionar(L1, 'DECRETO', '')]);
    const { raiz, marca, r } = exportar(banco);
    const total = [...paraLF(TEXTO_DIFICIL).texto].length;
    const ausente = selecoes(documento(raiz, 'Eduardo C0010')).filter((s) => codificacoes(s).some((c) => c.codigo === g(marca, 'codigo', 'DECRETO')));
    expect(ausente.map(posicoes)).toEqual([[0, total]]);
    expect(ausente[0]!.atributos.guid).toBe(g(marca, 'selecao', `trecho:E:C0010:0-${total}`));
    const textoL1 = (banco.prepare("SELECT texto FROM comentario WHERE video = 'L' AND id = 'C0001'").get() as { texto: string }).texto;
    const vazia = selecoes(documento(raiz, 'Laje C0001')).filter((s) => codificacoes(s).some((c) => c.codigo === g(marca, 'codigo', 'DECRETO')));
    expect(vazia.map(posicoes)).toEqual([[0, [...paraLF(textoL1).texto].length]]);
    expect(r.contagens.citacoesAusentes).toBeGreaterThanOrEqual(1);
    expect(r.contagens.citacoesVazias).toBeGreaterThanOrEqual(1);
  });

  test('códigos: supercategorias como pais não codificáveis, cada código ativo como filho, na ordem do livro; SEM fora', () => {
    const { banco } = novoProjeto();
    const { raiz, marca } = exportar(banco);
    const livro = banco.prepare("SELECT id, nome, supercategoria FROM codigo WHERE ativo = 1 AND id <> 'SEM' ORDER BY ordem, id").all() as { id: string; nome: string; supercategoria: string }[];
    const supers = [...new Set(livro.map((c) => c.supercategoria))];
    const raizes = filhos(filho(filho(raiz, 'CodeBook'), 'Codes'), 'Code');
    expect(raizes.slice(0, supers.length).map((c) => c.atributos)).toEqual(supers.map((s) => ({ guid: g(marca, 'codigo', `super:${s}`), name: s, isCodable: 'false' })));
    supers.forEach((s, i) => {
      expect(filhos(raizes[i]!, 'Code').map((c) => c.atributos)).toEqual(
        livro.filter((c) => c.supercategoria === s).map((c) => ({ guid: g(marca, 'codigo', c.id), name: c.nome, isCodable: 'true' })),
      );
    });
    // SEM não vai, nem as aplicações dele (L C0016 só tem SEM: documento sem seleção)
    const sem = banco.prepare("SELECT nome FROM codigo WHERE id = 'SEM'").get() as { nome: string };
    expect(codigos(raiz).some((c) => c.atributos.name === sem.nome || c.atributos.guid === g(marca, 'codigo', 'SEM'))).toBe(false);
    expect(selecoes(documento(raiz, 'Laje C0016'))).toEqual([]);
    expect(todos(raiz, 'CodeRef').some((c) => c.atributos.targetGUID === g(marca, 'codigo', 'SEM'))).toBe(false);
  });

  test('código inativo (codigo.criar desfeito) não sai, nem as aplicações dele', () => {
    const { banco } = novoProjeto();
    const pilha = new Pilha();
    const r1 = lote(banco, [{ tipo: 'codigo.criar', id: 'NOVO-X', nome: 'Novo X', supercategoria: 'Supercategoria Nova' }]);
    pilha.registrar((r1 as { lote: number }).lote, 'criar');
    expect(pilha.desfazer(banco, contexto())).toMatchObject({ lote: expect.any(Number) });
    expect(banco.prepare("SELECT ativo FROM codigo WHERE id = 'NOVO-X'").get()).toEqual({ ativo: 0 });
    // uma aplicação ativa de um código inativo (por fora) também não sai
    banco.prepare("INSERT INTO aplicacao (id, video, comentario, codigo, citacao, fonte, camada, proveniencia) VALUES (2000000, 'L', 'C0001', 'NOVO-X', '', 'especialista', 'literal', 'evento:1')").run();
    const { raiz, marca } = exportar(banco);
    expect(codigos(raiz).some((c) => c.atributos.name === 'Novo X' || c.atributos.name === 'Supercategoria Nova')).toBe(false);
    expect(todos(raiz, 'CodeRef').some((c) => c.atributos.targetGUID === g(marca, 'codigo', 'NOVO-X'))).toBe(false);
  });

  test('R17: código "<nome> (R17)" filho de "Temas do vídeo (R17)", num conjunto de códigos com esse nome; literal e R17 são codificações diferentes', () => {
    const { banco } = novoProjeto();
    const { raiz, marca } = exportar(banco);
    const r17 = banco.prepare("SELECT DISTINCT a.codigo, c.nome, c.ordem FROM aplicacao a JOIN codigo c ON c.id = a.codigo WHERE a.ativa = 1 AND a.camada = 'r17' ORDER BY c.ordem, c.id").all() as { codigo: string; nome: string }[];
    expect(r17.length).toBeGreaterThan(0);
    const pai = codigoPorNome(raiz, 'Temas do vídeo (R17)');
    expect(pai.atributos).toEqual({ guid: g(marca, 'codigo', 'pai-r17'), name: 'Temas do vídeo (R17)', isCodable: 'false' });
    expect(filhos(pai, 'Code').map((c) => c.atributos)).toEqual(r17.map((c) => ({ guid: g(marca, 'codigo', `r17:${c.codigo}`), name: `${c.nome} (R17)`, isCodable: 'true' })));
    // o pai R17 vem depois das supercategorias
    expect(filhos(filho(filho(raiz, 'CodeBook'), 'Codes'), 'Code').at(-1)).toBe(pai);
    const s = conjunto(raiz, 'Temas do vídeo (R17)');
    expect(s.atributos.guid).toBe(g(marca, 'conjunto', 'codigos:r17'));
    expect(alvosDe(s, 'MemberCode')).toEqual(r17.map((c) => g(marca, 'codigo', `r17:${c.codigo}`)));
    // L C0017: CUSTO-OBRA literal e R17 → duas codificações, uma no código e outra na variante
    const refs = selecoes(documento(raiz, 'Laje C0017')).flatMap(codificacoes).map((c) => c.codigo);
    expect(refs).toEqual(expect.arrayContaining([g(marca, 'codigo', 'CUSTO-OBRA'), g(marca, 'codigo', 'r17:CUSTO-OBRA')]));
    // L C0021 só tem R17
    expect(selecoes(documento(raiz, 'Laje C0021')).flatMap(codificacoes).every((c) => filhos(pai, 'Code').some((x) => x.atributos.guid === c.codigo))).toBe(true);
  });

  test('sem nenhuma aplicação R17: nem o pai "Temas do vídeo (R17)" nem o conjunto', () => {
    const { banco } = novoProjeto();
    banco.prepare("UPDATE aplicacao SET ativa = 0 WHERE camada = 'r17'").run();
    const { raiz } = exportar(banco);
    expect(codigos(raiz).some((c) => c.atributos.name === 'Temas do vídeo (R17)')).toBe(false);
    expect(conjuntos(raiz).some((s) => s.atributos.name === 'Temas do vídeo (R17)')).toBe(false);
  });

  test('conjuntos de documentos por vídeo, posição e estado (só os que têm membros)', () => {
    const { banco } = novoProjeto();
    lote(banco, [{ tipo: 'estado.mudar', alvo: L1, valor: 'confiavel' }, { tipo: 'estado.mudar', alvo: E10, valor: 'analisar' }]);
    const { raiz, marca } = exportar(banco);
    const elegiveis = banco
      .prepare("SELECT c.video, c.id, e.posicao, e.estado FROM comentario c JOIN comentario_estado e ON e.video = c.video AND e.id = c.id WHERE c.exclusao = '' ORDER BY (c.video <> 'L'), c.id")
      .all() as { video: string; id: string; posicao: string; estado: string }[];
    const docDe = (c: { video: string; id: string }) => g(marca, 'documento', `${c.video}:${c.id}`);
    const esperado: [string, string, string[]][] = [
      ['Vídeo: Laje', 'video:L', elegiveis.filter((c) => c.video === 'L').map(docDe)],
      ['Vídeo: Eduardo', 'video:E', elegiveis.filter((c) => c.video === 'E').map(docDe)],
      ...(['A', 'C', 'I'] as const).map((p): [string, string, string[]] => [`Posição: ${{ A: 'alinhado', C: 'contrário', I: 'indeterminado' }[p]}`, `posicao:${p}`, elegiveis.filter((c) => c.posicao === p).map(docDe)]),
      ...(
        [['nao_revisado', 'Não revisado'], ['analisar', 'Analisar'], ['nao_confiavel', 'Não confiável'], ['confiavel', 'Confiável'], ['analisado', 'Analisado']] as const
      ).map(([e, rot]): [string, string, string[]] => [`Estado de revisão: ${rot}`, `estado:${e}`, elegiveis.filter((c) => c.estado === e).map(docDe)]),
    ];
    const comMembros = esperado.filter(([, , m]) => m.length > 0);
    const deDocumentos = conjuntos(raiz).filter((s) => filhos(s, 'MemberSource').length > 0);
    expect(deDocumentos.map((s) => [s.atributos.name, s.atributos.guid, alvosDe(s, 'MemberSource')])).toEqual(
      comMembros.map(([nome, chave, m]) => [nome, g(marca, 'conjunto', chave), m]),
    );
    expect(comMembros.some(([nome]) => nome === 'Estado de revisão: Analisado')).toBe(false); // sem membros, não sai
  });

  test('a marca (com a versão do formato, v: 1) na nota "Sistemica", na descrição do conjunto de códigos "Sistemica" e na do Project [I13]', () => {
    const { banco } = novoProjeto();
    const { raiz, marca, r } = exportar(banco);
    const json = JSON.stringify({ v: 1, idProjeto: marca.idProjeto, ultimoEvento: marca.ultimoEvento, hashUltimoEvento: marca.hashUltimoEvento });
    // o JSON sai legível no arquivo (as aspas não precisam de escape no texto de um elemento)
    expect(r.qde).toContain(`<PlainTextContent>${json}</PlainTextContent>`);
    expect(r.qde).toContain(`<Description>${json}</Description>`);
    // a terceira cópia: a Description do Project, o último filho dele (depois de Sets, como no esquema do REFI-QDA)
    expect(raiz.filhos.at(-1)!.nome).toBe('Description');
    expect(raiz.filhos.at(-1)!.texto).toBe(json);
    const notas = filhos(filho(raiz, 'Notes'), 'Note');
    expect(notas).toHaveLength(1);
    expect(notas[0]!.atributos).toMatchObject({ guid: g(marca, 'nota', 'sistemica'), name: 'Sistemica' });
    expect(filho(notas[0]!, 'PlainTextContent').texto).toBe(json);
    const s = conjunto(raiz, 'Sistemica');
    expect(s.atributos.guid).toBe(g(marca, 'conjunto', 'codigos:sistemica'));
    expect(filho(s, 'Description').texto).toBe(json);
    expect(JSON.parse(json)).toEqual({ v: 1, ...marca });
    // os membros: todos os códigos exportados (pais, codificáveis e variantes R17)
    expect(alvosDe(s, 'MemberCode')).toEqual(codigos(raiz).map((c) => c.atributos.guid));
    // o conjunto "Sistemica" é o último
    expect(conjuntos(raiz).at(-1)).toBe(s);
  });

  test('todo GUID pela tabela de identidades, com NAMESPACE_SISTEMICA, escrito em maiúsculas; nenhum repetido', () => {
    const { banco } = novoProjeto();
    const { raiz, marca, r } = exportar(banco);
    const definidos = [...r.qde.matchAll(/ guid="([^"]+)"/g)].map((m) => m[1]!);
    expect(new Set(definidos).size).toBe(definidos.length);
    expect(definidos.every((x) => /^[0-9A-F]{8}-[0-9A-F]{4}-5[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/.test(x))).toBe(true);
    const refs = [...r.qde.matchAll(/(?:targetGUID|creatingUser|creatingUserGUID)="([^"]+)"/g)].map((m) => m[1]!);
    expect(refs.every((x) => definidos.includes(x))).toBe(true);
    // conferência direta, sem guidCalculado: o nome "<idProjeto>|<tipo>|<chave>" no namespace do contrato
    expect(documento(raiz, 'Laje C0001').atributos.guid).toBe(uuidV5(`${marca.idProjeto}|documento|L:C0001`, NAMESPACE_SISTEMICA).toUpperCase());
    expect(conjunto(raiz, 'Vídeo: Laje').atributos.guid).toBe(uuidV5(`${marca.idProjeto}|conjunto|video:L`, NAMESPACE_SISTEMICA).toUpperCase());
  });

  test('o GUID de qdpx_guid vence: código, codificação, seleção e usuário', () => {
    const { banco } = novoProjeto();
    const [custo] = idsDe(banco, L1, 'ELOGIO-VIDEO');
    const antes = exportar(banco);
    const sel = selecoes(documento(antes.raiz, 'Laje C0001'))[0]!;
    const [ini, fim] = posicoes(sel);
    gravarGuid(banco, 'codigo', 'ELOGIO-VIDEO', GUID_A);
    gravarGuid(banco, 'selecao', `codificacao:${custo}`, GUID_B);
    gravarGuid(banco, 'selecao', `trecho:L:C0001:${ini}-${fim}`, '{0f0e0d0c-0b0a-4908-8706-050403020100}');
    gravarGuid(banco, 'usuario', 'Sistemica', 'abcdefab-cdef-4abc-8def-abcdefabcdef');
    const { raiz } = exportar(banco);
    expect(codigoPorNome(raiz, (banco.prepare("SELECT nome FROM codigo WHERE id = 'ELOGIO-VIDEO'").get() as { nome: string }).nome).atributos.guid).toBe(GUID_A.toUpperCase());
    const s = selecoes(documento(raiz, 'Laje C0001'))[0]!;
    expect(s.atributos.guid).toBe('0F0E0D0C-0B0A-4908-8706-050403020100');
    expect(codificacoes(s)).toEqual([{ codigo: GUID_A.toUpperCase(), guid: GUID_B.toUpperCase() }]);
    expect(filho(filho(raiz, 'Users'), 'User').atributos.guid).toBe('ABCDEFAB-CDEF-4ABC-8DEF-ABCDEFABCDEF');
    expect(raiz.atributos.creatingUserGUID).toBe('ABCDEFAB-CDEF-4ABC-8DEF-ABCDEFABCDEF');
  });

  test('GUID guardado fora da forma, igual ao calculado de outro objeto ou já usado por outro guardado: vale o calculado, e a troca é contada', () => {
    const { banco } = novoProjeto();
    const { idProjeto } = lerMarca(banco);
    const [elogio] = idsDe(banco, L1, 'ELOGIO-VIDEO');
    gravarGuid(banco, 'codigo', 'ELOGIO-VIDEO', 'nao-e-guid');
    gravarGuid(banco, 'selecao', `codificacao:${elogio}`, guidCalculado(idProjeto, 'documento', 'L:C0001'));
    gravarGuid(banco, 'codigo', 'DECRETO', GUID_A);
    gravarGuid(banco, 'codigo', 'ACOMPANHAR', GUID_A);
    // par que a tabela não guarda: a linha nem é olhada, nem conta
    gravarGuid(banco, 'documento', 'L:C0002', GUID_B);
    const { raiz, marca, r } = exportar(banco);
    expect(r.contagens.guidsGravadosIgnorados).toBe(3);
    const nome = (id: string) => (banco.prepare('SELECT nome FROM codigo WHERE id = ?').get(id) as { nome: string }).nome;
    expect(codigoPorNome(raiz, nome('ELOGIO-VIDEO')).atributos.guid).toBe(g(marca, 'codigo', 'ELOGIO-VIDEO'));
    expect(codificacoes(selecoes(documento(raiz, 'Laje C0001'))[0]!)[0]!.guid).toBe(g(marca, 'selecao', `codificacao:${elogio}`));
    expect(documento(raiz, 'Laje C0002').atributos.guid).toBe(g(marca, 'documento', 'L:C0002'));
    // um dos dois fica com o guardado, o outro com o calculado
    const dois = ['DECRETO', 'ACOMPANHAR'].map((id) => codigoPorNome(raiz, nome(id)).atributos.guid);
    expect(dois.filter((x) => x === GUID_A.toUpperCase())).toHaveLength(1);
    expect(dois.filter((x, i) => x === g(marca, 'codigo', ['DECRETO', 'ACOMPANHAR'][i]!))).toHaveLength(1);
    const definidos = [...r.qde.matchAll(/ guid="([^"]+)"/g)].map((m) => m[1]!);
    expect(new Set(definidos).size).toBe(definidos.length);
  });

  test('id de código reservado (pai-r17, r17:…, super:…): ErroQdpx com o id; o trabalho devolve { recusa }', async () => {
    for (const id of ['pai-r17', 'r17:CUSTO-OBRA', 'super:Posição']) {
      const { banco } = novoProjeto();
      banco.prepare("INSERT INTO codigo (id, nome, supercategoria, ordem) VALUES (?, ?, 'Nova', 999)").run(id, `Nome do reservado ${id}`);
      expect(() => montarQdpx(banco, lerMarca(banco)), id).toThrow(ErroQdpx);
      expect(() => montarQdpx(banco, lerMarca(banco)), id).toThrow(id);
      const r = await exportarQdpxDoBanco(banco, { exportadoEm: '2026-11-30T12:00:00.000Z' }, { progresso: () => undefined, cancelado: () => false });
      expect(r).toEqual({ recusa: expect.stringContaining(id) });
    }
  });

  test('dois códigos com o mesmo nome no ATLAS.ti (sem espaços nas pontas, maiúsculas nem acentos): recusa com as duas chaves, sem texto', () => {
    const nome = (b: Banco, id: string) => (b.prepare('SELECT nome FROM codigo WHERE id = ?').get(id) as { nome: string }).nome;
    const sup = (b: Banco, id: string) => (b.prepare('SELECT supercategoria FROM codigo WHERE id = ?').get(id) as { supercategoria: string }).supercategoria;
    const semAcento = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '');
    const renomear = (b: Banco, id: string, novo: string) => b.prepare('UPDATE codigo SET nome = ? WHERE id = ?').run(novo, id);
    const casos: [string, (b: Banco) => void, (b: Banco) => string[]][] = [
      ['dois códigos', (b) => renomear(b, 'ACOMPANHAR', `  ${semAcento(nome(b, 'DECRETO')).toUpperCase()} `), () => ['DECRETO', 'ACOMPANHAR']],
      ['supercategoria e código', (b) => renomear(b, 'ACOMPANHAR', sup(b, 'DECRETO').toLocaleLowerCase('pt-BR')), (b) => [`super:${sup(b, 'DECRETO')}`, 'ACOMPANHAR']],
      ['variante R17 e código', (b) => renomear(b, 'ACOMPANHAR', `${nome(b, 'CUSTO-OBRA')} (r17)`), () => ['r17:CUSTO-OBRA', 'ACOMPANHAR']],
      ['pai R17 e código', (b) => renomear(b, 'ACOMPANHAR', 'Temas do video (R17)'), () => ['pai-r17', 'ACOMPANHAR']],
    ];
    for (const [rotulo, mexer, chavesDe] of casos) {
      const { banco } = novoProjeto();
      const chaves = chavesDe(banco);
      mexer(banco);
      let msg = '';
      try {
        montarQdpx(banco, lerMarca(banco));
      } catch (e) {
        expect(e, rotulo).toBeInstanceOf(ErroQdpx);
        msg = (e as Error).message;
      }
      for (const c of chaves) expect(msg, rotulo).toContain(c);
    }
  });

  test('texto vazio (ou só um U+FEFF): documento sem seleção; as aplicações dele ficam de fora e são contadas', () => {
    const { banco } = novoProjeto();
    const L2: Alvo = { video: 'L', id: 'C0002' };
    const aplicacoes = (a: Alvo) => (banco.prepare("SELECT count(*) AS n FROM aplicacao WHERE video = ? AND comentario = ? AND ativa = 1 AND codigo <> 'SEM'").get(a.video, a.id) as { n: number }).n;
    const esperadas = aplicacoes(L1) + aplicacoes(L2);
    expect(esperadas).toBeGreaterThan(0);
    mudarTexto(banco, L1, '');
    mudarTexto(banco, L2, String.fromCharCode(0xfeff));
    const { raiz, r, marca } = exportar(banco);
    expect(selecoes(documento(raiz, 'Laje C0001'))).toEqual([]);
    expect(selecoes(documento(raiz, 'Laje C0002'))).toEqual([]);
    expect(r.contagens.documentosVazios).toBe(2);
    expect(r.contagens.aplicacoesSemTexto).toBe(esperadas);
    for (const chave of ['L:C0001', 'L:C0002']) expect(r.fontes.find((f) => f.nome === `${g(marca, 'documento', chave)}.txt`)!.texto).toBe('');
  });

  test('texto que começa com U+FEFF: o .txt sai sem ele (UTF-8 sem BOM) e as posições contam do texto sem ele', () => {
    const { banco } = novoProjeto();
    mudarTexto(banco, E10, `${String.fromCharCode(0xfeff)}${TEXTO_DIFICIL}`);
    lote(banco, [adicionar(E10, 'DECRETO', CITACAO_DEPOIS)]);
    const { raiz, r, marca } = exportar(banco);
    const txt = r.fontes.find((f) => f.nome === `${g(marca, 'documento', 'E:C0010')}.txt`)!.texto;
    expect(txt).toBe(paraLF(TEXTO_DIFICIL).texto);
    const s = selecoes(documento(raiz, 'Eduardo C0010')).find((x) => codificacoes(x).some((c) => c.codigo === g(marca, 'codigo', 'DECRETO')))!;
    const [ini, fim] = posicoes(s);
    expect([...txt].slice(ini, fim).join('')).toBe(CITACAO_DEPOIS);
  });

  test('contagens: citações achadas por partes e as que caíram na regra da parte curta', () => {
    const { banco } = novoProjeto();
    mudarTexto(banco, E10, TEXTO_DIFICIL);
    const antes = exportar(banco).r.contagens;
    lote(banco, [adicionar(E10, 'DECRETO', 'Primeira 😀 linha ... o preço do ônibus subiu'), adicionar(E10, 'ACOMPANHAR', 'Primeira ... CR')]);
    const { r, raiz, marca } = exportar(banco);
    expect(r.contagens.citacoesPorPartes).toBe(antes.citacoesPorPartes + 1);
    expect(r.contagens.citacoesFragmentoCurto).toBe(antes.citacoesFragmentoCurto + 1);
    const lf = paraLF(TEXTO_DIFICIL).texto;
    const s = selecoes(documento(raiz, 'Eduardo C0010')).find((x) => codificacoes(x).some((c) => c.codigo === g(marca, 'codigo', 'DECRETO')))!;
    const [ini, fim] = posicoes(s);
    expect([...lf].slice(ini, fim).join('')).toBe(lf.slice(0, lf.indexOf(CITACAO_DEPOIS) + CITACAO_DEPOIS.length));
  });

  test('comentário elegível sem aplicação: documento sem seleção; seleções em ordem de posição', () => {
    const { banco } = novoProjeto();
    mudarTexto(banco, E10, TEXTO_DIFICIL);
    lote(banco, [adicionar(E10, 'DECRETO', 'Quarta com LF'), adicionar(E10, 'ACOMPANHAR', 'Primeira')]);
    const { raiz } = exportar(banco);
    expect(selecoes(documento(raiz, 'Laje C0020'))).toEqual([]);
    const ps = selecoes(documento(raiz, 'Eduardo C0010')).map(posicoes);
    expect(ps).toEqual([...ps].sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!));
  });

  test('contagens: documentos, seleções por citação e de documento inteiro, codificações', () => {
    const { banco } = novoProjeto();
    const { r, raiz } = exportar(banco);
    const ss = todos(raiz, 'PlainTextSelection');
    expect(r.contagens.selecoes).toBe(ss.length);
    expect(r.contagens.selecoesTrecho + r.contagens.selecoesInteiro).toBe(ss.length);
    expect(r.contagens.codificacoes).toBe(todos(raiz, 'Coding').length);
    expect(r.contagens.codigos).toBe(codigos(raiz).filter((c) => c.atributos.isCodable === 'true').length);
    expect(r.contagens.aplicacoes).toBe(
      (banco.prepare("SELECT count(*) AS n FROM aplicacao a JOIN codigo c ON c.id = a.codigo JOIN comentario m ON m.video = a.video AND m.id = a.comentario WHERE a.ativa = 1 AND c.ativo = 1 AND a.codigo <> 'SEM' AND m.exclusao = ''").get() as { n: number }).n,
    );
  });
});

describe('o trabalho exportar-qdpx', () => {
  const ctxDeTeste = () => {
    const progresso: [number, number | null][] = [];
    return { progresso, ctx: { progresso: (f: number, t: number | null) => void progresso.push([f, t]), cancelado: () => false } };
  };

  test('entrada estrita; nome sugerido "Sistemica - QDPX - AAAA-MM-DD - e<n>"', () => {
    expect(EntradaQdpxZ.safeParse({ exportadoEm: '2026-11-30T12:00:00.000Z' }).success).toBe(true);
    expect(EntradaQdpxZ.safeParse({}).success).toBe(false);
    expect(EntradaQdpxZ.safeParse({ exportadoEm: '2026-11-30T12:00:00.000Z', caminho: 'x' }).success).toBe(false);
    expect(nomeSugeridoQdpx(new Date(2026, 10, 30, 23, 59), 42)).toBe('Sistemica - QDPX - 2026-11-30 - e42');
  });

  test('o zip: project.qde e sources/<GUID>.txt, em UTF-8 sem BOM, comprimidos; progresso até o total', async () => {
    const { banco } = novoProjeto();
    mudarTexto(banco, E10, TEXTO_DIFICIL);
    const { progresso, ctx } = ctxDeTeste();
    const bytes = await exportarQdpxDoBanco(banco, { exportadoEm: '2026-11-30T12:00:00.000Z' }, ctx);
    if (!(bytes instanceof Uint8Array)) throw new Error('recusou');
    const entradas = await lerZipDeBytes(bytes);
    const esperado = montarQdpx(banco, lerMarca(banco));
    expect(entradas.map((e) => e.nome)).toEqual(['project.qde', ...esperado.fontes.map((f) => `sources/${f.nome}`)]);
    expect(entradas.every((e) => e.metodo === 8)).toBe(true);
    expect(entradas[0]!.dados.toString('utf8')).toBe(esperado.qde);
    entradas.slice(1).forEach((e, i) => {
      expect(e.dados[0] === 0xef && e.dados[1] === 0xbb && e.dados[2] === 0xbf).toBe(false);
      expect(e.dados.toString('utf8')).toBe(esperado.fontes[i]!.texto);
      expect(e.dados.includes(0x0d)).toBe(false);
    });
    expect(progresso[0]).toEqual([0, 48]);
    expect(progresso.at(-1)).toEqual([48, 48]);
    for (let i = 1; i < progresso.length; i++) expect(progresso[i]![0]).toBeGreaterThanOrEqual(progresso[i - 1]![0]);
  });

  // Etapa 5: com todas as entradas postas de uma vez, o yazl abria um deflateRaw assíncrono por entrada (4.336 no projeto
  // grande: quase 1 GiB de memória nativa e o pool da libuv cheio), e o laço do principal parava no Windows do CI
  test('o zip comprime uma entrada por vez, e o arquivo é o mesmo, byte a byte, do yazl com todas de uma vez', async () => {
    const r: ResultadoQdpx = {
      qde: '<Project>' + 'x'.repeat(50_000) + '</Project>',
      fontes: Array.from({ length: 300 }, (_, i) => ({ nome: `${String(i).padStart(8, '0')}-0000-0000-0000-000000000000.txt`, texto: `comentário ${i} `.repeat(1 + (i % 40)) })),
      contagens: {} as ResultadoQdpx['contagens'],
    };
    const mtime = new Date('2026-12-01T00:00:00Z');

    // o jeito antigo, para a comparação
    const antigo = new yazl.ZipFile();
    antigo.addBuffer(Buffer.from(r.qde, 'utf8'), 'project.qde', { compress: true, mtime });
    for (const f of r.fontes) antigo.addBuffer(Buffer.from(f.texto, 'utf8'), `sources/${f.nome}`, { compress: true, mtime });
    antigo.end();
    const partes: Buffer[] = [];
    for await (const p of antigo.outputStream) partes.push(p as Buffer);

    const original = zlib.deflateRaw;
    let emCurso = 0;
    let maximo = 0;
    let chamadas = 0;
    const espiao = vi.spyOn(zlib, 'deflateRaw').mockImplementation(((b: Buffer, o: zlib.ZlibOptions, cb: (e: Error | null, x: Buffer) => void) => {
      chamadas++;
      maximo = Math.max(maximo, ++emCurso);
      original(b, o, (e, x) => {
        emCurso--;
        cb(e, x);
      });
    }) as typeof zlib.deflateRaw);
    try {
      const bytes = await zipQdpx(r, mtime);
      expect(chamadas).toBe(301);
      expect(maximo).toBe(1);
      expect(Buffer.compare(Buffer.from(bytes), Buffer.concat(partes))).toBe(0);
    } finally {
      espiao.mockRestore();
    }
  });

  test('cancelado: ErroCancelado', async () => {
    const { banco } = novoProjeto();
    await expect(exportarQdpxDoBanco(banco, { exportadoEm: '2026-11-30T12:00:00.000Z' }, { progresso: () => undefined, cancelado: () => true })).rejects.toBeInstanceOf(ErroCancelado);
  });
});
