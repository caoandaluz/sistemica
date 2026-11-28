// Respostas em bloco de Verificar (contrato 1.3 e 3.2, item 8) sobre o projeto fictício: grupos `r10-h4` (L C0018,
// L C0023, L C0024 e E C0017; "não" tira o CUSTO-OBRA R10-H4 de L C0024 e os atores R10-H4 dos outros três) e
// `r13-h3` (L C0024; "não" tira o DEMORA-OBRA R13-H3). A lista de grupos conferidos é passada em cada teste.
import { createHash } from 'node:crypto';
import { afterAll, describe, expect, test } from 'vitest';
import type { Banco } from '../../../src/main/db/abrir';
import { aplicarEvento, type EventoGravado } from '../../../src/main/db/aplicar';
import { lerGanchoConferidas, RESPOSTAS_CONFERIDAS, respostasConferidas, sha256Respostas } from '../../../src/main/db/conferidas';
import { revisadosHoje } from '../../../src/main/db/consultas';
import { gravarLote } from '../../../src/main/db/eventos';
import { aplicarLote, comporLote, ErroOperacao, ErroPermissao, type Contexto } from '../../../src/main/db/motor';
import { Pilha } from '../../../src/main/db/pilha';
import { conferirReconstrucao } from '../../../src/main/db/reconstruir';
import { loteDaRespostaVigente, membrosDoGrupo, responderGrupo, resumoGrupos } from '../../../src/main/db/verificar';
import { cadeiaQuebrada, conta, contexto, limparProjetos, novoProjeto, um } from './projeto-teste';

afterAll(limparProjetos);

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

