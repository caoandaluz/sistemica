// O núcleo de análise (interface) sobre as linhas do banco do projeto fictício: os excluídos ficam fora de tudo.
import { afterAll, describe, expect, test } from 'vitest';
import { codigosComContagem, linhasTabela } from '../../../src/main/db/consultas';
import { numerosChave, porCategoria } from '../../../src/renderer/analise/contagens';
import { indexar } from '../../../src/renderer/analise/indice';
import { RECORTE_PADRAO } from '../../../src/renderer/analise/recorte';
import { limparProjetos, novoProjeto } from './projeto-teste';

afterAll(limparProjetos);

describe('projeto fictício: os excluídos ficam fora de tudo', () => {
  test('só os elegíveis entram; aplicação num excluído não conta; categorias iguais à contagem SQL sem SEM', () => {
    const { banco } = novoProjeto();
    const excluidos = banco.prepare("SELECT video, id FROM comentario WHERE exclusao <> ''").all() as { video: string; id: string }[];
    expect(excluidos.length).toBeGreaterThan(0);
    // uma aplicação ativa num comentário excluído (direto no banco de teste): não pode aparecer em nenhuma conta
    const ex = excluidos[0]!;
    banco
      .prepare("INSERT INTO aplicacao (id, video, comentario, codigo, fonte, camada, proveniencia) VALUES (5000000, ?, ?, 'APOIO-OBRA', 'comentario', 'literal', 'teste')")
      .run(ex.video, ex.id);

    const linhas = linhasTabela(banco);
    const livro = codigosComContagem(banco);
    const ix = indexar(linhas, livro, RECORTE_PADRAO);
    const total = (banco.prepare("SELECT count(*) AS n FROM comentario WHERE exclusao = ''").get() as { n: number }).n;
    expect(numerosChave(ix).comentarios).toBe(total);
    expect(linhas.some((l) => excluidos.some((e) => e.video === l.video && e.id === l.id))).toBe(false);

    const sql = new Map(
      (
        banco
          .prepare(
            `SELECT a.codigo, count(*) AS n FROM (SELECT DISTINCT video, comentario, codigo FROM aplicacao WHERE ativa = 1 AND codigo <> 'SEM') a
             JOIN comentario c ON c.video = a.video AND c.id = a.comentario WHERE c.exclusao = '' GROUP BY a.codigo`,
          )
          .all() as { codigo: string; n: number }[]
      ).map((r) => [`cat:${r.codigo}`, r.n]),
    );
    for (const c of porCategoria(ix)) expect([c.id, c.total]).toEqual([c.id, sql.get(c.id) ?? 0]);
    // (Tarefa 13) a contagem do livro também deixa de fora o excluído: é a mesma do índice, das linhas da Tabela e de livro.exemplos
    const apoio = porCategoria(ix).find((c) => c.id === 'cat:APOIO-OBRA')!;
    expect(livro.find((c) => c.id === 'APOIO-OBRA')!.comentarios).toBe(apoio.total);
  });
});

