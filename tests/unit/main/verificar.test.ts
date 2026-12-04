// Respostas em bloco de Verificar (contrato 1.3 e 3.2, item 8) sobre o projeto fictício: grupos `r10-h4` (L C0018,
// L C0023, L C0024 e E C0017; "não" tira o CUSTO-OBRA R10-H4 de L C0024 e os atores R10-H4 dos outros três) e
// `r13-h3` (L C0024; "não" tira o DEMORA-OBRA R13-H3). A lista de grupos conferidos é passada em cada teste.
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { Banco } from '../../../src/main/db/abrir';
import { aplicarEvento, conferirAlvo, type EventoGravado } from '../../../src/main/db/aplicar';
import { lerGanchoConferidas, RESPOSTAS_CONFERIDAS, respostasConferidas, sha256Respostas } from '../../../src/main/db/conferidas';
import { revisadosHoje } from '../../../src/main/db/consultas';
import { gravarLote } from '../../../src/main/db/eventos';
import { aplicarLote, comporLote, ErroOperacao, ErroPermissao, type Contexto } from '../../../src/main/db/motor';
import { Pilha } from '../../../src/main/db/pilha';
import { conferirReconstrucao } from '../../../src/main/db/reconstruir';
import {
  avisoJaEstavam, avisoSubstituidas, listaDeRotulos, loteDaRespostaVigente, membrosDoGrupo, responderGrupo as responderOuPedir, resumoGrupos,
} from '../../../src/main/db/verificar';
import type { PedidoConfirmacao } from '../../../src/compartilhado/tipos';
import { cadeiaQuebrada, conta, contexto, limparProjetos, novoProjeto, um } from './projeto-teste';

// Pasta temporária própria deste arquivo (projetos e reconstruções): o teste da Etapa 1 que confere que a reconstrução
// não deixa pasta em tmpdir() olha a pasta da rodada, que os arquivos de teste dividem em paralelo, e veria as
// reconstruções daqui no meio da conta.
const VARIAVEIS = ['TMP', 'TEMP', 'TMPDIR'] as const;
const ambienteAntes = new Map<string, string | undefined>();
let propria = '';
beforeAll(() => {
  propria = mkdtempSync(join(tmpdir(), 'sis-verificar-'));
  for (const v of VARIAVEIS) {
    ambienteAntes.set(v, process.env[v]);
    process.env[v] = propria;
  }
});
afterAll(() => {
  limparProjetos();
  for (const v of VARIAVEIS) {
    const antes = ambienteAntes.get(v);
    if (antes === undefined) delete process.env[v];
    else process.env[v] = antes;
  }
  if (propria) rmSync(propria, { recursive: true, force: true });
});

const L = (id: string) => ({ video: 'L' as const, id });
const E = (id: string) => ({ video: 'E' as const, id });
type Evento = { n: number; lote: number; classe: string; tipo: string; alvo: string; antes: string; depois: string };
const eventos = (b: Banco, lote: number) => b.prepare('SELECT n, lote, classe, tipo, alvo, antes, depois FROM evento WHERE lote = ? ORDER BY n').all(lote) as Evento[];
const resumoEv = (b: Banco, lote: number) => eventos(b, lote).map((e) => `${e.tipo} ${e.alvo} ${e.antes} -> ${e.depois}`);
const nLotes = (b: Banco) => conta(b, 'SELECT count(*) n FROM lote');
const resposta = (b: Banco, g: string) => um<{ r: string | null }>(b, 'SELECT resposta_atual AS r FROM grupo_verificar WHERE id = ?', g).r;
const estado = (b: Banco, a: { video: string; id: string }) =>
  um<{ v: string }>(b, 'SELECT estado AS v FROM comentario_estado WHERE video = ? AND id = ?', a.video, a.id).v;
const atores = (b: Banco, a: { video: string; id: string }) =>
  b.prepare('SELECT ator, regra FROM ator_comentario WHERE video = ? AND id = ? ORDER BY ordem').all(a.video, a.id) as { ator: string; regra: string }[];
const ativas = (b: Banco, a: { video: string; id: string }) =>
  (b.prepare('SELECT codigo FROM aplicacao WHERE video = ? AND comentario = ? AND ativa = 1 ORDER BY id').all(a.video, a.id) as { codigo: string }[]).map(
    (x) => x.codigo,
  );
const idAplicacao = (b: Banco, regra: string) => um<{ id: number }>(b, 'SELECT id FROM aplicacao WHERE regra = ?', regra).id;

/** Lista de conferidos com o SHA-256 das respostas guardadas no banco (o teste faz o papel do pesquisador). */
function conferidos(b: Banco, ...grupos: string[]): Map<string, string> {
  return new Map(
    grupos.map((g) => [g, createHash('sha256').update(um<{ r: string }>(b, 'SELECT respostas AS r FROM grupo_verificar WHERE id = ?', g).r, 'utf8').digest('hex')]),
  );
}

type Retrato = { aplicacoes: unknown[]; estados: { video: string; id: string; estado: string }[]; atores: unknown[]; respostas: unknown[] };

/**
 * Estado da análise que as respostas mexem: aplicações ativas (sem a proveniência, que traz o número do evento que
 * criou a linha), estado dos comentários, atores e respostas.
 */
function retrato(b: Banco): Retrato {
  return {
    aplicacoes: b.prepare('SELECT id, video, comentario, codigo, citacao, fonte, regra, trecho_video, camada FROM aplicacao WHERE ativa = 1 ORDER BY id').all(),
    estados: b.prepare('SELECT * FROM comentario_estado ORDER BY video, id').all() as Retrato['estados'],
    atores: b.prepare('SELECT * FROM ator_comentario ORDER BY video, id, ordem').all(),
    respostas: b.prepare('SELECT id, resposta_atual FROM grupo_verificar ORDER BY rowid').all(),
  };
}

const ultimo = (b: Banco) => um<{ n: number }>(b, 'SELECT max(n) AS n FROM evento').n;
type Gravado = { lote: number; avisos: string[]; alvos: { video: string; id: string }[]; mudou: string[] };
/** A resposta gravou (não é pedido de confirmação). */
/** Responde e exige que o lote tenha sido gravado (os testes de antes da v1.9 e os sem conflito). */
const responderGrupo = (...a: Parameters<typeof responderOuPedir>): Gravado => lote(responderOuPedir(...a));
function lote(r: Gravado | PedidoConfirmacao): Gravado {
  if ('confirmar' in r) throw new Error(`pedido de confirmação inesperado: ${r.comentarios.join(', ')}`);
  return r;
}
/** A resposta pediu confirmação (nada gravado). */
function pedido(r: Gravado | PedidoConfirmacao): PedidoConfirmacao {
  if (!('confirmar' in r)) throw new Error(`gravou o lote ${r.lote} sem pedir confirmação`);
  return r;
}

const AVISO_REVISADO = (rotulo: string) => `${rotulo}: já tinha sido revisado; o estado ficou como estava`;
const AVISO_MUDOU = (rotulo: string) => `${rotulo}: mudou depois da preparação; não foi alterado`;

/** Troca as respostas guardadas de um grupo (o teste faz o papel de outro pacote; conferidos() lê o JSON novo). */
const guardar = (b: Banco, g: string, respostas: unknown) =>
  b.prepare('UPDATE grupo_verificar SET respostas = ? WHERE id = ?').run(JSON.stringify(respostas), g);

/** Ponto de salvamento como a Tarefa 4 o grava: o número do último evento e o evento de registro `ponto.criar`. */
function criarPontoNaMao(b: Banco): number {
  const evento = um<{ n: number }>(b, 'SELECT max(n) AS n FROM evento').n;
  gravarLote(b, { autor: 't', criadoEm: '2026-11-28T10:00:00.000Z', descricao: 'Ponto P', desfazivel: false, desfazLote: null }, [
    { classe: 'registro', tipo: 'ponto.criar', alvo: 'ponto:1', antes: 'null', depois: JSON.stringify({ nome: 'P', evento, automatico: false }) },
  ]);
  return evento;
}

/**
 * Restauração de ponto como o contrato 3.4 a descreve (a Tarefa 4 ainda não existe): um lote `desfazivel = 0` com os
 * inversos de todos os eventos de dados depois do ponto, em ordem inversa, conferidos como na seção 3.3, e o evento de
 * registro `ponto.restaurar`.
 */
