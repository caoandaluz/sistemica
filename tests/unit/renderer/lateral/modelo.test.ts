import { describe, expect, test } from 'vitest';
import { indexar } from '../../../../src/renderer/analise/indice';
import {
  barrasDeOrigem,
  barrasDePosicao,
  entradaDeBolhas,
  gruposDeBolhas,
  itensDeBolhas,
  linhasDeOrigem,
  linhasLxE,
  listaDeBolhas,
  listaDeDatas,
  listaDeLxE,
  listaDeOrigem,
  listaDePosicao,
  pontosDeDatas,
  resumoDaCategoria,
  tabelaDeBolhas,
  tabelaDeDatas,
  tabelaDeLxE,
  tabelaDeOrigem,
  tabelaDePosicao,
} from '../../../../src/renderer/lateral/modelo';
import { linha } from '../linhas-teste';
import { esquema, LIVRO, linhasBase, recorte } from '../analise/apoio';

// linhasBase: A1 Apoio {L1, L2, E4} · A2 Ataque {L1, E1} · B1 Eleição {L3, E1} · B2 Voto {E2} · C1 Fé {E1}
// supercategorias (união): Apoio e ataque {L1, L2, E1, E4} = 4 (a soma das categorias daria 5) · Eleição {L3, E1, E2} = 3 · Religião {E1} = 1
// elegíveis: Laje 5, Eduardo 4
const ix = (p = {}, linhas = linhasBase()) => indexar(linhas, LIVRO, recorte(p));

