// Os fixtures do QDPX (`tests/fixtures/qdpx/`, LEIA-ME ali). `ida-ficticio.qdpx` (Tarefa 8, Step 3) é o que o montador
// do programa gera para o projeto fictício do QDPX (`tests/apoio/fazer-qdpx.ts`), mais uma seleção sem codificação
// acrescentada à mão: o teste refaz o projeto, monta de novo e compara o `project.qde` e os textos, byte a byte; e
// confere os casos que a ida e volta pelo ATLAS.ti precisa (texto com emoji, ZWJ, bandeira, CRLF e CR; duas
// codificações na mesma seleção; uma codificação para duas aplicações do mesmo código no mesmo trecho; citação que não
// está no texto; seleção sem codificação; uma codificação depois de cada caractere estranho da revisão; citações com
// reticências), sem `.docx` e com um só usuário, "Sistemica". A volta do ATLAS.ti (`volta-atlas-ficticio.qdpx`, Step 5)
// entra aqui quando existir.
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { guidCalculado } from '../../../src/exportar/guid';
import type { Marca } from '../../../src/exportar/modelo';
import { paraLF, trechoDaCitacao, type ResultadoQdpx } from '../../../src/exportar/qdpx';
import type { Banco } from '../../../src/main/db/abrir';
import {
  ALVO_DIFICIL, ALVO_ESTRANHO_1, ALVO_ESTRANHO_2, CARACTERES_QDPX, CASOS_ESTRANHOS_QDPX, CASOS_RETICENCIAS_QDPX, CITACAO_DUPLA_QDPX, CODIGO_INTEIRO_QDPX,
  CODIGOS_DUPLOS_QDPX, criarProjetoQdpx, ID_PROJETO_QDPX, JANELA_MAIS_CURTA_QDPX, montarIdaFicticio, SELECAO_LIVRE_QDPX,
} from '../../apoio/fazer-qdpx';
import { lerZip, type EntradaLida } from '../../apoio/ler-zip';
import { limparTemporarias, temporaria } from '../../temporarias';
import { filho, filhos, lerQde, todos, type No } from './ler-qde';

const IDA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'qdpx', 'ida-ficticio.qdpx');

let banco: Banco;
let refeito: ResultadoQdpx;
let marca: Marca;
let entradas: EntradaLida[];
let raiz: No;

beforeAll(async () => {
  banco = criarProjetoQdpx(temporaria(join(tmpdir(), 'sis-fixture-qdpx-')));
  ({ resultado: refeito, marca } = montarIdaFicticio(banco));
  entradas = existsSync(IDA) ? await lerZip(IDA) : [];
  raiz = lerQde(entradas.find((e) => e.nome === 'project.qde')?.dados.toString('utf8') ?? '<Project/>');
});
afterAll(() => {
  banco?.fechar();
  limparTemporarias();
});

const G = (tipo: Parameters<typeof guidCalculado>[1], chave: string) => guidCalculado(ID_PROJETO_QDPX, tipo, chave).toUpperCase();
const documento = (alvo: { video: string; id: string }) => todos(raiz, 'TextSource').find((t) => t.atributos.guid === G('documento', `${alvo.video}:${alvo.id}`))!;
const posicoes = (s: No) => [Number(s.atributos.startPosition), Number(s.atributos.endPosition)];
const codigosDe = (s: No) => filhos(s, 'Coding').map((c) => ({ codigo: filho(c, 'CodeRef').atributos.targetGUID, guid: c.atributos.guid }));

