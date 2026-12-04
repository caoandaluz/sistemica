// Estado num evento (contrato 2.3 e 3.2, v1.9; Tarefa 5): o evento `qdpx.guid` (frente, inverso, conferência de
// conflito, desfazer e refazer) e `montarEstado`, que monta o banco a partir da origem e dos eventos de dados até um
// evento, com ou sem o registro. `qdpx_guid` vem só de eventos: nunca é copiada [I5]; um evento que não se aplica faz a
// montagem lançar [C1].
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, describe, expect, test } from 'vitest';
import type { Operacao } from '../../../src/compartilhado/operacoes';
import { abrirBanco, copiaInstantanea, type Banco } from '../../../src/main/db/abrir';
import { aplicarEvento, conferirAlvo, type EventoGravado } from '../../../src/main/db/aplicar';
import { classificarAtor } from '../../../src/main/db/atores';
import { ErroMontagem, montarEstado, trabalhoMontarEstado } from '../../../src/main/db/estado-no-evento';
import { ativarEsquema, salvarEsquema } from '../../../src/main/db/esquemas';
import { aplicarLote } from '../../../src/main/db/motor';
import { Pilha } from '../../../src/main/db/pilha';
import { criarPonto } from '../../../src/main/db/pontos';
import { responderGrupo } from '../../../src/main/db/verificar';
import { conferirCadeia } from '../../../src/main/projeto/checagens';
import { ErroCancelado } from '../../../src/main/trabalho/erros';
import { contexto, gravarGuid, GUID_A, GUID_B, guidDe, limparProjetos, novoProjeto, um } from './projeto-teste';

afterAll(limparProjetos);

const hashDoEvento = (b: Banco, n: number) => um<{ hash: string }>(b, 'SELECT hash FROM evento WHERE n = ?', n).hash;

