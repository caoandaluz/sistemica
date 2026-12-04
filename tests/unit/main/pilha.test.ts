import { afterAll, describe, expect, test } from 'vitest';
import type { Operacao } from '../../../src/compartilhado/operacoes';
import type { Banco } from '../../../src/main/db/abrir';
import { gravarLote } from '../../../src/main/db/eventos';
import { aplicarLote, type Contexto } from '../../../src/main/db/motor';
import { Pilha } from '../../../src/main/db/pilha';
import { cadeiaQuebrada, conta, contexto, limparProjetos, novoProjeto, um } from './projeto-teste';

afterAll(limparProjetos);

const L = (id: string) => ({ video: 'L' as const, id });
type Evento = { n: number; tipo: string; alvo: string; antes: string; depois: string };
const eventos = (b: Banco, lote: number) => b.prepare('SELECT n, tipo, alvo, antes, depois FROM evento WHERE lote = ? ORDER BY n').all(lote) as Evento[];
const estado = (b: Banco, id: string) => um<{ v: string }>(b, "SELECT estado AS v FROM comentario_estado WHERE video = 'L' AND id = ?", id).v;
const ativas = (b: Banco, id: string) =>
  (b.prepare("SELECT id FROM aplicacao WHERE video = 'L' AND comentario = ? AND ativa = 1 ORDER BY id").all(id) as { id: number }[]).map((a) => a.id);

/** Aplica e registra na pilha, como fará o canal lote.aplicar. */
function acao(b: Banco, p: Pilha, ctx: Contexto, descricao: string, operacoes: Operacao[]): number {
  const r = aplicarLote(b, { descricao, operacoes }, ctx);
  p.registrar(r.lote, descricao, b);
  return r.lote;
}

const nota = (b: Banco, id: number) => um<{ texto: string; ativa: number } | undefined>(b, 'SELECT texto, ativa FROM anotacao WHERE id = ?', id);
const editar = (b: Banco, p: Pilha, ctx: Contexto, id: number, texto: string) =>
  acao(b, p, ctx, 'Editar anotação', [{ tipo: 'anotacao.editar', alvo: L('C0001'), anotacaoId: id, texto }]);
/** Relógio que anda os segundos pedidos a cada chamada (o padrão é um segundo). */
function relogioComPassos(...passos: number[]): () => string {
  let t = Date.UTC(2026, 10, 26, 13, 0, 0);
  let i = 0;
  return () => {
    const s = new Date(t).toISOString();
    t += (passos[i++] ?? 1) * 1000;
    return s;
  };
}

