// Núcleo de análise com os dados reais, num banco criado numa cópia da origem (nunca na pasta da pesquisa). Pulado sem
// SISTEMICA_DADOS_REAIS. Só imprime números; nenhum texto de comentário.
import { copyFileSync, cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import type { CodigoInfo, LinhaTabela } from '../../src/compartilhado/tipos';
import { abrirBanco, type Banco } from '../../src/main/db/abrir';
import { codigosComContagem, linhasTabela } from '../../src/main/db/consultas';
import { criarBancoDaOrigem } from '../../src/main/db/criar';
import { atoresMaisCitados } from '../../src/renderer/analise/atores';
import { numerosChave, porCategoria, porEstado, porSupercategoria, posicaoPorVideo } from '../../src/renderer/analise/contagens';
import { contagemPorComentario } from '../../src/renderer/analise/cruzamentos';
import { indexar } from '../../src/renderer/analise/indice';
import { origemPorVideo } from '../../src/renderer/analise/origem';
import { RECORTE_PADRAO } from '../../src/renderer/analise/recorte';
import { linhaDoTempoDoVideo, porData } from '../../src/renderer/analise/tempo';

const R = process.env.SISTEMICA_DADOS_REAIS;
const PROJETO = R ? join(R, 'app', 'projeto-teste') : '';
const pronto = !!R && existsSync(join(PROJETO, 'origem', 'grupos-verificar.json'));

describe.skipIf(!pronto)('núcleo de análise com os dados reais', () => {
  const raiz = pronto ? mkdtempSync(join(tmpdir(), 'sis-paridade-analise-')) : '';
  const pasta = join(raiz, 'projeto');
  let b: Banco;
  let linhas: LinhaTabela[];
  let livro: CodigoInfo[];
  afterAll(() => {
    b?.fechar();
    if (raiz) rmSync(raiz, { recursive: true, force: true });
  });

  const n = (sql: string) => (b.prepare(sql).get() as { n: number }).n;

  test('cria o banco numa cópia da origem e lê as linhas', () => {
    cpSync(join(PROJETO, 'origem'), join(pasta, 'origem'), { recursive: true });
    copyFileSync(join(PROJETO, 'manifesto.json'), join(pasta, 'manifesto.json'));
    criarBancoDaOrigem(pasta);
    b = abrirBanco(join(pasta, 'projeto.sqlite'));
    linhas = linhasTabela(b);
    livro = codigosComContagem(b);
  });

  test('números-chave: 4.335 (2.227 + 2.108), 735 com momento, 216 com R17, 12 só com R17, 118 com 6 ou mais', () => {
    const com = indexar(linhas, livro, RECORTE_PADRAO);
    const sem = indexar(linhas, livro, { ...RECORTE_PADRAO, comR17: false });
    const k = numerosChave(com);
    expect(k.comentarios).toBe(4335);
    expect(k.porVideo).toEqual({ L: 2227, E: 2108 });
    expect(k.comMomento.n).toBe(735);
    expect(linhas.filter((l) => l.codigos.some((c) => c.camada === 'r17')).length).toBe(216);
    // os mesmos 216 pelo núcleo: linhas com alguma categoria vinda da camada r17
    expect(com.catsR17.filter((c) => c.length > 0).length).toBe(216);
    expect(sem.catsR17.filter((c) => c.length > 0).length).toBe(0);
    expect(k.comTema.n - numerosChave(sem).comTema.n).toBe(12);
    const seis = contagemPorComentario(com).linhas.filter((l) => Number(l.id) >= 6).reduce((s, l) => s + l.valores[2]!, 0);
    expect(seis).toBe(118);

    const semTemaSql = n(
      `SELECT count(*) AS n FROM comentario c WHERE c.exclusao = '' AND NOT EXISTS
         (SELECT 1 FROM aplicacao a WHERE a.video = c.video AND a.comentario = c.id AND a.ativa = 1 AND a.codigo <> 'SEM')`,
    );
    expect(k.comentarios - k.comTema.n).toBe(semTemaSql);
    console.log(
      `comTema ${k.comTema.n} (${k.comTema.pct!.toFixed(1)}%); sem tema ${semTemaSql}; sem R17: comTema ${numerosChave(sem).comTema.n}; ` +
        `temasNasDuas ${k.temasNasDuas.n} de ${k.temasNasDuas.de} (sem R17: ${numerosChave(sem).temasNasDuas.n} de ${numerosChave(sem).temasNasDuas.de}); ` +
        `revisados ${k.revisados.n} de ${k.revisados.de}`,
    );
    // a tela de exemplo mostra "11 de 33": é a regra do contrato 2.6 sem R17; com R17 (o padrão) entra BATCULT
    expect(k.temasNasDuas).toEqual({ n: 12, de: 33 });
    expect(numerosChave(sem).temasNasDuas).toEqual({ n: 11, de: 33 });
  });

  test('categorias iguais ao SQL (pares distintos sem SEM, elegíveis) e a soma também', () => {
    const ix = indexar(linhas, livro, RECORTE_PADRAO);
    const sql = new Map(
      (
        b
          .prepare(
            `SELECT a.codigo, a.video, count(*) AS n FROM (SELECT DISTINCT video, comentario, codigo FROM aplicacao WHERE ativa = 1 AND codigo <> 'SEM') a
             JOIN comentario c ON c.video = a.video AND c.id = a.comentario WHERE c.exclusao = '' GROUP BY a.codigo, a.video`,
          )
          .all() as { codigo: string; video: string; n: number }[]
      ).map((r) => [`cat:${r.codigo}:${r.video}`, r.n]),
    );
    const cats = porCategoria(ix);
    expect(cats).toHaveLength(33);
    for (const c of cats) expect([c.id, c.L, c.E]).toEqual([c.id, sql.get(`${c.id}:L`) ?? 0, sql.get(`${c.id}:E`) ?? 0]);
    const pares = n(
      `SELECT count(*) AS n FROM (SELECT DISTINCT a.video, a.comentario, a.codigo FROM aplicacao a JOIN comentario c ON c.video = a.video AND c.id = a.comentario
       WHERE a.ativa = 1 AND a.codigo <> 'SEM' AND c.exclusao = '')`,
    );
    expect(cats.reduce((s, c) => s + c.total, 0)).toBe(pares);
    console.log(`pares distintos sem SEM: ${pares}`);
  });

  test('tempo do índice e de todas as contas do Painel com as 4.335 linhas; números agregados das janelas', () => {
    indexar(linhas, livro, RECORTE_PADRAO); // aquecimento
    const t0 = performance.now();
    const ix = indexar(linhas, livro, RECORTE_PADRAO);
    const t1 = performance.now();
    numerosChave(ix);
    porSupercategoria(ix);
    porCategoria(ix);
    posicaoPorVideo(ix);
    porEstado(ix);
    atoresMaisCitados(ix, 8);
    const t2 = performance.now();
    const o = origemPorVideo(ix);
    const tl = [linhaDoTempoDoVideo(ix, 'L'), linhaDoTempoDoVideo(ix, 'E')];
    const dias = porData(ix, 'dia');
    const t3 = performance.now();
    console.log(
      `indexar ${(t1 - t0).toFixed(1)} ms; Painel (números, supercategorias, categorias, posição, estado, atores) ${(t2 - t1).toFixed(1)} ms; ` +
        `origem + linhas do tempo + datas ${(t3 - t2).toFixed(1)} ms`,
    );
    console.log(
      `origem: ${o.paises.length} países reconhecidos (${o.paises.reduce((s, p) => s + p.total, 0)} contagens), outros ${o.outros.total} comentários ` +
        `(${o.outros.escritos.length} formas), sem origem ${o.semOrigem.total}; minutos L ${tl[0]!.length}, E ${tl[1]!.length}; ` +
        `dias ${dias.pontos.length}, sem data ${dias.semData}`,
    );
    expect(t2 - t0).toBeLessThan(300);
    expect(o.semOrigem.total + linhas.filter((l) => l.origem.trim() !== '').length).toBe(4335);
    // nenhuma sigla de duas letras sobra em "Outros": UF vira Brasil, o resto é código ISO
    expect(o.outros.escritos.filter((e) => /^[A-Za-z]{2}$/.test(e.texto.trim())).map((e) => e.texto)).toEqual([]);
    expect(dias.semData).toBe(0);
    expect(dias.pontos.reduce((s, p) => s + p.total, 0)).toBe(4335);
  });
});
