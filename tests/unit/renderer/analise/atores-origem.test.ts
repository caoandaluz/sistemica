import { describe, expect, test } from 'vitest';
import type { AtorInfo, LinhaTabela } from '../../../../src/compartilhado/tipos';
import { atoresMaisCitados, atoresPorPais, linhasDoAtor, linhasDoPais } from '../../../../src/renderer/analise/atores';
import { indexar } from '../../../../src/renderer/analise/indice';
import { linhasDaOrigem, normalizarOrigem, origemPorVideo, OUTROS_ORIGEM, SEM_ORIGEM } from '../../../../src/renderer/analise/origem';
import { LIVRO, linhasBase, recorte } from './apoio';

function comAtores(): LinhaTabela[] {
  const atores: Record<string, string[]> = { L1: ['Ana', 'Bruno'], L2: ['Ana', 'Ana'], E1: ['Carla'], E2: ['Ana'], E4: ['Desconhecido'] };
  return linhasBase().map((l) => ({ ...l, atores: atores[l.id] ?? [] }));
}

const INFO: AtorInfo[] = [
  { ator: 'Ana', pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao' },
  { ator: 'Bruno', pais: ' brasil', tipo: 'partido', fonte: 'pesquisador' },
  { ator: 'Carla', pais: 'Argentina', tipo: 'governo', fonte: 'sugestao' },
  { ator: 'Sem menção', pais: 'Chile', tipo: 'pessoa', fonte: 'sugestao' },
];

describe('atores', () => {
  test('por país: o país conta cada comentário uma vez (união dos atores); temas ligados; "Sem país" por último', () => {
    const r = atoresPorPais(indexar(comAtores(), LIVRO, recorte()), INFO);
    expect(r.map((p) => [p.pais, p.semPais, p.L, p.E, p.total])).toEqual([
      ['Brasil', false, 2, 1, 3],
      ['Argentina', false, 0, 1, 1],
      ['Sem país', true, 0, 1, 1],
    ]);
    expect(r[0]!.atores).toEqual([
      {
        ator: 'Ana', tipo: 'pessoa', fonte: 'sugestao', L: 2, E: 1, total: 3,
        temas: [{ id: 'cat:A1', nome: 'Apoio', n: 2 }, { id: 'cat:A2', nome: 'Ataque', n: 1 }, { id: 'cat:B2', nome: 'Voto', n: 1 }],
      },
      { ator: 'Bruno', tipo: 'partido', fonte: 'pesquisador', L: 1, E: 0, total: 1, temas: [{ id: 'cat:A1', nome: 'Apoio', n: 1 }, { id: 'cat:A2', nome: 'Ataque', n: 1 }] },
    ]);
    expect(r[2]!.atores[0]).toMatchObject({ ator: 'Desconhecido', tipo: '', fonte: 'nenhuma' });
  });

  test('mais citados (comentários distintos) e recorte por vídeo', () => {
    const x = indexar(comAtores(), LIVRO, recorte());
    expect(atoresMaisCitados(x, 2)).toEqual([{ ator: 'Ana', n: 3 }, { ator: 'Bruno', n: 1 }]);
    expect(linhasDoAtor(x, 'Ana').map((l) => l.id)).toEqual(['L1', 'L2', 'E2']);
    const e = indexar(comAtores(), LIVRO, recorte({ video: 'E' }));
    expect(atoresMaisCitados(e, 10)).toEqual([{ ator: 'Ana', n: 1 }, { ator: 'Carla', n: 1 }, { ator: 'Desconhecido', n: 1 }]);
  });
});

describe('normalizarOrigem', () => {
  const um = (t: string) => normalizarOrigem(t);
  test('vazio: nada', () => {
    expect(um('')).toEqual([]);
    expect(um('   ')).toEqual([]);
  });

  test('país antes de " ("; código de duas letras pelo nome em português; nome sem acento nem caixa', () => {
    expect(um('BR (bandeira)')).toEqual([{ pais: 'Brasil', reconhecido: true }]);
    expect(um('Argentina (declarado)')).toEqual([{ pais: 'Argentina', reconhecido: true }]);
    expect(um('ARGENTINA (declarado)')).toEqual([{ pais: 'Argentina', reconhecido: true }]);
    expect(um('Mexico (declarado)')).toEqual([{ pais: 'México', reconhecido: true }]);
    expect(um('Paraguay (declarado)')).toEqual([{ pais: 'Paraguai', reconhecido: true }]);
    expect(um('EUA (declarado)')).toEqual([{ pais: 'Estados Unidos', reconhecido: true }]);
    expect(um('Japão (declarado: mora lá)')).toEqual([{ pais: 'Japão', reconhecido: true }]);
    expect(um('PE (bandeira)')).toEqual([{ pais: 'Peru', reconhecido: true }]);
  });

  test('várias partes e listas de códigos; cada país uma vez; "cidade, país"', () => {
    expect(um('Argentina (declarado); AR (bandeira)')).toEqual([{ pais: 'Argentina', reconhecido: true }]);
    expect(um('Chile (declarado); BR, US (bandeira)')).toEqual([
      { pais: 'Chile', reconhecido: true },
      { pais: 'Brasil', reconhecido: true },
      { pais: 'Estados Unidos', reconhecido: true },
    ]);
    expect(um('Cidade Fictícia, BR (declarado)')).toEqual([{ pais: 'Brasil', reconhecido: true }]);
  });

  test('sigla de UF vira Brasil (antes do código ISO); "Cidade, UF" também; na bandeira o código é sempre país', () => {
    const brasil = [{ pais: 'Brasil', reconhecido: true }];
    for (const uf of 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ')) {
      expect([uf, um(`${uf} (declarado)`)]).toEqual([uf, brasil]);
    }
    expect(um('MG (declarado)')).toEqual(brasil); // não Madagascar
    expect(um('Cidade Fictícia, RJ (declarado)')).toEqual(brasil);
    expect(um('Cidade Fictícia, MS (declarado)')).toEqual(brasil); // não Montserrat
    expect(um('SP')).toEqual(brasil);
    // emoji de bandeira é sempre código ISO de país
    expect(um('PE (bandeira)')).toEqual([{ pais: 'Peru', reconhecido: true }]);
    expect(um('ES (bandeira)')).toEqual([{ pais: 'Espanha', reconhecido: true }]);
    expect(um('Lugar (declarado); PR (bandeira)')).toEqual([{ pais: 'Lugar', reconhecido: false }, { pais: 'Porto Rico', reconhecido: true }]);
  });

  test('UF repetida no mesmo comentário (sozinha, em "Cidade, UF" e junto com "Brasil") conta Brasil uma vez só', () => {
    const brasil = [{ pais: 'Brasil', reconhecido: true }];
    expect(um('SP (declarado); SP (declarado)')).toEqual(brasil);
    expect(um('Cidade Fictícia, RJ (declarado); RJ (declarado); MG (declarado)')).toEqual(brasil);
    expect(um('Brasil (declarado); BA (declarado); BR (bandeira)')).toEqual(brasil);
    const x = indexar(linhasBase().map((l) => ({ ...l, origem: l.id === 'L1' ? 'SP (declarado); Cidade Fictícia, SP (declarado); RS (declarado)' : '' })), LIVRO, recorte());
    expect(origemPorVideo(x).paises).toEqual([{ pais: 'Brasil', L: 1, E: 0, total: 1 }]);
  });

  test('leitura tolerante: sem espaço antes do parêntese, sigla em minúsculas', () => {
    expect(um('BR(bandeira)')).toEqual([{ pais: 'Brasil', reconhecido: true }]);
    expect(um('br (declarado)')).toEqual([{ pais: 'Brasil', reconhecido: true }]);
    expect(um('ar(declarado);us  (bandeira)')).toEqual([{ pais: 'Argentina', reconhecido: true }, { pais: 'Estados Unidos', reconhecido: true }]);
    expect(um('Cidade Fictícia pb(declarado)')).toEqual([{ pais: 'Cidade Fictícia pb', reconhecido: false }]);
    expect(um('Cidade Fictícia, pb(declarado)')).toEqual([{ pais: 'Brasil', reconhecido: true }]);
    expect(um('pe(bandeira)')).toEqual([{ pais: 'Peru', reconhecido: true }]);
  });

  test('não reconhecido fica como está: lugar que não é país, código inexistente', () => {
    expect(um('Bahia (declarado)')).toEqual([{ pais: 'Bahia', reconhecido: false }]);
    expect(um('Cidade Fictícia, FL (declarado)')).toEqual([{ pais: 'Cidade Fictícia, FL', reconhecido: false }]);
    expect(um('ZZ (bandeira)')).toEqual([{ pais: 'ZZ', reconhecido: false }]);
    expect(um('UN (bandeira)')).toEqual([{ pais: 'UN', reconhecido: false }]);
    expect(um('sem parênteses')).toEqual([{ pais: 'sem parênteses', reconhecido: false }]);
    // lugar só de vírgulas: não some (fica como escrito), para não virar "sem origem"
    expect(um(', (declarado)')).toEqual([{ pais: ',', reconhecido: false }]);
  });

  test('origem por vídeo: países, "Outros (como escrito)" e "Sem origem" separados; união por comentário', () => {
    const origens: Record<string, string> = {
      L1: 'BR (bandeira)', L2: 'Brasil (declarado); BR (bandeira)', L3: 'Bahia (declarado)', E1: 'Argentina (declarado); Bahia (declarado)', E2: 'AR (bandeira)', E3: 'Lugar X (declarado)',
    };
    const x = indexar(linhasBase().map((l) => ({ ...l, origem: origens[l.id] ?? '' })), LIVRO, recorte());
    const o = origemPorVideo(x);
    expect(o.paises).toEqual([
      { pais: 'Argentina', L: 0, E: 2, total: 2 },
      { pais: 'Brasil', L: 2, E: 0, total: 2 },
    ]);
    expect(o.outros).toEqual({
      rotulo: OUTROS_ORIGEM, L: 1, E: 2, total: 3,
      escritos: [{ texto: 'Bahia', L: 1, E: 1, total: 2 }, { texto: 'Lugar X', L: 0, E: 1, total: 1 }],
    });
    expect(o.semOrigem).toEqual({ rotulo: SEM_ORIGEM, L: 2, E: 1, total: 3 });
    expect(linhasDaOrigem(x, 'Brasil').map((l) => l.id)).toEqual(['L1', 'L2']);
    expect(linhasDaOrigem(x, OUTROS_ORIGEM).map((l) => l.id)).toEqual(['L3', 'E1', 'E3']);
    expect(linhasDaOrigem(x, SEM_ORIGEM).map((l) => l.id)).toEqual(['L4', 'L5', 'E4']);
  });
});

describe('linhasDoPais (a lista aberta de um país)', () => {
  const x = indexar(comAtores(), LIVRO, recorte());
  test('a união dos comentários dos atores do país, cada um uma vez, na ordem das linhas', () => {
    expect(linhasDoPais(x, INFO, 'Brasil').map((l) => l.id)).toEqual(['L1', 'L2', 'E2']);
    expect(linhasDoPais(x, INFO, 'argentina').map((l) => l.id)).toEqual(['E1']);
    // ator sem país: "Sem país" (texto vazio)
    expect(linhasDoPais(x, INFO, '').map((l) => l.id)).toEqual(['E4']);
    expect(linhasDoPais(x, INFO, 'Chile')).toEqual([]); // o ator do Chile não é citado
  });

  test('segue o recorte e bate com a contagem do país', () => {
    const e = indexar(comAtores(), LIVRO, recorte({ video: 'E' }));
    expect(linhasDoPais(e, INFO, 'Brasil').map((l) => l.id)).toEqual(['E2']);
    for (const ix of [x, e]) for (const p of atoresPorPais(ix, INFO)) expect(linhasDoPais(ix, INFO, p.semPais ? '' : p.pais)).toHaveLength(p.total);
  });
});