describe('Bolhas', () => {
  test('uma bolha de grupo por supercategoria, rotulada com a união (nunca a soma das categorias)', () => {
    const g = gruposDeBolhas(ix(), null);
    expect(g.map((x) => [x.nome, x.uniao])).toEqual([['Apoio e ataque', 4], ['Eleição', 3], ['Religião', 1]]);
    const apoio = g[0]!;
    expect(apoio.filhos.map((f) => [f.nome, f.valor, f.L, f.E])).toEqual([['Apoio', 3, 2, 1], ['Ataque', 2, 1, 1]]);
    // a soma dos filhos é 5; o rótulo é 4
    expect(apoio.filhos.reduce((s, f) => s + f.valor, 0)).toBe(5);
    expect(apoio.uniao).toBe(4);
  });

  test('a cor do grupo é a mesma dentro e fora: entrar numa supercategoria não a muda', () => {
    const todas = gruposDeBolhas(ix(), null);
    expect(new Set(todas.map((g) => g.cor)).size).toBe(3);
    expect(gruposDeBolhas(ix(), 'super:Eleição')[0]!.cor).toBe(todas[1]!.cor);
    expect(gruposDeBolhas(ix(), 'super:Religião')[0]!.cor).toBe(todas[2]!.cor);
  });

  test('entrar numa supercategoria deixa só ela; entrada que não existe mais volta para todas', () => {
    const x = ix();
    expect(gruposDeBolhas(x, 'super:Eleição').map((g) => g.nome)).toEqual(['Eleição']);
    expect(entradaDeBolhas(x, 'super:Eleição')).toBe('super:Eleição');
    expect(entradaDeBolhas(x, 'super:Nada')).toBeNull();
    expect(entradaDeBolhas(x, null)).toBeNull();
    expect(gruposDeBolhas(x, 'super:Nada').map((g) => g.nome)).toEqual(['Apoio e ataque', 'Eleição', 'Religião']);
    // sem comentários no recorte (Religião só tem Eduardo): a supercategoria some e a entrada também
    const l = ix({ video: 'L' });
    expect(gruposDeBolhas(l, null).map((g) => g.nome)).toEqual(['Apoio e ataque', 'Eleição']);
    expect(entradaDeBolhas(l, 'super:Religião')).toBeNull();
  });

  test('filtro de vídeo é o recorte: união e categorias só do vídeo', () => {
    const l = gruposDeBolhas(ix({ video: 'L' }), null);
    expect(l[0]!.uniao).toBe(2); // L1 e L2
    expect(l[0]!.filhos.map((f) => [f.nome, f.valor, f.E])).toEqual([['Apoio', 2, 0], ['Ataque', 1, 0]]);
    expect(l[1]!.filhos.map((f) => f.nome)).toEqual(['Eleição']); // Voto não tem comentário em Laje
  });

  test('lista ao lado: nomes inteiros e contagens, das maiores para as menores; só o que tem comentário', () => {
    const itens = itensDeBolhas(ix(), null);
    expect(itens.map((s) => [s.nome, s.total])).toEqual([['Apoio e ataque', 4], ['Eleição', 3], ['Religião', 1]]);
    expect(itens[0]!.categorias.map((c) => [c.nome, c.total, c.L, c.E])).toEqual([['Apoio', 3, 2, 1], ['Ataque', 2, 1, 1]]);
    expect(itensDeBolhas(ix(), 'super:Eleição').map((s) => s.nome)).toEqual(['Eleição']);
    expect(itensDeBolhas(ix({ video: 'L' }), null).flatMap((s) => s.categorias.map((c) => c.nome))).not.toContain('Voto');
  });

  test('clicar numa categoria: a lista são os comentários dela no recorte; some do recorte, a lista fecha (null)', () => {
    const x = ix();
    expect(listaDeBolhas(x, 'cat:A1')!.titulo).toBe('Apoio');
    expect(listaDeBolhas(x, 'cat:A1')!.linhas.map((l) => l.id)).toEqual(['L1', 'L2', 'E4']);
    expect(listaDeBolhas(ix({ video: 'L' }), 'cat:A1')!.linhas.map((l) => l.id)).toEqual(['L1', 'L2']);
    expect(listaDeBolhas(ix({ video: 'L' }), 'cat:B2')).toBeNull(); // Voto não tem comentário em Laje: a bolha sumiu
    expect(listaDeBolhas(x, 'cat:ZZ')).toBeNull();
    // um esquema que funde Apoio e Ataque tira cat:A1 do recorte
    const fundido = ix({ esquema: esquema([{ id: 'g1', nome: 'Apoio ou ataque', modo: 'fundir', codigos: ['A1', 'A2'] }]) });
    expect(listaDeBolhas(fundido, 'cat:A1')).toBeNull();
    expect(listaDeBolhas(fundido, 'grupo:g1')!.linhas.map((l) => l.id)).toEqual(['L1', 'L2', 'E1', 'E4']);
  });

  test('tabela exportada: a supercategoria com a união, seguida das categorias', () => {
    const t = tabelaDeBolhas(itensDeBolhas(ix(), null));
    expect(t.colunas).toEqual(['Supercategoria', 'Categoria', 'Comentários', 'Laje', 'Eduardo']);
    expect(t.linhas.slice(0, 3)).toEqual([
      ['Apoio e ataque', '', 4, 2, 2],
      ['Apoio e ataque', 'Apoio', 3, 2, 1],
      ['Apoio e ataque', 'Ataque', 2, 1, 1],
    ]);
  });

  test('resumo da categoria: total e Laje e Eduardo', () => {
    expect(resumoDaCategoria(ix(), 'cat:A2')).toEqual({ id: 'cat:A2', nome: 'Ataque', total: 2, L: 1, E: 1 });
    expect(resumoDaCategoria(ix(), 'cat:ZZ')).toBeNull();
  });
});

