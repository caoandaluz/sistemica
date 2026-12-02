import { describe, expect, it } from 'vitest';
import type { EventoResumo, LoteResumo } from '../../../src/compartilhado/tipos';
import {
  agruparLotes,
  etiquetasDoFiltro,
  eventoCorresponde,
  eventosDoItem,
  filtroVazio,
  loteSemEventoDoFiltro,
  marcaDoLote,
  MAXIMO_DIGITADO_COMENTARIO,
  MAXIMO_ID_COMENTARIO,
  proximoLimiteDesenhado,
  normalizarFiltro,
  normalizarIdComentario,
  rotuloDoQueDesfaz,
} from '../../../src/renderer/historico/modeloHistorico';

const AGORA = Date.parse('2026-11-30T12:00:00.000Z');

function evento(n: number, lote: number, tipo: string, alvo: string, antes: unknown, depois: unknown): EventoResumo {
  return { n, lote, autor: 'Ana', criadoEm: new Date(AGORA).toISOString(), tipo, alvo, antes: JSON.stringify(antes), depois: JSON.stringify(depois), descricaoLote: '' };
}

function lote(n: number, extra: Partial<LoteResumo> = {}, eventos: EventoResumo[] = [evento(n * 10, n, 'estado.mudar', 'L:C0001', 'analisar', 'confiavel')]): LoteResumo {
  return {
    n, autor: 'Ana', criadoEm: new Date(AGORA + n * 1000).toISOString(), descricao: `Lote ${n}`, desfazivel: true, desfazLote: null,
    eventos, totalEventos: eventos.length, ...extra,
  };
}

const criar = (n: number, id = 1) => lote(n, { descricao: 'Anotar' }, [evento(n * 10, n, 'anotacao.criar', 'L:C0001', null, { anotacaoId: id, texto: 'x' })]);
const editar = (n: number, id = 1) =>
  lote(n, { descricao: 'Editar anotação' }, [evento(n * 10, n, 'anotacao.editar', 'L:C0001', { anotacaoId: id, texto: 'x' }, { anotacaoId: id, texto: 'xy' })]);

describe('marcaDoLote', () => {
  it('distingue desfazer e refazer pela descrição e por desfazLote', () => {
    expect(marcaDoLote(lote(5))).toBeNull();
    expect(marcaDoLote(lote(6, { descricao: 'Desfazer: Anotar', desfazLote: 5 }))).toBe('desfazer');
    expect(marcaDoLote(lote(7, { descricao: 'Refazer: Anotar', desfazLote: 6 }))).toBe('refazer');
    expect(marcaDoLote(lote(8, { descricao: 'Refazer: algo' }))).toBeNull(); // sem desfazLote não é compensação
  });
});

describe('agruparLotes (o passo agrupado de anotação é um item só)', () => {
  it('lotes que não são anotação ficam um por item, na ordem dada', () => {
    const itens = agruparLotes([lote(4), lote(3), lote(2)]);
    expect(itens.map((i) => i.lotes.map((l) => l.n))).toEqual([[4], [3], [2]]);
  });

  it('criar e duas edições seguidas da mesma anotação, da mesma pessoa e em menos de 2 min, viram um item', () => {
    const itens = agruparLotes([editar(7), editar(6), criar(5), lote(4)]);
    expect(itens.map((i) => i.lotes.map((l) => l.n))).toEqual([[7, 6, 5], [4]]);
    expect(itens[0]!.passoAgrupado).toBe(true);
    expect(eventosDoItem(itens[0]!).map((e) => e.n)).toEqual([50, 60, 70]); // do mais antigo ao mais novo
  });

  it('não agrupa: outra anotação, outra pessoa, mais de 2 minutos, lote que falta no meio, outro comentário', () => {
    expect(agruparLotes([editar(6, 2), criar(5, 1)]).map((i) => i.lotes.length)).toEqual([1, 1]);
    expect(agruparLotes([{ ...editar(6), autor: 'Beto' }, criar(5)]).map((i) => i.lotes.length)).toEqual([1, 1]);
    expect(agruparLotes([{ ...editar(6), criadoEm: new Date(AGORA + 5 * 1000 + 121_000).toISOString() }, criar(5)]).map((i) => i.lotes.length)).toEqual([1, 1]);
    expect(agruparLotes([editar(7), criar(5)]).map((i) => i.lotes.length)).toEqual([1, 1]); // o lote 6 não está na lista (filtro): não é seguido
    const outro = lote(5, { descricao: 'Anotar' }, [evento(50, 5, 'anotacao.criar', 'L:C0002', null, { anotacaoId: 1, texto: 'x' })]);
    expect(agruparLotes([editar(6), outro]).map((i) => i.lotes.length)).toEqual([1, 1]);
  });

  it('lote com eventos ainda escondidos atrás de "ver mais" nunca entra num passo agrupado', () => {
    const cortado = { ...editar(6), totalEventos: 300 };
    expect(agruparLotes([cortado, criar(5)]).map((i) => i.lotes.length)).toEqual([1, 1]);
  });

  it('o desfazer de um passo agrupado também é um item só; dois desfazeres de anotações diferentes, não', () => {
    const d = (n: number, original: number, id: number) =>
      lote(n, { descricao: 'Desfazer: Anotar', desfazLote: original }, [evento(n * 10, n, 'anotacao.editar', 'L:C0001', { anotacaoId: id, texto: 'xy' }, { anotacaoId: id, texto: 'x' })]);
    const itens = agruparLotes([d(9, 6, 1), d(8, 5, 1), editar(6), criar(5)]);
    expect(itens.map((i) => i.lotes.map((l) => l.n))).toEqual([[9, 8], [6, 5]]);
    expect(itens[0]!.marca).toBe('desfazer');
    expect(agruparLotes([d(9, 6, 2), d(8, 5, 1)]).map((i) => i.lotes.length)).toEqual([1, 1]);
    // desfazeres de lotes que não são vizinhos (dois Ctrl+Z em passos separados): um item para cada
    expect(agruparLotes([d(9, 3, 1), d(8, 5, 1)]).map((i) => i.lotes.length)).toEqual([1, 1]);
  });
});

