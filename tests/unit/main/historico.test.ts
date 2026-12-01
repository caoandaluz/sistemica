// Histórico completo (contrato 4, v1.9): `historico.buscar` (lotes com filtros, 50 por página, mais recentes primeiro,
// paginação por faixa de `n`), `historico.eventos` (os próximos 200 eventos de um lote), `historico.autores` e o
// trabalho `exportar-registro` (csv e xlsx, com o hash de cada evento e a proteção contra fórmula).
import { afterAll, describe, expect, test } from 'vitest';
import type { Operacao } from '../../../src/compartilhado/operacoes';
import type { LoteResumo } from '../../../src/compartilhado/tipos';
import type { Banco } from '../../../src/main/db/abrir';
import { gravarLote, type EventoNovo } from '../../../src/main/db/eventos';
import {
  autoresDoHistorico, buscarHistorico, EVENTOS_POR_LOTE, eventosDoLote, FiltroHistoricoZ, LOTES_POR_PAGINA, type FiltroHistorico,
} from '../../../src/main/db/historico';
import { aplicarLote, type Contexto } from '../../../src/main/db/motor';
import { Pilha } from '../../../src/main/db/pilha';
import { ErroCancelado } from '../../../src/main/trabalho/erros';
import { exportarRegistroDoBanco } from '../../../src/exportar/registro';
import { EntradaRegistroZ, MARCA_CORTE_REGISTRO, nomeSugeridoRegistro } from '../../../src/exportar/registro-entrada';
import { lerPlanilha } from '../exportar/ler';
import { limparProjetos, novoProjeto, relogio, um } from './projeto-teste';

afterAll(limparProjetos);

const L = (id: string) => ({ video: 'L' as const, id });
const ctx = (autor: string, agora: () => string = relogio()): Contexto => ({ autor, agora, admin: true });
const estado = (id: string, valor: 'analisar' | 'confiavel' | 'nao_revisado'): Operacao => ({ tipo: 'estado.mudar', alvo: L(id), valor });
const lotes = (b: Banco, f: FiltroHistorico, cursor: number | null = null) => buscarHistorico(b, f, cursor).lotes.map((l) => l.n);

/** Todas as páginas, seguindo o cursor. */
function todas(b: Banco, f: FiltroHistorico): number[] {
  const ns: number[] = [];
  let cursor: number | null = null;
  for (let i = 0; i < 10_000; i++) {
    const p = buscarHistorico(b, f, cursor);
    ns.push(...p.lotes.map((l) => l.n));
    if (p.proximo === null) return ns;
    expect(p.lotes).toHaveLength(LOTES_POR_PAGINA);
    expect(p.proximo).toBe(p.lotes.at(-1)!.n);
    cursor = p.proximo;
  }
  throw new Error('paginação sem fim');
}

/** Projeto com lotes de duas pessoas, em dias diferentes (no fuso local), e um lote de código. */
function cenario() {
  const { banco: b } = novoProjeto();
  const em = (dia: number, h: number, min = 0) => () => new Date(2026, 10, dia, h, min, 0).toISOString();
  const ana = aplicarLote(b, { descricao: 'Ana marca', operacoes: [estado('C0001', 'analisar'), estado('C0002', 'confiavel')] }, ctx('Ana', em(27, 0, 0)));
  const bia = aplicarLote(b, { descricao: 'Bia marca', operacoes: [estado('C0003', 'analisar')] }, ctx('Bia', em(27, 23, 59)));
  const ana2 = aplicarLote(b, { descricao: 'Ana anota', operacoes: [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'nota' }] }, ctx('Ana', em(28, 0, 1)));
  const cod = aplicarLote(b, { descricao: 'Renomear', operacoes: [{ tipo: 'categoria.renomear', codigo: 'SEG', nome: 'Segurança pública' }] }, ctx('Bia', em(29, 12)));
  return { b, ana: ana.lote, bia: bia.lote, ana2: ana2.lote, cod: cod.lote };
}

