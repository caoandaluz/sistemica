// Pontos de salvamento (contrato 3.4, v1.6) sobre o projeto fictício: criar grava `ponto_salvamento` e um lote só de
// registro; restaurar cria antes o ponto automático "antes de restaurar <nome>" e grava um lote `desfazivel = 0` com
// os inversos de todos os eventos de dados depois do ponto, em ordem inversa, mais o `ponto.restaurar`. Também o
// caminho por Verificar (contrato 3.2, item 8) com a restauração de verdade e a morte do processo no meio.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { Operacao } from '../../../src/compartilhado/operacoes';
import { abrirBanco, type Banco } from '../../../src/main/db/abrir';
import { aplicarLote, ErroOperacao, ErroPermissao, type Contexto } from '../../../src/main/db/motor';
import { Pilha } from '../../../src/main/db/pilha';
import { criarPonto, listarPontos, MENSAGEM_CONFLITO_RESTAURAR, restaurarPonto } from '../../../src/main/db/pontos';
import { conferirReconstrucao } from '../../../src/main/db/reconstruir';
import { loteDaRespostaVigente, responderGrupo as responderOuPedir } from '../../../src/main/db/verificar';
import { abrirProjeto, fecharProjeto } from '../../../src/main/projeto/projetos';
import { cadeiaQuebrada, conta, contexto, limparProjetos, novoProjeto, um } from './projeto-teste';

/** Responde e exige que o lote tenha sido gravado (sem pedido de confirmação, contrato 3.2, v1.9). */
function responderGrupo(...a: Parameters<typeof responderOuPedir>): { lote: number; avisos: string[]; alvos: { video: string; id: string }[]; mudou: string[] } {
  const r = responderOuPedir(...a);
  if ('confirmar' in r) throw new Error(`pedido de confirmação inesperado: ${r.total} comentários`);
  return r;
}