describe('Pilha', () => {
  test('desfazer grava lote com os inversos em ordem inversa e desfaz_lote preenchido', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    const lote = acao(b, p, ctx, 'Duas mudanças', [
      { tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' },
      { tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' },
      { tipo: 'posicao.mudar', alvo: L('C0002'), valor: 'C' },
    ]);
    const r = p.desfazer(b, ctx);
    if ('recusado' in r) throw new Error(r.motivo);
    expect(r).toEqual({ lote: lote + 1, resumo: 'Desfeito: Duas mudanças', alvos: [L('C0002'), L('C0001')], mudou: [] });
    expect(um(b, 'SELECT descricao, desfazivel, desfaz_lote FROM lote WHERE n = ?', r.lote)).toEqual({
      descricao: 'Desfazer: Duas mudanças', desfazivel: 1, desfaz_lote: lote,
    });
    const orig = eventos(b, lote);
    const inv = eventos(b, r.lote);
    expect(inv.map((e) => [e.tipo, e.alvo, e.antes, e.depois])).toEqual(orig.reverse().map((e) => [e.tipo, e.alvo, e.depois, e.antes]));
    expect(estado(b, 'C0001')).toBe('nao_revisado');
    expect(um(b, "SELECT posicao FROM comentario_estado WHERE video = 'L' AND id = 'C0002'")).toEqual({ posicao: 'I' });
    expect(cadeiaQuebrada(b)).toBeNull();
  });

  test('refazer grava lote que inverte o de desfazer; estado volta ao de depois da ação', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    const lote = acao(b, p, ctx, 'Marcar', [
      { tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' },
      { tipo: 'codigo.adicionar', alvo: L('C0001'), codigo: 'SEG', citacao: 'x', fonte: 'especialista', camada: 'literal' },
      { tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'nota' },
    ]);
    const d = p.desfazer(b, ctx);
    if ('recusado' in d) throw new Error(d.motivo);
    expect(ativas(b, 'C0001')).toEqual([1]);
    expect(um(b, 'SELECT ativa FROM anotacao WHERE id = 1')).toEqual({ ativa: 0 });
    expect(p.estado(b)).toMatchObject({ desfazer: null, refazer: 'Marcar' });

    const r = p.refazer(b, ctx);
    if ('recusado' in r) throw new Error(r.motivo);
    expect(r.resumo).toBe('Refeito: Marcar');
    expect(um(b, 'SELECT descricao, desfazivel, desfaz_lote FROM lote WHERE n = ?', r.lote)).toEqual({ descricao: 'Refazer: Marcar', desfazivel: 1, desfaz_lote: d.lote });
    expect(eventos(b, r.lote).map((e) => [e.tipo, e.alvo, e.antes, e.depois])).toEqual(eventos(b, lote).map((e) => [e.tipo, e.alvo, e.antes, e.depois]));
    expect(estado(b, 'C0001')).toBe('confiavel');
    expect(ativas(b, 'C0001')).toEqual([1, 1000000]);
    // a aplicação reativada é a mesma linha, com a proveniência do evento original
    expect(um(b, 'SELECT proveniencia FROM aplicacao WHERE id = 1000000')).toEqual({ proveniencia: `evento:${eventos(b, lote)[1]!.n}` });
    expect(um(b, 'SELECT ativa, texto FROM anotacao WHERE id = 1')).toEqual({ ativa: 1, texto: 'nota' });

    // o refazer volta para a pilha de desfazer e se desfaz pela mesma regra
    expect(p.estado(b)).toMatchObject({ desfazer: 'Marcar', refazer: null });
    const d2 = p.desfazer(b, ctx);
    if ('recusado' in d2) throw new Error(d2.motivo);
    expect(um(b, 'SELECT desfaz_lote FROM lote WHERE n = ?', d2.lote)).toEqual({ desfaz_lote: r.lote });
    expect(estado(b, 'C0001')).toBe('nao_revisado');
    expect(ativas(b, 'C0001')).toEqual([1]);
    expect(cadeiaQuebrada(b)).toBeNull();
  });

  test('ação nova esvazia a pilha de refazer', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    acao(b, p, ctx, 'A', [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }]);
    p.desfazer(b, ctx);
    expect(p.estado(b).refazer).toBe('A');
    acao(b, p, ctx, 'B', [{ tipo: 'estado.mudar', alvo: L('C0002'), valor: 'confiavel' }]);
    expect(p.estado(b)).toMatchObject({ desfazer: 'B', refazer: null });
    expect(p.refazer(b, ctx)).toEqual({ recusado: true, motivo: 'Não há nada para refazer.' });
  });

  test('lote 0 (tudo pulado) não entra na pilha', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    acao(b, p, ctx, 'A', [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }]);
    expect(acao(b, p, ctx, 'B', [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }])).toBe(0);
    expect(p.estado(b).desfazer).toBe('A');
  });

  test('limite de 40 lotes: o 41º empurra o mais antigo para fora', { timeout: 120_000 }, () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    for (let i = 1; i <= 41; i++) acao(b, p, ctx, `nota ${i}`, [{ tipo: 'comentario_rapido.mudar', alvo: L('C0001'), valor: `n${i}` }]);
    for (let i = 41; i >= 2; i--) {
      expect(p.estado(b).desfazer).toBe(`nota ${i}`);
      expect('recusado' in p.desfazer(b, ctx)).toBe(false);
    }
    expect(p.estado(b).desfazer).toBeNull();
    expect(p.desfazer(b, ctx)).toEqual({ recusado: true, motivo: 'Não há nada para desfazer.' });
    expect(um(b, "SELECT comentario_rapido AS v FROM comentario_estado WHERE video = 'L' AND id = 'C0001'")).toEqual({ v: 'n1' });
    // e o limite vale para o construtor
    const p3 = new Pilha(3);
    for (let i = 1; i <= 5; i++) p3.registrar(i + 1, `x${i}`);
    expect(p3.estado(b).desfazer).toBe('x5');
  });

  test('conflito: se o alvo mudou depois, o desfazer é recusado inteiro, sem gravar nada', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    acao(b, p, ctx, 'A', [
      { tipo: 'posicao.mudar', alvo: L('C0002'), valor: 'C' },
      { tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' },
    ]);
    // B, por outro caminho (fora da pilha)
    aplicarLote(b, { descricao: 'B', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' }] }, ctx);
    const lotes = conta(b, 'SELECT count(*) n FROM lote');
    const evs = conta(b, 'SELECT count(*) n FROM evento');
    const r = p.desfazer(b, ctx);
    expect(r).toEqual({ recusado: true, motivo: 'Não foi possível desfazer "A": L C0001 mudou depois desta ação.' });
    expect(conta(b, 'SELECT count(*) n FROM lote')).toBe(lotes);
    expect(conta(b, 'SELECT count(*) n FROM evento')).toBe(evs);
    // nada foi desfeito, nem o que não tinha conflito
    expect(um(b, "SELECT posicao FROM comentario_estado WHERE video = 'L' AND id = 'C0002'")).toEqual({ posicao: 'C' });
    expect(estado(b, 'C0001')).toBe('analisar');
    expect(p.estado(b).desfazer).toBe('A');
  });

  test('conflito no refazer também recusa o lote inteiro', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    acao(b, p, ctx, 'A', [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }]);
    p.desfazer(b, ctx);
    aplicarLote(b, { descricao: 'B', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' }] }, ctx);
    const evs = conta(b, 'SELECT count(*) n FROM evento');
    expect(p.refazer(b, ctx)).toEqual({ recusado: true, motivo: 'Não foi possível refazer "A": L C0001 mudou depois desta ação.' });
    expect(conta(b, 'SELECT count(*) n FROM evento')).toBe(evs);
  });

  test('desfazer lote com SEM automático restaura o SEM', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    acao(b, p, ctx, 'Tema', [{ tipo: 'codigo.adicionar', alvo: L('C0016'), codigo: 'SEG', citacao: 'x', fonte: 'especialista', camada: 'literal' }]);
    expect(ativas(b, 'C0016')).toEqual([1000000]);
    const r = p.desfazer(b, ctx);
    if ('recusado' in r) throw new Error(r.motivo);
    expect(eventos(b, r.lote).map((e) => e.tipo)).toEqual(['codigo.remover', 'codigo.adicionar']);
    expect(ativas(b, 'C0016')).toEqual([18]);
    // e o desfazer de um SEM criado pelo programa o desativa
    acao(b, p, ctx, 'Tirar', [{ tipo: 'codigo.remover', alvo: L('C0001'), aplicacaoId: 1 }]);
    expect(ativas(b, 'C0001')).toEqual([1000001]);
    p.desfazer(b, ctx);
    expect(ativas(b, 'C0001')).toEqual([1]);
  });

  test('estado(): descrição do próximo desfazer e refazer e criado_em do último lote', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    expect(p.estado(b)).toEqual({ desfazer: null, refazer: null, ultimoLoteEm: '2026-11-26T12:00:00.000Z' });
    acao(b, p, ctx, 'A', [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }]);
    acao(b, p, ctx, 'B', [{ tipo: 'estado.mudar', alvo: L('C0002'), valor: 'confiavel' }]);
    p.desfazer(b, ctx);
    expect(p.estado(b)).toEqual({ desfazer: 'A', refazer: 'B', ultimoLoteEm: '2026-11-26T13:00:02.000Z' });
    p.zerar();
    expect(p.estado(b)).toEqual({ desfazer: null, refazer: null, ultimoLoteEm: '2026-11-26T13:00:02.000Z' });
  });

  test('lote de registro (desfazivel 0) nunca entra na pilha', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    acao(b, p, ctx, 'A', [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }]);
    const reg = b.transacao(() =>
      gravarLote(b, { autor: 'x', criadoEm: ctx.agora(), descricao: 'Ponto', desfazivel: false, desfazLote: null }, [
        { classe: 'registro', tipo: 'ponto.criar', alvo: 'ponto:1', antes: 'null', depois: '{}' },
      ]),
    );
    p.registrar(reg.lote, 'Ponto');
    p.registrar(1, 'Projeto criado');
    p.registrar(999, 'Inexistente');
    expect(p.estado(b).desfazer).toBe('A');
    const r = p.desfazer(b, ctx);
    if ('recusado' in r) throw new Error(r.motivo);
    expect(r.resumo).toBe('Desfeito: A');
    expect(p.estado(b).desfazer).toBeNull();
  });
});