describe('buscarHistorico', () => {
  test('sem filtro: todos os lotes, mais recentes primeiro, com eventos e totais', () => {
    const { b, ana, bia, ana2, cod } = cenario();
    const r = buscarHistorico(b, {}, null);
    expect(r.proximo).toBeNull();
    expect(r.lotes.map((l) => l.n)).toEqual([cod, ana2, bia, ana, 1]);
    const l = r.lotes.find((x) => x.n === ana)!;
    expect(l).toMatchObject({ autor: 'Ana', descricao: 'Ana marca', desfazivel: true, desfazLote: null, totalEventos: 2 } satisfies Partial<LoteResumo>);
    expect(l.criadoEm).toBe(new Date(2026, 10, 27, 0, 0, 0).toISOString());
    expect(l.eventos.map((e) => [e.tipo, e.alvo, e.antes, e.depois])).toEqual([
      ['estado.mudar', 'L:C0001', '"nao_revisado"', '"analisar"'],
      ['estado.mudar', 'L:C0002', '"nao_revisado"', '"confiavel"'],
    ]);
    expect(l.eventos[0]).toMatchObject({ lote: ana, autor: 'Ana', criadoEm: l.criadoEm, descricaoLote: 'Ana marca' });
    expect(r.lotes.at(-1)).toMatchObject({ n: 1, autor: 'programa', desfazivel: false, totalEventos: 1 });
  });

  test('filtro por autor, por tipo, por alvo, por datas (fuso local, inclusivas) e combinados', () => {
    const { b, ana, bia, ana2, cod } = cenario();
    expect(lotes(b, { autor: 'Ana' })).toEqual([ana2, ana]);
    expect(lotes(b, { autor: 'Ninguém' })).toEqual([]);
    expect(lotes(b, { tipos: ['estado.mudar'] })).toEqual([bia, ana]);
    expect(lotes(b, { tipos: ['anotacao.criar', 'categoria.renomear'] })).toEqual([cod, ana2]);
    expect(lotes(b, { alvo: L('C0001') })).toEqual([ana2, ana]);
    expect(lotes(b, { alvo: L('C0003') })).toEqual([bia]);
    expect(lotes(b, { de: '2026-11-27', ate: '2026-11-27' })).toEqual([bia, ana]);
    expect(lotes(b, { de: '2026-11-28' })).toEqual([cod, ana2]);
    expect(lotes(b, { ate: '2026-11-26' })).toEqual([1]);
    // combinados: o mesmo evento passa no tipo e no alvo; o lote, no autor e nas datas
    expect(lotes(b, { tipos: ['anotacao.criar'], alvo: L('C0001') })).toEqual([ana2]);
    expect(lotes(b, { tipos: ['estado.mudar'], alvo: L('C0001'), autor: 'Bia' })).toEqual([]);
    expect(lotes(b, { autor: 'Ana', de: '2026-11-28', ate: '2026-11-28' })).toEqual([ana2]);
    expect(lotes(b, { autor: 'Bia', tipos: ['estado.mudar'], de: '2026-11-27', ate: '2026-11-27' })).toEqual([bia]);
    // lista de tipos vazia é "sem filtro de tipo" (como sem o campo)
    expect(lotes(b, { tipos: [] })).toEqual(lotes(b, {}));
    expect(lotes(b, { tipos: [], autor: 'Ana' })).toEqual([ana2, ana]);
    // o lote que passa vem com todos os seus eventos, não só os que passaram no filtro
    expect(buscarHistorico(b, { alvo: L('C0002') }, null).lotes[0]!.eventos).toHaveLength(2);
  });

  test('o desfazer de um passo agrupado (anotação criada e editada em seguida) aparece como dois lotes com desfazLote', () => {
    const { banco: b } = novoProjeto();
    const agora = relogio();
    const c = ctx('Ana', agora);
    const pilha = new Pilha();
    const criar = aplicarLote(b, { descricao: 'Anotar', operacoes: [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'um' }] }, c);
    pilha.registrar(criar.lote, 'Anotar', b);
    const id = um<{ id: number }>(b, 'SELECT max(id) AS id FROM anotacao').id;
    const editar = aplicarLote(b, { descricao: 'Anotar', operacoes: [{ tipo: 'anotacao.editar', alvo: L('C0001'), anotacaoId: id, texto: 'um dois' }] }, c);
    pilha.registrar(editar.lote, 'Anotar', b);
    const r = pilha.desfazer(b, c);
    expect('recusado' in r).toBe(false);
    const [primeiro, segundo] = buscarHistorico(b, {}, null).lotes;
    // desfeitos do último ao primeiro, um lote de desfazer para cada lote do passo
    expect(primeiro).toMatchObject({ desfazLote: criar.lote, desfazivel: true });
    expect(segundo).toMatchObject({ desfazLote: editar.lote, desfazivel: true });
    expect(primeiro!.eventos[0]!.tipo).toBe('anotacao.criar');
    expect(lotes(b, { tipos: ['anotacao.editar'] })).toEqual([segundo!.n, editar.lote]);
  });

  test('cursor: páginas de 50 por faixa de n, sem repetir nem pular; a última com proximo nulo', () => {
    const { banco: b } = novoProjeto();
    const c = ctx('Ana');
    for (let i = 0; i < 120; i++)
      aplicarLote(b, { descricao: `l${i}`, operacoes: [estado(i % 2 === 0 ? 'C0001' : 'C0002', i % 4 < 2 ? 'analisar' : 'confiavel')] }, c);
    const ns = todas(b, {});
    expect(ns).toEqual(Array.from({ length: 121 }, (_, i) => 121 - i));
    const p2 = buscarHistorico(b, {}, 72);
    expect(p2.lotes[0]!.n).toBe(71);
    expect(todas(b, { alvo: L('C0001') })).toEqual(ns.filter((n) => n > 1 && n % 2 === 0));
    // cursor depois do fim e cursor 1: nada
    expect(buscarHistorico(b, {}, 1)).toEqual({ lotes: [], proximo: null });
    expect(lotes(b, {}, 10_000)).toHaveLength(50);
  });

  test('lote com mais de 200 eventos: os 200 primeiros, totalEventos, e o resto por eventosDoLote', () => {
    const { banco: b } = novoProjeto();
    const evs: EventoNovo[] = Array.from({ length: 450 }, (_, i) => ({ classe: 'dados', tipo: 'estado.mudar', alvo: `L:C${String(i).padStart(4, '0')}`, antes: '"a"', depois: '"b"' }));
    const g = gravarLote(b, { autor: 'Ana', criadoEm: '2026-11-27T10:00:00.000Z', descricao: 'grande', desfazivel: true, desfazLote: null }, evs);
    gravarLote(b, { autor: 'Bia', criadoEm: '2026-11-27T11:00:00.000Z', descricao: 'depois', desfazivel: true, desfazLote: null }, evs.slice(0, 1));
    const l = buscarHistorico(b, {}, null).lotes.find((x) => x.n === g.lote)!;
    expect(EVENTOS_POR_LOTE).toBe(200);
    expect(l.totalEventos).toBe(450);
    expect(l.eventos.map((e) => e.n)).toEqual(Array.from({ length: 200 }, (_, i) => g.primeiroEvento + i));
    const p1 = eventosDoLote(b, g.lote, l.eventos.at(-1)!.n);
    expect(p1.eventos.map((e) => e.n)).toEqual(Array.from({ length: 200 }, (_, i) => g.primeiroEvento + 200 + i));
    expect(p1.proximo).toBe(g.primeiroEvento + 399);
    const p2 = eventosDoLote(b, g.lote, p1.proximo!);
    expect(p2.eventos.map((e) => e.n)).toEqual(Array.from({ length: 50 }, (_, i) => g.primeiroEvento + 400 + i));
    expect(p2.proximo).toBeNull();
    expect(p2.eventos[0]).toMatchObject({ lote: g.lote, autor: 'Ana', descricaoLote: 'grande' });
    // depois de 0: do começo; lote que não existe: nada
    expect(eventosDoLote(b, g.lote, 0).eventos[0]!.n).toBe(g.primeiroEvento);
    expect(eventosDoLote(b, 9999, 0)).toEqual({ eventos: [], proximo: null });
    // um lote de 200 exatos acaba sem proximo
    const g2 = gravarLote(b, { autor: 'Ana', criadoEm: '2026-11-27T12:00:00.000Z', descricao: '200', desfazivel: true, desfazLote: null }, evs.slice(0, 200));
    expect(eventosDoLote(b, g2.lote, 0)).toMatchObject({ proximo: null });
    expect(eventosDoLote(b, g2.lote, 0).eventos).toHaveLength(200);
  });

  test('autores distintos em ordem alfabética', () => {
    const { b } = cenario();
    aplicarLote(b, { descricao: 'x', operacoes: [estado('C0005', 'analisar')] }, ctx('Álvaro'));
    expect(autoresDoHistorico(b)).toEqual(['Álvaro', 'Ana', 'Bia', 'programa']);
  });
});