function restaurarNaMao(b: Banco, eventoDoPonto: number): number {
  return b.transacao(() => {
    const dados = b.prepare("SELECT n, tipo, classe, alvo, antes, depois FROM evento WHERE n > ? AND classe = 'dados' ORDER BY n DESC").all(eventoDoPonto) as EventoGravado[];
    const ultimo = um<{ n: number }>(b, 'SELECT max(n) AS n FROM evento').n;
    const inversos = dados.map((e) => ({ classe: 'dados' as const, tipo: e.tipo, alvo: e.alvo, antes: e.depois, depois: e.antes }));
    const g = gravarLote(b, { autor: 't', criadoEm: '2026-11-28T10:00:01.000Z', descricao: 'Restaurar P', desfazivel: false, desfazLote: null }, [
      ...inversos,
      { classe: 'registro', tipo: 'ponto.restaurar', alvo: 'ponto:1', antes: JSON.stringify({ eventoAtual: ultimo }), depois: JSON.stringify({ eventoDoPonto }) },
    ]);
    inversos.forEach((inv, i) => {
      const ev: EventoGravado = { n: g.primeiroEvento + i, ...inv };
      if (!conferirAlvo(b, ev, 'antes')) throw new Error(`conflito em ${ev.alvo}`);
      aplicarEvento(b, ev, 'frente');
    });
    return g.lote;
  });
}

describe('respostas guardadas do projeto fictício', () => {
  test('r10-h4 e r13-h3 têm as respostas conhecidas; os outros grupos não têm', () => {
    const { banco: b } = novoProjeto();
    const guardadas = (g: string) => JSON.parse(um<{ r: string }>(b, 'SELECT respostas AS r FROM grupo_verificar WHERE id = ?', g).r) as unknown;
    expect(guardadas('r13-h3')).toEqual({ sim: [], nao: [{ tipo: 'codigo.remover', alvo: L('C0024'), aplicacaoId: idAplicacao(b, 'R13-H3') }] });
    expect(guardadas('r10-h4')).toEqual({
      sim: [],
      nao: [
        { tipo: 'codigo.remover', alvo: L('C0024'), aplicacaoId: idAplicacao(b, 'R10-H4') },
        { tipo: 'atores.mudar', alvo: L('C0018'), valor: [] },
        { tipo: 'atores.mudar', alvo: L('C0023'), valor: [] },
        { tipo: 'atores.mudar', alvo: E('C0017'), valor: [] },
      ],
    });
    expect(conta(b, 'SELECT count(*) n FROM grupo_verificar WHERE respostas IS NOT NULL')).toBe(2);
  });
});

