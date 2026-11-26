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
  p.registrar(r.lote, descricao);
  return r.lote;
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
    expect(r).toEqual({ lote: lote + 1, resumo: 'Desfeito: Duas mudanças', alvos: [L('C0002'), L('C0001')] });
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

  test('limite de 40 lotes: o 41º empurra o mais antigo para fora', () => {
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