describe('FiltroHistoricoZ (zod estrito)', () => {
  test('limites do contrato', () => {
    const ok = (f: unknown) => FiltroHistoricoZ.safeParse(f).success;
    expect(ok({})).toBe(true);
    expect(ok({ autor: 'Ana', tipos: ['estado.mudar', 'importacao.aplicar'], alvo: L('C0001'), de: '2026-11-01', ate: '2026-11-30' })).toBe(true);
    expect(ok({ autor: '' })).toBe(false);
    expect(ok({ autor: 'x'.repeat(201) })).toBe(false);
    expect(ok({ tipos: ['tudo.apagar'] })).toBe(false);
    expect(ok({ tipos: Array.from({ length: 31 }, () => 'estado.mudar') })).toBe(false);
    expect(ok({ de: '2026-13-01' })).toBe(false);
    expect(ok({ de: '2026-02-30' })).toBe(false);
    expect(ok({ ate: '30/11/2026' })).toBe(false);
    expect(ok({ outro: 1 })).toBe(false);
    expect(ok({ alvo: { video: 'X', id: 'C0001' } })).toBe(false);
  });
});

describe('desempenho', () => {
  test('com 50.000 eventos sintéticos, uma página em até 300 ms (sem filtro, por tipo, por autor, por alvo e no fim)', () => {
    const { banco: b } = novoProjeto();
    const autores = ['Ana', 'Bia', 'Caio'];
    b.transacao(() => {
      let total = 0;
      for (let i = 0; total < 50_000; i++) {
        // lotes de 1 a 9 eventos, e um de 3.000 a cada tanto (como uma importação)
        const k = i % 997 === 500 ? 3000 : 1 + (i % 9);
        const evs: EventoNovo[] = Array.from({ length: k }, (_, j) => ({
          classe: 'dados',
          tipo: j % 50 === 49 ? 'categoria.renomear' : 'estado.mudar',
          alvo: `L:C${String((i * 7 + j) % 4000).padStart(4, '0')}`,
          antes: '"nao_revisado"',
          depois: '"analisar"',
        }));
        const dia = 1 + Math.floor(i / 400);
        gravarLote(b, { autor: autores[i % 3]!, criadoEm: new Date(2026, 9, dia, 12).toISOString(), descricao: `lote ${i}`, desfazivel: true, desfazLote: null }, evs);
        total += k;
      }
    });
    const nEventos = um<{ n: number }>(b, 'SELECT count(*) AS n FROM evento').n;
    expect(nEventos).toBeGreaterThanOrEqual(50_000);
    const limite = process.env.CI ? 900 : 300;
    const medir = (rotulo: string, f: FiltroHistorico, cursor: number | null) => {
      buscarHistorico(b, f, cursor); // aquece as instruções preparadas
      const t0 = performance.now();
      const r = buscarHistorico(b, f, cursor);
      const ms = performance.now() - t0;
      console.log(`[tempo] histórico, ${rotulo}: ${ms.toFixed(1)} ms; limite ≤ ${limite} ms (${nEventos} eventos)`);
      expect(ms, rotulo).toBeLessThanOrEqual(limite);
      return r;
    };
    const ultimo = um<{ n: number }>(b, 'SELECT max(n) AS n FROM lote').n;
    expect(medir('primeira página', {}, null).lotes).toHaveLength(50);
    expect(medir('página do meio', {}, Math.floor(ultimo / 2)).lotes[0]!.n).toBe(Math.floor(ultimo / 2) - 1);
    expect(medir('tipo raro', { tipos: ['categoria.renomear'] }, null).lotes.length).toBeGreaterThan(0);
    expect(medir('autor', { autor: 'Caio' }, null).lotes.every((l) => l.autor === 'Caio')).toBe(true);
    expect(medir('alvo', { alvo: L('C0123') }, null).lotes.length).toBeGreaterThan(0);
    expect(medir('datas', { de: '2026-10-03', ate: '2026-10-03' }, null).lotes).toHaveLength(50);
    expect(medir('tipo que não existe', { tipos: ['qdpx.guid'] }, null)).toEqual({ lotes: [], proximo: null });
    expect(medir('última página', {}, 30).proximo).toBeNull();
  });
});

