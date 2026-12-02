import { describe, expect, test } from 'vitest';
import type { AtorInfo, LinhaTabela } from '../../../../src/compartilhado/tipos';
import { matriz } from '../../../../src/renderer/analise/coocorrencia';
import { indexar } from '../../../../src/renderer/analise/indice';
import {
  acaoDeVolta,
  colunasDeVideos,
  edicaoDeAtor,
  grupoDePaises,
  listaDeAtores,
  listaDeJuntos,
  listaDeVideo,
  minutosDoEixo,
  paisesEmUso,
  motivoConfirmarDesligado,
  pedidoDeConfirmacao,
  pontosDoVideo,
  semMomentoNoVideo,
  tabelaDeAtores,
  tabelaDeJuntos,
  tabelaDoVideo,
} from '../../../../src/renderer/lateral/modelo';
import { linha } from '../linhas-teste';
import { esquema, LIVRO, linhasBase, recorte } from '../analise/apoio';

// Vídeo, Juntos e Atores (Tarefa 8). Linhas base: A1 Apoio {L1, L2, E4} · A2 Ataque {L1, E1} · B1 Eleição {L3, E1} ·
// B2 Voto {E2} · C1 Fé {E1}. Momentos: L3 [30 s a 70 s] toca os minutos 0 e 1; E4 [0-4 s] e [3-59 s] toca só o minuto 0
// (uma vez, nunca duas).
const ix = (p = {}, linhas = linhasBase()) => indexar(linhas, LIVRO, recorte(p));

describe('Vídeo', () => {
  test('o eixo tem a duração do vídeo; sem duração, vai até o último minuto com comentário; nunca corta um dado', () => {
    expect(minutosDoEixo(1, null)).toBe(2);
    expect(minutosDoEixo(null, null)).toBe(0);
    expect(minutosDoEixo(null, 600)).toBe(10);
    expect(minutosDoEixo(1, 600)).toBe(10);
    expect(minutosDoEixo(12, 600)).toBe(13); // o dado passa da duração lida: o eixo cresce para mostrá-lo
    expect(minutosDoEixo(0, 20)).toBe(1); // 20 s: o minuto 0
    expect(minutosDoEixo(null, 60)).toBe(1); // 60 s exatos: só o minuto 0
    expect(minutosDoEixo(null, 60.4)).toBe(2);
    expect(minutosDoEixo(null, 0)).toBe(0);
    expect(minutosDoEixo(null, Number.NaN)).toBe(0);
  });

  test('pontos do vídeo: um por minuto, com zeros até a duração; só a série do vídeo', () => {
    const x = ix();
    expect(pontosDoVideo(x, 'L', null)).toEqual([
      { id: '0', rotulo: '0 min', L: 1, E: 0 },
      { id: '1', rotulo: '1 min', L: 1, E: 0 },
    ]);
    expect(pontosDoVideo(x, 'E', null)).toEqual([{ id: '0', rotulo: '0 min', L: 0, E: 1 }]);
    const comDuracao = pontosDoVideo(x, 'L', 240);
    expect(comDuracao).toHaveLength(4);
    expect(comDuracao.map((p) => p.L)).toEqual([1, 1, 0, 0]);
  });

  test('vídeo fora do recorte: sem pontos; sem momentos mas com duração: zeros (o gráfico mostra "sem dados")', () => {
    expect(pontosDoVideo(ix({ video: 'E' }), 'L', 600)).toEqual([]);
    const semMomentos = ix({}, [linha({ video: 'L', id: 'x' })]);
    expect(pontosDoVideo(semMomentos, 'L', 120).map((p) => p.L)).toEqual([0, 0]);
    expect(pontosDoVideo(semMomentos, 'L', null)).toEqual([]);
  });

  test('clique num minuto: os comentários que o tocam (cada um uma vez); some do recorte, a lista fecha (null)', () => {
    const x = ix();
    expect(listaDeVideo(x, { video: 'L', minuto: 1 })!.linhas.map((l) => l.id)).toEqual(['L3']);
    expect(listaDeVideo(x, { video: 'L', minuto: 1 })!.titulo).toBe('Laje: minuto 1');
    expect(listaDeVideo(x, { video: 'E', minuto: 0 })!.linhas.map((l) => l.id)).toEqual(['E4']);
    expect(listaDeVideo(x, { video: 'L', minuto: 5 })).toBeNull(); // minuto sem comentário
    expect(listaDeVideo(ix({ video: 'E' }), { video: 'L', minuto: 0 })).toBeNull(); // o vídeo saiu do recorte
    // o momento não depende dos códigos: tirar o R17 não muda o minuto
    expect(listaDeVideo(ix({ comR17: false }), { video: 'L', minuto: 1 })!.linhas.map((l) => l.id)).toEqual(['L3']);
  });

  test('comentários sem momento do vídeo ficam fora do gráfico e são contados à parte', () => {
    expect(semMomentoNoVideo(ix(), 'L')).toEqual({ sem: 4, total: 5 }); // L3 é o único com momento
    expect(semMomentoNoVideo(ix(), 'E')).toEqual({ sem: 3, total: 4 });
    expect(semMomentoNoVideo(ix({ video: 'E' }), 'L')).toEqual({ sem: 0, total: 0 });
  });

  test('tabela exportada: um minuto por linha', () => {
    expect(tabelaDoVideo(pontosDoVideo(ix(), 'L', null), 'L')).toEqual({ colunas: ['Minuto', 'Comentários (Laje)'], linhas: [[0, 1], [1, 1]] });
  });
});

