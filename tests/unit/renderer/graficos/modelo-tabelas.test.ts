import { describe, expect, test } from 'vitest';
import type { AtorInfo, LinhaTabela } from '../../../../src/compartilhado/tipos';
import { indexar } from '../../../../src/renderer/analise/indice';
import { porCategoria, porSupercategoria } from '../../../../src/renderer/analise/contagens';
import { SEM_PAIS } from '../../../../src/renderer/analise/atores';
import { matriz } from '../../../../src/renderer/analise/coocorrencia';
import { OUTROS_ORIGEM, SEM_ORIGEM } from '../../../../src/renderer/analise/origem';
import {
  ANALISE_INICIAL,
  ANALISES,
  barrasPosicaoPorCategoria,
  colunaDoVideo,
  comoAlvos,
  linhasContagemDuplas,
  linhasDuplas,
  linhasOrigemDuplas,
  listaDaSelecao,
  colunaVideoClicada,
  posicaoDaColunaVideo,
  selecaoDaCelula,
  tabelaAtoresPorPais,
  tabelaContagem,
  tabelaCruzada,
  tabelaDaMatriz,
  tabelaExportavel,
  tabelaExportavelAtores,
  tabelaOrigem,
} from '../../../../src/renderer/graficos/modeloTabelas';
import { esquema, LIVRO, linhasBase, recorte } from '../analise/apoio';