describe('L × E', () => {
  test('por total (L + E), com a ordem do livro no empate; porcentagem de cada vídeo sobre os elegíveis dele', () => {
    const l = linhasLxE(ix(), 'total');
    expect(l.map((x) => x.nome)).toEqual(['Apoio', 'Ataque', 'Eleição', 'Voto', 'Fé']);
    expect(l[0]).toMatchObject({ id: 'cat:A1', L: 2, E: 1, pctL: 40, pctE: 25 });
  });

  test('por diferença: maior distância entre os dois percentuais primeiro (valor absoluto, em pontos)', () => {
    // Apoio 40 × 25 = 15 · Ataque 20 × 25 = 5 · Eleição 20 × 25 = 5 · Voto 0 × 25 = 25 · Fé 0 × 25 = 25
    expect(linhasLxE(ix(), 'diferenca').map((x) => x.nome)).toEqual(['Voto', 'Fé', 'Apoio', 'Ataque', 'Eleição']);
  });

  test('com um vídeo só a outra audiência fica "sem dados" e a ordem por diferença cai na do livro', () => {
    const l = linhasLxE(ix({ video: 'L' }), 'diferenca');
    expect(l.every((x) => x.pctE === null)).toBe(true);
    expect(l.map((x) => x.nome)).toEqual(['Apoio', 'Ataque', 'Eleição', 'Voto', 'Fé']);
  });

  test('clique: o vídeo é guardado no clique; vídeo fora do recorte ou categoria que sumiu fecha a lista', () => {
    const x = ix();
    expect(listaDeLxE(x, { id: 'cat:A1', video: 'L' })!.linhas.map((l) => l.id)).toEqual(['L1', 'L2']);
    expect(listaDeLxE(x, { id: 'cat:A1', video: 'E' })!.linhas.map((l) => l.id)).toEqual(['E4']);
    expect(listaDeLxE(x, { id: 'cat:A1', video: 'L' })!.titulo).toBe('Apoio: Laje');
    expect(listaDeLxE(ix({ video: 'E' }), { id: 'cat:A1', video: 'L' })).toBeNull();
    expect(listaDeLxE(x, { id: 'cat:ZZ', video: 'L' })).toBeNull();
    // o mesmo clique no recorte "Eduardo" ainda vale para Eduardo
    expect(listaDeLxE(ix({ video: 'E' }), { id: 'cat:A1', video: 'E' })!.linhas.map((l) => l.id)).toEqual(['E4']);
  });

  test('tabela exportada: contagens, porcentagens e diferença; base 0 vira "sem dados"', () => {
    const t = tabelaDeLxE(linhasLxE(ix(), 'total'));
    expect(t.colunas).toEqual(['Categoria', 'Laje (comentários)', 'Laje (%)', 'Eduardo (comentários)', 'Eduardo (%)', 'Diferença (pontos)']);
    expect(t.linhas[0]).toEqual(['Apoio', 2, 40, 1, 25, 15]);
    expect(tabelaDeLxE(linhasLxE(ix({ video: 'L' }), 'total')).linhas[0]).toEqual(['Apoio', 2, 40, 0, 'sem dados', 'sem dados']);
  });
});

describe('Posição', () => {
  test('uma barra por categoria com A, C e I e a ironia escrita; da maior categoria para a menor', () => {
    const b = barrasDePosicao(ix());
    expect(b.map((x) => x.nome)).toEqual(['Apoio', 'Ataque', 'Eleição', 'Voto', 'Fé']);
    expect(b[0]).toMatchObject({ id: 'cat:A1', A: 3, C: 0, I: 0, nota: 'ironia 1 (a favor 1)' });
    expect(b[1]).toMatchObject({ A: 2, nota: 'ironia 2 (a favor 1, contra 1)' });
    expect(b[2]).toMatchObject({ A: 1, C: 1, nota: 'ironia 1 (contra 1)' });
    expect(b[3]).toMatchObject({ C: 1, nota: 'sem ironia' });
  });

  test('recorte: um vídeo, e categoria sem comentário fica com base 0 no fim', () => {
    const b = barrasDePosicao(ix({ video: 'L' }));
    expect(b.map((x) => x.nome)).toEqual(['Apoio', 'Ataque', 'Eleição', 'Voto', 'Fé']);
    expect(b[3]).toMatchObject({ A: 0, C: 0, I: 0 }); // Voto: só Eduardo
    expect(b[0]).toMatchObject({ A: 2, nota: 'ironia 1 (a favor 1)' });
  });

  test('clique: comentários da categoria com a posição, no recorte; categoria que sumiu fecha a lista', () => {
    const x = ix();
    expect(listaDePosicao(x, { id: 'cat:B1', posicao: 'C' })!.linhas.map((l) => l.id)).toEqual(['L3']);
    expect(listaDePosicao(x, { id: 'cat:B1', posicao: 'A' })!.linhas.map((l) => l.id)).toEqual(['E1']);
    expect(listaDePosicao(x, { id: 'cat:B1', posicao: 'A' })!.titulo).toBe('Eleição: alinhado');
    expect(listaDePosicao(ix({ video: 'L' }), { id: 'cat:B1', posicao: 'A' })!.linhas).toEqual([]);
    expect(listaDePosicao(x, { id: 'cat:ZZ', posicao: 'A' })).toBeNull();
  });

  test('tabela exportada: posição, total e ironia por categoria', () => {
    const t = tabelaDePosicao(ix());
    expect(t.colunas).toEqual(['Categoria', 'Alinhado', 'Contrário', 'Indeterminado', 'Total', 'Ironia a favor', 'Ironia contra']);
    expect(t.linhas[0]).toEqual(['Apoio', 3, 0, 0, 3, 1, 0]);
    expect(t.linhas[2]).toEqual(['Eleição', 1, 1, 0, 2, 0, 1]);
  });
});