describe('Juntos', () => {
  test('célula fora da diagonal: os comentários que têm as duas categorias; a ordem do par não importa', () => {
    const x = ix();
    expect(listaDeJuntos(x, { a: 'cat:A1', b: 'cat:A2' })!.linhas.map((l) => l.id)).toEqual(['L1']);
    expect(listaDeJuntos(x, { a: 'cat:A2', b: 'cat:A1' })!.linhas.map((l) => l.id)).toEqual(['L1']);
    expect(listaDeJuntos(x, { a: 'cat:A1', b: 'cat:A2' })!.titulo).toBe('Apoio e Ataque');
    expect(listaDeJuntos(x, { a: 'cat:A2', b: 'cat:C1' })!.linhas.map((l) => l.id)).toEqual(['E1']);
  });

  test('a diagonal é a categoria sozinha; a lista tem o tamanho da célula, e célula zerada não abre lista (null)', () => {
    const x = ix();
    const m = matriz(x);
    const d = listaDeJuntos(x, { a: 'cat:A1', b: 'cat:A1' })!;
    expect(d.titulo).toBe('Apoio');
    expect(d.linhas.map((l) => l.id)).toEqual(['L1', 'L2', 'E4']);
    for (let i = 0; i < m.ids.length; i++)
      for (let j = 0; j < m.ids.length; j++) {
        const l = listaDeJuntos(x, { a: m.ids[i]!, b: m.ids[j]! });
        if (m.valores[i]![j]! === 0) expect(l).toBeNull();
        else expect(l!.linhas).toHaveLength(m.valores[i]![j]!);
      }
  });

  test('categoria que saiu do recorte (esquema) ou par que ficou sem comentário junto (recorte): a lista fecha (null)', () => {
    const fundido = ix({ esquema: esquema([{ id: 'g1', nome: 'Apoio ou ataque', modo: 'fundir', codigos: ['A1', 'A2'] }]) });
    expect(listaDeJuntos(fundido, { a: 'cat:A1', b: 'cat:B1' })).toBeNull();
    expect(listaDeJuntos(fundido, { a: 'grupo:g1', b: 'cat:B1' })!.linhas.map((l) => l.id)).toEqual(['E1']);
    expect(listaDeJuntos(ix(), { a: 'cat:A1', b: 'cat:C1' })).toBeNull();
    // A2 e C1 só juntam em E1: com o recorte em Laje a lista aberta fecha
    expect(listaDeJuntos(ix(), { a: 'cat:A2', b: 'cat:C1' })!.linhas.map((l) => l.id)).toEqual(['E1']);
    expect(listaDeJuntos(ix({ video: 'L' }), { a: 'cat:A2', b: 'cat:C1' })).toBeNull();
  });

  test('tabela exportada: a matriz inteira, com os nomes das categorias', () => {
    const t = tabelaDeJuntos(matriz(ix()));
    expect(t.colunas).toEqual(['Categoria', 'Apoio', 'Ataque', 'Eleição', 'Voto', 'Fé']);
    expect(t.linhas[0]).toEqual(['Apoio', 3, 1, 0, 0, 0]);
    expect(t.linhas[1]).toEqual(['Ataque', 1, 2, 1, 0, 1]);
  });
});