describe('conferidas', () => {
  test('RESPOSTAS_CONFERIDAS tem os grupos aprovados pelo pesquisador, só id e SHA-256', () => {
    expect([...RESPOSTAS_CONFERIDAS.keys()]).toEqual(['r10-h4', 'r13-h3']);
    for (const [g, h] of RESPOSTAS_CONFERIDAS) {
      expect(g).toMatch(/^[a-z0-9][a-z0-9-]{0,63}$/);
      expect(h).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  test('respostasConferidas compara o SHA-256 do JSON como guardado', () => {
    const json = '{"sim":[],"nao":[]}';
    const h = createHash('sha256').update(json, 'utf8').digest('hex');
    expect(sha256Respostas(json)).toBe(h);
    expect(respostasConferidas('g', json, new Map([['g', h]]))).toBe(true);
    expect(respostasConferidas('g', `${json} `, new Map([['g', h]]))).toBe(false);
    expect(respostasConferidas('outro', json, new Map([['g', h]]))).toBe(false);
    expect(respostasConferidas('g', json)).toBe(false); // lista padrão: 'g' não está nela
  });

  test('gancho SISTEMICA_CONFERIDAS: pares grupo=sha256 ou * (todos)', () => {
    const a = 'a'.repeat(64), c = '0123456789abcdef'.repeat(4);
    expect(lerGanchoConferidas(`r13-h3=${a}, r10-h4=${c}`)).toEqual(new Map([['r13-h3', a], ['r10-h4', c]]));
    expect(lerGanchoConferidas('*')).toBe('todos');
    expect(() => lerGanchoConferidas('r13-h3')).toThrow();
    expect(() => lerGanchoConferidas(`r13-h3=${a.slice(1)}`)).toThrow();
    expect(() => lerGanchoConferidas(`R13 H3=${a}`)).toThrow();
  });
});

describe('comporLote', () => {
  test('aceita lista vazia; o que `antes` emite conta e grava o lote', () => {
    const { banco: b } = novoProjeto();
    expect(comporLote(b, { descricao: 'nada', operacoes: [] }, contexto(), { admin: 'exigir' })).toEqual({ lote: 0, avisos: [], alvos: [], mudou: [] });
    const r = comporLote(b, { descricao: 'só antes', operacoes: [] }, contexto(false), {
      admin: 'exigir',
      antes: (emitir) => emitir('estado.mudar', 'L:C0001', 'nao_revisado', 'analisar'),
    });
    expect(r).toEqual({ lote: 2, avisos: [], alvos: [L('C0001')], mudou: [] });
    expect(estado(b, L('C0001'))).toBe('analisar');
    expect(um(b, 'SELECT desfazivel, descricao FROM lote WHERE n = 2')).toEqual({ desfazivel: 1, descricao: 'só antes' });
  });

  test('pularForaDaOrigem: estado.mudar guardado segue a regra comum; só os compostos pelo "sim" exigem nao_revisado', () => {
    const { banco: b } = novoProjeto();
    aplicarLote(b, { descricao: 'analisar', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' }] }, contexto());
    const guardada = { tipo: 'estado.mudar' as const, alvo: L('C0001'), valor: 'nao_confiavel' as const };
    expect(comporLote(b, { descricao: 'x', operacoes: [guardada] }, contexto(false), { admin: 'dispensar', pularForaDaOrigem: true }).avisos).toEqual([]);
    expect(estado(b, L('C0001'))).toBe('nao_confiavel');
    const doSim = { tipo: 'estado.mudar' as const, alvo: L('C0001'), valor: 'confiavel' as const };
    const r = comporLote(b, { descricao: 'x', operacoes: [doSim] }, contexto(false), { admin: 'dispensar', pularForaDaOrigem: true, soNaoRevisados: new Set([doSim]) });
    expect(r).toEqual({ lote: 0, avisos: [AVISO_REVISADO('Laje C0001')], alvos: [], mudou: [] });
    expect(estado(b, L('C0001'))).toBe('nao_confiavel');
  });

  test('admin "exigir" recusa código sem modo administrador; "dispensar" aceita', () => {
    const { banco: b } = novoProjeto();
    const op = { tipo: 'codigo.remover' as const, alvo: L('C0024'), aplicacaoId: idAplicacao(b, 'R13-H3') };
    expect(() => comporLote(b, { descricao: 'x', operacoes: [op] }, contexto(false), { admin: 'exigir' })).toThrow(ErroPermissao);
    expect(comporLote(b, { descricao: 'x', operacoes: [op] }, contexto(false), { admin: 'dispensar' }).lote).toBe(2);
    expect(ativas(b, L('C0024'))).toEqual(['CUSTO-OBRA']);
  });

  test('aplicarLote continua recusando lista vazia', () => {
    const { banco: b } = novoProjeto();
    expect(() => aplicarLote(b, { descricao: 'x', operacoes: [] }, contexto())).toThrow(ErroOperacao);
  });
});

describe('responderGrupo', () => {
  test('grupo não conferido recusa responder', () => {
    const { banco: b } = novoProjeto();
    const recusa = 'Este grupo aguarda a conferência do pesquisador.';
    expect(() => responderGrupo(b, 'r13-h3', 'nao', contexto())).toThrow(new ErroOperacao(recusa)); // lista padrão, vazia
    expect(() => responderGrupo(b, 'r13-h3', 'nao', contexto(), conferidos(b, 'r10-h4'))).toThrow(new ErroOperacao(recusa));
    expect(() => responderGrupo(b, 'r13-h3', 'nao', contexto(), new Map([['r13-h3', 'f'.repeat(64)]]))).toThrow(new ErroOperacao(recusa));
    expect(nLotes(b)).toBe(1);
    expect(resposta(b, 'r13-h3')).toBeNull();
  });

  test('grupo sem respostas recusa responder', () => {
    const { banco: b } = novoProjeto();
    const conf = new Map([['duvidas', 'f'.repeat(64)]]);
    expect(() => responderGrupo(b, 'duvidas', 'sim', contexto(), conf)).toThrow(new ErroOperacao('Este grupo não tem resposta em bloco.'));
    expect(() => responderGrupo(b, 'nao-existe', 'sim', contexto(), conf)).toThrow(ErroOperacao);
    expect(nLotes(b)).toBe(1);
  });

  test('responder "nao" aplica as operações guardadas num lote só, no modo comum', () => {
    const { banco: b } = novoProjeto();
    const r13 = idAplicacao(b, 'R13-H3');
    const r = responderGrupo(b, 'r13-h3', 'nao', contexto(false), conferidos(b, 'r13-h3'));
    expect(r).toEqual({ lote: 2, avisos: [], alvos: [L('C0024')], mudou: [] });
    expect(um(b, 'SELECT desfazivel, desfaz_lote, descricao FROM lote WHERE n = 2')).toEqual({
      desfazivel: 1, desfaz_lote: null, descricao: 'Recusar todos (não): Fraude eleitoral (R13-H3)',
    });
    const [responder, ...resto] = eventos(b, 2);
    expect(responder).toMatchObject({ classe: 'dados', tipo: 'verificar.responder', alvo: 'grupo:r13-h3', antes: 'null', depois: '"nao"' });
    expect(resto.map((e) => [e.tipo, e.alvo, JSON.parse(e.depois)])).toEqual([['codigo.remover', 'L:C0024', null]]);
    expect(conta(b, "SELECT count(*) n FROM aplicacao WHERE regra = 'R13-H3' AND ativa = 1")).toBe(0);
    expect(um(b, 'SELECT ativa FROM aplicacao WHERE id = ?', r13)).toEqual({ ativa: 0 });
    expect(resposta(b, 'r13-h3')).toBe('nao');
    expect(loteDaRespostaVigente(b, 'r13-h3')).toBe(2);

    // o "não" de r10-h4, também sem modo administrador: o código R10-H4 e os atores R10-H4 saem no mesmo lote
    const r10 = responderGrupo(b, 'r10-h4', 'nao', contexto(false), conferidos(b, 'r10-h4'));
    expect(r10.lote).toBe(3);
    expect(r10.avisos).toEqual([]);
    expect(conta(b, "SELECT count(*) n FROM aplicacao WHERE regra = 'R10-H4' AND ativa = 1")).toBe(0);
    for (const a of [L('C0018'), L('C0023'), E('C0017')]) expect(atores(b, a)).toEqual([]);
    expect(cadeiaQuebrada(b)).toBeNull();
  });

  test('responder "sim" marca Confiável só os nao_revisado', () => {
    const { banco: b } = novoProjeto();
    aplicarLote(b, { descricao: 'analisar', operacoes: [{ tipo: 'estado.mudar', alvo: E('C0017'), valor: 'analisar' }] }, contexto());
    aplicarLote(b, { descricao: 'confiável', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0018'), valor: 'confiavel' }] }, contexto());
    const r = responderGrupo(b, 'r10-h4', 'sim', contexto(false), conferidos(b, 'r10-h4'));
    expect(r.avisos).toEqual([AVISO_REVISADO('Laje C0018'), AVISO_REVISADO('Eduardo C0017')]);
    expect(r.alvos).toEqual([L('C0023'), L('C0024')]);
    expect(estado(b, L('C0023'))).toBe('confiavel');
    expect(estado(b, L('C0024'))).toBe('confiavel');
    expect(estado(b, E('C0017'))).toBe('analisar');
    expect(resumoEv(b, r.lote)).toEqual([
      'verificar.responder grupo:r10-h4 null -> "sim"',
      'estado.mudar L:C0023 "nao_revisado" -> "confiavel"',
      'estado.mudar L:C0024 "nao_revisado" -> "confiavel"',
    ]);
    // "sim" não tira código nem ator
    expect(ativas(b, L('C0024'))).toEqual(['CUSTO-OBRA', 'DEMORA-OBRA']);
    expect(atores(b, L('C0023'))).toHaveLength(2);
    expect(um(b, 'SELECT descricao FROM lote WHERE n = ?', r.lote)).toEqual({ descricao: 'Aprovar todos (sim): Apelidos da regra R10 (H4)' });
  });

  test('comentário que perde o último código ganha SEM no mesmo lote', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4', 'r13-h3');
    responderGrupo(b, 'r13-h3', 'nao', contexto(), conf);
    expect(ativas(b, L('C0024'))).toEqual(['CUSTO-OBRA']); // ainda tem um código: nada de SEM
    const r = responderGrupo(b, 'r10-h4', 'nao', contexto(), conf);
    expect(ativas(b, L('C0024'))).toEqual(['SEM']);
    const sem = eventos(b, r.lote).filter((e) => e.tipo === 'codigo.adicionar');
    expect(sem).toHaveLength(1);
    expect(JSON.parse(sem[0]!.depois)).toMatchObject({ aplicacaoId: 1_000_000, codigo: 'SEM', fonte: 'programa', camada: 'literal' });
    expect(eventos(b, r.lote).at(-1)!.tipo).toBe('codigo.adicionar'); // o SEM vem depois das operações

    // limpar a resposta tira o SEM e devolve o código, no mesmo lote
    responderGrupo(b, 'r10-h4', null, contexto(), conf);
    expect(ativas(b, L('C0024'))).toEqual(['CUSTO-OBRA']);
  });

  test('código já tirado à mão: "já estava como a resposta pede", sem conflito (aplicações são binárias)', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4', 'r13-h3');
    // o pesquisador tira à mão (modo administrador) o código R10-H4 de L C0024
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'codigo.remover', alvo: L('C0024'), aplicacaoId: idAplicacao(b, 'R10-H4') }] }, contexto());
    const r = lote(responderGrupo(b, 'r10-h4', 'nao', contexto(false), conf));
    expect(r.avisos).toEqual(['1 mudança já estava como a resposta pede']);
    expect(r.alvos).toEqual([L('C0018'), L('C0023'), E('C0017')]);
    for (const a of [L('C0018'), L('C0023'), E('C0017')]) expect(atores(b, a)).toEqual([]);
    expect(resumoEv(b, r.lote).filter((e) => e.includes('L:C0024'))).toEqual([]);

    // trocar a resposta de volta para "sim" desfaz exatamente o que o "não" fez (Review Focus 1): os atores voltam;
    // o código tirado à mão continua fora
    const s = lote(responderGrupo(b, 'r10-h4', 'sim', contexto(false), conf));
    expect(atores(b, L('C0018'))).toEqual([{ ator: 'Concejal Ejemplo', regra: 'R10-H4' }]);
    expect(atores(b, L('C0023'))).toHaveLength(2);
    expect(atores(b, E('C0017'))).toHaveLength(1);
    expect(ativas(b, L('C0024'))).toEqual(['DEMORA-OBRA']);
    expect(resumoEv(b, s.lote).slice(0, 4).map((e) => e.split(' ').slice(0, 2).join(' '))).toEqual([
      'atores.mudar E:C0017', 'atores.mudar L:C0023', 'atores.mudar L:C0018', 'verificar.responder grupo:r10-h4',
    ]);

    // r13-h3 com o único código já tirado à mão: o lote só tem o verificar.responder e é gravado
    const { banco: b2 } = novoProjeto();
    aplicarLote(b2, { descricao: 'à mão', operacoes: [{ tipo: 'codigo.remover', alvo: L('C0024'), aplicacaoId: idAplicacao(b2, 'R13-H3') }] }, contexto());
    const r2 = responderOuPedir(b2, 'r13-h3', 'nao', contexto(false), conferidos(b2, 'r13-h3'));
    expect(r2).toEqual({ lote: 3, avisos: ['1 mudança já estava como a resposta pede'], alvos: [], mudou: [] });
    expect(resumoEv(b2, 3)).toEqual(['verificar.responder grupo:r13-h3 null -> "nao"']);
    expect(resposta(b2, 'r13-h3')).toBe('nao');
  });

  test('aplicação guardada que não existe ou é de outro comentário: pulada com aviso, as outras aplicadas', () => {
    const { banco: b } = novoProjeto();
    const r13 = idAplicacao(b, 'R13-H3');
    const deOutro = um<{ id: number }>(b, "SELECT id FROM aplicacao WHERE video = 'L' AND comentario = 'C0001' AND ativa = 1 ORDER BY id LIMIT 1").id;
    guardar(b, 'r13-h3', {
      sim: [],
      nao: [
        { tipo: 'codigo.remover', alvo: L('C0024'), aplicacaoId: 999_999 },
        { tipo: 'codigo.remover', alvo: L('C0024'), aplicacaoId: deOutro },
        { tipo: 'codigo.remover', alvo: L('C0024'), aplicacaoId: r13 },
      ],
    });
    const r = responderGrupo(b, 'r13-h3', 'nao', contexto(false), conferidos(b, 'r13-h3'));
    expect(r.avisos).toEqual([AVISO_MUDOU('Laje C0024'), AVISO_MUDOU('Laje C0024')]);
    expect(ativas(b, L('C0024'))).toEqual(['CUSTO-OBRA']);
    expect(um(b, 'SELECT ativa FROM aplicacao WHERE id = ?', deOutro)).toEqual({ ativa: 1 });
    expect(resumoEv(b, r.lote).map((e) => e.split(' ').slice(0, 2).join(' '))).toEqual(['verificar.responder grupo:r13-h3', 'codigo.remover L:C0024']);
  });

  test('estado.mudar guardado numa resposta segue a regra comum, mesmo fora de nao_revisado', () => {
    const { banco: b } = novoProjeto();
    aplicarLote(b, { descricao: 'analisar', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0024'), valor: 'analisar' }] }, contexto());
    guardar(b, 'r13-h3', { sim: [], nao: [{ tipo: 'estado.mudar', alvo: L('C0024'), valor: 'nao_confiavel' }] });
    const r = responderGrupo(b, 'r13-h3', 'nao', contexto(false), conferidos(b, 'r13-h3'));
    expect(r.avisos).toEqual([]);
    expect(estado(b, L('C0024'))).toBe('nao_confiavel');
    // o "sim" composto na hora continua pulando quem não está nao_revisado
    const s = responderGrupo(b, 'r13-h3', 'sim', contexto(false), conferidos(b, 'r13-h3'));
    expect(s.avisos).toEqual([AVISO_REVISADO('Laje C0024')]);
    expect(estado(b, L('C0024'))).toBe('analisar'); // o inverso do "não" devolveu o estado de antes
  });

  test('atores mexidos à mão desde a origem: a primeira resposta pede confirmação (D6 = B) e, confirmada, vale para o grupo inteiro', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4');
    const so = [{ ator: 'Ana Exemplo', regra: 'R10-H4' }];
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'atores.mudar', alvo: L('C0023'), valor: so }] }, contexto(false));
    const antes = retrato(b);
    const p = pedido(responderOuPedir(b, 'r10-h4', 'nao', contexto(false), conf));
    expect(p).toEqual({ confirmar: true, evento: ultimo(b), comentarios: ['Laje C0023'], total: 1 });
    expect(retrato(b)).toEqual(antes);
    const r = lote(responderGrupo(b, 'r10-h4', 'nao', contexto(false), conf, p.evento));
    expect(r.avisos).toEqual(['Mudanças substituídas em: Laje C0023']);
    expect(atores(b, L('C0023'))).toEqual([]);
    expect(atores(b, L('C0018'))).toEqual([]);
    expect(atores(b, E('C0017'))).toEqual([]);
    expect(ativas(b, L('C0024'))).toEqual(['DEMORA-OBRA']);

    // a lista de origem é o `antes` do primeiro atores.mudar: mudar à mão e voltar à mão conta como não mexido
    const { banco: b2 } = novoProjeto();
    const origem = atores(b2, L('C0023'));
    aplicarLote(b2, { descricao: 'à mão', operacoes: [{ tipo: 'atores.mudar', alvo: L('C0023'), valor: so }] }, contexto(false));
    aplicarLote(b2, { descricao: 'volta', operacoes: [{ tipo: 'atores.mudar', alvo: L('C0023'), valor: origem }] }, contexto(false));
    const r2 = lote(responderGrupo(b2, 'r10-h4', 'nao', contexto(false), conferidos(b2, 'r10-h4')));
    expect(r2.avisos).toEqual([]);
    expect(atores(b2, L('C0023'))).toEqual([]);
  });

  test('trocar "nao" por "sim" desfaz o "nao" num lote só', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4');
    const inicial = retrato(b);
    const n = responderGrupo(b, 'r10-h4', 'nao', contexto(false), conf);
    const s = responderGrupo(b, 'r10-h4', 'sim', contexto(false), conf);
    expect(s.lote).toBe(n.lote + 1);
    expect(resumoEv(b, s.lote)).toEqual([
      ...eventos(b, n.lote).slice(1).reverse().map((e) => `${e.tipo} ${e.alvo} ${e.depois} -> ${e.antes}`),
      'verificar.responder grupo:r10-h4 "nao" -> "sim"',
      'estado.mudar L:C0018 "nao_revisado" -> "confiavel"',
      'estado.mudar L:C0023 "nao_revisado" -> "confiavel"',
      'estado.mudar L:C0024 "nao_revisado" -> "confiavel"',
      'estado.mudar E:C0017 "nao_revisado" -> "confiavel"',
    ]);
    expect(s.avisos).toEqual([]);
    expect(resposta(b, 'r10-h4')).toBe('sim');
    expect(ativas(b, L('C0024'))).toEqual(['CUSTO-OBRA', 'DEMORA-OBRA']);
    // tudo como antes do "não", menos o estado dos membros (agora Confiável) e a resposta
    const agora = retrato(b);
    const membros = new Set(['L:C0018', 'L:C0023', 'L:C0024', 'E:C0017']);
    expect(agora.estados.filter((l) => membros.has(`${l.video}:${l.id}`)).map((l) => l.estado)).toEqual(['confiavel', 'confiavel', 'confiavel', 'confiavel']);
    expect(agora.estados.filter((l) => !membros.has(`${l.video}:${l.id}`))).toEqual(inicial.estados.filter((l) => !membros.has(`${l.video}:${l.id}`)));
    expect(agora.aplicacoes).toEqual(inicial.aplicacoes);
    expect(agora.atores).toEqual(inicial.atores);
    expect(s.alvos).toEqual([E('C0017'), L('C0023'), L('C0018'), L('C0024')]);
  });

  test('responder null limpa a resposta e desfaz as operações', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4', 'r13-h3');
    const inicial = retrato(b);
    responderGrupo(b, 'r13-h3', 'nao', contexto(), conf);
    responderGrupo(b, 'r10-h4', 'nao', contexto(), conf);
    const r = responderGrupo(b, 'r10-h4', null, contexto(), conf);
    expect(resumoEv(b, r.lote).at(-1)).toBe('verificar.responder grupo:r10-h4 "nao" -> null');
    expect(resposta(b, 'r10-h4')).toBeNull();
    const l = responderGrupo(b, 'r13-h3', null, contexto(), conf);
    expect(eventos(b, l.lote)).toHaveLength(2);
    expect(retrato(b)).toEqual(inicial);
  });

  test('responder o mesmo valor é pulado com aviso e lote 0', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r13-h3');
    expect(responderGrupo(b, 'r13-h3', null, contexto(), conf)).toEqual({ lote: 0, avisos: ['O grupo já estava sem resposta.'], alvos: [], mudou: [] });
    responderGrupo(b, 'r13-h3', 'nao', contexto(), conf);
    const antes = nLotes(b);
    expect(responderGrupo(b, 'r13-h3', 'nao', contexto(), conf)).toEqual({ lote: 0, avisos: ['O grupo já estava com a resposta "não".'], alvos: [], mudou: [] });
    expect(nLotes(b)).toBe(antes);
  });

  test('reativar à mão o código que o "não" tirou não é conflito: trocar para "sim" grava sem pedido, "1 mudança já estava"', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r13-h3');
    responderGrupo(b, 'r13-h3', 'nao', contexto(), conf);
    // o pesquisador devolve à mão o código que o "não" tirou
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'codigo.reativar', alvo: L('C0024'), aplicacaoId: idAplicacao(b, 'R13-H3') }] }, contexto());
    const r = lote(responderGrupo(b, 'r13-h3', 'sim', contexto(), conf));
    expect(r.avisos).toEqual(['1 mudança já estava como a resposta pede']);
    expect(resumoEv(b, r.lote)).toEqual(['verificar.responder grupo:r13-h3 "nao" -> "sim"', 'estado.mudar L:C0024 "nao_revisado" -> "confiavel"']);
    expect(ativas(b, L('C0024'))).toEqual(['CUSTO-OBRA', 'DEMORA-OBRA']);
    expect(resposta(b, 'r13-h3')).toBe('sim');
  });

  test('conflito em dois membros: o pedido lista os dois (vídeo e id, sem texto), na ordem dos eventos forçados, e nada grava', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4');
    responderGrupo(b, 'r10-h4', 'nao', contexto(), conf);
    // o pesquisador devolve à mão os atores de dois membros
    aplicarLote(b, { descricao: 'à mão', operacoes: [
      { tipo: 'atores.mudar', alvo: L('C0018'), valor: [{ ator: 'Outro ator', regra: 'MANUAL' }] },
      { tipo: 'atores.mudar', alvo: E('C0017'), valor: [{ ator: 'Outro ator', regra: 'MANUAL' }] },
    ] }, contexto());
    const antes = nLotes(b);
    const r = retrato(b);
    expect(responderOuPedir(b, 'r10-h4', 'sim', contexto(), conf)).toEqual({ confirmar: true, evento: ultimo(b), comentarios: ['Eduardo C0017', 'Laje C0018'], total: 2 });
    expect(nLotes(b)).toBe(antes);
    expect(retrato(b)).toEqual(r);
    expect(resposta(b, 'r10-h4')).toBe('nao');
  });

  test('os avisos agregados param em 20 rótulos, com "e mais N"; singular e plural', () => {
    const muitos = Array.from({ length: 23 }, (_, i) => `Laje C${String(i + 1).padStart(4, '0')}`);
    expect(listaDeRotulos(['Laje C0001'])).toBe('Laje C0001');
    expect(listaDeRotulos(muitos)).toBe(`${muitos.slice(0, 20).join(', ')} e mais 3`);
    expect(avisoSubstituidas(muitos)).toBe(`Mudanças substituídas em: ${muitos.slice(0, 20).join(', ')} e mais 3`);
    expect(avisoJaEstavam(1)).toBe('1 mudança já estava como a resposta pede');
    expect(avisoJaEstavam(3)).toBe('3 mudanças já estavam como a resposta pede');
  });

  test('desfazer a resposta volta tudo, inclusive resposta_atual', () => {
    const { pasta, banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4');
    const p = new Pilha();
    const ctx = contexto(false);
    const responder = (v: 'sim' | 'nao' | null) => {
      const r = responderGrupo(b, 'r10-h4', v, ctx, conf);
      p.registrar(r.lote, um<{ d: string }>(b, 'SELECT descricao AS d FROM lote WHERE n = ?', r.lote).d);
      return r;
    };
    const inicial = retrato(b);
    const nao = responder('nao');
    const depoisDoNao = retrato(b);
    const d = p.desfazer(b, ctx);
    if ('recusado' in d) throw new Error(d.motivo);
    expect(retrato(b)).toEqual(inicial);
    expect(resposta(b, 'r10-h4')).toBeNull();
    expect(loteDaRespostaVigente(b, 'r10-h4')).toBeNull(); // o lote de desfazer não conta
    const f = p.refazer(b, ctx);
    if ('recusado' in f) throw new Error(f.motivo);
    expect(retrato(b)).toEqual(depoisDoNao);
    expect(loteDaRespostaVigente(b, 'r10-h4')).toBe(nao.lote); // nem o de refazer: vale o lote original

    // trocar para "sim" e desfazer volta ao "não"; trocar de novo inverte só o lote do "não" original
    responder('sim');
    const d2 = p.desfazer(b, ctx);
    if ('recusado' in d2) throw new Error(d2.motivo);
    expect(retrato(b)).toEqual(depoisDoNao);
    expect(resposta(b, 'r10-h4')).toBe('nao');
    responder(null);
    expect(retrato(b)).toEqual(inicial);
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });
    expect(cadeiaQuebrada(b)).toBeNull();
  });

  test('resposta que voltou por restauração de ponto: nada a inverter', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r13-h3');
    // um lote de restauração (Tarefa 4) que deixa a resposta em "sim" sem ter um lote de resposta "sim"
    b.transacao(() => {
      const g = gravarLote(b, { autor: 't', criadoEm: '2026-11-28T10:00:00.000Z', descricao: 'Restaurar ponto', desfazivel: false, desfazLote: null }, [
        { classe: 'dados', tipo: 'verificar.responder', alvo: 'grupo:r13-h3', antes: 'null', depois: '"sim"' },
        { classe: 'registro', tipo: 'ponto.restaurar', alvo: 'ponto:1', antes: '{"eventoAtual":1}', depois: '{"eventoDoPonto":1}' },
      ]);
      const ev: EventoGravado = { n: g.primeiroEvento, classe: 'dados', tipo: 'verificar.responder', alvo: 'grupo:r13-h3', antes: 'null', depois: '"sim"' };
      aplicarEvento(b, ev, 'frente');
    });
    expect(resposta(b, 'r13-h3')).toBe('sim');
    expect(loteDaRespostaVigente(b, 'r13-h3')).toBeNull();
    const r = responderGrupo(b, 'r13-h3', 'nao', contexto(), conf);
    expect(resumoEv(b, r.lote)).toEqual(['verificar.responder grupo:r13-h3 "sim" -> "nao"', expect.stringMatching(/^codigo\.remover L:C0024 /)]);
  });

  test('sim → nao → null → nao → sim: cada passo igual a uma resposta só, e reconstrução igual', () => {
    // antes da sequência: r13-h3 respondido "não" (L C0024 fica só com o código R10-H4) e E C0017 em "analisar"
    const preparar = (b: Banco, conf: Map<string, string>) => {
      responderGrupo(b, 'r13-h3', 'nao', contexto(), conf);
      aplicarLote(b, { descricao: 'analisar', operacoes: [{ tipo: 'estado.mudar', alvo: E('C0017'), valor: 'analisar' }] }, contexto());
    };
    const esperado = new Map<string, Retrato>();
    for (const v of ['sim', 'nao', null] as const) {
      const { banco: f } = novoProjeto();
      const conf = conferidos(f, 'r10-h4', 'r13-h3');
      preparar(f, conf);
      if (v !== null) responderGrupo(f, 'r10-h4', v, contexto(), conf);
      esperado.set(String(v), retrato(f));
    }

    const { pasta, banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4', 'r13-h3');
    preparar(b, conf);
    const passos: [('sim' | 'nao' | null), number][] = [
      ['sim', 0], // (a) vazio: nada respondido
      ['nao', 3], // inversos dos 3 estado.mudar do "sim"
      [null, 5], // inversos do "não": código, 3 atores e o SEM de L C0024
      ['nao', 0], // o lote vigente (o do null) não tem nada depois do verificar.responder
      ['sim', 5], // só os 5 do "não" do passo 4, nunca os inversos que o lote dele guarda
    ];
    for (const [v, nInversos] of passos) {
      const r = responderGrupo(b, 'r10-h4', v, contexto(), conf);
      const tipos = eventos(b, r.lote).map((e) => e.tipo);
      expect(tipos.indexOf('verificar.responder'), `passo ${v}`).toBe(nInversos);
      expect(tipos.filter((t) => t === 'verificar.responder')).toHaveLength(1);
      expect(retrato(b), `passo ${v}`).toEqual(esperado.get(String(v)));
      expect(conferirReconstrucao(pasta, b), `passo ${v}`).toEqual({ igual: true, diferencas: [] });
    }
    expect(ativas(b, L('C0024'))).toEqual(['CUSTO-OBRA']);
    expect(estado(b, E('C0017'))).toBe('analisar');
    expect(cadeiaQuebrada(b)).toBeNull();
  }, 120_000);

  test('lote desfeito não é o vigente: sim → nao → mão → sim → desfazer ×3 → nao fica igual a um "não" só', () => {
    const { banco: ref } = novoProjeto();
    responderGrupo(ref, 'r10-h4', 'nao', contexto(), conferidos(ref, 'r10-h4'));
    const esperado = retrato(ref);

    const { pasta, banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4');
    const p = new Pilha();
    const ctx = contexto();
    const registrar = (lote: number) => {
      p.registrar(lote, um<{ d: string }>(b, 'SELECT descricao AS d FROM lote WHERE n = ?', lote).d);
      return lote;
    };
    const a1 = registrar(responderGrupo(b, 'r10-h4', 'sim', ctx, conf).lote);
    const a2 = registrar(responderGrupo(b, 'r10-h4', 'nao', ctx, conf).lote);
    registrar(aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0018'), valor: 'analisar' }] }, ctx).lote);
    const a3 = responderGrupo(b, 'r10-h4', 'sim', ctx, conf);
    registrar(a3.lote);
    expect(a3.avisos).toEqual([AVISO_REVISADO('Laje C0018')]); // A3 não marcou L C0018
    expect(loteDaRespostaVigente(b, 'r10-h4')).toBe(a3.lote);
    const vigentes: (number | null)[] = [];
    for (let i = 0; i < 3; i++) {
      const d = p.desfazer(b, ctx);
      if ('recusado' in d) throw new Error(d.motivo);
      vigentes.push(loteDaRespostaVigente(b, 'r10-h4'));
    }
    expect(vigentes).toEqual([a2, a2, a1]); // desfazer A3 volta a A2; desfazer a mudança à mão não mexe; desfazer A2 volta a A1
    expect(resposta(b, 'r10-h4')).toBe('sim');
    const r = responderGrupo(b, 'r10-h4', 'nao', ctx, conf);
    expect(eventos(b, r.lote).map((e) => e.tipo).indexOf('verificar.responder')).toBe(4); // os 4 estado.mudar do A1
    expect(retrato(b)).toEqual(esperado);
    expect(estado(b, L('C0018'))).toBe('nao_revisado');
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });

    // refazer depois de desfazer: o vigente volta a ser o lote original refeito
    const { banco: c } = novoProjeto();
    const confC = conferidos(c, 'r10-h4');
    const pc = new Pilha();
    const n1 = responderGrupo(c, 'r10-h4', 'nao', ctx, confC).lote;
    pc.registrar(n1, 'nao');
    const s1 = responderGrupo(c, 'r10-h4', 'sim', ctx, confC).lote;
    pc.registrar(s1, 'sim');
    for (const passo of ['desfazer', 'desfazer', 'refazer'] as const) {
      const d = passo === 'desfazer' ? pc.desfazer(c, ctx) : pc.refazer(c, ctx);
      if ('recusado' in d) throw new Error(d.motivo);
    }
    expect(loteDaRespostaVigente(c, 'r10-h4')).toBe(n1);
    const d = pc.refazer(c, ctx);
    if ('recusado' in d) throw new Error(d.motivo);
    expect(loteDaRespostaVigente(c, 'r10-h4')).toBe(s1);
  }, 120_000);

  test('restauração de ponto: o vigente volta a ser o do ponto, e a resposta seguinte inverte só os eventos dele', () => {
    const fresco = (v: 'sim' | 'nao') => {
      const { banco: f } = novoProjeto();
      responderGrupo(f, 'r10-h4', v, contexto(), conferidos(f, 'r10-h4'));
      return retrato(f);
    };
    const esperadoSim = fresco('sim');
    const esperadoNao = fresco('nao');
    /** O lote da resposta seguinte começa pelos inversos, em ordem inversa, dos eventos do lote `vigente` depois do verificar.responder. */
    const inverteSo = (b: Banco, lote: number, vigente: number) => {
      const doVigente = eventos(b, vigente);
      const ops = doVigente.slice(doVigente.findIndex((e) => e.tipo === 'verificar.responder') + 1);
      const novo = eventos(b, lote);
      const i = novo.findIndex((e) => e.tipo === 'verificar.responder');
      expect(novo.slice(0, i).map((e) => `${e.tipo} ${e.alvo} ${e.antes} -> ${e.depois}`)).toEqual(
        ops.reverse().map((e) => `${e.tipo} ${e.alvo} ${e.depois} -> ${e.antes}`),
      );
    };

    // o passo "atravessando Verificar" da Tarefa 4: não (A1) → ponto P → sim (A2) → não (A3) → restaurar P → sim
    const { pasta, banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4');
    const a1 = responderGrupo(b, 'r10-h4', 'nao', contexto(), conf).lote;
    const depoisDeA1 = retrato(b);
    const ponto = criarPontoNaMao(b);
    responderGrupo(b, 'r10-h4', 'sim', contexto(), conf);
    responderGrupo(b, 'r10-h4', 'nao', contexto(), conf);
    restaurarNaMao(b, ponto);
    expect(resposta(b, 'r10-h4')).toBe('nao');
    expect(retrato(b)).toEqual(depoisDeA1); // os códigos e atores como depois do A1
    expect(loteDaRespostaVigente(b, 'r10-h4')).toBe(a1);
    const r = responderGrupo(b, 'r10-h4', 'sim', contexto(), conf);
    inverteSo(b, r.lote, a1);
    expect(retrato(b)).toEqual(esperadoSim);
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });

    // ponto depois da última resposta: a restauração não muda o vigente
    const { banco: c } = novoProjeto();
    const confC = conferidos(c, 'r10-h4');
    responderGrupo(c, 'r10-h4', 'sim', contexto(), confC);
    const c2 = responderGrupo(c, 'r10-h4', 'nao', contexto(), confC).lote;
    const pc = criarPontoNaMao(c);
    aplicarLote(c, { descricao: 'outro', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' }] }, contexto());
    restaurarNaMao(c, pc);
    expect(loteDaRespostaVigente(c, 'r10-h4')).toBe(c2);
    const rc = responderGrupo(c, 'r10-h4', 'sim', contexto(), confC);
    inverteSo(c, rc.lote, c2);
    expect(retrato(c)).toEqual(esperadoSim);

    // ponto antes de qualquer resposta: depois de restaurar não há vigente, e (a) fica vazio
    const { banco: d } = novoProjeto();
    const confD = conferidos(d, 'r10-h4');
    const pd = criarPontoNaMao(d);
    responderGrupo(d, 'r10-h4', 'nao', contexto(), confD);
    restaurarNaMao(d, pd);
    expect(resposta(d, 'r10-h4')).toBeNull();
    expect(loteDaRespostaVigente(d, 'r10-h4')).toBeNull();
    const rd = responderGrupo(d, 'r10-h4', 'nao', contexto(), confD);
    expect(eventos(d, rd.lote)[0]!.tipo).toBe('verificar.responder');
    expect(retrato(d)).toEqual(esperadoNao);
  }, 120_000);

  test('reconstruir continua igual depois de responder e trocar a resposta', () => {
    const { pasta, banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4', 'r13-h3');
    responderGrupo(b, 'r13-h3', 'nao', contexto(), conf);
    responderGrupo(b, 'r10-h4', 'sim', contexto(), conf);
    responderGrupo(b, 'r10-h4', 'nao', contexto(), conf);
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });
    // a resposta mudada por fora do registro aparece como diferença
    b.exec("UPDATE grupo_verificar SET resposta_atual = 'sim' WHERE id = 'r13-h3'");
    const r = conferirReconstrucao(pasta, b);
    expect(r.igual).toBe(false);
    expect(r.diferencas).toEqual(['grupo_verificar r13-h3: coluna resposta_atual: no banco "sim", na reconstrução "nao"']);
  });
});