// Pasta temporária própria deste arquivo (projetos e reconstruções), como em verificar.test.ts: o teste da Etapa 1 que
// confere que a reconstrução não deixa pasta em tmpdir() olha a pasta da rodada, dividida pelos arquivos em paralelo.
const VARIAVEIS = ['TMP', 'TEMP', 'TMPDIR'] as const;
const ambienteAntes = new Map<string, string | undefined>();
let propria = '';
beforeAll(() => {
  propria = mkdtempSync(join(tmpdir(), 'sis-pontos-'));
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
type Lote = { n: number; autor: string; descricao: string; desfazivel: number; desfaz_lote: number | null };
const eventosDoLote = (b: Banco, lote: number) =>
  b.prepare('SELECT n, lote, classe, tipo, alvo, antes, depois FROM evento WHERE lote = ? ORDER BY n').all(lote) as Evento[];
const lote = (b: Banco, n: number) => um<Lote>(b, 'SELECT n, autor, descricao, desfazivel, desfaz_lote FROM lote WHERE n = ?', n);
const ultimoEvento = (b: Banco) => um<{ n: number }>(b, 'SELECT max(n) AS n FROM evento').n;
const ultimoLote = (b: Banco) => um<{ n: number }>(b, 'SELECT max(n) AS n FROM lote').n;
const resposta = (b: Banco, g: string) => um<{ r: string | null }>(b, 'SELECT resposta_atual AS r FROM grupo_verificar WHERE id = ?', g).r;
const aplicacaoDe = (b: Banco, video: string, id: string) =>
  um<{ id: number; codigo: string }>(b, 'SELECT id, codigo FROM aplicacao WHERE video = ? AND comentario = ? AND ativa = 1 ORDER BY id LIMIT 1', video, id);

/** Lista de conferidos com o SHA-256 das respostas guardadas no banco (o teste faz o papel do pesquisador). */
function conferidos(b: Banco, ...grupos: string[]): Map<string, string> {
  return new Map(
    grupos.map((g) => [g, createHash('sha256').update(um<{ r: string }>(b, 'SELECT respostas AS r FROM grupo_verificar WHERE id = ?', g).r, 'utf8').digest('hex')]),
  );
}

type Linha = Record<string, unknown>;
/** Cópia das tabelas de estado que a restauração tem de devolver (mais `codigo` e as respostas de Verificar). */
type Copia = { estado: Linha[]; atores: Linha[]; aplicacao: Linha[]; anotacao: Linha[]; codigo: Linha[]; respostas: Linha[] };
function copia(b: Banco): Copia {
  return {
    estado: b.prepare('SELECT * FROM comentario_estado ORDER BY video, id').all() as Linha[],
    atores: b.prepare('SELECT * FROM ator_comentario ORDER BY video, id, ordem').all() as Linha[],
    aplicacao: b.prepare('SELECT * FROM aplicacao ORDER BY id').all() as Linha[],
    anotacao: b.prepare('SELECT * FROM anotacao ORDER BY id').all() as Linha[],
    codigo: b.prepare('SELECT * FROM codigo ORDER BY id').all() as Linha[],
    respostas: b.prepare('SELECT id, resposta_atual FROM grupo_verificar ORDER BY rowid').all() as Linha[],
  };
}

/**
 * O estado atual é igual à cópia: as tabelas sem linhas novas são iguais linha a linha; nas que ganham linhas
 * (`aplicacao`, `anotacao`, `codigo`), toda linha da cópia está igual, e cada linha que nasceu depois dela está
 * desativada (nada se apaga das tabelas de estado: o inverso de criar desativa).
 */
function esperarIgualA(b: Banco, c: Copia, rotulo: string): void {
  const agora = copia(b);
  expect(agora.estado, `${rotulo}: comentario_estado`).toEqual(c.estado);
  expect(agora.atores, `${rotulo}: ator_comentario`).toEqual(c.atores);
  expect(agora.respostas, `${rotulo}: grupo_verificar.resposta_atual`).toEqual(c.respostas);
  for (const [tabela, chave, ativa] of [['aplicacao', 'id', 'ativa'], ['anotacao', 'id', 'ativa'], ['codigo', 'id', 'ativo']] as const) {
    const antes = new Map(c[tabela].map((l) => [l[chave], l]));
    for (const l of agora[tabela]) {
      const velha = antes.get(l[chave]);
      if (velha) expect(l, `${rotulo}: ${tabela} ${String(l[chave])}`).toEqual(velha);
      else expect(l[ativa], `${rotulo}: ${tabela} ${String(l[chave])} nasceu depois da cópia e tem de estar desativada`).toBe(0);
    }
    expect(agora[tabela].length, `${rotulo}: ${tabela} perdeu linhas`).toBeGreaterThanOrEqual(c[tabela].length);
  }
}

const aplicar = (b: Banco, descricao: string, operacoes: Operacao[], ctx: Contexto = contexto()) => {
  const r = aplicarLote(b, { descricao, operacoes }, ctx);
  if (r.lote === 0) throw new Error(`o lote "${descricao}" não gravou nada`);
  return r;
};

/** Três lotes variados (estado, posição, ironia, atores, anotações, códigos), registrados numa pilha. */
function tresLotes(b: Banco, p: Pilha, ctx: Contexto): void {
  const remover = aplicacaoDe(b, 'L', 'C0006');
  const outro = aplicacaoDe(b, 'L', 'C0001').codigo;
  const r1 = aplicar(b, 'um', [
    { tipo: 'estado.mudar', alvo: L('C0002'), valor: 'analisar' },
    { tipo: 'posicao.mudar', alvo: L('C0003'), valor: 'C' },
    { tipo: 'anotacao.criar', alvo: L('C0004'), texto: 'nota do teste' },
  ], ctx);
  p.registrar(r1.lote, 'um');
  const anotacao = um<{ id: number }>(b, 'SELECT max(id) AS id FROM anotacao').id;
  const r2 = aplicar(b, 'dois', [
    { tipo: 'codigo.adicionar', alvo: L('C0005'), codigo: outro, citacao: '', fonte: 'especialista', camada: 'literal' },
    { tipo: 'codigo.remover', alvo: L('C0006'), aplicacaoId: remover.id },
    { tipo: 'atores.mudar', alvo: E('C0001'), valor: [{ ator: 'Vizinhos', regra: '' }] },
    { tipo: 'codigo.criar', id: 'NOVO-TESTE', nome: 'Novo do teste', supercategoria: 'Teste' },
  ], ctx);
  p.registrar(r2.lote, 'dois');
  const r3 = aplicar(b, 'três', [
    { tipo: 'anotacao.editar', alvo: L('C0004'), anotacaoId: anotacao, texto: 'nota editada' },
    { tipo: 'ironia.mudar', alvo: L('C0007'), valor: um<{ i: string }>(b, "SELECT ironia AS i FROM comentario_estado WHERE video = 'L' AND id = 'C0007'").i === 'contra' ? 'a favor' : 'contra' },
    { tipo: 'comentario_rapido.mudar', alvo: L('C0008'), valor: 'rápido' },
    { tipo: 'estado.mudar', alvo: L('C0002'), valor: 'confiavel' },
  ], ctx);
  p.registrar(r3.lote, 'três');
  // cada operação gravou um evento (nenhuma pulada)
  expect([...r1.avisos, ...r2.avisos, ...r3.avisos]).toEqual([]);
}

describe('criarPonto e listarPontos', () => {
  test('grava ponto_salvamento com o último evento antes do ponto.criar e um lote desfazivel = 0 só com o evento de registro', () => {
    const { banco: b } = novoProjeto();
    aplicar(b, 'antes do ponto', [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' }]);
    const evento = ultimoEvento(b);
    const ctx = contexto();
    const r = criarPonto(b, '  Antes da revisão  ', ctx);
    expect(r.id).toBe(1);
    expect(r.lote).toBe(ultimoLote(b));
    expect(um(b, 'SELECT * FROM ponto_salvamento WHERE id = ?', r.id)).toEqual({
      id: 1, nome: 'Antes da revisão', evento, autor: 'Pesquisador Teste', criado_em: expect.any(String), automatico: 0,
    });
    expect(lote(b, r.lote)).toMatchObject({ autor: 'Pesquisador Teste', desfazivel: 0, desfaz_lote: null });
    const evs = eventosDoLote(b, r.lote);
    expect(evs).toEqual([
      {
        n: evento + 1, lote: r.lote, classe: 'registro', tipo: 'ponto.criar', alvo: 'ponto:1', antes: 'null',
        depois: JSON.stringify({ nome: 'Antes da revisão', evento, automatico: false }),
      },
    ]);
    expect(um<{ c: string }>(b, 'SELECT criado_em AS c FROM ponto_salvamento WHERE id = 1').c).toBe(um<{ c: string }>(b, 'SELECT criado_em AS c FROM lote WHERE n = ?', r.lote).c);
    // o segundo ponto, sem nada no meio, marca o evento ponto.criar do primeiro
    const r2 = criarPonto(b, 'Segundo', ctx);
    expect(r2.id).toBe(2);
    expect(um<{ evento: number }>(b, 'SELECT evento FROM ponto_salvamento WHERE id = 2').evento).toBe(evento + 1);
    expect(listarPontos(b)).toEqual([
      { id: 2, nome: 'Segundo', evento: evento + 1, autor: 'Pesquisador Teste', criadoEm: expect.any(String), automatico: false },
      { id: 1, nome: 'Antes da revisão', evento, autor: 'Pesquisador Teste', criadoEm: expect.any(String), automatico: false },
    ]);
    expect(cadeiaQuebrada(b)).toBeNull();
  });

  test('nome vazio, só de espaços ou com mais de 120 caracteres é recusado sem gravar nada; 120 depois do trim vale', () => {
    const { banco: b } = novoProjeto();
    const lotes = ultimoLote(b);
    for (const nome of ['', '   ', '\n\t', 'x'.repeat(121), ` ${'é'.repeat(121)} `]) {
      expect(() => criarPonto(b, nome, contexto()), JSON.stringify(nome.slice(0, 5))).toThrow(ErroOperacao);
    }
    expect(() => criarPonto(b, '', contexto())).toThrow('O nome do ponto de salvamento precisa ter de 1 a 120 caracteres.');
    expect(ultimoLote(b)).toBe(lotes);
    expect(conta(b, 'SELECT count(*) n FROM ponto_salvamento')).toBe(0);
    const r = criarPonto(b, `  ${'é'.repeat(120)}  `, contexto());
    expect(um<{ nome: string }>(b, 'SELECT nome FROM ponto_salvamento WHERE id = ?', r.id).nome).toBe('é'.repeat(120));
    expect(listarPontos(b)).toHaveLength(1);
  });

  test('listarPontos num projeto sem pontos é vazio', () => {
    const { banco: b } = novoProjeto();
    expect(listarPontos(b)).toEqual([]);
  });
});

describe('restaurarPonto', () => {
  test('depois de três lotes, um desfazer e um refazer: estado igual ao do ponto, ponto automático antes, lote só de inversos e ponto.restaurar, reconstrução igual (Review Focus 4)', () => {
    const { pasta, banco: b } = novoProjeto();
    const ctx = contexto();
    const pilha = new Pilha();
    aplicar(b, 'antes do ponto', [{ tipo: 'estado.mudar', alvo: L('C0009'), valor: 'analisado' }]);
    const noPonto = copia(b);
    const ponto = criarPonto(b, 'P', ctx);
    const eventoDoPonto = um<{ evento: number }>(b, 'SELECT evento FROM ponto_salvamento WHERE id = ?', ponto.id).evento;

    tresLotes(b, pilha, ctx);
    const d = pilha.desfazer(b, ctx);
    if ('recusado' in d) throw new Error(d.motivo);
    const f = pilha.refazer(b, ctx);
    if ('recusado' in f) throw new Error(f.motivo);
    const antesDeRestaurar = copia(b);
    const eventoAtualAntes = ultimoEvento(b);
    const dadosDepois = b.prepare("SELECT n, tipo, alvo, antes, depois FROM evento WHERE n > ? AND classe = 'dados' ORDER BY n DESC").all(eventoDoPonto) as Evento[];
    expect(dadosDepois.length).toBeGreaterThanOrEqual(15); // os três lotes, o desfazer e o refazer

    const r = restaurarPonto(b, ponto.id, ctx);
    esperarIgualA(b, noPonto, 'depois de restaurar P');

    // o ponto automático vem antes, num lote só de registro, e marca o último evento antes da restauração
    const auto = um<{ id: number; nome: string; evento: number; automatico: number; autor: string }>(
      b, 'SELECT id, nome, evento, automatico, autor FROM ponto_salvamento WHERE id = ?', r.pontoAutomatico,
    );
    expect(auto).toEqual({ id: ponto.id + 1, nome: 'antes de restaurar P', evento: eventoAtualAntes, automatico: 1, autor: 'Pesquisador Teste' });
    const loteAuto = r.lote - 1;
    expect(lote(b, loteAuto)).toMatchObject({ desfazivel: 0, desfaz_lote: null });
    expect(eventosDoLote(b, loteAuto).map((e) => [e.classe, e.tipo, e.alvo, e.depois])).toEqual([
      ['registro', 'ponto.criar', `ponto:${auto.id}`, JSON.stringify({ nome: 'antes de restaurar P', evento: eventoAtualAntes, automatico: true })],
    ]);

    // o lote da restauração: os inversos, em ordem inversa, e o ponto.restaurar com o evento atual e o do ponto
    expect(lote(b, r.lote)).toMatchObject({ autor: 'Pesquisador Teste', descricao: 'Restaurar ponto de salvamento: P', desfazivel: 0, desfaz_lote: null });
    const evs = eventosDoLote(b, r.lote);
    expect(evs.slice(0, -1).map((e) => `${e.classe} ${e.tipo} ${e.alvo} ${e.antes} -> ${e.depois}`)).toEqual(
      dadosDepois.map((e) => `dados ${e.tipo} ${e.alvo} ${e.depois} -> ${e.antes}`),
    );
    expect(evs.at(-1)).toMatchObject({
      classe: 'registro', tipo: 'ponto.restaurar', alvo: `ponto:${ponto.id}`,
      antes: JSON.stringify({ eventoAtual: eventoAtualAntes + 1 }), depois: JSON.stringify({ eventoDoPonto }),
    });
    expect(r.alvos).toEqual(
      expect.arrayContaining([L('C0002'), L('C0003'), L('C0004'), L('C0005'), L('C0006'), E('C0001'), L('C0007'), L('C0008')]),
    );
    expect(r.alvos.some((a) => a.id === 'C0009')).toBe(false); // mudado antes do ponto
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });
    expect(cadeiaQuebrada(b)).toBeNull();

    // o lote da restauração nunca entra na pilha (desfazivel = 0); a sessão zera a pilha (canal ponto.restaurar)
    pilha.registrar(r.lote, 'restaurar');
    expect(pilha.estado(b).desfazer).not.toBe('restaurar');

    // restaurar o ponto automático volta ao estado de antes da restauração
    const r2 = restaurarPonto(b, r.pontoAutomatico, ctx);
    esperarIgualA(b, antesDeRestaurar, 'depois de restaurar o automático');
    expect(copia(b).aplicacao).toEqual(antesDeRestaurar.aplicacao); // as linhas desativadas voltam ativas
    expect(copia(b).anotacao).toEqual(antesDeRestaurar.anotacao);
    expect(um<{ nome: string }>(b, 'SELECT nome FROM ponto_salvamento WHERE id = ?', r2.pontoAutomatico).nome).toBe('antes de restaurar antes de restaurar P');
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });
    // e restaurar P de novo dá o estado de P outra vez
    restaurarPonto(b, ponto.id, ctx);
    esperarIgualA(b, noPonto, 'restaurar P pela segunda vez');
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });
    expect(cadeiaQuebrada(b)).toBeNull();
    expect(listarPontos(b).map((p) => [p.nome, p.automatico])).toEqual([
      ['antes de restaurar P', true], ['antes de restaurar antes de restaurar P', true], ['antes de restaurar P', true], ['P', false],
    ]);
  }, 120_000);

  test('ponto sem eventos de dados depois dele: grava só os eventos de registro e nada muda', () => {
    const { pasta, banco: b } = novoProjeto();
    const ctx = contexto();
    const ponto = criarPonto(b, 'Vazio', ctx);
    criarPonto(b, 'Outro ponto', ctx); // registro depois do ponto: não é compensado
    const antes = copia(b);
    const r = restaurarPonto(b, ponto.id, ctx);
    expect(copia(b)).toEqual(antes);
    expect(r.alvos).toEqual([]);
    expect(eventosDoLote(b, r.lote - 1).map((e) => e.tipo)).toEqual(['ponto.criar']);
    expect(eventosDoLote(b, r.lote).map((e) => [e.classe, e.tipo])).toEqual([['registro', 'ponto.restaurar']]);
    expect(lote(b, r.lote).desfazivel).toBe(0);
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });
  });

  test('conflito (estado mudado por fora do registro): recusa tudo com a mensagem do contrato, sem o ponto automático', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto();
    const ponto = criarPonto(b, 'P', ctx);
    aplicar(b, 'depois', [
      { tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' },
      { tipo: 'estado.mudar', alvo: L('C0002'), valor: 'analisar' },
    ]);
    b.exec("UPDATE comentario_estado SET estado = 'confiavel' WHERE video = 'L' AND id = 'C0001'");
    const antes = copia(b);
    const lotes = ultimoLote(b);
    let erro: unknown;
    try {
      restaurarPonto(b, ponto.id, ctx);
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(ErroOperacao);
    expect((erro as Error).message).toBe(MENSAGEM_CONFLITO_RESTAURAR);
    expect(MENSAGEM_CONFLITO_RESTAURAR).toBe('Não foi possível restaurar: o registro não confere com o estado. Use Reconstruir.');
    expect(copia(b)).toEqual(antes); // o C0002, invertido antes do conflito em C0001, também voltou
    expect(ultimoLote(b)).toBe(lotes);
    expect(conta(b, 'SELECT count(*) n FROM ponto_salvamento')).toBe(1);
  });

  test('ponto inexistente e modo comum são recusados sem gravar nada', () => {
    const { banco: b } = novoProjeto();
    const ponto = criarPonto(b, 'P', contexto());
    aplicar(b, 'depois', [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' }]);
    const lotes = ultimoLote(b);
    expect(() => restaurarPonto(b, 99, contexto())).toThrow(new ErroOperacao('Ponto de salvamento não encontrado.'));
    expect(() => restaurarPonto(b, ponto.id, contexto(false))).toThrow(ErroPermissao);
    expect(() => restaurarPonto(b, ponto.id, contexto(false))).toThrow('Ligue o modo administrador em Configurações para restaurar um ponto de salvamento.');
    expect(ultimoLote(b)).toBe(lotes);
  });

  test('ponto com 500 eventos de dados depois dele: restaura e mede o tempo', () => {
    const { pasta, banco: b } = novoProjeto();
    const ctx = contexto();
    const ponto = criarPonto(b, 'Antes das 500', ctx);
    const noPonto = copia(b);
    const alvos = (b.prepare("SELECT video, id FROM comentario_estado ORDER BY video, id").all() as { video: 'L' | 'E'; id: string }[]).map((a) => ({ video: a.video, id: a.id }));
    const estados = ['analisar', 'confiavel', 'nao_confiavel', 'analisado', 'nao_revisado'] as const;
    // 11 lotes de 50 operações: anotações, comentários rápidos e estados (um estado que já era o pedido é pulado)
    for (let k = 0; k < 11; k++) {
      const ops: Operacao[] = [];
      for (let i = 0; i < 50; i++) {
        const alvo = alvos[(k * 50 + i) % alvos.length]!;
        if (i % 3 === 0) ops.push({ tipo: 'anotacao.criar', alvo, texto: `nota ${k}-${i}` });
        else if (i % 3 === 1) ops.push({ tipo: 'comentario_rapido.mudar', alvo, valor: `r ${k}-${i}` });
        else ops.push({ tipo: 'estado.mudar', alvo, valor: estados[(k + i) % estados.length]! });
      }
      aplicarLote(b, { descricao: `lote ${k}`, operacoes: ops }, ctx);
    }
    const eventoDoPonto = um<{ evento: number }>(b, 'SELECT evento FROM ponto_salvamento WHERE id = ?', ponto.id).evento;
    const nDados = conta(b, "SELECT count(*) n FROM evento WHERE n > ? AND classe = 'dados'", eventoDoPonto);
    expect(nDados).toBeGreaterThanOrEqual(500);
    const t0 = performance.now();
    const r = restaurarPonto(b, ponto.id, ctx);
    const ms = performance.now() - t0;
    console.log(`restaurar ponto com ${nDados} eventos de dados depois dele: ${ms.toFixed(0)} ms`);
    expect(eventosDoLote(b, r.lote)).toHaveLength(nDados + 1);
    esperarIgualA(b, noPonto, 'depois de restaurar as 500');
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });
    expect(ms).toBeLessThan(10_000);
  }, 120_000);
});