const AVISO_REVISADO = (rotulo: string) => `${rotulo}: já tinha sido revisado; o estado ficou como estava`;
const AVISO_MUDOU = (rotulo: string) => `${rotulo}: mudou depois da preparação; não foi alterado`;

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
  test('RESPOSTAS_CONFERIDAS começa vazia', () => {
    expect(RESPOSTAS_CONFERIDAS.size).toBe(0);
  });

  test('respostasConferidas compara o SHA-256 do JSON como guardado', () => {
    const json = '{"sim":[],"nao":[]}';
    const h = createHash('sha256').update(json, 'utf8').digest('hex');
    expect(sha256Respostas(json)).toBe(h);
    expect(respostasConferidas('g', json, new Map([['g', h]]))).toBe(true);
    expect(respostasConferidas('g', `${json} `, new Map([['g', h]]))).toBe(false);
    expect(respostasConferidas('outro', json, new Map([['g', h]]))).toBe(false);
    expect(respostasConferidas('g', json)).toBe(false); // lista padrão, vazia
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
    expect(comporLote(b, { descricao: 'nada', operacoes: [] }, contexto(), { admin: 'exigir' })).toEqual({ lote: 0, avisos: [], alvos: [] });
    const r = comporLote(b, { descricao: 'só antes', operacoes: [] }, contexto(false), {
      admin: 'exigir',
      antes: (emitir) => emitir('estado.mudar', 'L:C0001', 'nao_revisado', 'analisar'),
    });
    expect(r).toEqual({ lote: 2, avisos: [], alvos: [L('C0001')] });
    expect(estado(b, L('C0001'))).toBe('analisar');
    expect(um(b, 'SELECT desfazivel, descricao FROM lote WHERE n = 2')).toEqual({ desfazivel: 1, descricao: 'só antes' });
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
    expect(r).toEqual({ lote: 2, avisos: [], alvos: [L('C0024')] });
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

  test('operação de comentário mexido à mão é pulada e volta em avisos', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4', 'r13-h3');
    // o pesquisador tira à mão (modo administrador) o código R10-H4 de L C0024
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'codigo.remover', alvo: L('C0024'), aplicacaoId: idAplicacao(b, 'R10-H4') }] }, contexto());
    const r = responderGrupo(b, 'r10-h4', 'nao', contexto(false), conf);
    expect(r.avisos).toEqual([AVISO_MUDOU('Laje C0024')]);
    expect(r.alvos).toEqual([L('C0018'), L('C0023'), E('C0017')]);
    for (const a of [L('C0018'), L('C0023'), E('C0017')]) expect(atores(b, a)).toEqual([]);
    expect(resumoEv(b, r.lote).filter((e) => e.includes('L:C0024'))).toEqual([]);

    // trocar a resposta de volta para "sim" desfaz exatamente o que o "não" fez (Review Focus 1): os atores voltam;
    // o código tirado à mão continua fora
    const s = responderGrupo(b, 'r10-h4', 'sim', contexto(false), conf);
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
    const r2 = responderGrupo(b2, 'r13-h3', 'nao', contexto(false), conferidos(b2, 'r13-h3'));
    expect(r2).toEqual({ lote: 3, avisos: [AVISO_MUDOU('Laje C0024')], alvos: [] });
    expect(resumoEv(b2, 3)).toEqual(['verificar.responder grupo:r13-h3 null -> "nao"']);
    expect(resposta(b2, 'r13-h3')).toBe('nao');
  });

  test('atores mexidos à mão: atores.mudar pulado', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4');
    const so = [{ ator: 'Ana Exemplo', regra: 'R10-H4' }];
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'atores.mudar', alvo: L('C0023'), valor: so }] }, contexto(false));
    const r = responderGrupo(b, 'r10-h4', 'nao', contexto(false), conf);
    expect(r.avisos).toEqual([AVISO_MUDOU('Laje C0023')]);
    expect(atores(b, L('C0023'))).toEqual(so);
    expect(atores(b, L('C0018'))).toEqual([]);
    expect(atores(b, E('C0017'))).toEqual([]);
    expect(ativas(b, L('C0024'))).toEqual(['DEMORA-OBRA']);

    // a lista de origem é o `antes` do primeiro atores.mudar: mudar à mão e voltar à mão conta como não mexido
    const { banco: b2 } = novoProjeto();
    const origem = atores(b2, L('C0023'));
    aplicarLote(b2, { descricao: 'à mão', operacoes: [{ tipo: 'atores.mudar', alvo: L('C0023'), valor: so }] }, contexto(false));
    aplicarLote(b2, { descricao: 'volta', operacoes: [{ tipo: 'atores.mudar', alvo: L('C0023'), valor: origem }] }, contexto(false));
    const r2 = responderGrupo(b2, 'r10-h4', 'nao', contexto(false), conferidos(b2, 'r10-h4'));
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
    expect(responderGrupo(b, 'r13-h3', null, contexto(), conf)).toEqual({ lote: 0, avisos: ['O grupo já estava sem resposta.'], alvos: [] });
    responderGrupo(b, 'r13-h3', 'nao', contexto(), conf);
    const antes = nLotes(b);
    expect(responderGrupo(b, 'r13-h3', 'nao', contexto(), conf)).toEqual({ lote: 0, avisos: ['O grupo já estava com a resposta "não".'], alvos: [] });
    expect(nLotes(b)).toBe(antes);
  });

  test('conflito nos inversos recusa tudo', () => {
    const { banco: b } = novoProjeto();
    const conf = conferidos(b, 'r13-h3');
    responderGrupo(b, 'r13-h3', 'nao', contexto(), conf);
    // o pesquisador devolve à mão o código que o "não" tirou
    aplicarLote(b, { descricao: 'à mão', operacoes: [{ tipo: 'codigo.reativar', alvo: L('C0024'), aplicacaoId: idAplicacao(b, 'R13-H3') }] }, contexto());
    const antes = nLotes(b);
    const r = retrato(b);
    expect(() => responderGrupo(b, 'r13-h3', 'sim', contexto(), conf)).toThrow(/Laje C0024/);
    expect(nLotes(b)).toBe(antes);
    expect(retrato(b)).toEqual(r);
    expect(resposta(b, 'r13-h3')).toBe('nao');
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