describe('troca de resposta com confirmação (contrato 3.2, v1.9; D1 = C, D6 = B)', () => {
  // r10-h4: membros L C0018, L C0023, L C0024 e E C0017; o "não" tira o CUSTO-OBRA R10-H4 (X) de L C0024 e os atores
  // R10-H4 de L C0018, L C0023 e E C0017; o "sim" leva a Confiável os membros não revisados.
  const A = L('C0018');
  const B = L('C0023');
  const C = L('C0024');
  const OUTROS = [{ ator: 'Outro ator', regra: 'MANUAL' }];
  const idsAtivos = (b: Banco, a: { video: string; id: string }) =>
    (b.prepare('SELECT id FROM aplicacao WHERE video = ? AND comentario = ? AND ativa = 1 ORDER BY id').all(a.video, a.id) as { id: number }[]).map((x) => x.id);

  test('a regra do SEM vale também para (a\'): reativar um código num comentário que ganhou SEM à mão tira o SEM no mesmo lote', () => {
    const { pasta, banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4');
    const x = idAplicacao(b, 'R10-H4');
    responderGrupo(b, 'r10-h4', 'nao', contexto(), conf);
    expect(ativas(b, C)).toEqual(['DEMORA-OBRA']);
    // o pesquisador tira à mão o último código: o programa põe o SEM
    const demora = um<{ id: number }>(b, "SELECT id FROM aplicacao WHERE video = 'L' AND comentario = 'C0024' AND codigo = 'DEMORA-OBRA'").id;
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'codigo.remover', alvo: C, aplicacaoId: demora }] }, contexto());
    expect(ativas(b, C)).toEqual(['SEM']);
    const sem = idsAtivos(b, C)[0]!;
    // limpar a resposta reativa X em (a'): o SEM sai no mesmo lote
    const p = new Pilha();
    const r = responderGrupo(b, 'r10-h4', null, contexto(), conf);
    p.registrar(r.lote, 'limpar', b);
    expect(idsAtivos(b, C)).toEqual([x]);
    expect(resumoEv(b, r.lote).filter((e) => e.startsWith('codigo.'))).toEqual([
      expect.stringMatching(new RegExp(`^codigo\\.remover L:C0024 null -> \\{.*"aplicacaoId":${x},`)),
      expect.stringMatching(new RegExp(`^codigo\\.remover L:C0024 \\{.*"aplicacaoId":${sem},.*\\} -> null$`)),
    ]);
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });
    // Ctrl+Z devolve o SEM e tira X
    const d = p.desfazer(b, contexto());
    if ('recusado' in d) throw new Error(d.motivo);
    expect(ativas(b, C)).toEqual(['SEM']);
  });

  test('sem nada mexido, (a\') continua byte a byte igual a (a), sem evento de SEM a mais', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4', 'r13-h3');
    // o "não" das duas ampliações esvazia L C0024, que ganha SEM; limpar r10-h4 tira o SEM e reativa o código
    responderGrupo(b, 'r13-h3', 'nao', contexto(), conf);
    const n = responderGrupo(b, 'r10-h4', 'nao', contexto(), conf);
    expect(ativas(b, C)).toEqual(['SEM']);
    const l = responderGrupo(b, 'r10-h4', null, contexto(), conf);
    expect(resumoEv(b, l.lote)).toEqual([
      ...eventos(b, n.lote).slice(1).reverse().map((e) => `${e.tipo} ${e.alvo} ${e.depois} -> ${e.antes}`),
      'verificar.responder grupo:r10-h4 "nao" -> null',
    ]);
    expect(ativas(b, C)).toEqual(['CUSTO-OBRA']);
  });

  test('o inverso de um SEM já inativo não conta como "já estava"', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4', 'r13-h3');
    responderGrupo(b, 'r13-h3', 'nao', contexto(), conf);
    responderGrupo(b, 'r10-h4', 'nao', contexto(), conf);
    expect(ativas(b, C)).toEqual(['SEM']);
    // o pesquisador devolve à mão um código: o programa tira o SEM
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'codigo.reativar', alvo: C, aplicacaoId: idAplicacao(b, 'R13-H3') }] }, contexto());
    expect(ativas(b, C)).toEqual(['DEMORA-OBRA']);
    const r = responderGrupo(b, 'r10-h4', null, contexto(), conf);
    expect(r.avisos).toEqual([]);
    expect(ativas(b, C)).toEqual(['CUSTO-OBRA', 'DEMORA-OBRA']);
  });

  test('(c) atores.mudar de um comentário que não existe é recusado, sem linha órfã', () => {
    const { banco: b } = novoProjeto();
    guardar(b, 'r13-h3', { sim: [], nao: [{ tipo: 'atores.mudar', alvo: L('C9999'), valor: [{ ator: 'x', regra: 'y' }] }] });
    expect(() => responderGrupo(b, 'r13-h3', 'nao', contexto(), conferidos(b, 'r13-h3'))).toThrow(ErroOperacao);
    expect(conta(b, "SELECT count(*) n FROM ator_comentario WHERE id = 'C9999'")).toBe(0);
    expect(resposta(b, 'r13-h3')).toBeNull();
  });

  /** C com a citação corrigida à mão: retira X e acrescenta o mesmo código e camada com outra citação (id >= 1.000.000). */
  function corrigirCitacao(b: Banco): number {
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'codigo.remover', alvo: C, aplicacaoId: idAplicacao(b, 'R10-H4') }] }, contexto());
    const r = aplicarLote(
      b,
      { descricao: 'à mão', operacoes: [{ tipo: 'codigo.adicionar', alvo: C, codigo: 'CUSTO-OBRA', citacao: 'outra citação', fonte: 'especialista', camada: 'literal' }] },
      contexto(),
    );
    return JSON.parse(eventos(b, r.lote)[0]!.depois).aplicacaoId as number;
  }

  /** Com o "sim" vigente: A → Analisar, B → outros atores, C → citação corrigida. */
  function trocaComConflito() {
    const { pasta, banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4');
    const p = new Pilha();
    const sim = lote(responderGrupo(b, 'r10-h4', 'sim', contexto(), conf));
    p.registrar(sim.lote, 'sim', b);
    const origemB = atores(b, B);
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'estado.mudar', alvo: A, valor: 'analisar' }] }, contexto());
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'atores.mudar', alvo: B, valor: OUTROS }] }, contexto());
    const acrescentada = corrigirCitacao(b);
    return { pasta, b, conf, p, acrescentada, origemB };
  }

  test('troca com conflito: pedido com A, C (citação corrigida) e B, na ordem dos eventos forçados, total 3, e nada gravado', () => {
    const { b, conf } = trocaComConflito();
    const antes = retrato(b);
    const lotes = nLotes(b);
    const p = pedido(responderOuPedir(b, 'r10-h4', 'nao', contexto(), conf));
    // (a') desfaz o "sim" (A em Analisar é conflito); (c) o "não": C (X já inativa, com a acrescentada) e B (atores)
    expect(p).toEqual({ confirmar: true, evento: ultimo(b), comentarios: ['Laje C0018', 'Laje C0024', 'Laje C0023'], total: 3 });
    expect(nLotes(b)).toBe(lotes);
    expect(retrato(b)).toEqual(antes);
    expect(resposta(b, 'r10-h4')).toBe('sim');
  });

  test('confirmar com o evento velho depois de outro lote: pedido novo, recalculado, e nada gravado; conflito desfeito à mão: grava sem pedido', () => {
    const { b, conf, acrescentada, origemB } = trocaComConflito();
    const p1 = pedido(responderOuPedir(b, 'r10-h4', 'nao', contexto(), conf));
    aplicarLote(b, { descricao: 'outro', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' }] }, contexto());
    const lotes = nLotes(b);
    const p2 = pedido(responderOuPedir(b, 'r10-h4', 'nao', contexto(), conf, p1.evento));
    expect(p2).toEqual({ ...p1, evento: ultimo(b) });
    expect(p2.evento).toBeGreaterThan(p1.evento);
    expect(nLotes(b)).toBe(lotes);

    // o pesquisador desfaz à mão as três mudanças: sem conflito, o evento velho não importa
    aplicarLote(b, { descricao: 'volta', operacoes: [
      { tipo: 'estado.mudar', alvo: A, valor: 'confiavel' },
      { tipo: 'atores.mudar', alvo: B, valor: origemB },
      { tipo: 'codigo.remover', alvo: C, aplicacaoId: acrescentada },
      { tipo: 'codigo.reativar', alvo: C, aplicacaoId: idAplicacao(b, 'R10-H4') },
    ] }, contexto());
    const r = responderOuPedir(b, 'r10-h4', 'nao', contexto(), conf, p1.evento);
    expect('confirmar' in r).toBe(false);
    expect(resposta(b, 'r10-h4')).toBe('nao');
  });

  test('confirmar com o evento atual: A volta a Não revisado, B fica com a lista guardada, C sem X e sem a acrescentada; Ctrl+Z devolve as três; reconstrução igual', () => {
    const { pasta, b, conf, p, acrescentada } = trocaComConflito();
    const comAsCorrecoes = retrato(b);
    const x = idAplicacao(b, 'R10-H4');
    const pd = pedido(responderOuPedir(b, 'r10-h4', 'nao', contexto(), conf));
    const r = lote(responderGrupo(b, 'r10-h4', 'nao', contexto(), conf, pd.evento));
    p.registrar(r.lote, 'não', b);
    expect(r.avisos).toEqual(['Mudanças substituídas em: Laje C0018, Laje C0024, Laje C0023']);
    expect(estado(b, A)).toBe('nao_revisado');
    expect(atores(b, B)).toEqual([]);
    expect(idsAtivos(b, C)).not.toContain(x);
    expect(idsAtivos(b, C)).not.toContain(acrescentada);
    expect(ativas(b, C)).toEqual(['DEMORA-OBRA']);
    expect(resposta(b, 'r10-h4')).toBe('nao');
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });

    // trocar de novo inverte só o que o lote confirmado gravou
    const doConfirmado = eventos(b, r.lote);
    const ops = doConfirmado.slice(doConfirmado.findIndex((e) => e.tipo === 'verificar.responder') + 1);
    const s = lote(responderGrupo(b, 'r10-h4', 'sim', contexto(), conf));
    const novo = eventos(b, s.lote);
    expect(novo.slice(0, novo.findIndex((e) => e.tipo === 'verificar.responder')).map((e) => `${e.tipo} ${e.alvo} ${e.antes} -> ${e.depois}`)).toEqual(
      ops.reverse().map((e) => `${e.tipo} ${e.alvo} ${e.depois} -> ${e.antes}`),
    );
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });

    // Ctrl+Z do "sim" e do "não" confirmado: as três correções manuais voltam exatamente
    p.registrar(s.lote, 'sim', b);
    for (let i = 0; i < 2; i++) {
      const d = p.desfazer(b, contexto());
      if ('recusado' in d) throw new Error(d.motivo);
    }
    expect(retrato(b)).toEqual(comAsCorrecoes);
    expect(estado(b, A)).toBe('analisar');
    expect(atores(b, B)).toEqual(OUTROS);
    expect(idsAtivos(b, C)).toContain(acrescentada);
    expect(idsAtivos(b, C)).not.toContain(x);
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });
    expect(cadeiaQuebrada(b)).toBeNull();
  });

  test('aplicação da origem não é varrida: com X já retirada à mão e outra aplicação de origem do mesmo código, "já estava", sem conflito', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4');
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'codigo.remover', alvo: C, aplicacaoId: idAplicacao(b, 'R10-H4') }] }, contexto());
    // uma segunda aplicação "de origem" (id abaixo de 1.000.000, fonte do comentário) do mesmo código e camada em C
    const a2 = { aplicacaoId: 999_000, codigo: 'CUSTO-OBRA', citacao: 'outra da origem', fonte: 'comentario', regra: '', trecho_video: '', camada: 'literal' };
    b.transacao(() => {
      const g = gravarLote(b, { autor: 't', criadoEm: '2026-11-28T10:00:00.000Z', descricao: 'origem', desfazivel: true, desfazLote: null }, [
        { classe: 'dados', tipo: 'codigo.adicionar', alvo: 'L:C0024', antes: 'null', depois: JSON.stringify(a2) },
      ]);
      aplicarEvento(b, { n: g.primeiroEvento, classe: 'dados', tipo: 'codigo.adicionar', alvo: 'L:C0024', antes: 'null', depois: JSON.stringify(a2) }, 'frente');
    });
    const r = lote(responderGrupo(b, 'r10-h4', 'nao', contexto(), conf));
    expect(r.avisos).toEqual(['1 mudança já estava como a resposta pede']);
    expect(idsAtivos(b, C)).toContain(999_000);

  });

  test('troca para "sim": um estado posto à mão (Analisar) fica como está, sem pedido', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4');
    responderGrupo(b, 'r10-h4', 'nao', contexto(), conf);
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'estado.mudar', alvo: A, valor: 'analisar' }] }, contexto());
    const r = lote(responderGrupo(b, 'r10-h4', 'sim', contexto(), conf));
    expect(r.avisos).toEqual([AVISO_REVISADO('Laje C0018')]);
    expect(estado(b, A)).toBe('analisar');
    expect(estado(b, B)).toBe('confiavel');
  });

  test('troca a partir do "sim": quem continua Confiável volta sem pergunta; quem já está Não revisado "já estava"', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4');
    responderGrupo(b, 'r10-h4', 'sim', contexto(), conf);
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'estado.mudar', alvo: A, valor: 'nao_revisado' }] }, contexto());
    const r = lote(responderGrupo(b, 'r10-h4', null, contexto(), conf));
    expect(r.avisos).toEqual(['1 mudança já estava como a resposta pede']);
    for (const m of [A, B, C, E('C0017')]) expect(estado(b, m)).toBe('nao_revisado');
  });

  test('primeira resposta (D6 = B): B com atores trocados e C com a citação corrigida desde a origem → pedido; confirmado vale para o grupo; Ctrl+Z devolve as duas', () => {
    const { pasta, banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4');
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'atores.mudar', alvo: B, valor: OUTROS }] }, contexto());
    const acrescentada = corrigirCitacao(b);
    const antes = retrato(b);
    const pd = pedido(responderOuPedir(b, 'r10-h4', 'nao', contexto(), conf));
    expect(pd).toEqual({ confirmar: true, evento: ultimo(b), comentarios: ['Laje C0024', 'Laje C0023'], total: 2 });
    expect(retrato(b)).toEqual(antes);
    const p = new Pilha();
    const r = lote(responderGrupo(b, 'r10-h4', 'nao', contexto(), conf, pd.evento));
    p.registrar(r.lote, 'não', b);
    expect(r.avisos).toEqual(['Mudanças substituídas em: Laje C0024, Laje C0023']);
    expect(atores(b, B)).toEqual([]);
    expect(idsAtivos(b, C)).not.toContain(acrescentada);
    const d = p.desfazer(b, contexto());
    if ('recusado' in d) throw new Error(d.motivo);
    expect(retrato(b)).toEqual(antes);
    expect(atores(b, B)).toEqual(OUTROS);
    expect(idsAtivos(b, C)).toContain(acrescentada);
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });
  });

  test('primeira resposta "sim" com um membro em Analisar: sem pedido, e o membro fica em Analisar', () => {
    const { banco: b } = novoProjeto();
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'estado.mudar', alvo: A, valor: 'analisar' }] }, contexto());
    const r = lote(responderGrupo(b, 'r10-h4', 'sim', contexto(), conferidos(b, 'r10-h4')));
    expect(r.avisos).toEqual([AVISO_REVISADO('Laje C0018')]);
    expect(estado(b, A)).toBe('analisar');
  });

  test('sem conflito, nenhuma confirmação: com confirmar ausente, atual ou velho, grava como na Etapa 2', () => {
    for (const confirmar of [undefined, 'atual', 1] as const) {
      const { banco: b } = novoProjeto();
      const conf = conferidos(b, 'r10-h4');
      const c = confirmar === 'atual' ? ultimo(b) : confirmar;
      const r = lote(responderGrupo(b, 'r10-h4', 'nao', contexto(), conf, c));
      expect(r.avisos).toEqual([]);
      expect(resposta(b, 'r10-h4')).toBe('nao');
    }
  });
});