describe('restaurarPonto atravessando Verificar (contrato 3.2, item 8)', () => {
  test('não → ponto → sim → restaurar: resposta e códigos como depois do "não"; sim de novo inverte só o lote do "não" original', () => {
    const fresco = (v: 'sim' | 'nao') => {
      const { banco: f } = novoProjeto();
      responderGrupo(f, 'r10-h4', v, contexto(), conferidos(f, 'r10-h4'));
      return copia(f);
    };
    const esperadoSim = fresco('sim');
    const { pasta, banco: b } = novoProjeto();
    const conf = conferidos(b, 'r10-h4');
    const ctx = contexto();
    const nao = responderGrupo(b, 'r10-h4', 'nao', ctx, conf).lote;
    const depoisDoNao = copia(b);
    const ponto = criarPonto(b, 'depois do não', ctx);
    const sim = responderGrupo(b, 'r10-h4', 'sim', ctx, conf).lote;
    expect(resposta(b, 'r10-h4')).toBe('sim');
    const antesDeRestaurar = copia(b);

    const r = restaurarPonto(b, ponto.id, ctx);
    expect(resposta(b, 'r10-h4')).toBe('nao');
    esperarIgualA(b, depoisDoNao, 'restaurado para depois do não');
    expect(loteDaRespostaVigente(b, 'r10-h4')).toBe(nao);
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });

    // responder "sim" de novo: os inversos são exatamente os eventos do lote do "não" original depois do verificar.responder
    const de = responderGrupo(b, 'r10-h4', 'sim', ctx, conf);
    const doNao = eventosDoLote(b, nao);
    const opsNao = doNao.slice(doNao.findIndex((e) => e.tipo === 'verificar.responder') + 1).filter((e) => e.classe === 'dados');
    expect(opsNao.length).toBeGreaterThan(0);
    const novo = eventosDoLote(b, de.lote);
    const i = novo.findIndex((e) => e.tipo === 'verificar.responder');
    expect(novo.slice(0, i).map((e) => `${e.tipo} ${e.alvo} ${e.antes} -> ${e.depois}`)).toEqual(
      opsNao.reverse().map((e) => `${e.tipo} ${e.alvo} ${e.depois} -> ${e.antes}`),
    );
    expect(novo[i]).toMatchObject({ antes: '"nao"', depois: '"sim"' });
    esperarIgualA(b, esperadoSim, 'sim depois da restauração');
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });
    expect(cadeiaQuebrada(b)).toBeNull();

    // restaurar o ponto automático (antes da restauração): o vigente volta a ser o lote do "sim" de antes
    restaurarPonto(b, r.pontoAutomatico, ctx);
    esperarIgualA(b, antesDeRestaurar, 'restaurado para antes da restauração');
    expect(resposta(b, 'r10-h4')).toBe('sim');
    expect(loteDaRespostaVigente(b, 'r10-h4')).toBe(sim);
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });
  }, 120_000);
});