const ORIGENS: Record<string, string> = { L1: 'BR (bandeira)', L2: 'BR (bandeira); AR (bandeira)', L3: 'Bahia (declarado)', E1: 'AR (bandeira)' };
const ATORES: Record<string, string[]> = { L1: ['Ana', 'Bruno'], L2: ['Ana'], E1: ['Carla'], E2: ['Ana'], E4: ['Desconhecido'] };
const INFO: AtorInfo[] = [
  { ator: 'Ana', pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao' },
  { ator: 'Bruno', pais: 'Brasil', tipo: 'partido', fonte: 'pesquisador' },
  { ator: 'Carla', pais: 'Argentina', tipo: 'governo', fonte: 'sugestao' },
];
const linhas = (): LinhaTabela[] => linhasBase().map((l) => ({ ...l, origem: ORIGENS[l.id] ?? '', atores: ATORES[l.id] ?? [] }));
const ix = (p = {}) => indexar(linhas(), LIVRO, recorte(p));
const ids = (ls: { id: string }[]) => ls.map((l) => l.id);

describe('as análises', () => {
  test('nove, a de categorias primeiro, cada uma com título e "i"', () => {
    expect(ANALISES.map((a) => a.id)).toEqual([
      'categoria-video', 'categoria-posicao', 'categoria-ironia', 'categoria-camada', 'super-video', 'coocorrencia', 'atores-pais', 'origem-video', 'contagem',
    ]);
    expect(ANALISE_INICIAL).toBe('categoria-video');
    for (const a of ANALISES) {
      expect(a.titulo.length).toBeGreaterThan(3);
      expect(a.info.length).toBeGreaterThan(40);
    }
    expect(new Set(ANALISES.map((a) => a.titulo)).size).toBe(9);
  });
});

describe('tabelaCruzada', () => {
  test('categoria × vídeo: contagem e % sobre os elegíveis do próprio vídeo; a última linha é a base', () => {
    const t = tabelaCruzada(ix(), 'categoria', 'video');
    expect(t.primeira).toBe('Categoria');
    expect(t.colunas).toEqual([{ rotulo: 'Laje', pct: true }, { rotulo: 'Eduardo', pct: true }, { rotulo: 'Os dois', pct: true }]);
    expect(t.linhas[0]).toEqual({ id: 'cat:A1', rotulo: 'Apoio', celulas: [{ valor: 2, pct: 40 }, { valor: 1, pct: 25 }, { valor: 3, pct: (3 / 9) * 100 }] });
    expect(t.rodape).toEqual({ id: 'base', rotulo: 'Todos os comentários do recorte', celulas: [{ valor: 5, pct: 100 }, { valor: 4, pct: 100 }, { valor: 9, pct: 100 }] });
  });

  test('as porcentagens são as do núcleo (as mesmas do Painel), categoria e supercategoria', () => {
    const x = ix({ video: 'E' });
    const cat = tabelaCruzada(x, 'categoria', 'video');
    porCategoria(x).forEach((c, i) => expect(cat.linhas[i]!.celulas).toEqual([{ valor: c.E, pct: c.pctE }]));
    const sup = tabelaCruzada(ix(), 'supercategoria', 'video');
    porSupercategoria(ix()).forEach((s, i) => expect(sup.linhas[i]!.celulas.map((c) => c.pct)).toEqual([s.pctL, s.pctE, s.pctTotal]));
  });

  test('um vídeo no recorte: uma coluna; base 0 nunca vira NaN', () => {
    const t = tabelaCruzada(ix({ video: 'L' }), 'categoria', 'video');
    expect(t.colunas.map((c) => c.rotulo)).toEqual(['Laje']);
    expect(t.rodape!.celulas).toEqual([{ valor: 5, pct: 100 }]);
    const vazio = tabelaCruzada(indexar([], LIVRO, recorte()), 'categoria', 'video');
    expect(vazio.rodape!.celulas).toEqual([{ valor: 0, pct: null }, { valor: 0, pct: null }, { valor: 0, pct: null }]);
    expect(vazio.linhas[0]!.celulas.every((c) => c.pct === null)).toBe(true);
  });

  test('categoria × posição e × ironia: % sobre o total da linha (a coluna Total não tem %); base = todos os comentários', () => {
    const p = tabelaCruzada(ix(), 'categoria', 'posicao');
    expect(p.colunas.map((c) => [c.rotulo, c.pct])).toEqual([['Alinhado', true], ['Contrário', true], ['Indeterminado', true], ['Total', false]]);
    expect(p.linhas.find((l) => l.id === 'cat:B1')!.celulas.map((c) => [c.valor, c.pct])).toEqual([[1, 50], [1, 50], [0, 0], [2, null]]);
    expect(p.rodape!.celulas.map((c) => c.valor)).toEqual([4, 2, 3, 9]);
    const i = tabelaCruzada(ix(), 'categoria', 'ironia');
    expect(i.rodape!.celulas.map((c) => c.valor)).toEqual([1, 1, 7, 9]);
    // categoria sem comentários no recorte: base 0, "sem dados"
    const so = tabelaCruzada(ix({ video: 'L' }), 'categoria', 'posicao');
    expect(so.linhas.find((l) => l.id === 'cat:C1')!.celulas.map((c) => c.pct)).toEqual([null, null, null, null]);
  });

  test('categoria × camada: literal, R17 e total, sem porcentagem nem base (as camadas se sobrepõem)', () => {
    const c = tabelaCruzada(ix(), 'categoria', 'camada');
    expect(c.colunas.map((x) => [x.rotulo, x.pct])).toEqual([['Literal', false], ['R17', false], ['Total', false]]);
    expect(c.linhas.find((l) => l.id === 'cat:B1')!.celulas.map((x) => x.valor)).toEqual([1, 1, 2]);
    expect(c.rodape).toBeNull();
  });

  test('segue o esquema: as linhas são as supercategorias e grupos do recorte', () => {
    const g = tabelaCruzada(ix({ esquema: esquema([{ id: 'g', nome: 'Campo', modo: 'agrupar', codigos: ['A2', 'B1'] }]) }), 'supercategoria', 'video');
    expect(g.primeira).toBe('Supercategoria');
    expect(g.linhas.find((l) => l.id === 'grupo:g')!.celulas.map((c) => c.valor)).toEqual([2, 1, 3]);
  });
});

describe('contagem por comentário e origem', () => {
  test('contagem: % sobre o total da coluna; a última linha soma (cada comentário uma vez)', () => {
    const t = tabelaContagem(ix());
    expect(t.primeira).toBe('Categorias no comentário');
    expect(t.linhas.map((l) => l.rotulo)).toEqual(['0', '1', '2', '3']);
    expect(t.linhas[0]!.celulas).toEqual([{ valor: 2, pct: 40 }, { valor: 1, pct: 25 }, { valor: 3, pct: (3 / 9) * 100 }]);
    expect(t.rodape).toEqual({ id: 'total', rotulo: 'Total de comentários', celulas: [{ valor: 5, pct: 100 }, { valor: 4, pct: 100 }, { valor: 9, pct: 100 }] });
  });

  test('origem: países, "Outros (como escrito)" e "Sem origem"; um comentário conta uma vez por país; base no rodapé', () => {
    const t = tabelaOrigem(ix());
    expect(t.primeira).toBe('Origem declarada');
    expect(t.linhas.map((l) => [l.id, l.celulas.map((c) => c.valor)])).toEqual([
      ['Argentina', [1, 1, 2]],
      ['Brasil', [2, 0, 2]],
      [OUTROS_ORIGEM, [1, 0, 1]],
      [SEM_ORIGEM, [2, 3, 5]],
    ]);
    expect(t.linhas[1]!.celulas[0]).toEqual({ valor: 2, pct: 40 });
    expect(t.rodape!.celulas.map((c) => c.valor)).toEqual([5, 4, 9]);
    expect(tabelaOrigem(ix({ video: 'E' })).colunas.map((c) => c.rotulo)).toEqual(['Eduardo']);
  });
});

describe('exportar', () => {
  test('colunas de contagem e de % (só onde há), linhas e a base; % com uma casa; sem dados no lugar de NaN', () => {
    const e = tabelaExportavel(tabelaCruzada(ix(), 'categoria', 'video'));
    expect(e.colunas).toEqual(['Categoria', 'Laje', 'Laje (%)', 'Eduardo', 'Eduardo (%)', 'Os dois', 'Os dois (%)']);
    expect(e.linhas[0]).toEqual(['Apoio', 2, 40, 1, 25, 3, 33.3]);
    expect(e.linhas.at(-1)).toEqual(['Todos os comentários do recorte', 5, 100, 4, 100, 9, 100]);
    const p = tabelaExportavel(tabelaCruzada(ix(), 'categoria', 'posicao'));
    expect(p.colunas).toEqual(['Categoria', 'Alinhado', 'Alinhado (%)', 'Contrário', 'Contrário (%)', 'Indeterminado', 'Indeterminado (%)', 'Total']);
    expect(tabelaExportavel(tabelaCruzada(ix({ video: 'L' }), 'categoria', 'posicao')).linhas.find((l) => l[0] === 'Fé')).toEqual(['Fé', 0, 'sem dados', 0, 'sem dados', 0, 'sem dados', 0]);
    const c = tabelaExportavel(tabelaCruzada(ix(), 'categoria', 'camada'));
    expect(c.colunas).toEqual(['Categoria', 'Literal', 'R17', 'Total']);
    expect(c.linhas).toHaveLength(5);
  });

  test('a matriz: uma linha por categoria, a diagonal é a contagem da categoria', () => {
    const e = tabelaDaMatriz(matriz(ix()));
    expect(e.colunas).toEqual(['Categoria', 'Apoio', 'Ataque', 'Eleição', 'Voto', 'Fé']);
    expect(e.linhas[0]).toEqual(['Apoio', 3, 1, 0, 0, 0]);
    expect(e.linhas[1]).toEqual(['Ataque', 1, 2, 1, 0, 1]);
  });
});

describe('atores por país', () => {
  test('uma linha por país (união) seguida dos atores dele; "Sem país" por último', () => {
    const t = tabelaAtoresPorPais(ix(), INFO);
    expect(t.colunas).toEqual(['Laje', 'Eduardo', 'Os dois']);
    expect(t.linhas.map((l) => [l.nivel, l.rotulo, l.valores])).toEqual([
      ['pais', 'Brasil', [2, 1, 3]],
      ['ator', 'Ana', [2, 1, 3]],
      ['ator', 'Bruno', [1, 0, 1]],
      ['pais', 'Argentina', [0, 1, 1]],
      ['ator', 'Carla', [0, 1, 1]],
      ['pais', SEM_PAIS, [0, 1, 1]],
      ['ator', 'Desconhecido', [0, 1, 1]],
    ]);
    const ana = t.linhas.find((l) => l.rotulo === 'Ana')!;
    expect(ana.tipo).toBe('Pessoa');
    expect(ana.temas).toBe('Apoio (2), Ataque (1), Voto (1)');
    expect(t.linhas[0]!.tipo).toBe('');
    expect(tabelaAtoresPorPais(ix({ video: 'E' }), INFO).colunas).toEqual(['Eduardo']);
  });

  test('exportar: país, ator, tipo, contagens e temas; a linha do país não tem ator', () => {
    const e = tabelaExportavelAtores(tabelaAtoresPorPais(ix(), INFO));
    expect(e.colunas).toEqual(['País', 'Ator', 'Tipo', 'Laje', 'Eduardo', 'Os dois', 'Temas mais ligados']);
    expect(e.linhas[0]).toEqual(['Brasil', '', '', 2, 1, 3, '']);
    expect(e.linhas[1]).toEqual(['Brasil', 'Ana', 'Pessoa', 2, 1, 3, 'Apoio (2), Ataque (1), Voto (1)']);
  });
});

describe('gráficos', () => {
  test('barras duplas na ordem do livro, no mesmo número das linhas da tabela', () => {
    const c = linhasDuplas(ix(), 'categoria');
    expect(c.map((l) => l.id)).toEqual(['cat:A1', 'cat:A2', 'cat:B1', 'cat:B2', 'cat:C1']);
    expect(c[0]).toEqual({ id: 'cat:A1', nome: 'Apoio', L: 2, E: 1, pctL: 40, pctE: 25 });
    expect(linhasDuplas(ix(), 'supercategoria')).toHaveLength(3);
  });

  test('posição por categoria: a base de cada barra é o total da categoria', () => {
    const b = barrasPosicaoPorCategoria(ix());
    expect(b.find((x) => x.id === 'cat:B1')).toEqual({ id: 'cat:B1', nome: 'Eleição', A: 1, C: 1, I: 0 });
  });

  test('origem: os países reconhecidos mais citados; contagem: uma barra por nº de categorias', () => {
    expect(linhasOrigemDuplas(ix(), 1).map((l) => l.id)).toEqual(['Argentina']);
    expect(linhasOrigemDuplas(ix()).map((l) => [l.id, l.L, l.E])).toEqual([['Argentina', 1, 1], ['Brasil', 2, 0]]);
    expect(linhasOrigemDuplas(ix())[0]).toMatchObject({ pctL: 20, pctE: 25 });
    const k = linhasContagemDuplas(ix());
    expect(k.map((l) => [l.id, l.nome, l.L, l.E])).toEqual([['0', '0 categorias', 2, 1], ['1', '1 categoria', 2, 2], ['2', '2 categorias', 1, 0], ['3', '3 categorias', 0, 1]]);
  });

  test('a coluna de um vídeo na tabela: Laje 0, Eduardo 1; com um vídeo só, a única', () => {
    expect(colunaDoVideo(ix(), 'L')).toBe(0);
    expect(colunaDoVideo(ix(), 'E')).toBe(1);
    expect(colunaDoVideo(ix({ video: 'E' }), 'E')).toBe(0);
    expect(colunaDoVideo(ix({ video: 'E' }), 'L')).toBeNull();
  });
});

describe('a lista aberta de um clique', () => {
  const x = ix();
  test('célula de uma tabela cruzada: título e comentários', () => {
    const l = listaDaSelecao(x, INFO, { tipo: 'celula', eixo: 'categoria', colunas: 'video', id: 'cat:A1', video: 'L' })!;
    expect(l.titulo).toBe('Apoio: Laje');
    expect(ids(l.linhas)).toEqual(['L1', 'L2']);
    expect(listaDaSelecao(x, INFO, { tipo: 'celula', eixo: 'categoria', colunas: 'posicao', id: 'cat:B1', coluna: 3 })!.titulo).toBe('Eleição: Total');
    expect(listaDaSelecao(x, INFO, { tipo: 'celula', eixo: 'supercategoria', colunas: 'camada', id: 'super:Apoio e ataque', coluna: 1 })!.titulo).toBe('Apoio e ataque: R17');
  });

  test('categoria ou supercategoria que não existe mais no recorte: nulo (a lista fecha)', () => {
    expect(listaDaSelecao(x, INFO, { tipo: 'celula', eixo: 'categoria', colunas: 'video', id: 'cat:ZZ', video: 'L' })).toBeNull();
    expect(listaDaSelecao(x, INFO, { tipo: 'coocorrencia', a: 'cat:A1', b: 'cat:ZZ' })).toBeNull();
    // um vídeo que o recorte deixou de fora
    expect(listaDaSelecao(ix({ video: 'L' }), INFO, { tipo: 'celula', eixo: 'categoria', colunas: 'video', id: 'cat:A1', video: 'E' })).toBeNull();
  });

  test('coocorrência: a célula abre os comentários com as duas; a diagonal, os da categoria', () => {
    expect(ids(listaDaSelecao(x, INFO, { tipo: 'coocorrencia', a: 'cat:A2', b: 'cat:B1' })!.linhas)).toEqual(['E1']);
    expect(listaDaSelecao(x, INFO, { tipo: 'coocorrencia', a: 'cat:A2', b: 'cat:B1' })!.titulo).toBe('Ataque e Eleição');
    const d = listaDaSelecao(x, INFO, { tipo: 'coocorrencia', a: 'cat:A1', b: 'cat:A1' })!;
    expect(d.titulo).toBe('Apoio');
    expect(ids(d.linhas)).toEqual(['L1', 'L2', 'E4']);
  });

  test('país, ator, origem e contagem', () => {
    const p = listaDaSelecao(x, INFO, { tipo: 'pais', pais: 'Brasil', semPais: false })!;
    expect([p.titulo, ids(p.linhas)]).toEqual(['País: Brasil', ['L1', 'L2', 'E2']]);
    const s = listaDaSelecao(x, INFO, { tipo: 'pais', pais: SEM_PAIS, semPais: true })!;
    expect([s.titulo, ids(s.linhas)]).toEqual(['Atores sem país', ['E4']]);
    const a = listaDaSelecao(x, INFO, { tipo: 'ator', ator: 'Ana' })!;
    expect([a.titulo, ids(a.linhas)]).toEqual(['Ator: Ana', ['L1', 'L2', 'E2']]);
    const o = listaDaSelecao(x, INFO, { tipo: 'origem', alvo: 'Argentina', video: 'ambos' })!;
    expect([o.titulo, ids(o.linhas)]).toEqual(['Origem: Argentina', ['L2', 'E1']]);
    const oe = listaDaSelecao(x, INFO, { tipo: 'origem', alvo: 'Argentina', video: 'E' })!;
    expect([oe.titulo, ids(oe.linhas)]).toEqual(['Origem: Argentina — Eduardo', ['E1']]);
    const c = listaDaSelecao(x, INFO, { tipo: 'contagem', k: 1, video: 'L' })!;
    expect([c.titulo, ids(c.linhas)]).toEqual(['1 categoria por comentário — Laje', ['L2', 'L3']]);
    expect(listaDaSelecao(x, INFO, { tipo: 'contagem', k: 2, video: 'ambos' })!.titulo).toBe('2 categorias por comentário');
  });

  test('toda célula da tabela de origem e de contagem abre o número que mostra', () => {
    for (const video of ['ambos', 'L', 'E'] as const) {
      const i = ix({ video });
      for (const l of tabelaOrigem(i).linhas)
        l.celulas.forEach((c, k) => expect([video, l.id, k, listaDaSelecao(i, INFO, { tipo: 'origem', alvo: l.id, video: colunaVideoClicada(i, k) })?.linhas.length ?? 0]).toEqual([video, l.id, k, c.valor]));
      for (const l of tabelaContagem(i).linhas)
        l.celulas.forEach((c, k) => expect([video, l.id, k, listaDaSelecao(i, INFO, { tipo: 'contagem', k: Number(l.id), video: colunaVideoClicada(i, k) })?.linhas.length ?? 0]).toEqual([video, l.id, k, c.valor]));
    }
  });

  test('a lista aberta guarda o vídeo clicado: de Eduardo para "os dois" continua no Eduardo (revisão final da Etapa 3)', () => {
    const soE = ix({ video: 'E' });
    // a única coluna do recorte só Eduardo é a 0; guardada pelo vídeo, não pela posição
    const sel = selecaoDaCelula(soE, 'categoria', 'video', 'cat:A2', 0);
    expect(sel).toEqual({ tipo: 'celula', eixo: 'categoria', colunas: 'video', id: 'cat:A2', video: 'E' });
    const antes = listaDaSelecao(soE, INFO, sel)!;
    const depois = listaDaSelecao(x, INFO, sel)!;
    expect(depois.titulo).toBe('Ataque: Eduardo');
    expect(ids(depois.linhas)).toEqual(ids(antes.linhas));
    expect(depois.linhas.every((l) => l.video === 'E')).toBe(true);
    // origem e contagem também
    const o = { tipo: 'origem' as const, alvo: 'Argentina', video: colunaVideoClicada(soE, 0) };
    expect(listaDaSelecao(x, INFO, o)!.titulo).toBe('Origem: Argentina — Eduardo');
    const c = { tipo: 'contagem' as const, k: 1, video: colunaVideoClicada(soE, 0) };
    expect(listaDaSelecao(x, INFO, c)!.linhas.every((l) => l.video === 'E')).toBe(true);
    // "Os dois" sem os dois vídeos no recorte, ou o outro vídeo: a lista fecha
    expect(posicaoDaColunaVideo(soE, 'ambos')).toBeNull();
    expect(posicaoDaColunaVideo(soE, 'L')).toBeNull();
    expect(listaDaSelecao(soE, INFO, { tipo: 'origem', alvo: 'Argentina', video: 'ambos' })).toBeNull();
    // nas tabelas que não são por vídeo, a posição fica
    expect(selecaoDaCelula(soE, 'categoria', 'posicao', 'cat:B1', 3)).toEqual({ tipo: 'celula', eixo: 'categoria', colunas: 'posicao', id: 'cat:B1', coluna: 3 });
  });

  test('país e ator por vídeo (cada número da tabela abre o que mostra); a lista guarda o vídeo clicado', () => {
    const pe = listaDaSelecao(x, INFO, { tipo: 'pais', pais: 'Brasil', semPais: false, video: 'E' })!;
    expect([pe.titulo, ids(pe.linhas)]).toEqual(['País: Brasil — Eduardo', ['E2']]);
    const al = listaDaSelecao(x, INFO, { tipo: 'ator', ator: 'Ana', video: 'L' })!;
    expect([al.titulo, ids(al.linhas)]).toEqual(['Ator: Ana — Laje', ['L1', 'L2']]);
    for (const video of ['ambos', 'L', 'E'] as const) {
      const i = ix({ video });
      for (const l of tabelaAtoresPorPais(i, INFO).linhas) {
        l.valores.forEach((v, k) => {
          const sel = l.nivel === 'pais'
            ? { tipo: 'pais' as const, pais: l.pais, semPais: l.semPais, video: colunaVideoClicada(i, k) }
            : { tipo: 'ator' as const, ator: l.ator, video: colunaVideoClicada(i, k) };
          expect([video, l.chave, k, listaDaSelecao(i, INFO, sel)?.linhas.length ?? 0]).toEqual([video, l.chave, k, v]);
        });
      }
    }
    // de Eduardo para "os dois": continua no Eduardo; o vídeo que o recorte deixa de fora fecha a lista
    const soE = ix({ video: 'E' });
    const sel = { tipo: 'ator' as const, ator: 'Ana', video: colunaVideoClicada(soE, 0) };
    expect(ids(listaDaSelecao(x, INFO, sel)!.linhas)).toEqual(['E2']);
    expect(listaDaSelecao(ix({ video: 'L' }), INFO, sel)).toBeNull();
  });

  test('país ou ator que some do recorte: nulo (a lista fecha), pelo nome ou por um vídeo', () => {
    const soE = ix({ video: 'E' });
    // Bruno só aparece no Laje
    expect(listaDaSelecao(x, INFO, { tipo: 'ator', ator: 'Bruno' })).not.toBeNull();
    expect(listaDaSelecao(soE, INFO, { tipo: 'ator', ator: 'Bruno' })).toBeNull();
    expect(listaDaSelecao(x, INFO, { tipo: 'ator', ator: 'Bruno', video: 'E' })).toBeNull();
    expect(listaDaSelecao(soE, INFO, { tipo: 'pais', pais: 'Argentina', semPais: false })).not.toBeNull();
    expect(listaDaSelecao(ix({ video: 'L' }), INFO, { tipo: 'pais', pais: 'Argentina', semPais: false })).toBeNull();
    expect(listaDaSelecao(ix({ video: 'L' }), INFO, { tipo: 'pais', pais: SEM_PAIS, semPais: true })).toBeNull();
  });

  test('comoAlvos: vídeo e id, na ordem', () => {
    expect(comoAlvos(listaDaSelecao(x, INFO, { tipo: 'ator', ator: 'Ana' })!.linhas)).toEqual([
      { video: 'L', id: 'L1' }, { video: 'L', id: 'L2' }, { video: 'E', id: 'E2' },
    ]);
  });
});