describe('resumoGrupos e membrosDoGrupo', () => {
  test('resumoGrupos conta membros e operacoesNao', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r13-h3');
    const g = resumoGrupos(b, conf);
    expect(g.map((x) => x.id)).toEqual([
      'duvidas', 'r10-h4', 'r13-h3', 'divergencias', 'r17', 'video-r8-r9-r16', 'ironia', 'contrario', 'raros', 'seis-ou-mais', 'coordenada',
    ]);
    const por = new Map(g.map((x) => [x.id, x]));
    expect(por.get('r10-h4')).toEqual({
      id: 'r10-h4', titulo: 'Apelidos da regra R10 (H4)', explicacao: expect.stringContaining('R10-H4') as string, membros: 4, temResposta: true,
      conferido: false, respostaAtual: null, operacoesNao: 4,
    });
    expect(por.get('r13-h3')).toMatchObject({ membros: 1, temResposta: true, conferido: true, respostaAtual: null, operacoesNao: 1 });
    expect(por.get('divergencias')).toMatchObject({ membros: 3, temResposta: false, conferido: false, respostaAtual: null, operacoesNao: 0 });
    for (const x of g) expect(x.membros).toBe(conta(b, 'SELECT count(*) n FROM grupo_membro WHERE grupo = ?', x.id));
    expect(resumoGrupos(b).every((x) => !x.conferido)).toBe(true); // lista padrão, vazia

    responderGrupo(b, 'r13-h3', 'nao', contexto(), conf);
    expect(resumoGrupos(b, conf).find((x) => x.id === 'r13-h3')!.respostaAtual).toBe('nao');
  });

  test('membrosDoGrupo: Laje antes de Eduardo, por id', () => {
    const { banco: b } = novoProjeto();
    expect(membrosDoGrupo(b, 'r10-h4')).toEqual([L('C0018'), L('C0023'), L('C0024'), E('C0017')]);
    expect(membrosDoGrupo(b, 'r13-h3')).toEqual([L('C0024')]);
    expect(() => membrosDoGrupo(b, 'nao-existe')).toThrow(ErroOperacao);
  });
});