describe('exportar o registro (trabalho exportar-registro)', () => {
  const CABECALHO = ['Nº', 'Lote', 'Data e hora', 'Pessoa', 'Tipo', 'Alvo', 'Antes', 'Depois', 'Motivo', 'Descrição do lote', 'Desfaz o lote', 'Hash'];
  const semCancelar = { progresso: () => undefined, cancelado: () => false };

  /** Projeto com um lote de autor `=x` e descrição `@x` e uma anotação de 40.000 unidades UTF-16. */
  function projetoPerigoso() {
    const { banco: b } = novoProjeto();
    const r = aplicarLote(b, { descricao: '@x', operacoes: [estado('C0001', 'analisar'), estado('C0002', 'confiavel')] }, ctx('=x'));
    // um evento longo (o canal limita a anotação a 10.000; um evento antigo ou importado pode ser maior)
    const depois = JSON.stringify({ anotacaoId: 1, autor: 'Bia', criada_em: '2026-11-27T10:00:00.000Z', texto: '👍🏽'.repeat(10_000) });
    gravarLote(b, { autor: 'Bia', criadoEm: '2026-11-27T10:00:00.000Z', descricao: 'longa', desfazivel: true, desfazLote: null }, [
      { classe: 'dados', tipo: 'anotacao.criar', alvo: 'L:C0003', antes: 'null', depois },
    ]);
    return { b, lote: r.lote };
  }
  const hashes = (b: Banco) => b.prepare('SELECT n, hash FROM evento ORDER BY n').all() as { n: number; hash: string }[];

  test('csv: UTF-8 com BOM, ";", as colunas do contrato, o hash de cada evento igual ao do banco e o apóstrofo em =x e @x', async () => {
    const { b, lote } = projetoPerigoso();
    const bytes = await exportarRegistroDoBanco(b, { filtro: {}, formato: 'csv' }, semCancelar);
    const texto = Buffer.from(bytes).toString('utf8');
    expect(texto.startsWith('﻿')).toBe(true);
    const linhas = texto.slice(1).split('\r\n').filter((l) => l !== '');
    expect(linhas[0]).toBe(CABECALHO.join(';'));
    const banco = hashes(b);
    expect(linhas).toHaveLength(banco.length + 1);
    // a última coluna é o hash (nunca tem ";" nem aspas), a primeira o número do evento
    for (const [i, h] of banco.entries()) {
      const l = linhas[i + 1]!;
      expect(l.split(';')[0]).toBe(String(h.n));
      expect(l.slice(l.lastIndexOf(';') + 1)).toBe(h.hash);
    }
    const doLote = linhas.filter((l) => l.split(';')[1] === String(lote));
    expect(doLote).toHaveLength(2);
    for (const l of doLote) {
      expect(l.split(';')[3]).toBe("'=x");
      expect(l).toContain(";'@x;");
    }
  });

  test('xlsx: texto sempre célula de texto (=x e @x intactos, sem fórmula), números como número, hash igual ao do banco', async () => {
    const { b, lote } = projetoPerigoso();
    const bytes = await exportarRegistroDoBanco(b, { filtro: {}, formato: 'xlsx' }, semCancelar);
    const p = lerPlanilha(bytes);
    expect(p.nomes).toEqual(['Registro']);
    const linhas = p.linhas('Registro');
    expect(linhas[0]).toEqual(CABECALHO);
    const banco = hashes(b);
    expect(linhas.slice(1).map((l) => [l[0], l[11]])).toEqual(banco.map((h) => [h.n, h.hash]));
    const i = linhas.findIndex((l) => l[1] === lote);
    expect(p.celula('Registro', `D${i + 1}`)).toEqual({ tipo: 'texto', valor: '=x', formula: null });
    expect(p.celula('Registro', `J${i + 1}`)).toEqual({ tipo: 'texto', valor: '@x', formula: null });
    for (const c of p.celulas('Registro').values()) expect(c.formula).toBeNull();
    // data e hora no fuso local; "Desfaz o lote" vazio
    const l = linhas[i]!;
    const d = new Date(um<{ criado_em: string }>(b, 'SELECT criado_em FROM lote WHERE n = ?', lote).criado_em);
    const dois = (n: number) => String(n).padStart(2, '0');
    expect(l[2]).toBe(`${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())} ${dois(d.getHours())}:${dois(d.getMinutes())}:${dois(d.getSeconds())}`);
    expect(l[10]).toBeNull();
    expect(l[4]).toBe('estado.mudar');
    expect(l[5]).toBe('L:C0001');
  });

  test('célula acima de 32.000 caracteres é cortada por grafema, com a marca, nos dois formatos', async () => {
    const { b } = projetoPerigoso();
    for (const formato of ['csv', 'xlsx'] as const) {
      const bytes = await exportarRegistroDoBanco(b, { filtro: { tipos: ['anotacao.criar'] }, formato }, semCancelar);
      const depois =
        formato === 'xlsx'
          ? String(lerPlanilha(bytes).linhas('Registro')[1]![7])
          : Buffer.from(bytes).toString('utf8').split('\r\n')[1]!.split(';')[7]!.replace(/^"|"$/g, '').replaceAll('""', '"');
      expect(depois.length).toBeLessThanOrEqual(32_000);
      expect(depois.endsWith(MARCA_CORTE_REGISTRO)).toBe(true);
      // nenhum grafema partido: antes da marca só há o emoji inteiro (4 unidades)
      expect(depois.slice(0, -MARCA_CORTE_REGISTRO.length)).toMatch(/^\{"anotacaoId":\d+,"autor":"Bia","criada_em":"[^"]+","texto":"(👍🏽)+$/u);
    }
  });

  test('tipos vazio no registro exportado também é sem filtro', async () => {
    const { b } = projetoPerigoso();
    const n = (await exportarRegistroDoBanco(b, { filtro: { tipos: [] }, formato: 'xlsx' }, semCancelar)) as Uint8Array;
    expect(lerPlanilha(n).linhas('Registro')).toHaveLength(hashes(b).length + 1);
  });

  test('a leitura da página roda numa transação de leitura e, já dentro de uma, lê nela', () => {
    const { banco: b } = novoProjeto();
    expect(b.isTransaction).toBe(false);
    expect(buscarHistorico(b, {}, null).lotes).toHaveLength(1);
    expect(b.isTransaction).toBe(false);
    b.transacao(() => {
      expect(buscarHistorico(b, {}, null).lotes).toHaveLength(1);
      expect(eventosDoLote(b, 1, 0).eventos).toHaveLength(1);
      expect(b.isTransaction).toBe(true);
    });
    expect(b.isTransaction).toBe(false);
  });

  test('os filtros valem por evento; o desfazer leva o número do lote desfeito; progresso até o total', async () => {
    const { b } = projetoPerigoso();
    const pilha = new Pilha();
    const r = aplicarLote(b, { descricao: 'outra', operacoes: [estado('C0004', 'analisar')] }, ctx('Ana'));
    pilha.registrar(r.lote, 'outra', b);
    expect('recusado' in pilha.desfazer(b, ctx('Ana'))).toBe(false);
    const progresso: [number, number | null][] = [];
    const bytes = await exportarRegistroDoBanco(
      b,
      { filtro: { tipos: ['estado.mudar'], autor: 'Ana' }, formato: 'xlsx' },
      { progresso: (f, t) => void progresso.push([f, t]), cancelado: () => false },
    );
    const linhas = lerPlanilha(bytes).linhas('Registro').slice(1);
    expect(linhas.map((l) => [l[3], l[5], l[10]])).toEqual([
      ['Ana', 'L:C0004', null],
      ['Ana', 'L:C0004', r.lote],
    ]);
    expect(progresso[0]).toEqual([0, 2]);
    expect(progresso.at(-1)).toEqual([2, 2]);
  });

  test('cancelado: ErroCancelado', async () => {
    const { b } = projetoPerigoso();
    await expect(exportarRegistroDoBanco(b, { filtro: {}, formato: 'csv' }, { progresso: () => undefined, cancelado: () => true })).rejects.toThrow(ErroCancelado);
  });

  test('entrada fora da forma lança; nome sugerido', async () => {
    const { b } = projetoPerigoso();
    expect(EntradaRegistroZ.safeParse({ filtro: {}, formato: 'ods' }).success).toBe(false);
    expect(EntradaRegistroZ.safeParse({ filtro: { autor: '' }, formato: 'csv' }).success).toBe(false);
    expect(EntradaRegistroZ.safeParse({ filtro: {}, formato: 'csv', caminho: 'x' }).success).toBe(false);
    await expect(exportarRegistroDoBanco(b, { filtro: {}, formato: 'ods' }, semCancelar)).rejects.toThrow();
    expect(nomeSugeridoRegistro(new Date(2026, 10, 30, 23, 59), 42)).toBe('Sistemica - registro - 2026-11-30 - e42');
  });
});