describe('Pilha: gravações seguidas de uma anotação num passo só', () => {
  test('criar + três gravações + Ctrl+Z volta ao estado de antes da criação; Ctrl+Y refaz tudo', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    acao(b, p, ctx, 'Marcar', [{ tipo: 'estado.mudar', alvo: L('C0002'), valor: 'confiavel' }]);
    const criar = acao(b, p, ctx, 'Anotar', [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'n' }]);
    const eds = [editar(b, p, ctx, 1, 'no'), editar(b, p, ctx, 1, 'not'), editar(b, p, ctx, 1, 'nota')];
    expect(nota(b, 1)).toEqual({ texto: 'nota', ativa: 1 });
    expect(p.estado(b).desfazer).toBe('Anotar');

    const lotesAntes = conta(b, 'SELECT count(*) n FROM lote');
    const d = p.desfazer(b, ctx);
    if ('recusado' in d) throw new Error(d.motivo);
    expect(d.resumo).toBe('Desfeito: Anotar');
    expect(d.alvos).toEqual([L('C0001')]);
    expect(nota(b, 1)).toEqual({ texto: 'n', ativa: 0 });
    // um lote de compensação por lote da entrada, do último ao primeiro
    expect(conta(b, 'SELECT count(*) n FROM lote')).toBe(lotesAntes + 4);
    const desfeitos = (b.prepare('SELECT desfaz_lote FROM lote WHERE n > ? ORDER BY n').all(lotesAntes) as { desfaz_lote: number }[]).map((l) => l.desfaz_lote);
    expect(desfeitos).toEqual([...eds].reverse().concat(criar));
    expect(d.lote).toBe(lotesAntes + 4);
    // o passo de antes continua na pilha, separado
    expect(p.estado(b)).toMatchObject({ desfazer: 'Marcar', refazer: 'Anotar' });

    const r = p.refazer(b, ctx);
    if ('recusado' in r) throw new Error(r.motivo);
    expect(r.resumo).toBe('Refeito: Anotar');
    expect(nota(b, 1)).toEqual({ texto: 'nota', ativa: 1 });
    expect(p.estado(b)).toMatchObject({ desfazer: 'Anotar', refazer: null });
    // e o refeito se desfaz de novo num passo só
    const d2 = p.desfazer(b, ctx);
    if ('recusado' in d2) throw new Error(d2.motivo);
    expect(nota(b, 1)).toEqual({ texto: 'n', ativa: 0 });
    expect(estado(b, 'C0002')).toBe('confiavel');
    expect(p.estado(b).desfazer).toBe('Marcar');
    expect(cadeiaQuebrada(b)).toBeNull();
  });

  test('editar uma anotação existente em três gravações + Ctrl+Z volta ao texto de antes da primeira gravação', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    // anotação de outra sessão: fora da pilha
    aplicarLote(b, { descricao: 'Anotar', operacoes: [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'antiga' }] }, ctx);
    editar(b, p, ctx, 1, 'antiga, e');
    editar(b, p, ctx, 1, 'antiga, e mais');
    editar(b, p, ctx, 1, 'antiga, e mais um pouco');
    expect(p.estado(b).desfazer).toBe('Editar anotação');
    const d = p.desfazer(b, ctx);
    if ('recusado' in d) throw new Error(d.motivo);
    expect(nota(b, 1)).toEqual({ texto: 'antiga', ativa: 1 });
    expect(p.estado(b)).toMatchObject({ desfazer: null, refazer: 'Editar anotação' });
    expect(cadeiaQuebrada(b)).toBeNull();
  });

  test('um lote de outro tipo no meio separa as entradas', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    acao(b, p, ctx, 'Anotar', [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'a' }]);
    editar(b, p, ctx, 1, 'ab');
    acao(b, p, ctx, 'Marcar', [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }]);
    editar(b, p, ctx, 1, 'abc');
    editar(b, p, ctx, 1, 'abcd');
    expect(p.estado(b).desfazer).toBe('Editar anotação');
    p.desfazer(b, ctx);
    expect(nota(b, 1)).toEqual({ texto: 'ab', ativa: 1 });
    expect(p.estado(b).desfazer).toBe('Marcar');
    p.desfazer(b, ctx);
    expect(estado(b, 'C0001')).toBe('nao_revisado');
    expect(nota(b, 1)).toEqual({ texto: 'ab', ativa: 1 });
    p.desfazer(b, ctx);
    expect(nota(b, 1)).toEqual({ texto: 'a', ativa: 0 }); // a criação e a primeira gravação saíram juntas
    expect(p.estado(b).desfazer).toBeNull();
  });

  test('outra anotação, outro autor, mais de 2 min ou um lote fora da pilha no meio também separam', () => {
    const { banco: b } = novoProjeto();
    const p = new Pilha();
    // passos do relógio: criar(1), editar 1 (1), editar 2 (120 s depois), resto 1 s
    const ctx = { ...contexto(), agora: relogioComPassos(1, 1, 120) };
    acao(b, p, ctx, 'Anotar', [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'a' }]); // 13:00:00
    acao(b, p, ctx, 'Anotar', [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'x' }]); // 13:00:01, anotação 2
    editar(b, p, ctx, 2, 'xy'); // 13:00:02: junta com a criação da 2
    editar(b, p, ctx, 2, 'xyz'); // 13:02:02: 120 s depois, separa
    // um lote fora da pilha (ponto de salvamento) entre duas gravações separa
    b.transacao(() =>
      gravarLote(b, { autor: ctx.autor, criadoEm: ctx.agora(), descricao: 'Ponto', desfazivel: false, desfazLote: null }, [
        { classe: 'registro', tipo: 'ponto.criar', alvo: 'ponto:1', antes: 'null', depois: '{}' },
      ]),
    );
    editar(b, p, ctx, 2, 'xyzw');
    editar(b, p, { ...ctx, autor: 'Outra Pessoa' }, 2, 'xyzwv'); // outro autor, separa
    editar(b, p, ctx, 1, 'ab'); // outra anotação, separa
    const passos: string[] = [];
    for (;;) {
      const d = p.desfazer(b, ctx);
      if ('recusado' in d) break;
      const a = nota(b, 1)!;
      const x = nota(b, 2)!;
      passos.push(`${a.texto}/${a.ativa}|${x.texto}/${x.ativa}`);
    }
    expect(passos).toEqual(['a/1|xyzwv/1', 'a/1|xyzw/1', 'a/1|xyz/1', 'a/1|xy/1', 'a/1|x/0', 'a/0|x/0']);
  });

  test('conflito em qualquer lote da entrada recusa o passo inteiro, sem gravar nada', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    acao(b, p, ctx, 'Anotar', [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'a' }]);
    editar(b, p, ctx, 1, 'ab');
    editar(b, p, ctx, 1, 'abc');
    // por fora da pilha, a anotação muda de novo
    aplicarLote(b, { descricao: 'B', operacoes: [{ tipo: 'anotacao.editar', alvo: L('C0001'), anotacaoId: 1, texto: 'outro' }] }, ctx);
    const evs = conta(b, 'SELECT count(*) n FROM evento');
    expect(p.desfazer(b, ctx)).toEqual({ recusado: true, motivo: 'Não foi possível desfazer "Anotar": L C0001 mudou depois desta ação.' });
    expect(conta(b, 'SELECT count(*) n FROM evento')).toBe(evs);
    expect(nota(b, 1)).toEqual({ texto: 'outro', ativa: 1 });
    expect(p.estado(b).desfazer).toBe('Anotar');
  });

  test('conflito no segundo lote compensado: o primeiro, já aplicado na transação, volta também; nada gravado', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    acao(b, p, ctx, 'Anotar', [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'a' }]);
    const meio = editar(b, p, ctx, 1, 'ab');
    editar(b, p, ctx, 1, 'abc');
    // pelas operações, um passo de uma anotação só tem conflito no último lote (o primeiro a ser compensado); para
    // provar que um conflito mais adiante desfaz o que já foi compensado, o registro do lote do meio passa a dizer que
    // ele deixou outro texto: a compensação do último (abc → ab) passa e a do meio (zz → a) encontra "ab"
    b.prepare("UPDATE evento SET depois = json_set(depois, '$.texto', 'zz') WHERE lote = ? AND tipo = 'anotacao.editar'").run(meio);
    const lotes = conta(b, 'SELECT count(*) n FROM lote');
    const evs = conta(b, 'SELECT count(*) n FROM evento');
    expect(p.desfazer(b, ctx)).toEqual({ recusado: true, motivo: 'Não foi possível desfazer "Anotar": L C0001 mudou depois desta ação.' });
    expect(conta(b, 'SELECT count(*) n FROM lote')).toBe(lotes);
    expect(conta(b, 'SELECT count(*) n FROM evento')).toBe(evs);
    expect(nota(b, 1)).toEqual({ texto: 'abc', ativa: 1 });
    expect(p.estado(b)).toMatchObject({ desfazer: 'Anotar', refazer: null });
  });
});