describe('revisadosHoje', () => {
  test('revisadosHoje conta comentários distintos cujo último estado de hoje é revisado', () => {
    const { banco: b } = novoProjeto();
    const meiaNoite = new Date(2026, 10, 27, 0, 0, 0); // hora local
    const em = (h: number): Contexto => ({ autor: 'Pesquisador Teste', agora: () => new Date(meiaNoite.getTime() + h * 3_600_000).toISOString(), admin: true });
    const mudar = (h: number, a: { video: 'L' | 'E'; id: string }, valor: 'confiavel' | 'analisar' | 'nao_confiavel' | 'analisado') =>
      aplicarLote(b, { descricao: 'estado', operacoes: [{ tipo: 'estado.mudar', alvo: a, valor }] }, em(h));
    const p = new Pilha();
    mudar(-1, L('C0001'), 'confiavel'); // ontem
    mudar(0, L('C0008'), 'confiavel'); // meia-noite de hoje: conta
    mudar(1, L('C0002'), 'confiavel'); // conta
    mudar(2, L('C0003'), 'confiavel');
    mudar(3, L('C0003'), 'analisar'); // último de hoje não é revisado: não conta
    mudar(4, L('C0004'), 'nao_confiavel');
    mudar(5, L('C0004'), 'analisado'); // conta uma vez só
    const r = mudar(6, L('C0005'), 'confiavel');
    p.registrar(r.lote, 'estado');
    const d = p.desfazer(b, em(7)); // desfeito: o último estado.mudar de hoje volta a nao_revisado
    if ('recusado' in d) throw new Error(d.motivo);
    mudar(8, E('C0005'), 'analisado'); // conta (outro vídeo)
    mudar(24, L('C0009'), 'confiavel'); // amanhã
    const agora = new Date(meiaNoite.getTime() + 12 * 3_600_000);
    expect(revisadosHoje(b, agora)).toBe(4);

    // as respostas em bloco também contam: "sim" em r10-h4 marca os 4 membros
    responderGrupo(b, 'r10-h4', 'sim', em(9), conferidos(b, 'r10-h4'));
    expect(revisadosHoje(b, agora)).toBe(8);
    expect(revisadosHoje(b, new Date(meiaNoite.getTime() - 3_600_000))).toBe(1); // ontem: só L C0001
  });
});