describe('morte do processo no meio de restaurarPonto (500 eventos)', () => {
  const AQUI = dirname(fileURLToPath(import.meta.url));
  const exigir = createRequire(import.meta.url);
  const FILHO = join(AQUI, 'pontos-filho.ts');
  const tsx = pathToFileURL(exigir.resolve('tsx')).href;
  let n = 0;

  /** O projeto em `<raiz>/<idProjeto>`, como o instalado, para abrir por abrirProjeto (a sequência de checagens do IPC). */
  function instalado(pasta: string): { raiz: string; idProjeto: string; dir: string } {
    const { idProjeto } = JSON.parse(readFileSync(join(pasta, 'manifesto.json'), 'utf8')) as { idProjeto: string };
    const raiz = join(propria, `raiz-${n++}`);
    cpSync(pasta, join(raiz, idProjeto), { recursive: true });
    return { raiz, idProjeto, dir: join(raiz, idProjeto) };
  }

  /** Roda o filho até ele parar no ponto pedido (o arquivo de marca aparece) e o mata ali (SIGKILL; no Windows, TerminateProcess). */
  function rodarEMatar(args: string[]): Promise<void> {
    const marca = join(propria, `marca-${n++}`, 'parado');
    mkdirSync(dirname(marca), { recursive: true });
    const filho = spawn(process.execPath, ['--import', tsx, FILHO, marca, ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let erro = '';
    filho.stderr.on('data', (d: Buffer) => (erro += String(d)));
    return new Promise((resolver, rejeitar) => {
      const vigia = setInterval(() => {
        if (existsSync(marca)) {
          clearInterval(vigia);
          filho.kill('SIGKILL');
        }
      }, 10);
      filho.on('exit', () => {
        clearInterval(vigia);
        if (existsSync(marca)) resolver();
        else rejeitar(new Error(`o filho saiu sem parar no ponto marcado: ${erro.slice(0, 500)}`));
      });
    });
  }

  /** Projeto com um ponto e 500 eventos de dados depois dele (anotações), fechado e instalado. */
  function preparar() {
    const { pasta, banco: b } = novoProjeto();
    const ctx = contexto();
    const ponto = criarPonto(b, 'Antes das 500', ctx);
    const noPonto = copia(b);
    const alvos = (b.prepare('SELECT video, id FROM comentario_estado ORDER BY video, id').all() as { video: 'L' | 'E'; id: string }[]).map((a) => ({ video: a.video, id: a.id }));
    const ops: Operacao[] = Array.from({ length: 500 }, (_, i) => ({ tipo: 'anotacao.criar' as const, alvo: alvos[i % alvos.length]!, texto: `nota ${i}` }));
    aplicarLote(b, { descricao: 'quinhentas', operacoes: ops }, ctx);
    const antes = copia(b);
    const contagem = { lotes: ultimoLote(b), eventos: ultimoEvento(b), pontos: conta(b, 'SELECT count(*) n FROM ponto_salvamento') };
    b.fechar();
    const inst = instalado(pasta);
    return { ...inst, ponto: ponto.id, noPonto, antes, contagem, sha: shaDoBanco(inst.dir) };
  }
  const shaDoBanco = (dir: string) => createHash('sha256').update(readFileSync(join(dir, 'projeto.sqlite'))).digest('hex');

  for (const quando of ['meio', 'commit', 'depois'] as const) {
    test(`morto ${quando === 'meio' ? 'no meio dos inversos' : quando === 'commit' ? 'logo antes do COMMIT' : 'logo depois de restaurar'}: ao abrir, nada ou tudo; integridade e reconstrução`, async () => {
      const prep = preparar();
      await rodarEMatar([quando, prep.dir, String(prep.ponto)]);
      const diarioQuente = existsSync(join(prep.dir, 'projeto.sqlite-journal'));
      if (quando !== 'depois') expect(diarioQuente, 'a morte tem de pegar a transação aberta').toBe(true);

      if (quando !== 'depois') expect(shaDoBanco(prep.dir), 'o banco foi mexido pela metade (páginas derramadas antes do COMMIT)').not.toBe(prep.sha);

      const p = abrirProjeto(prep.raiz, prep.idProjeto);
      if ('erro' in p) throw new Error(`esperava abrir: ${p.erro}`);
      try {
        expect(p.somenteLeitura).toBe(false);
        // o diário quente foi aplicado (desfeito) e apagado já na abertura
        expect(existsSync(join(prep.dir, 'projeto.sqlite-journal'))).toBe(false);
        const b = p.banco;
        expect(b.prepare('PRAGMA integrity_check').all()).toEqual([{ integrity_check: 'ok' }]);
        expect(b.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
        expect(cadeiaQuebrada(b)).toBeNull();
        const lotes = ultimoLote(b) - prep.contagem.lotes;
        const eventos = ultimoEvento(b) - prep.contagem.eventos;
        const pontos = conta(b, 'SELECT count(*) n FROM ponto_salvamento') - prep.contagem.pontos;
        if (quando === 'depois') {
          // tudo: o ponto automático, o lote dos 500 inversos e o ponto.restaurar
          expect([lotes, eventos, pontos]).toEqual([2, 502, 1]);
          esperarIgualA(b, prep.noPonto, 'restaurado inteiro');
        } else {
          // nada: o SQLite desfez a transação inteira pelo diário, inclusive o ponto automático
          expect([lotes, eventos, pontos]).toEqual([0, 0, 0]);
          expect(copia(b)).toEqual(prep.antes);
        }
        expect(conferirReconstrucao(prep.dir, b)).toEqual({ igual: true, diferencas: [] });
        // e continua gravável
        criarPonto(b, 'depois da queda', contexto());
      } finally {
        fecharProjeto(p);
      }
      expect(existsSync(join(prep.dir, 'projeto.sqlite-journal'))).toBe(false);
    }, 120_000);
  }

  test('o filho sem ponto de parada restaura e termina (a mesma restauração que os outros matam)', async () => {
    const prep = preparar();
    const marca = join(propria, `marca-${n++}`, 'parado');
    const filho = spawn(process.execPath, ['--import', tsx, FILHO, marca, 'nunca', prep.dir, String(prep.ponto)], { stdio: ['ignore', 'ignore', 'pipe'] });
    let erro = '';
    filho.stderr.on('data', (d: Buffer) => (erro += String(d)));
    const codigo = await new Promise<number | null>((res) => filho.on('exit', (c) => res(c)));
    expect(codigo, erro.slice(0, 500)).toBe(0);
    const b = abrirBanco(join(prep.dir, 'projeto.sqlite'));
    try {
      esperarIgualA(b, prep.noPonto, 'restaurado pelo filho');
    } finally {
      b.fechar();
    }
  }, 120_000);
});