describe('agruparLotes: desfazer e refazer só juntam o que os originais juntam (revisão)', () => {
  const d = (n: number, original: number, id = 1, extra: Partial<LoteResumo> = {}) =>
    lote(n, { descricao: 'Desfazer: Editar anotação', desfazLote: original, ...extra }, [
      evento(n * 10, n, 'anotacao.editar', 'L:C0001', { anotacaoId: id, texto: 'xy' }, { anotacaoId: id, texto: 'x' }),
    ]);
  const r = (n: number, desfeito: number, id = 1) => d(n, desfeito, id, { descricao: 'Refazer: Editar anotação' });
  const TRES_MIN = 3 * 60_000;

  it('duas edições da mesma anotação com 3 min de distância são dois passos: os dois Ctrl+Z não viram "um passo só"', () => {
    const lento = { ...editar(8), criadoEm: new Date(AGORA + 7 * 1000 + TRES_MIN).toISOString() };
    const itens = agruparLotes([d(10, 7), d(9, 8), lento, editar(7)]);
    expect(itens.map((i) => i.lotes.map((l) => l.n))).toEqual([[10], [9], [8], [7]]);
    expect(itens.every((i) => !i.passoAgrupado)).toBe(true);
  });

  it('desfazer e refazer de um passo que está na lista agrupam; sem os originais na lista, não agrupam', () => {
    const original = [editar(6), criar(5)];
    expect(agruparLotes([d(8, 5), d(7, 6), ...original]).map((i) => i.lotes.map((l) => l.n))).toEqual([[8, 7], [6, 5]]);
    // o refazer compensa os lotes de desfazer, que estão na lista: a cadeia inteira confere
    const itens = agruparLotes([r(10, 8), r(9, 7), d(8, 5), d(7, 6), ...original]);
    expect(itens.map((i) => i.lotes.map((l) => l.n))).toEqual([[10, 9], [8, 7], [6, 5]]);
    // páginas que não trazem os originais: nada de afirmar um passo só
    expect(agruparLotes([d(8, 5), d(7, 6)]).map((i) => i.lotes.length)).toEqual([1, 1]);
  });

  it('o lote mais novo de um passo só pode ser edição (como em juntaComTopo): criar depois de editar não junta', () => {
    const criarDepois = criar(6);
    expect(agruparLotes([criarDepois, editar(5)]).map((i) => i.lotes.length)).toEqual([1, 1]);
    expect(agruparLotes([editar(6), criar(5)]).map((i) => i.lotes.length)).toEqual([2]);
  });
});

describe('rotuloDoQueDesfaz', () => {
  it('desfazer diz "Desfaz o lote N"; refazer diz "Refaz o que o lote N desfez"', () => {
    const um = (extra: Partial<LoteResumo>) => agruparLotes([lote(9, extra)])[0]!;
    expect(rotuloDoQueDesfaz(um({ descricao: 'Desfazer: x', desfazLote: 5 }))).toBe('Desfaz o lote 5');
    expect(rotuloDoQueDesfaz(um({ descricao: 'Refazer: x', desfazLote: 8 }))).toBe('Refaz o que o lote 8 desfez');
    const dois = agruparLotes([
      lote(11, { descricao: 'Refazer: x', desfazLote: 10 }, [evento(110, 11, 'anotacao.editar', 'L:C0001', { anotacaoId: 1 }, { anotacaoId: 1 })]),
      lote(10, { descricao: 'Refazer: x', desfazLote: 9 }, [evento(100, 10, 'anotacao.editar', 'L:C0001', { anotacaoId: 1 }, { anotacaoId: 1 })]),
    ]);
    expect(rotuloDoQueDesfaz({ ...dois[0]!, lotes: dois.flatMap((i) => i.lotes) })).toBe('Refaz o que os lotes 9 a 10 desfizeram');
    expect(rotuloDoQueDesfaz(um({}))).toBe('');
  });
});