describe('qdpx.guid (contrato 3.2, v1.9) [I5]', () => {
  test('frente grava a linha; com null, apaga; inverso volta ao antes', () => {
    const { banco } = novoProjeto();
    const { ev } = gravarGuid(banco, 'selecao', 'codificacao:1000000', GUID_A);
    expect(guidDe(banco, 'selecao', 'codificacao:1000000')).toBe(GUID_A);
    const troca = gravarGuid(banco, 'selecao', 'codificacao:1000000', GUID_B);
    expect(guidDe(banco, 'selecao', 'codificacao:1000000')).toBe(GUID_B);
    banco.transacao(() => aplicarEvento(banco, troca.ev, 'inverso'));
    expect(guidDe(banco, 'selecao', 'codificacao:1000000')).toBe(GUID_A);
    banco.transacao(() => aplicarEvento(banco, ev, 'inverso'));
    expect(guidDe(banco, 'selecao', 'codificacao:1000000')).toBeNull();
    // a chave pode ter dois-pontos (trecho:<v>:<id>:<ini>-<fim>); o usuário do ATLAS.ti, espaços
    gravarGuid(banco, 'selecao', 'trecho:L:C0001:0-12', GUID_A);
    gravarGuid(banco, 'usuario', 'Pessoa Exemplo', GUID_B);
    expect(guidDe(banco, 'selecao', 'trecho:L:C0001:0-12')).toBe(GUID_A);
    expect(guidDe(banco, 'usuario', 'Pessoa Exemplo')).toBe(GUID_B);
    gravarGuid(banco, 'usuario', 'Pessoa Exemplo', null);
    expect(guidDe(banco, 'usuario', 'Pessoa Exemplo')).toBeNull();
  });

  test('alvo fora da forma, tipo fora do CHECK ou valor que não é texto: o evento não se aplica', () => {
    const { banco } = novoProjeto();
    const ev = (alvo: string, depois: string): EventoGravado => ({ n: 99, classe: 'dados', tipo: 'qdpx.guid', alvo, antes: 'null', depois });
    for (const [alvo, depois] of [
      ['qdpx:conjunto:x', JSON.stringify(GUID_A)],
      ['qdpx:codigo:', JSON.stringify(GUID_A)],
      ['codigo:x', JSON.stringify(GUID_A)],
      ['qdpx:codigo:ATLAS-1', '7'],
      ['qdpx:codigo:ATLAS-1', '""'],
    ] as const)
      expect(() => banco.transacao(() => aplicarEvento(banco, ev(alvo, depois), 'frente')), alvo).toThrow();
    expect(um<{ n: number }>(banco, 'SELECT count(*) AS n FROM qdpx_guid').n).toBe(0);
  });

  test('conferirAlvo compara a coluna guid (linha ausente = null) e acusa a linha mudada por fora', () => {
    const { banco } = novoProjeto();
    const { ev } = gravarGuid(banco, 'codigo', 'ATLAS-1', GUID_A);
    expect(conferirAlvo(banco, ev, 'depois')).toBe(true);
    expect(conferirAlvo(banco, ev, 'antes')).toBe(false);
    banco.exec(`UPDATE qdpx_guid SET guid = '${GUID_B}' WHERE tipo = 'codigo' AND chave = 'ATLAS-1'`);
    expect(conferirAlvo(banco, ev, 'depois')).toBe(false);
    banco.exec("DELETE FROM qdpx_guid WHERE tipo = 'codigo' AND chave = 'ATLAS-1'");
    expect(conferirAlvo(banco, ev, 'depois')).toBe(false);
    expect(conferirAlvo(banco, ev, 'antes')).toBe(true);
  });

  test('desfazer e refazer de um lote com qdpx.guid voltam a tabela; mudança por fora recusa o desfazer', () => {
    const { banco } = novoProjeto();
    const pilha = new Pilha();
    gravarGuid(banco, 'documento', 'documento:L:C0001', GUID_A);
    const { lote } = gravarGuid(banco, 'documento', 'documento:L:C0001', GUID_B);
    pilha.registrar(lote, 'GUID do ATLAS.ti', banco);
    expect(pilha.desfazer(banco, contexto())).toMatchObject({ lote: expect.any(Number) });
    expect(guidDe(banco, 'documento', 'documento:L:C0001')).toBe(GUID_A);
    expect(pilha.refazer(banco, contexto())).toMatchObject({ lote: expect.any(Number) });
    expect(guidDe(banco, 'documento', 'documento:L:C0001')).toBe(GUID_B);
    // por fora do registro: o desfazer confere o alvo e recusa sem gravar nada
    const eventos = um<{ n: number }>(banco, 'SELECT max(n) AS n FROM evento').n;
    banco.exec(`UPDATE qdpx_guid SET guid = '${GUID_A}' WHERE tipo = 'documento'`);
    expect(pilha.desfazer(banco, contexto())).toMatchObject({ recusado: true });
    expect(um<{ n: number }>(banco, 'SELECT max(n) AS n FROM evento').n).toBe(eventos);
    expect(guidDe(banco, 'documento', 'documento:L:C0001')).toBe(GUID_A);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// montarEstado

/** As tabelas de estado (as que vêm de eventos), para comparar dois bancos; mais a resposta de cada grupo. */
const TABELAS_ESTADO: [string, string][] = [
  ['aplicacao', 'id'], ['comentario_estado', 'video, id'], ['ator_comentario', 'video, id, ordem'], ['anotacao', 'id'], ['codigo', 'id'],
  ['projeto_config', 'chave'], ['ator_info', 'ator'], ['qdpx_guid', 'tipo, chave'],
];

function lerTabelas(arquivo: string, tabelas: [string, string][]): Record<string, unknown[]> {
  const db = new DatabaseSync(arquivo, { readOnly: true });
  try {
    const r: Record<string, unknown[]> = {};
    for (const [t, ordem] of tabelas) r[t] = db.prepare(`SELECT * FROM ${t} ORDER BY ${ordem}`).all();
    r.respostas = db.prepare('SELECT id, resposta_atual FROM grupo_verificar ORDER BY id').all();
    return r;
  } finally {
    db.close();
  }
}
const estadoDe = (arquivo: string) => lerTabelas(arquivo, TABELAS_ESTADO);
const registroDe = (arquivo: string) =>
  lerTabelas(arquivo, [['lote', 'n'], ['evento', 'n'], ['ponto_salvamento', 'id'], ['esquema_agrupamento', 'id'], ['grupo_verificar', 'id']]);

const L1 = { video: 'L' as const, id: 'C0001' };
const L2 = { video: 'L' as const, id: 'C0002' };
const E1 = { video: 'E' as const, id: 'C0001' };
const OBRA = { formato: 1 as const, nome: 'Obras', grupos: [{ id: 'obra', nome: 'Obra', modo: 'agrupar' as const, codigos: ['APOIO-OBRA', 'CRITICA-OBRA'] }] };
const conferidos = (b: Banco, ...grupos: string[]) =>
  new Map(grupos.map((g) => [g, createHash('sha256').update(um<{ r: string }>(b, 'SELECT respostas AS r FROM grupo_verificar WHERE id = ?', g).r, 'utf8').digest('hex')]));

const base = mkdtempSync(join(tmpdir(), 'sis-estado-evento-'));
afterAll(() => rmSync(base, { recursive: true, force: true }));
let nCaso = 0;
/** Uma pasta nova (apagada no fim) para as cópias e o banco montado. */
function pastaDoCaso(): string {
  const p = join(base, `caso-${nCaso++}`);
  mkdirSync(p, { recursive: true });
  return p;
}

/** Cópia instantânea do banco aberto (como o principal faz antes do trabalho). */
function copiar(b: Banco, destino: string): string {
  copiaInstantanea(b, destino);
  return destino;
}

/**
 * Um projeto com de tudo um pouco até um ponto de salvamento (lote comum, código acrescentado, anotação, desfazer e
 * refazer, atores, resposta de Verificar, esquema ativo, ator classificado, `qdpx.guid`), a cópia daquele momento, e mais
 * mudanças depois do ponto.
 */
async function projetoComPonto(): Promise<{ pasta: string; banco: Banco; ponto: { n: number; hash: string }; momento: string; caso: string }> {
  const { pasta, banco } = novoProjeto();
  const caso = pastaDoCaso();
  const ctx = contexto();
  const pilha = new Pilha();
  const lote = (descricao: string, operacoes: Operacao[]) => {
    const r = aplicarLote(banco, { descricao, operacoes }, ctx);
    pilha.registrar(r.lote, descricao, banco);
    return r;
  };
  lote('estado', [{ tipo: 'estado.mudar', alvo: L1, valor: 'analisar' }]);
  lote('código', [{ tipo: 'codigo.adicionar', alvo: L2, codigo: 'CRITICA-OBRA', citacao: 'trecho', fonte: 'especialista', camada: 'literal' }]);
  lote('anotação', [{ tipo: 'anotacao.criar', alvo: E1, texto: 'nota fictícia' }]);
  lote('posição', [{ tipo: 'posicao.mudar', alvo: E1, valor: 'C' }]);
  expect(pilha.desfazer(banco, ctx)).toMatchObject({ lote: expect.any(Number) });
  expect(pilha.desfazer(banco, ctx)).toMatchObject({ lote: expect.any(Number) });
  expect(pilha.refazer(banco, ctx)).toMatchObject({ lote: expect.any(Number) });
  lote('atores', [{ tipo: 'atores.mudar', alvo: L2, valor: [{ ator: 'Ator Fictício', regra: '' }] }]);
  responderGrupo(banco, 'r13-h3', 'nao', ctx, conferidos(banco, 'r13-h3'));
  const { id } = salvarEsquema(banco, { conteudo: OBRA }, '2026-11-30T10:00:00.000Z');
  await ativarEsquema(banco, id, ctx, async () => undefined);
  classificarAtor(banco, { ator: 'Ator Fictício', pais: 'Brasil', tipo: 'pessoa' }, ctx, {});
  gravarGuid(banco, 'codigo', 'ATLAS-1', GUID_A);
  const { id: idPonto } = criarPonto(banco, 'Ponto do teste', ctx);
  const n = um<{ evento: number }>(banco, 'SELECT evento FROM ponto_salvamento WHERE id = ?', idPonto).evento;
  const ponto = { n, hash: hashDoEvento(banco, n) };
  const momento = copiar(banco, join(caso, 'momento.sqlite'));
  // depois do ponto
  lote('estado 2', [{ tipo: 'estado.mudar', alvo: L2, valor: 'confiavel' }]);
  lote('anotação 2', [{ tipo: 'anotacao.editar', alvo: E1, anotacaoId: 1, texto: 'outra nota' }]);
  gravarGuid(banco, 'codigo', 'ATLAS-1', GUID_B);
  gravarGuid(banco, 'selecao', 'codificacao:1000000', GUID_A);
  responderGrupo(banco, 'r13-h3', null, ctx, conferidos(banco, 'r13-h3'));
  await ativarEsquema(banco, null, ctx, async () => undefined);
  expect(pilha.desfazer(banco, ctx)).toMatchObject({ lote: expect.any(Number) });
  return { pasta, banco, ponto, momento, caso };
}

const sha = (arq: string) => createHash('sha256').update(readFileSync(arq)).digest('hex');
function retrato(pasta: string): string[] {
  return readdirSync(pasta, { recursive: true })
    .map(String)
    .sort()
    .map((n) => {
      const c = join(pasta, n);
      const s = statSync(c);
      return s.isDirectory() ? n : `${n} ${s.size} ${s.mtimeMs} ${sha(c)}`;
    });
}

describe('montarEstado', () => {
  test('ate = o evento de um ponto: as tabelas de estado são as de uma cópia daquele momento', async () => {
    const { pasta, banco, ponto, momento, caso } = await projetoComPonto();
    const viva = copiar(banco, join(caso, 'viva.sqlite'));
    const destino = join(caso, 'montado.sqlite');
    montarEstado({ pastaProjeto: pasta, copiaViva: viva, ate: ponto, destino, comRegistro: false, confiavel: true });
    expect(estadoDe(destino)).toEqual(estadoDe(momento));
    // o banco vivo mudou depois do ponto: a comparação vale alguma coisa
    expect(estadoDe(viva)).not.toEqual(estadoDe(momento));
    // os esquemas salvos (fora do registro) vêm como estão no banco vivo
    expect(registroDe(destino).esquema_agrupamento).toEqual(registroDe(viva).esquema_agrupamento);
  });

  test('ate nulo: as tabelas de estado são as do banco vivo', async () => {
    const { pasta, banco, caso } = await projetoComPonto();
    const viva = copiar(banco, join(caso, 'viva.sqlite'));
    const destino = join(caso, 'montado.sqlite');
    montarEstado({ pastaProjeto: pasta, copiaViva: viva, ate: null, destino, comRegistro: false, confiavel: true });
    expect(estadoDe(destino)).toEqual(estadoDe(viva));
  });

  test('comRegistro: lote, evento e ponto_salvamento como estão, com as linhas n = 1 do banco vivo; a cadeia confere', async () => {
    const { pasta, banco, caso } = await projetoComPonto();
    const viva = copiar(banco, join(caso, 'viva.sqlite'));
    const destino = join(caso, 'montado.sqlite');
    montarEstado({ pastaProjeto: pasta, copiaViva: viva, ate: null, destino, comRegistro: true, confiavel: true });
    expect(registroDe(destino)).toEqual(registroDe(viva));
    expect(estadoDe(destino)).toEqual(estadoDe(viva));
    const b = abrirBanco(destino, { somenteLeitura: true });
    try {
      expect(conferirCadeia(b)).toEqual({ ok: true });
      // o projeto.criar é o do banco vivo, não o criado agora pela origem
      expect(um<{ criado_em: string }>(b, 'SELECT criado_em FROM lote WHERE n = 1').criado_em).toBe('2026-11-26T12:00:00.000Z');
      expect(b.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    } finally {
      b.fechar();
    }
  });

  test('comRegistro só com ate nulo (o registro inteiro com o estado inteiro)', () => {
    const { pasta, banco } = novoProjeto();
    const caso = pastaDoCaso();
    const viva = copiar(banco, join(caso, 'viva.sqlite'));
    expect(() => montarEstado({ pastaProjeto: pasta, copiaViva: viva, ate: { n: 1, hash: hashDoEvento(banco, 1) }, destino: join(caso, 'm.sqlite'), comRegistro: true, confiavel: true })).toThrow();
    expect(existsSync(join(caso, 'm.sqlite'))).toBe(false);
  });

  test('qdpx_guid nunca é copiada: só os eventos a fazem [I5]', () => {
    const { pasta, banco } = novoProjeto();
    gravarGuid(banco, 'codigo', 'ATLAS-1', GUID_A);
    banco.exec(`INSERT INTO qdpx_guid VALUES ('usuario', 'Por Fora', '${GUID_B}')`);
    const caso = pastaDoCaso();
    const viva = copiar(banco, join(caso, 'viva.sqlite'));
    const destino = join(caso, 'montado.sqlite');
    montarEstado({ pastaProjeto: pasta, copiaViva: viva, ate: null, destino, comRegistro: true, confiavel: true });
    expect(estadoDe(destino).qdpx_guid).toEqual([{ tipo: 'codigo', chave: 'ATLAS-1', guid: GUID_A }]);
  });

  test('grupo_verificar vem do banco vivo com resposta_atual nula, e os eventos dão a resposta', () => {
    const { pasta, banco } = novoProjeto();
    responderGrupo(banco, 'r13-h3', 'nao', contexto(), conferidos(banco, 'r13-h3'));
    banco.exec("UPDATE grupo_verificar SET resposta_atual = 'sim' WHERE id = 'r10-h4'"); // por fora: não vem
    const caso = pastaDoCaso();
    const viva = copiar(banco, join(caso, 'viva.sqlite'));
    const destino = join(caso, 'montado.sqlite');
    montarEstado({ pastaProjeto: pasta, copiaViva: viva, ate: null, destino, comRegistro: false, confiavel: true });
    const r = Object.fromEntries((estadoDe(destino).respostas as { id: string; resposta_atual: string | null }[]).map((g) => [g.id, g.resposta_atual]));
    expect(r).toMatchObject({ 'r13-h3': 'nao', 'r10-h4': null });
  });

  test('evento que não se aplica: lança com o número do evento, sem texto, e não deixa o banco montado [C1]', () => {
    const { pasta, banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'anotacao.criar', alvo: L1, texto: 'nota secreta do teste' }] }, contexto());
    aplicarLote(banco, { descricao: 'y', operacoes: [{ tipo: 'anotacao.editar', alvo: L1, anotacaoId: 1, texto: 'outra secreta' }] }, contexto());
    banco.exec("UPDATE evento SET depois = replace(depois, '\"anotacaoId\":1', '\"anotacaoId\":7') WHERE tipo = 'anotacao.criar'");
    const caso = pastaDoCaso();
    const viva = copiar(banco, join(caso, 'viva.sqlite'));
    const destino = join(caso, 'montado.sqlite');
    let erro: unknown;
    try {
      montarEstado({ pastaProjeto: pasta, copiaViva: viva, ate: null, destino, comRegistro: true, confiavel: true });
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(ErroMontagem);
    expect(erro).toMatchObject({ evento: 3, tipo: 'anotacao.editar', alvo: 'L:C0001' });
    expect(String((erro as Error).message)).not.toMatch(/secreta/);
    expect(readdirSync(caso).sort()).toEqual(['viva.sqlite']);
  });

  test('sem confiança, o antes de cada evento tem de ser o estado do alvo: antes falso → "o evento N (tipo) não se aplica", sem o alvo; com confiança, monta (Fable, revisão da Tarefa 4)', () => {
    const { pasta, banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'estado.mudar', alvo: L1, valor: 'analisar' }] }, contexto());
    aplicarLote(banco, { descricao: 'y', operacoes: [{ tipo: 'atores.mudar', alvo: L1, valor: [{ ator: 'Pessoa Fictícia', regra: '' }] }] }, contexto());
    // estado.mudar: o antes diz "confiável", que o comentário não era; atores.mudar: o antes diz outra lista de origem
    // (a lista de atores de origem sai do antes do primeiro atores.mudar: um antes falso mudaria a conferência de Verificar)
    for (const [tipo, mexida] of [
      ['estado.mudar', `UPDATE evento SET antes = '"confiavel"' WHERE tipo = 'estado.mudar'`],
      ['atores.mudar', `UPDATE evento SET antes = '[{"ator":"Ator Inventado","regra":""}]' WHERE tipo = 'atores.mudar'`],
    ] as const) {
      const caso = pastaDoCaso();
      const viva = copiar(banco, join(caso, 'viva.sqlite'));
      const db = new DatabaseSync(viva);
      db.exec(mexida);
      const n = Number((db.prepare('SELECT n FROM evento WHERE tipo = ?').get(tipo) as { n: number }).n);
      db.close();
      const destino = join(caso, 'montado.sqlite');
      let erro: unknown;
      try {
        montarEstado({ pastaProjeto: pasta, copiaViva: viva, ate: null, destino, comRegistro: true, confiavel: false });
      } catch (e) {
        erro = e;
      }
      expect(erro, tipo).toBeInstanceOf(ErroMontagem);
      expect((erro as Error).message).toBe(`o evento ${n} (${tipo}) não se aplica`);
      expect(erro).toMatchObject({ evento: n, tipo, alvo: null });
      expect(readdirSync(caso).sort()).toEqual(['viva.sqlite']);
      // a cópia de confiança (o banco do próprio projeto: reconstruir, base da importação) não confere o antes
      montarEstado({ pastaProjeto: pasta, copiaViva: viva, ate: null, destino, comRegistro: false, confiavel: true });
      expect(existsSync(destino)).toBe(true);
    }
  });

  test('esquema salvo fora do EsquemaZ: lança, sem banco montado', () => {
    const { pasta, banco } = novoProjeto();
    banco.exec(`INSERT INTO esquema_agrupamento (nome, modo, conteudo, situacao, atualizado_em) VALUES ('X', 'agrupar', '{"formato":2}', 'rascunho', '')`);
    const caso = pastaDoCaso();
    const viva = copiar(banco, join(caso, 'viva.sqlite'));
    const destino = join(caso, 'montado.sqlite');
    expect(() => montarEstado({ pastaProjeto: pasta, copiaViva: viva, ate: null, destino, comRegistro: false, confiavel: true })).toThrow(ErroMontagem);
    expect(readdirSync(caso).sort()).toEqual(['viva.sqlite']);
  });

  test('progresso e cancelar: o pedido de fim para a montagem, sem banco montado', () => {
    const { pasta, banco } = novoProjeto();
    for (let i = 0; i < 3; i++)
      aplicarLote(banco, { descricao: `e${i}`, operacoes: [{ tipo: 'estado.mudar', alvo: L1, valor: i % 2 ? 'analisar' : 'confiavel' }] }, contexto());
    const caso = pastaDoCaso();
    const viva = copiar(banco, join(caso, 'viva.sqlite'));
    const passos: [number, number | null][] = [];
    montarEstado(
      { pastaProjeto: pasta, copiaViva: viva, ate: null, destino: join(caso, 'a.sqlite'), comRegistro: false, confiavel: true },
      { progresso: (f, t) => void passos.push([f, t]), cancelado: () => false },
    );
    expect(passos.at(-1)).toEqual([3, 3]);
    expect(() =>
      montarEstado({ pastaProjeto: pasta, copiaViva: viva, ate: null, destino: join(caso, 'b.sqlite'), comRegistro: false, confiavel: true }, { cancelado: () => true }),
    ).toThrow(ErroCancelado);
    expect(readdirSync(caso).sort()).toEqual(['a.sqlite', 'viva.sqlite']);
  });

  test('não escreve na pasta do projeto nem no banco vivo', async () => {
    const { pasta, banco, caso } = await projetoComPonto();
    const viva = copiar(banco, join(caso, 'viva.sqlite'));
    const antes = { pasta: retrato(pasta), viva: sha(viva) };
    montarEstado({ pastaProjeto: pasta, copiaViva: viva, ate: null, destino: join(caso, 'montado.sqlite'), comRegistro: true, confiavel: true });
    expect(retrato(pasta)).toEqual(antes.pasta);
    expect(sha(viva)).toBe(antes.viva);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Revisão da Tarefa 5: a marca do evento, o evento 1, o banco que não é de confiança (Tarefa 4) e o trabalho na thread

/** Uma cópia do banco do caso, mexida por fora (`sql`) antes de montar; devolve a cópia e o destino. */
function copiaMexida(banco: Banco, sql = ''): { viva: string; destino: string; caso: string } {
  const caso = pastaDoCaso();
  const viva = copiar(banco, join(caso, 'viva.sqlite'));
  if (sql) {
    const db = new DatabaseSync(viva);
    try {
      db.exec(sql);
    } finally {
      db.close();
    }
  }
  return { viva, destino: join(caso, 'montado.sqlite'), caso };
}

/** A montagem lança `ErroMontagem` (com a mensagem sem texto de comentário) e não deixa nada além da cópia. */
function montagemRecusada(o: Parameters<typeof montarEstado>[0], caso: string, motivo: RegExp): void {
  let erro: unknown;
  try {
    montarEstado(o);
  } catch (e) {
    erro = e;
  }
  expect(erro).toBeInstanceOf(ErroMontagem);
  expect((erro as Error).message).toMatch(motivo);
  expect(readdirSync(caso).sort()).toEqual(['viva.sqlite']);
}

describe('montarEstado: a marca do evento [Fable I2]', () => {
  test('ate = { n, hash } de um evento que não está na cópia, ou com outro hash: lança, nunca monta tudo', async () => {
    const { pasta, banco, ponto } = await projetoComPonto();
    const c1 = copiaMexida(banco);
    montagemRecusada({ pastaProjeto: pasta, copiaViva: c1.viva, ate: { n: 99_999, hash: ponto.hash }, destino: c1.destino, comRegistro: false, confiavel: true }, c1.caso, /evento 99999/);
    const c2 = copiaMexida(banco);
    montagemRecusada({ pastaProjeto: pasta, copiaViva: c2.viva, ate: { n: ponto.n, hash: 'f'.repeat(64) }, destino: c2.destino, comRegistro: false, confiavel: true }, c2.caso, new RegExp(`evento ${ponto.n}`));
  });
});

describe('montarEstado: o evento 1 e o banco que não é de confiança [Fable I1]', () => {
  test('evento 1 da cópia diferente do projeto.criar da origem: lança (com e sem confiança)', () => {
    const { pasta, banco } = novoProjeto();
    for (const confiavel of [true, false]) {
      const c = copiaMexida(banco, `UPDATE evento SET depois = '{"formato":1,"numeros":{}}' WHERE n = 1`);
      montagemRecusada({ pastaProjeto: pasta, copiaViva: c.viva, ate: null, destino: c.destino, comRegistro: true, confiavel }, c.caso, /evento 1/);
    }
    const c = copiaMexida(banco, `UPDATE evento SET alvo = 'outro-projeto' WHERE n = 1`);
    montagemRecusada({ pastaProjeto: pasta, copiaViva: c.viva, ate: null, destino: c.destino, comRegistro: false, confiavel: true }, c.caso, /evento 1/);
  });

  test('confiável (reconstruir, contrato 2.3): grupo_verificar e grupo_membro vêm do banco atual, como estão', () => {
    const { pasta, banco } = novoProjeto();
    const c = copiaMexida(
      banco,
      `DELETE FROM grupo_membro WHERE (grupo, video, id) = (SELECT grupo, video, id FROM grupo_membro ORDER BY grupo, video, id LIMIT 1);
       UPDATE grupo_verificar SET titulo = 'Título mexido' WHERE id = 'r13-h3';
       INSERT INTO grupo_verificar (id, titulo, explicacao, respostas, resposta_atual) VALUES ('grupo-novo', 'Novo', 'x', NULL, NULL)`,
    );
    montarEstado({ pastaProjeto: pasta, copiaViva: c.viva, ate: null, destino: c.destino, comRegistro: true, confiavel: true });
    const grupos = (a: string) => lerTabelas(a, [['grupo_verificar', 'id'], ['grupo_membro', 'grupo, video, id']]);
    expect(grupos(c.destino).grupo_membro).toEqual(grupos(c.viva).grupo_membro);
    expect(grupos(c.destino).grupo_verificar).toEqual(grupos(c.viva).grupo_verificar);
  });

  test('não confiável: os grupos ficam os da origem e têm de ser iguais aos da cópia; nenhum a mais, a menos ou mexido', () => {
    const { pasta, banco } = novoProjeto();
    responderGrupo(banco, 'r13-h3', 'nao', contexto(), conferidos(banco, 'r13-h3'));
    const ok = copiaMexida(banco);
    montarEstado({ pastaProjeto: pasta, copiaViva: ok.viva, ate: null, destino: ok.destino, comRegistro: true, confiavel: false });
    expect(estadoDe(ok.destino)).toEqual(estadoDe(ok.viva));
    for (const sql of [
      "UPDATE grupo_verificar SET titulo = 'Título mexido' WHERE id = 'r13-h3'",
      "UPDATE grupo_verificar SET respostas = '{}' WHERE id = 'r13-h3'",
      "INSERT INTO grupo_verificar (id, titulo, explicacao, respostas, resposta_atual) VALUES ('grupo-novo', 'Novo', 'x', NULL, NULL)",
      'DELETE FROM grupo_membro WHERE (grupo, video, id) = (SELECT grupo, video, id FROM grupo_membro ORDER BY grupo, video, id LIMIT 1)',
    ]) {
      const c = copiaMexida(banco, sql);
      montagemRecusada({ pastaProjeto: pasta, copiaViva: c.viva, ate: null, destino: c.destino, comRegistro: true, confiavel: false }, c.caso, /grupo/);
    }
  });

  test('colunas fora da cadeia de hash com o tipo errado, nome do esquema diferente do conteúdo: lança', () => {
    const { pasta, banco } = novoProjeto();
    criarPonto(banco, 'Um ponto', contexto());
    salvarEsquema(banco, { conteudo: OBRA }, '2026-11-30T10:00:00.000Z');
    for (const sql of [
      "UPDATE lote SET descricao = X'01' WHERE n = 2",
      'UPDATE lote SET desfazivel = 2 WHERE n = 2',
      "UPDATE ponto_salvamento SET nome = X'00'",
      'UPDATE ponto_salvamento SET automatico = 5',
      "UPDATE esquema_agrupamento SET nome = 'Outro nome'",
      "UPDATE esquema_agrupamento SET atualizado_em = X'00'",
      "UPDATE evento SET motivo = X'00' WHERE n = 2",
    ]) {
      const c = copiaMexida(banco, sql);
      montagemRecusada({ pastaProjeto: pasta, copiaViva: c.viva, ate: null, destino: c.destino, comRegistro: true, confiavel: false }, c.caso, /./);
    }
  });

  test('inteiro acima de 2^53, chave estrangeira que não confere: ErroMontagem em português, sem nada no destino', () => {
    const { pasta, banco } = novoProjeto();
    criarPonto(banco, 'Um ponto', contexto());
    const grande = copiaMexida(banco, 'PRAGMA foreign_keys = OFF; UPDATE ponto_salvamento SET evento = 9007199254740993');
    montagemRecusada({ pastaProjeto: pasta, copiaViva: grande.viva, ate: null, destino: grande.destino, comRegistro: true, confiavel: false }, grande.caso, /ponto/);
    const fk = copiaMexida(banco, 'PRAGMA foreign_keys = OFF; UPDATE ponto_salvamento SET evento = 999');
    montagemRecusada({ pastaProjeto: pasta, copiaViva: fk.viva, ate: null, destino: fk.destino, comRegistro: true, confiavel: false }, fk.caso, /ponto|referência/);
  });

  test('a cópia de onde se monta é aberta com cell_size_check e sem mmap (abrirBanco desconfiado)', () => {
    const { banco } = novoProjeto();
    const c = copiaMexida(banco);
    const b = abrirBanco(c.viva, { somenteLeitura: true, desconfiado: true });
    try {
      expect(b.pragma('cell_size_check')).toBe(1);
      expect(b.pragma('mmap_size')).toBe(0);
      expect(b.pragma('trusted_schema')).toBe(0);
    } finally {
      b.fechar();
    }
  });
});

describe('trabalho montar-estado (Opus M-7)', () => {
  test('entrada estrita; ErroMontagem volta como recusa (dado); montado vem como ok', async () => {
    const { pasta, banco } = novoProjeto();
    const ctx = { progresso: () => undefined, cancelado: () => false, pastaTemp: tmpdir() };
    const ok = copiaMexida(banco);
    const entrada = { pastaProjeto: pasta, copiaViva: ok.viva, ate: null, destino: ok.destino, comRegistro: true, confiavel: false };
    await expect(trabalhoMontarEstado({ ...entrada, extra: 1 }, ctx)).rejects.toThrow();
    await expect(trabalhoMontarEstado({ ...entrada, ate: 3 }, ctx)).rejects.toThrow();
    await expect(trabalhoMontarEstado({ ...entrada, confiavel: undefined }, ctx)).rejects.toThrow();
    expect(await trabalhoMontarEstado(entrada, ctx)).toEqual({ ok: true });
    expect(existsSync(ok.destino)).toBe(true);
    const ruim = copiaMexida(banco, "UPDATE grupo_verificar SET titulo = 'Mexido' WHERE id = 'r13-h3'");
    const r = (await trabalhoMontarEstado({ ...entrada, copiaViva: ruim.viva, destino: ruim.destino }, ctx)) as { recusa: string };
    expect(r.recusa).toMatch(/grupo/);
    expect(existsSync(ruim.destino)).toBe(false);
  });
});