describe('Origem', () => {
  const com = (origem: string, id: string, video: 'L' | 'E' = 'L') => linha({ video, id, origem });
  const base = () => [
    com('Portugal (declarado)', 'a'),
    com('BR (bandeira); Portugal (declarado)', 'b'),
    com('MG (declarado)', 'c', 'E'), // sigla de UF: Brasil
    com('PE (bandeira)', 'd', 'E'), // na bandeira, PE é Peru
    com('Terra do Nunca (declarado)', 'e'),
    com('', 'f'),
    com('', 'g', 'E'),
  ];

  test('países, "Outros (como escrito)" e "Sem origem" são linhas separadas; UF vale Brasil, exceto na bandeira', () => {
    const l = linhasDeOrigem(ix({}, base()));
    expect(l.map((x) => [x.rotulo, x.tipo, x.L, x.E, x.total])).toEqual([
      ['Brasil', 'pais', 1, 1, 2], // empate com Portugal: pelo nome
      ['Portugal', 'pais', 2, 0, 2],
      ['Peru', 'pais', 0, 1, 1],
      ['Outros (como escrito)', 'outros', 1, 0, 1],
      ['Sem origem', 'sem', 1, 1, 2],
    ]);
  });

  test('porcentagem de cada vídeo sobre os elegíveis dele; base 0 é null', () => {
    const l = linhasDeOrigem(ix({}, base()));
    expect(l[1]).toMatchObject({ rotulo: 'Portugal', pctL: (2 / 4) * 100, pctE: 0 }); // Laje 4 (a, b, e, f), Eduardo 3 (c, d, g)
    const so = linhasDeOrigem(ix({ video: 'L' }, base()));
    expect(so.every((x) => x.pctE === null)).toBe(true);
  });

  test('gráfico: os países mais citados (até o limite) e as duas linhas especiais, sempre separadas, no fim', () => {
    const b = barrasDeOrigem(ix({}, base()), 2);
    expect(b.map((x) => x.nome)).toEqual(['Brasil', 'Portugal', 'Outros (como escrito)', 'Sem origem']);
    expect(b[1]).toMatchObject({ id: 'Portugal', L: 2, E: 0 });
  });

  test('clique: o vídeo é guardado no clique; sai do recorte ou a origem some, a lista fecha', () => {
    const x = ix({}, base());
    expect(listaDeOrigem(x, { alvo: 'Brasil', video: null })!.linhas.map((l) => l.id)).toEqual(['b', 'c']);
    expect(listaDeOrigem(x, { alvo: 'Brasil', video: 'E' })!.linhas.map((l) => l.id)).toEqual(['c']);
    expect(listaDeOrigem(x, { alvo: 'Brasil', video: 'E' })!.titulo).toBe('Origem: Brasil — Eduardo');
    expect(listaDeOrigem(x, { alvo: 'Sem origem', video: null })!.linhas.map((l) => l.id)).toEqual(['f', 'g']);
    expect(listaDeOrigem(x, { alvo: 'Outros (como escrito)', video: 'L' })!.linhas.map((l) => l.id)).toEqual(['e']);
    const soLaje = ix({ video: 'L' }, base());
    expect(listaDeOrigem(soLaje, { alvo: 'Brasil', video: 'E' })).toBeNull(); // Eduardo saiu do recorte
    expect(listaDeOrigem(soLaje, { alvo: 'Peru', video: null })).toBeNull(); // Peru só tem Eduardo
    expect(listaDeOrigem(soLaje, { alvo: 'Brasil', video: null })!.linhas.map((l) => l.id)).toEqual(['b']);
  });

  test('tabela exportada: contagem e % de cada vídeo, "sem origem" e "outros" como linhas próprias', () => {
    const t = tabelaDeOrigem(ix({}, base()));
    expect(t.colunas).toEqual(['Origem declarada', 'Laje (comentários)', 'Laje (%)', 'Eduardo (comentários)', 'Eduardo (%)']);
    expect(t.linhas.map((l) => l[0])).toEqual(['Brasil', 'Portugal', 'Peru', 'Outros (como escrito)', 'Sem origem']);
    expect(t.linhas[1]).toEqual(['Portugal', 2, 50, 0, 0]);
  });
});