describe('Atores', () => {
  const comAtores = (): LinhaTabela[] => {
    const atores: Record<string, string[]> = { L1: ['Ana', 'Bruno'], L2: ['Ana', 'Ana'], E1: ['Carla'], E2: ['Ana'], E4: ['Desconhecido'] };
    return linhasBase().map((l) => ({ ...l, atores: atores[l.id] ?? [] }));
  };
  const INFO: AtorInfo[] = [
    { ator: 'Ana', pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao', comSugestao: true },
    { ator: 'Bruno', pais: ' brasil', tipo: 'partido', fonte: 'pesquisador', comSugestao: true },
    { ator: 'Carla', pais: 'Argentina', tipo: 'governo', fonte: 'sugestao', comSugestao: true },
    { ator: 'Sem menção', pais: 'Chile', tipo: 'pessoa', fonte: 'sugestao', comSugestao: true },
    { ator: 'Diana', pais: 'Chile', tipo: 'pessoa', fonte: 'pesquisador', comSugestao: false },
  ];
  const xa = () => ix({}, comAtores());
  const ator = (nome: string, video: 'L' | 'E' | null = null) => ({ alvo: { tipo: 'ator' as const, nome }, video });
  const pais = (nome: string, video: 'L' | 'E' | null = null) => ({ alvo: { tipo: 'pais' as const, nome }, video });

  test('por país: contagens por vídeo, tipo e marca ("sugestão", "corrigido", "sem classificação"), temas ligados', () => {
    const g = grupoDePaises(xa(), INFO);
    expect(g.map((p) => [p.pais, p.L, p.E, p.total])).toEqual([['Brasil', 2, 1, 3], ['Argentina', 0, 1, 1], ['Sem país', 0, 1, 1]]);
    expect(g[0]!.atores.map((a) => [a.ator, a.rotuloTipo, a.marca, a.paisEscrito])).toEqual([
      ['Ana', 'Pessoa', 'sugestão', 'Brasil'],
      ['Bruno', 'Partido', 'corrigido', 'brasil'],
    ]);
    expect(g[1]!.atores[0]).toMatchObject({ ator: 'Carla', rotuloTipo: 'País ou governo', marca: 'sugestão' });
    expect(g[2]!.atores[0]).toMatchObject({ ator: 'Desconhecido', rotuloTipo: 'Sem tipo', marca: 'sem classificação', paisEscrito: '' });
    expect(g[0]!.atores[0]!.temas[0]).toEqual({ id: 'cat:A1', nome: 'Apoio', n: 2 });
  });

  test('uma sugestão nunca vence uma correção: cada ator mostra a linha que a lista traz dele (fonte pesquisador), em qualquer ordem', () => {
    const g = grupoDePaises(xa(), [...INFO].reverse());
    expect(g[0]!.atores.find((a) => a.ator === 'Bruno')).toMatchObject({ marca: 'corrigido', paisEscrito: 'brasil' });
  });

  test('confirmar a sugestão: só quem está "sugestão" tem pedido, com o país e o tipo que já estão (a fonte vira pesquisador no principal)', () => {
    const a = (nome: string) => grupoDePaises(xa(), INFO).flatMap((p) => p.atores).find((x) => x.ator === nome)!;
    expect(pedidoDeConfirmacao(a('Ana'))).toEqual({ ator: 'Ana', pais: 'Brasil', tipo: 'pessoa' });
    expect(pedidoDeConfirmacao(a('Carla'))).toEqual({ ator: 'Carla', pais: 'Argentina', tipo: 'governo' });
    expect(pedidoDeConfirmacao(a('Bruno'))).toBeNull(); // já corrigido
    expect(pedidoDeConfirmacao(a('Desconhecido'))).toBeNull(); // sem classificação: nada a confirmar
  });

  test('"Confirmar sugestão" desligado sempre diz por quê: gravando, ou com os campos mexidos; ligado, sem motivo', () => {
    expect(motivoConfirmarDesligado({ salvando: true, mexido: false })).toBe('Gravando a classificação…');
    expect(motivoConfirmarDesligado({ salvando: true, mexido: true })).toBe('Gravando a classificação…');
    expect(motivoConfirmarDesligado({ salvando: false, mexido: true })).toBe('Salve as mudanças, ou desfaça-as, para confirmar a sugestão como ela está.');
    expect(motivoConfirmarDesligado({ salvando: false, mexido: false })).toBeNull();
  });

  test('desfazer a correção: "Voltar à sugestão" se a lista embutida tem sugestão, "Limpar classificação" se não; só para o corrigido', () => {
    const comDiana = ix({}, comAtores().map((l) => ({ ...l, atores: l.id === 'L1' ? [...l.atores, 'Diana'] : l.atores })));
    const a = (nome: string) => grupoDePaises(comDiana, INFO).flatMap((p) => p.atores).find((y) => y.ator === nome)!;
    expect(acaoDeVolta(a('Bruno'))).toBe('Voltar à sugestão'); // corrigido, com sugestão embutida
    expect(acaoDeVolta(a('Diana'))).toBe('Limpar classificação'); // corrigido, sem sugestão embutida
    expect(acaoDeVolta(a('Ana'))).toBeNull(); // ainda é a sugestão
    expect(acaoDeVolta(a('Desconhecido'))).toBeNull(); // sem classificação
  });

  test('países em uso para a sugestão do campo: sem repetir (caixa e acento), do projeto todo, em ordem alfabética', () => {
    expect(paisesEmUso(INFO)).toEqual(['Argentina', 'Brasil', 'Chile']);
    expect(paisesEmUso([{ ator: 'A', pais: '', tipo: '', fonte: 'nenhuma' }, { ator: 'B', pais: 'México', tipo: 'pessoa', fonte: 'pesquisador' }, { ator: 'C', pais: 'mexico', tipo: '', fonte: 'sugestao' }])).toEqual(['México']);
    expect(paisesEmUso([])).toEqual([]);
  });

  test('clique: os comentários do ator, ou do país, no vídeo escolhido; o que saiu do recorte fecha a lista (null)', () => {
    const x = xa();
    expect(listaDeAtores(x, INFO, ator('Ana'))!.linhas.map((l) => l.id)).toEqual(['L1', 'L2', 'E2']);
    expect(listaDeAtores(x, INFO, ator('Ana'))!.titulo).toBe('Ator: Ana');
    expect(listaDeAtores(x, INFO, ator('Ana', 'L'))!.linhas.map((l) => l.id)).toEqual(['L1', 'L2']);
    expect(listaDeAtores(x, INFO, ator('Ana', 'L'))!.titulo).toBe('Ator: Ana — Laje');
    expect(listaDeAtores(x, INFO, pais('Brasil'))!.linhas.map((l) => l.id)).toEqual(['L1', 'L2', 'E2']);
    expect(listaDeAtores(x, INFO, pais('Brasil'))!.titulo).toBe('País: Brasil');
    expect(listaDeAtores(x, INFO, pais(''))!.titulo).toBe('País: Sem país');
    expect(listaDeAtores(x, INFO, pais(''))!.linhas.map((l) => l.id)).toEqual(['E4']);
    const soE = ix({ video: 'E' }, comAtores());
    expect(listaDeAtores(soE, INFO, ator('Bruno'))).toBeNull();
    expect(listaDeAtores(soE, INFO, ator('Ana', 'L'))).toBeNull();
    expect(listaDeAtores(x, INFO, ator('Ninguém'))).toBeNull();
  });

  test('a lista do país segue a correção: mudar o país do ator tira os comentários dele do país antigo', () => {
    const x = xa();
    const depois = INFO.map((i) => (i.ator === 'Ana' ? { ...i, pais: 'Chile', fonte: 'pesquisador' as const } : i));
    expect(listaDeAtores(x, depois, pais('Brasil'))!.linhas.map((l) => l.id)).toEqual(['L1']);
    expect(listaDeAtores(x, depois, pais('Chile'))!.linhas.map((l) => l.id)).toEqual(['L1', 'L2', 'E2']);
  });

  test('edição: valida o limite de 80 caracteres e só deixa gravar o que muda', () => {
    const atual = { pais: 'Brasil', tipo: 'pessoa' as const };
    expect(edicaoDeAtor('Ana', atual, { pais: 'Brasil', tipo: 'pessoa' })).toEqual({ pode: false, erro: null, pedido: null });
    expect(edicaoDeAtor('Ana', atual, { pais: '  Brasil  ', tipo: 'pessoa' }).pode).toBe(false); // só espaços nas pontas: nada mudou
    expect(edicaoDeAtor('Ana', atual, { pais: 'Chile ', tipo: 'pessoa' })).toEqual({ pode: true, erro: null, pedido: { ator: 'Ana', pais: 'Chile', tipo: 'pessoa' } });
    expect(edicaoDeAtor('Ana', atual, { pais: 'Brasil', tipo: 'partido' }).pedido).toEqual({ ator: 'Ana', pais: 'Brasil', tipo: 'partido' });
    expect(edicaoDeAtor('Ana', atual, { pais: '', tipo: 'pessoa' }).pedido).toEqual({ ator: 'Ana', pais: '', tipo: 'pessoa' }); // sem país vale
    expect(edicaoDeAtor('Ana', atual, { pais: 'x'.repeat(81), tipo: 'pessoa' })).toEqual({ pode: false, erro: 'O país pode ter até 80 caracteres.', pedido: null });
    expect(edicaoDeAtor('Ana', atual, { pais: 'x'.repeat(80), tipo: 'pessoa' }).pode).toBe(true);
  });

  test('tabela exportada: uma linha de país (união) antes dos seus atores, com o nível na primeira coluna, os vídeos do recorte e os temas', () => {
    const t = tabelaDeAtores(xa(), grupoDePaises(xa(), INFO));
    expect(t.colunas).toEqual(['Nível', 'País', 'Ator', 'Tipo', 'Classificação', 'Laje', 'Eduardo', 'Os dois', 'Temas ligados']);
    // Brasil: Ana (L1, L2, E2) e Bruno (L1) = 3 comentários pela união (L 2, E 1)
    expect(t.linhas[0]).toEqual(['país', 'Brasil', '', '', '', 2, 1, 3, '']);
    expect(t.linhas[1]).toEqual(['ator', 'Brasil', 'Ana', 'Pessoa', 'sugestão', 2, 1, 3, 'Apoio (2), Ataque (1), Voto (1)']);
    expect(t.linhas[2]!.slice(0, 3)).toEqual(['ator', 'Brasil', 'Bruno']);
    expect(t.linhas[3]).toEqual(['país', 'Argentina', '', '', '', 0, 1, 1, '']);
    expect(t.linhas.at(-2)!.slice(0, 2)).toEqual(['país', 'Sem país']);
    // o país não soma os atores: Brasil tem 3 comentários, e Ana + Bruno somam 4
    const doBrasil = t.linhas.filter((l) => l[0] === 'ator' && l[1] === 'Brasil');
    expect(doBrasil.reduce((n, l) => n + (l[7] as number), 0)).toBe(4);
  });

  test('tabela exportada: acompanha os vídeos do recorte e traz os temas como na tela (os três primeiros e "e mais N")', () => {
    const soE = ix({ video: 'E' }, comAtores());
    const t = tabelaDeAtores(soE, grupoDePaises(soE, INFO));
    expect(t.colunas).toEqual(['Nível', 'País', 'Ator', 'Tipo', 'Classificação', 'Eduardo', 'Temas ligados']);
    expect(t.linhas[0]).toEqual(['país', 'Argentina', '', '', '', 1, '']); // empate com Brasil (1): ordem alfabética
    // Carla em L1 (Apoio, Ataque) e E1 (Ataque, Eleição, Fé): quatro temas
    const quatro = ix({}, linhasBase().map((l) => ({ ...l, atores: l.id === 'E1' || l.id === 'L1' ? ['Carla'] : [] })));
    const carla = tabelaDeAtores(quatro, grupoDePaises(quatro, INFO)).linhas.find((l) => l[2] === 'Carla')!;
    expect(carla.at(-1)).toBe('Ataque (2), Apoio (1), Eleição (1) e mais 1');
  });

  test('as colunas de vídeo da tela: os vídeos do recorte e "Os dois" quando são dois', () => {
    expect(colunasDeVideos(ix()).map((c) => [c.video, c.rotulo])).toEqual([['L', 'Laje'], ['E', 'Eduardo'], [null, 'Os dois']]);
    expect(colunasDeVideos(ix({ video: 'L' })).map((c) => [c.video, c.rotulo])).toEqual([['L', 'Laje']]);
  });
});