describe('ida-ficticio.qdpx', () => {
  test('é o que o montador gera para o projeto fictício do QDPX, mais a seleção livre (o project.qde e os textos iguais)', () => {
    expect(existsSync(IDA)).toBe(true);
    expect(entradas.map((e) => e.nome)).toEqual(['project.qde', ...refeito.fontes.map((f) => `sources/${f.nome}`)]);
    expect(entradas[0]!.dados.toString('utf8')).toBe(refeito.qde);
    entradas.slice(1).forEach((e, i) => expect(e.dados.toString('utf8')).toBe(refeito.fontes[i]!.texto));
    expect(entradas.every((e) => e.metodo === 8)).toBe(true);
  });

  test('sem .docx; um só usuário, "Sistemica"; a marca é a do projeto fictício do QDPX', () => {
    expect(entradas.some((e) => /\.docx$/i.test(e.nome))).toBe(false);
    expect(filhos(filho(raiz, 'Users'), 'User').map((u) => u.atributos.name)).toEqual(['Sistemica']);
    expect(marca.idProjeto).toBe(ID_PROJETO_QDPX);
    expect(JSON.parse(filho(filhos(filho(raiz, 'Notes'), 'Note')[0]!, 'PlainTextContent').texto)).toEqual({ v: 1, ...marca });
  });

  test('o texto difícil: emoji, ZWJ e bandeira no .txt, só com LF; no banco, com CRLF e CR sozinho', () => {
    const original = (banco.prepare('SELECT texto FROM comentario WHERE video = ? AND id = ?').get(ALVO_DIFICIL.video, ALVO_DIFICIL.id) as { texto: string }).texto;
    expect(original).toContain('\r\n');
    expect(original.replace(/\r\n/g, '')).toContain('\r');
    const guid = G('documento', `${ALVO_DIFICIL.video}:${ALVO_DIFICIL.id}`);
    const txt = entradas.find((e) => e.nome === `sources/${guid}.txt`)!.dados.toString('utf8');
    expect(txt).toBe(paraLF(original).texto);
    expect(txt).not.toContain('\r');
    expect(txt).toContain('\u200D'); // ZWJ
    expect(txt).toMatch(/[\u{1F1E6}-\u{1F1FF}]{2}/u); // bandeira
    expect(txt).toMatch(/\p{Extended_Pictographic}/u);
  });

  test('duas codificações (códigos diferentes) na mesma seleção, depois do emoji, do ZWJ e da bandeira, em pontos de código', () => {
    const lf = paraLF((banco.prepare('SELECT texto FROM comentario WHERE video = ? AND id = ?').get(ALVO_DIFICIL.video, ALVO_DIFICIL.id) as { texto: string }).texto).texto;
    const { ini, fim } = trechoDaCitacao(lf, CITACAO_DUPLA_QDPX);
    const s = filhos(documento(ALVO_DIFICIL), 'PlainTextSelection').find((x) => posicoes(x).join() === `${ini},${fim}`)!;
    expect([...lf].slice(ini, fim).join('')).toBe(CITACAO_DUPLA_QDPX);
    expect(lf.slice(ini, fim)).not.toBe(CITACAO_DUPLA_QDPX);
    const ids = CODIGOS_DUPLOS_QDPX.map(
      (c) => (banco.prepare('SELECT id FROM aplicacao WHERE video = ? AND comentario = ? AND codigo = ? AND ativa = 1').get(ALVO_DIFICIL.video, ALVO_DIFICIL.id, c) as { id: number }).id,
    );
    expect(codigosDe(s)).toEqual(CODIGOS_DUPLOS_QDPX.map((c, i) => ({ codigo: G('codigo', c), guid: G('selecao', `codificacao:${ids[i]}`) })));
  });

  test('duas aplicações do mesmo código no documento inteiro (a da origem com a citação que não está mais no texto, e uma vazia): uma codificação, a da menor', () => {
    const apls = banco
      .prepare('SELECT id, citacao FROM aplicacao WHERE video = ? AND comentario = ? AND codigo = ? AND ativa = 1 ORDER BY id')
      .all(ALVO_DIFICIL.video, ALVO_DIFICIL.id, CODIGO_INTEIRO_QDPX) as { id: number; citacao: string }[];
    expect(apls).toHaveLength(2);
    const lf = paraLF((banco.prepare('SELECT texto FROM comentario WHERE video = ? AND id = ?').get(ALVO_DIFICIL.video, ALVO_DIFICIL.id) as { texto: string }).texto).texto;
    expect(apls[0]!.citacao).not.toBe('');
    expect(trechoDaCitacao(lf, apls[0]!.citacao).inteiro).toBe(true); // ausente
    expect(apls[1]!.citacao).toBe('');
    const inteiro = filhos(documento(ALVO_DIFICIL), 'PlainTextSelection').find((x) => posicoes(x).join() === `0,${[...lf].length}`)!;
    expect(codigosDe(inteiro)).toEqual([{ codigo: G('codigo', CODIGO_INTEIRO_QDPX), guid: G('selecao', `codificacao:${apls[0]!.id}`) }]);
  });

  test('uma seleção sem codificação, com o GUID do trecho', () => {
    const { alvo, ini, fim } = SELECAO_LIVRE_QDPX;
    const livres = todos(raiz, 'PlainTextSelection').filter((s) => filhos(s, 'Coding').length === 0);
    expect(livres).toHaveLength(1);
    expect(livres[0]!.atributos.guid).toBe(G('selecao', `trecho:${alvo.video}:${alvo.id}:${ini}-${fim}`));
    expect(posicoes(livres[0]!)).toEqual([ini, fim]);
    expect(filhos(documento(alvo), 'PlainTextSelection')).toContain(livres[0]);
  });

  const textoDe = (alvo: { video: string; id: string }) => (banco.prepare('SELECT texto FROM comentario WHERE video = ? AND id = ?').get(alvo.video, alvo.id) as { texto: string }).texto;
  const txtDe = (alvo: { video: string; id: string }) => entradas.find((e) => e.nome === `sources/${G('documento', `${alvo.video}:${alvo.id}`)}.txt`)!.dados.toString('utf8');
  const selecaoDoCodigo = (alvo: { video: string; id: string }, codigo: string, ini: number, fim: number) =>
    filhos(documento(alvo), 'PlainTextSelection').find((s) => posicoes(s).join() === `${ini},${fim}` && codigosDe(s).some((c) => c.codigo === G('codigo', codigo)));

  test('os caracteres estranhos estão nos textos: BOM no começo (só no banco), NFD, NBSP, tabulação, U+200B, U+2028, seletor, tom de pele, espaços nas pontas, linhas em branco, LF no fim', () => {
    const t1 = textoDe(ALVO_ESTRANHO_1);
    const t2 = textoDe(ALVO_ESTRANHO_2);
    expect(t1.startsWith(CARACTERES_QDPX.bom)).toBe(true);
    const TAB = String.fromCharCode(9);
    const LF = String.fromCharCode(10);
    for (const c of [CARACTERES_QDPX.tilCombinante, CARACTERES_QDPX.nbsp, TAB, CARACTERES_QDPX.larguraZero]) expect(t1).toContain(c);
    expect(t1.endsWith(LF)).toBe(true);
    for (const c of [CARACTERES_QDPX.separadorDeLinha, CARACTERES_QDPX.seletorDeVariacao, CARACTERES_QDPX.tomDePele, LF + LF + LF]) expect(t2).toContain(c);
    expect(t2.startsWith('   ')).toBe(true);
    expect(t2.endsWith('   ')).toBe(true);
    // o .txt sai sem o U+FEFF do começo (UTF-8 sem BOM), e com o resto igual
    const txt1 = txtDe(ALVO_ESTRANHO_1);
    expect(txt1.charCodeAt(0)).not.toBe(0xfeff);
    expect(txt1).toBe(t1.slice(1));
    expect(txtDe(ALVO_ESTRANHO_2)).toBe(t2);
  });

  test('uma codificação logo depois de cada caractere estranho, no trecho exato em pontos de código', () => {
    for (const caso of CASOS_ESTRANHOS_QDPX) {
      const txt = txtDe(caso.alvo);
      const { ini, fim, como } = trechoDaCitacao(txt, caso.citacao);
      expect(como, caso.caso).toBe('exata');
      expect([...txt].slice(ini, fim).join(''), caso.caso).toBe(caso.citacao);
      expect(selecaoDoCodigo(caso.alvo, caso.codigo, ini, fim), caso.caso).toBeDefined();
    }
  });

  test('citações com reticências: achada pelas partes, partes fora de ordem (documento inteiro) e reticências do próprio texto (a exata)', () => {
    for (const caso of CASOS_RETICENCIAS_QDPX) {
      const txt = txtDe(caso.alvo);
      const t = trechoDaCitacao(txt, caso.citacao);
      expect(t.como, caso.caso).toBe(caso.como);
      expect(selecaoDoCodigo(caso.alvo, caso.codigo, t.ini, t.fim), caso.caso).toBeDefined();
    }
    const [partes] = CASOS_RETICENCIAS_QDPX;
    const txt = txtDe(partes!.alvo);
    const t = trechoDaCitacao(txt, partes!.citacao);
    const trecho = [...txt].slice(t.ini, t.fim).join('');
    expect(trecho.startsWith('Acento decomposto')).toBe(true);
    expect(trecho.endsWith('o segundo alvo')).toBe(true);
    expect(trechoDaCitacao(txt, CASOS_RETICENCIAS_QDPX[1]!.citacao)).toMatchObject({ ini: 0, fim: [...txt].length, inteiro: true });
  });

  test('a janela mais curta: o trecho começa na ocorrência da primeira parte que dá a janela menor, não na primeira', () => {
    const caso = CASOS_RETICENCIAS_QDPX.at(-1)!;
    const txt = txtDe(caso.alvo);
    const t = trechoDaCitacao(txt, caso.citacao);
    expect([...txt].slice(t.ini, t.fim).join('')).toBe(JANELA_MAIS_CURTA_QDPX);
    // a primeira ocorrência da primeira parte vem antes: a janela dela seria maior
    const primeiraParte = caso.citacao.split('...')[0]!.trim();
    expect(txt.indexOf(primeiraParte)).toBeLessThan(txt.indexOf(JANELA_MAIS_CURTA_QDPX));
    expect(selecaoDoCodigo(caso.alvo, caso.codigo, t.ini, t.fim)).toBeDefined();
  });
});
