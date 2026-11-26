// Paridade com os dados reais da pesquisa. Pulado quando SISTEMICA_DADOS_REAIS não está definida
// (CI). Os dados reais nunca entram no repositório; o teste só lê e só confere números.
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { lerCorpus } from '../../src/origem/corpus';
import { estatisticas } from '../../src/origem/estatisticas';
import { lerMestre } from '../../src/origem/mestre';
import { resolverMomentos } from '../../src/origem/momentos';
import { caminhosDaPesquisa } from '../../src/origem/preparar';
import { localizarCitacao } from '../../src/origem/texto';
import { lerTranscricao } from '../../src/origem/transcricao';

const R = process.env.SISTEMICA_DADOS_REAIS;

describe.skipIf(!R)('paridade com os dados reais', () => {
  const c = caminhosDaPesquisa(R ?? '');
  const registros = () => lerMestre(c.mestre);
  const transcricoes = () => ({ L: lerTranscricao(c.transcricao.L, 'L'), E: lerTranscricao(c.transcricao.E, 'E') });

  test('números iguais aos entregues ao especialista', () => {
    expect(path.isAbsolute(c.mestre)).toBe(true);
    expect(estatisticas(registros())).toEqual({
      comentarios: 4335,
      porVideo: { L: 2227, E: 2108 },
      aplicacoes: 7937,
      paresDistintos: 7916,
      comR17: 216,
      comDuvida: 472,
      comMomento: 735,
      seisOuMais: 118,
    });
  });

  test('1.066 momentos, 2 não casam (E C2067 e E C2174)', () => {
    const t = transcricoes();
    let total = 0;
    const naoCasados: string[] = [];
    for (const r of registros()) {
      const resolvidos = resolverMomentos(r.momento_video, t[r.video]);
      total += resolvidos.length;
      if (resolvidos.some((x) => !x.casou)) naoCasados.push(`${r.video} ${r.id}`);
    }
    expect(total).toBe(1066);
    expect(naoCasados.sort()).toEqual(['E C2067', 'E C2174']);
  });

  test('7.425 citações de fonte comentário: 6.281 exatas não vazias, 585 por partes, 559 vazias (SEM)', () => {
    const texto = new Map(lerCorpus(c.corpus).map((x) => [`${x.video} ${x.id}`, x.texto]));
    const n = { total: 0, exata: 0, partes: 0, vazia: 0, outra: 0 };
    let vaziasSaoSem = true;
    for (const r of registros()) {
      const t = texto.get(`${r.video} ${r.id}`);
      expect(t, `${r.video} ${r.id} sem comentário no corpus`).toBeDefined();
      for (const a of r.codigos) {
        if (a.fonte !== 'comentário') continue;
        n.total++;
        if (a.citacao === '') {
          n.vazia++;
          if (a.codigo !== 'SEM') vaziasSaoSem = false;
        } else if (t!.includes(a.citacao)) n.exata++;
        else if (localizarCitacao(t!, a.citacao).length > 1) n.partes++;
        else n.outra++;
      }
    }
    expect(n).toEqual({ total: 7425, exata: 6281, partes: 585, vazia: 559, outra: 0 });
    expect(vaziasSaoSem).toBe(true);
  });

  test('segmentos: L 184, E 941', () => {
    const t = transcricoes();
    expect(t.L).toHaveLength(184);
    expect(t.E).toHaveLength(941);
  });

  test('corpus: 4.590 comentários, 255 excluídos, 4.335 elegíveis', () => {
    const corpus = lerCorpus(c.corpus);
    const elegiveis = corpus.filter((x) => x.exclusao === '');
    expect(corpus).toHaveLength(4590);
    expect(corpus.length - elegiveis.length).toBe(255);
    expect(elegiveis).toHaveLength(4335);
    expect(elegiveis.filter((x) => x.video === 'L')).toHaveLength(2227);
    expect(elegiveis.filter((x) => x.video === 'E')).toHaveLength(2108);
    const chaves = new Set(elegiveis.map((x) => `${x.video} ${x.id}`));
    expect(registros().every((r) => chaves.has(`${r.video} ${r.id}`))).toBe(true);
  });
});
