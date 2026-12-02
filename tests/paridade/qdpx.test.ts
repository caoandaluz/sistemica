import { copyFileSync, cpSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { chaveNome } from '../../src/compartilhado/esquema';
import { lerMarca } from '../../src/exportar/modelo';
import { exportarQdpxDoBanco, montarQdpx, paraLF, pontosAte, trechoDaCitacao, type ResultadoQdpx } from '../../src/exportar/qdpx';
import { abrirBanco, copiaInstantanea, type Banco } from '../../src/main/db/abrir';
import { criarBancoDaOrigem } from '../../src/main/db/criar';
import { filhos, lerQde, todos, valores, type No } from '../unit/exportar/ler-qde';
import { limparTemporarias, temporaria } from '../temporarias';

afterAll(limparTemporarias);

// QDPX do corpus inteiro (contrato 2.10, v1.9; Tarefa 8, Step 4 [I13]): o banco criado da origem real, exportado pelo
// mesmo caminho do trabalho `exportar-qdpx` (cópia instantânea e `exportarQdpxDoBanco`). Registra só números: tamanho,
// documentos, seleções por citação e de documento inteiro, codificações, tempo, o que a regra das reticências resolve e
// quantos textos têm cada caractere estranho. Confere que os documentos são os elegíveis, que duas montagens dão o mesmo
// `project.qde`, que toda seleção cabe no texto, que os GUIDs e os nomes de código são únicos e que nenhum valor do XML
// fora do livro contém texto de comentário ou citação. Só roda localmente (SISTEMICA_DADOS_REAIS), sobre cópias numa
// pasta temporária, e nunca imprime texto.
const R = process.env.SISTEMICA_DADOS_REAIS;
const PROJETO = R ? join(R, 'app', 'projeto-teste') : '';
const pronto = !!R && existsSync(join(PROJETO, 'origem', 'grupos-verificar.json'));

describe.skipIf(!pronto)('QDPX do banco real', () => {
  let banco: Banco;
  let pasta: string;
  let bytes: Uint8Array;
  let r: ResultadoQdpx;
  let raiz: No;

  beforeAll(async () => {
    pasta = join(temporaria(join(tmpdir(), 'sis-paridade-qdpx-')), 'projeto');
    cpSync(join(PROJETO, 'origem'), join(pasta, 'origem'), { recursive: true });
    copyFileSync(join(PROJETO, 'manifesto.json'), join(pasta, 'manifesto.json'));
    criarBancoDaOrigem(pasta);
    banco = abrirBanco(join(pasta, 'projeto.sqlite'), { somenteLeitura: true });
    // como o trabalho: cópia instantânea aberta só para leitura, os bytes do zip
    const t0 = performance.now();
    const copiaArq = join(pasta, 'copia.sqlite');
    copiaInstantanea(banco, copiaArq);
    const tCopia = performance.now() - t0;
    const copia = abrirBanco(copiaArq, { somenteLeitura: true });
    try {
      const saida = await exportarQdpxDoBanco(copia, { exportadoEm: new Date().toISOString() }, { progresso: () => undefined, cancelado: () => false });
      if (!(saida instanceof Uint8Array)) throw new Error('a exportação foi recusada');
      bytes = saida;
    } finally {
      copia.fechar();
    }
    const tempo = performance.now() - t0;
    r = montarQdpx(banco, lerMarca(banco));
    raiz = lerQde(r.qde);
    const c = r.contagens;
    console.log(
      `[desempenho] QDPX real: ${Math.round(tempo)} ms (cópia ${Math.round(tCopia)} ms), ${Math.round(bytes.length / 1024)} KiB (project.qde ${Math.round(Buffer.byteLength(r.qde) / 1024)} KiB), rss ${Math.round(process.memoryUsage().rss / 1048576)} MiB`,
    );
    console.log(
      `[números] QDPX real: ${c.documentos} documentos (${c.documentosVazios} vazios); ${c.codigos} códigos codificáveis; ${c.aplicacoes} aplicações ` +
        `(${c.citacoesVazias} com citação vazia, ${c.citacoesPorPartes} achadas por partes, ${c.citacoesAusentes} fora do texto, das quais ${c.citacoesFragmentoCurto} pela parte curta; ${c.aplicacoesSemTexto} em texto vazio); ` +
        `${c.selecoes} seleções (${c.selecoesTrecho} por citação, ${c.selecoesInteiro} do documento inteiro); ${c.codificacoes} codificações; ${c.guidsGravadosIgnorados} GUIDs guardados trocados`,
    );
  }, 300_000);
  afterAll(() => banco?.fechar());

  test('documentos = comentários elegíveis; duas montagens dão o mesmo project.qde', () => {
    const elegiveis = (banco.prepare("SELECT count(*) AS n FROM comentario WHERE exclusao = ''").get() as { n: number }).n;
    expect(r.contagens.documentos).toBe(elegiveis);
    expect(todos(raiz, 'TextSource')).toHaveLength(elegiveis);
    expect(montarQdpx(banco, lerMarca(banco)).qde).toBe(r.qde);
  });

  test('toda seleção cabe no texto (0 ≤ ini ≤ fim ≤ total); GUIDs e nomes de código únicos (contagens, sem imprimir)', () => {
    const pontos = new Map(r.fontes.map((f) => [f.nome.slice(0, -'.txt'.length), pontosAte(f.texto, f.texto.length)]));
    let foraDoTexto = 0;
    let selecoes = 0;
    for (const d of todos(raiz, 'TextSource')) {
      const total = pontos.get(d.atributos.guid!)!;
      for (const s of filhos(d, 'PlainTextSelection')) {
        selecoes++;
        const ini = Number(s.atributos.startPosition);
        const fim = Number(s.atributos.endPosition);
        if (!(Number.isInteger(ini) && Number.isInteger(fim) && 0 <= ini && ini <= fim && fim <= total)) foraDoTexto++;
      }
    }
    const definidos = [...r.qde.matchAll(/ guid="([^"]+)"/g)].map((m) => m[1]!);
    const guidsRepetidos = definidos.length - new Set(definidos).size;
    const nomes = todos(raiz, 'Code').map((c) => chaveNome(c.atributos.name!));
    const nomesRepetidos = nomes.length - new Set(nomes).size;
    console.log(`[números] conferências: ${selecoes} seleções, ${foraDoTexto} fora do texto; ${definidos.length} GUIDs, ${guidsRepetidos} repetidos; ${nomes.length} códigos, ${nomesRepetidos} nomes repetidos`);
    expect(foraDoTexto).toBe(0);
    expect(guidsRepetidos).toBe(0);
    expect(nomesRepetidos).toBe(0);
  });

  test('reticências: quantas das citações que não se acham exatas se resolvem pelas partes (só números)', () => {
    const linhas = banco
      .prepare("SELECT a.citacao, c.texto FROM aplicacao a JOIN comentario c ON c.video = a.video AND c.id = a.comentario JOIN codigo k ON k.id = a.codigo WHERE a.ativa = 1 AND k.ativo = 1 AND a.codigo <> 'SEM' AND c.exclusao = ''")
      .all() as { citacao: string; texto: string }[];
    const n = { naoExatas: 0, comReticencias: 0, partes: 0, curta: 0, ausente: 0, acima80: 0 };
    for (const l of linhas) {
      if (l.citacao === '') continue;
      const lf = paraLF(l.texto).texto;
      if (lf === '' || lf.includes(l.citacao.replace(/\r\n?/g, '\n'))) continue;
      n.naoExatas++;
      if (/…|\.{3,}/.test(l.citacao)) n.comReticencias++;
      const total = pontosAte(lf, lf.length);
      const t = trechoDaCitacao(lf, l.citacao, total);
      if (t.como === 'partes') {
        n.partes++;
        if (t.fim - t.ini > 0.8 * total) n.acima80++;
      } else if (t.como === 'curta') n.curta++;
      else n.ausente++;
    }
    console.log(
      `[números] reticências: ${n.naoExatas} citações não exatas (${n.comReticencias} com reticências): ${n.partes} resolvidas pelas partes (${n.acima80} cobrem mais de 80% do documento), ` +
        `${n.curta} na regra da parte curta, ${n.ausente} continuam fora do texto`,
    );
    expect(n.partes).toBe(r.contagens.citacoesPorPartes);
    expect(n.curta).toBe(r.contagens.citacoesFragmentoCurto);
  });

  test('caracteres estranhos nos textos reais: quantos comentários elegíveis têm cada um (só números)', () => {
    const textos = (banco.prepare("SELECT texto FROM comentario WHERE exclusao = ''").all() as { texto: string }[]).map((x) => x.texto);
    const tem = (cp: number) => (t: string) => t.includes(String.fromCodePoint(cp));
    const temFaixa = (de: number, ate: number) => (t: string) => [...t].some((ch) => ch.codePointAt(0)! >= de && ch.codePointAt(0)! <= ate);
    const classes: [string, (t: string) => boolean][] = [
      ['CRLF', (t) => t.includes('\r\n')],
      ['CR sozinho', (t) => /\r(?!\n)/.test(t)],
      ['acento decomposto (U+0300 a U+036F)', temFaixa(0x300, 0x36f)],
      ['NBSP (U+00A0)', tem(0xa0)],
      ['tabulação', tem(0x9)],
      ['largura zero (U+200B)', tem(0x200b)],
      ['ZWJ (U+200D)', tem(0x200d)],
      ['separador de linha ou parágrafo (U+2028, U+2029)', (t) => tem(0x2028)(t) || tem(0x2029)(t)],
      ['seletor de variação (U+FE0E, U+FE0F)', (t) => tem(0xfe0e)(t) || tem(0xfe0f)(t)],
      ['tom de pele (U+1F3FB a U+1F3FF)', temFaixa(0x1f3fb, 0x1f3ff)],
      ['bandeira (indicadores regionais)', temFaixa(0x1f1e6, 0x1f1ff)],
      ['espaço no começo', (t) => /^\s/.test(t)],
      ['espaço no fim', (t) => /\s$/.test(t)],
      ['linhas em branco seguidas', (t) => /\n[ \t]*\n[ \t]*\n/.test(paraLF(t).texto)],
      ['termina com LF', (t) => paraLF(t).texto.endsWith('\n')],
      ['começa com U+FEFF', (t) => t.charCodeAt(0) === 0xfeff],
      ['vazio', (t) => paraLF(t).texto === ''],
    ];
    const linha = classes.map(([nome, f]) => `${nome}: ${textos.filter(f).length}`).join('; ');
    console.log(`[números] caracteres estranhos em ${textos.length} textos elegíveis: ${linha}`);
    expect(textos.length).toBe(r.contagens.documentos);
  });

  test('nenhum valor do XML fora do livro de códigos contém texto de comentário ou citação (conta, sem imprimir)', () => {
    const guidOuNumero = /^(?:[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}|internal:\/\/[0-9A-F-]{36}\.txt|-?\d+|true|false)$/;
    // os nomes que vêm do livro (códigos, supercategorias e as variantes R17) ficam de fora: uma citação curta pode ser
    // uma palavra do nome de um código (no real, uma citação de 10 caracteres está dentro de um nome de código e da
    // variante R17 dele), e isso não é texto de comentário no arquivo
    const livro = banco.prepare('SELECT nome, supercategoria FROM codigo').all() as { nome: string; supercategoria: string }[];
    const doLivro = new Set(livro.flatMap((c) => [c.nome, `${c.nome} (R17)`, c.supercategoria]));
    const vs = [...new Set(valores(raiz))].filter((v) => !guidOuNumero.test(v) && !doLivro.has(v) && v.length >= 8);
    const textos = (banco.prepare('SELECT texto FROM comentario').all() as { texto: string }[]).map((x) => x.texto);
    const citacoes = (banco.prepare("SELECT citacao FROM aplicacao WHERE citacao <> ''").all() as { citacao: string }[]).map((x) => x.citacao);
    const proibidos = [...new Set([...textos, ...citacoes].map((t) => t.replace(/\r\n?/g, '\n')).filter((t) => t.length >= 8))];
    const achados = proibidos.filter((t) => vs.some((v) => v.includes(t))).length;
    const noLivro = proibidos.filter((t) => [...doLivro].some((v) => v.includes(t))).length;
    console.log(`[números] conferência de texto: ${vs.length} valores do XML fora do livro x ${proibidos.length} textos e citações: ${achados} achados (${noLivro} dentro de nomes do livro)`);
    expect(achados).toBe(0);
  });
});