describe('Datas', () => {
  const dias = () => [
    linha({ video: 'L', id: 'a', data: '2026-03-04T15:00:00Z' }),
    linha({ video: 'E', id: 'b', data: '2026-03-04T16:00:00Z' }),
    linha({ video: 'L', id: 'c', data: '2026-03-06T15:00:00Z' }),
    linha({ video: 'E', id: 'd', data: '2026-03-12T15:00:00Z' }),
    linha({ video: 'E', id: 'e', data: 'sem data' }),
  ];

  test('por dia e por semana, com o rótulo dd/mm/aaaa, dias vazios no meio e as datas ilegíveis contadas à parte', () => {
    const dia = pontosDeDatas(ix({}, dias()), 'dia');
    expect(dia.pontos[0]).toEqual({ id: '2026-03-04', rotulo: '04/03/2026', L: 1, E: 1 });
    expect(dia.pontos).toHaveLength(9); // de 04/03 a 12/03
    expect(dia.pontos[1]).toEqual({ id: '2026-03-05', rotulo: '05/03/2026', L: 0, E: 0 });
    expect(dia.semData).toBe(1);
    const semana = pontosDeDatas(ix({}, dias()), 'semana');
    expect(semana.pontos.map((p) => [p.id, p.L, p.E])).toEqual([['2026-03-02', 2, 1], ['2026-03-09', 0, 1]]);
  });

  test('clique: os comentários do dia ou da semana; o recorte vale; ponto sem comentário fecha a lista', () => {
    const x = ix({}, dias());
    expect(listaDeDatas(x, { periodo: 'dia', inicio: '2026-03-04' })!.linhas.map((l) => l.id)).toEqual(['a', 'b']);
    expect(listaDeDatas(x, { periodo: 'dia', inicio: '2026-03-04' })!.titulo).toBe('Postados em 04/03/2026');
    expect(listaDeDatas(x, { periodo: 'semana', inicio: '2026-03-02' })!.titulo).toBe('Semana de 02/03/2026');
    expect(listaDeDatas(x, { periodo: 'semana', inicio: '2026-03-02' })!.linhas.map((l) => l.id)).toEqual(['a', 'b', 'c']);
    expect(listaDeDatas(ix({ video: 'L' }, dias()), { periodo: 'dia', inicio: '2026-03-04' })!.linhas.map((l) => l.id)).toEqual(['a']);
    expect(listaDeDatas(ix({ video: 'L' }, dias()), { periodo: 'dia', inicio: '2026-03-12' })).toBeNull();
    expect(listaDeDatas(x, { periodo: 'dia', inicio: '2026-03-05' })).toBeNull();
  });

  test('tabela exportada: um período por linha', () => {
    const { pontos } = pontosDeDatas(ix({}, dias()), 'semana');
    expect(tabelaDeDatas(pontos, 'semana')).toEqual({ colunas: ['Semana (início)', 'Laje', 'Eduardo', 'Total'], linhas: [['02/03/2026', 2, 1, 3], ['09/03/2026', 0, 1, 1]] });
  });

  test('sem comentários: nada a desenhar', () => {
    expect(pontosDeDatas(ix({}, []), 'dia')).toEqual({ pontos: [], semData: 0 });
  });
});