describe('número de comentário no filtro', () => {
  it('cabe a resposta (C0001.R01), aceita minúsculas e espaços e recusa o resto', () => {
    expect(MAXIMO_ID_COMENTARIO).toBeGreaterThanOrEqual('C0001.R01'.length);
    expect(normalizarIdComentario(' c0001.r01 ')).toBe('C0001.R01');
    // o campo deixa colar o número com espaços nas pontas (o limite do campo corta antes de aparar)
    expect(MAXIMO_DIGITADO_COMENTARIO).toBeGreaterThanOrEqual('  C0001.R01  '.length);
    expect(normalizarIdComentario('C0001')).toBe('C0001');
    expect(normalizarIdComentario('C0001.R1')).toBeNull();
    expect(normalizarIdComentario('xx')).toBeNull();
  });
});

describe('proximoLimiteDesenhado', () => {
  it('sobe aos poucos até o total e nunca passa dele', () => {
    expect(proximoLimiteDesenhado(0, 50, 3)).toBe(3);
    expect(proximoLimiteDesenhado(48, 50, 3)).toBe(50);
    expect(proximoLimiteDesenhado(50, 50, 3)).toBe(50);
    expect(proximoLimiteDesenhado(7, 0, 3)).toBe(0);
  });
});

describe('filtro', () => {
  it('eventoCorresponde olha tipos e alvo (autor e datas são do lote)', () => {
    const e = evento(1, 1, 'estado.mudar', 'L:C0001', 'a', 'b');
    expect(eventoCorresponde(e, {})).toBe(true);
    expect(eventoCorresponde(e, { tipos: ['estado.mudar'] })).toBe(true);
    expect(eventoCorresponde(e, { tipos: ['posicao.mudar'] })).toBe(false);
    expect(eventoCorresponde(e, { tipos: [] })).toBe(true); // lista vazia = sem filtro de tipo
    expect(eventoCorresponde(e, { alvo: { video: 'L', id: 'C0001' } })).toBe(true);
    expect(eventoCorresponde(e, { alvo: { video: 'E', id: 'C0001' } })).toBe(false);
    expect(eventoCorresponde(e, { autor: 'Outro', de: '2026-01-01' })).toBe(true);
  });

  it('loteSemEventoDoFiltro: o evento que passou está atrás de "ver mais"', () => {
    const filtro = { tipos: ['posicao.mudar'] };
    const escondido = lote(3, {}, [evento(30, 3, 'estado.mudar', 'L:C0001', 'a', 'b')]);
    expect(loteSemEventoDoFiltro({ ...escondido, totalEventos: 450 }, filtro)).toBe(true);
    expect(loteSemEventoDoFiltro(escondido, filtro)).toBe(false); // todos os eventos já estão na tela
    expect(loteSemEventoDoFiltro({ ...escondido, totalEventos: 450 }, {})).toBe(false); // sem filtro de evento, não há o que procurar
    expect(loteSemEventoDoFiltro({ ...escondido, totalEventos: 450 }, { tipos: ['estado.mudar'] })).toBe(false); // já aparece
  });

  it('normalizarFiltro tira o que está vazio', () => {
    expect(normalizarFiltro({ autor: '  ', tipos: [], de: '' })).toEqual({});
    expect(normalizarFiltro({ autor: 'Ana', tipos: ['estado.mudar'], alvo: { video: 'E', id: 'C0002' }, de: '2026-11-01', ate: '2026-11-30' })).toEqual({
      autor: 'Ana', tipos: ['estado.mudar'], alvo: { video: 'E', id: 'C0002' }, de: '2026-11-01', ate: '2026-11-30',
    });
    expect(filtroVazio({})).toBe(true);
    expect(filtroVazio({ autor: 'Ana' })).toBe(false);
  });

  it('etiquetasDoFiltro: uma etiqueta por condição (um tipo por etiqueta) e o filtro sem ela', () => {
    const f = { autor: 'Ana', tipos: ['estado.mudar', 'posicao.mudar'], alvo: { video: 'L' as const, id: 'C0001' }, de: '2026-11-01', ate: '2026-11-30' };
    const e = etiquetasDoFiltro(f);
    expect(e.map((x) => x.texto)).toEqual(['Pessoa: Ana', 'Tipo: Estado', 'Tipo: Posição', 'Comentário: Laje C0001', 'De 01/11/2026', 'Até 30/11/2026']);
    expect(e[0]!.semEla).toEqual({ tipos: ['estado.mudar', 'posicao.mudar'], alvo: f.alvo, de: f.de, ate: f.ate });
    expect(e[1]!.semEla.tipos).toEqual(['posicao.mudar']);
    expect(e[2]!.semEla.tipos).toEqual(['estado.mudar']);
    expect(etiquetasDoFiltro({ tipos: ['estado.mudar'] })[0]!.semEla).toEqual({});
  });
});
