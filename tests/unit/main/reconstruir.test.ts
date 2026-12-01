import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, describe, expect, test } from 'vitest';
import { abrirBanco, copiaInstantanea, type Banco } from '../../../src/main/db/abrir';
import { montarEstado } from '../../../src/main/db/estado-no-evento';
import { aplicarLote } from '../../../src/main/db/motor';
import { Pilha } from '../../../src/main/db/pilha';
import { compararBancos, conferirMontagem, conferirReconstrucao, trabalhoReconstruir } from '../../../src/main/db/reconstruir';
import { acoesAleatorias } from './acoes-aleatorias';
import { cadeiaQuebrada, conta, contexto, gravarGuid, GUID_A, GUID_B, limparProjetos, novoProjeto, um } from './projeto-teste';

afterAll(limparProjetos);

const L = (id: string) => ({ video: 'L' as const, id });
// só as deste processo (o nome leva o pid): outros arquivos de teste, rodando ao mesmo tempo, também conferem a reconstrução
const temporarias = () => readdirSync(tmpdir()).filter((n) => n.startsWith(`sistemica-reconstruir-${process.pid}-`));

function retrato(pasta: string): string[] {
  const linhas: string[] = [];
  const andar = (p: string, rel: string) => {
    for (const n of readdirSync(p).sort()) {
      const c = join(p, n);
      const s = statSync(c);
      if (s.isDirectory()) andar(c, `${rel}${n}/`);
      else linhas.push(`${rel}${n} ${s.size} ${s.mtimeMs} ${createHash('sha256').update(readFileSync(c)).digest('hex')}`);
    }
  };
  andar(pasta, '');
  return linhas;
}

describe('conferirReconstrucao', () => {
  test('banco recém-criado: igual', () => {
    const { pasta, banco } = novoProjeto();
    expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
  });

  test('depois de 200 ações aleatórias com desfazer e refazer (semente fixa 20261126): igual', () => {
    const { pasta, banco } = novoProjeto();
    const c = acoesAleatorias(banco, new Pilha(), contexto(), 200, 20261126);
    // o sorteio cobriu os tipos e os dois caminhos de compensação
    expect(c.lotes).toBeGreaterThan(100);
    expect(c.desfeitos).toBeGreaterThan(10);
    expect(c.refeitos).toBeGreaterThan(5);
    for (const t of ['codigo.adicionar', 'codigo.remover', 'codigo.reativar', 'posicao.mudar', 'ironia.mudar', 'estado.mudar', 'origem.mudar',
      'comentario_rapido.mudar', 'atores.mudar', 'anotacao.criar', 'anotacao.editar', 'anotacao.remover', 'codigo.criar', 'categoria.renomear'])
      expect(c.tipos[t] ?? 0, t).toBeGreaterThan(0);
    expect(conta(banco, "SELECT count(*) n FROM aplicacao WHERE codigo = 'SEM' AND fonte = 'programa'")).toBeGreaterThan(0);
    expect(cadeiaQuebrada(banco)).toBeNull();
    expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
  }, 180_000); // ~25 s sozinho no disco D:, bem mais com a suíte inteira em paralelo

  test('mudança feita por fora do registro (UPDATE direto): diferente, com a diferença descrita', () => {
    const { pasta, banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }] }, contexto());
    banco.exec("UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0001'");
    const r = conferirReconstrucao(pasta, banco);
    expect(r.igual).toBe(false);
    expect(r.diferencas).toHaveLength(1);
    expect(r.diferencas[0]).toContain('comentario_estado');
    expect(r.diferencas[0]).toContain('L:C0001');
    expect(r.diferencas[0]).toContain('estado');
    expect(r.diferencas[0]).toContain('"analisado"');
    expect(r.diferencas[0]).toContain('"confiavel"');
  });

  test('linhas a mais ou a menos e no máximo 50 diferenças', () => {
    const { pasta, banco } = novoProjeto();
    banco.exec("INSERT INTO ator_comentario VALUES ('L','C0001',0,'Intruso','')");
    banco.exec("DELETE FROM aplicacao WHERE id = 3");
    const r = conferirReconstrucao(pasta, banco);
    expect(r.diferencas).toEqual([
      expect.stringMatching(/^aplicacao 3 .*falta no banco/),
      expect.stringMatching(/^ator_comentario L:C0001 ordem 0: .*só no banco/),
    ]);
    expect(conferirReconstrucao(pasta, banco)).not.toHaveProperty('truncado');
    banco.exec("UPDATE aplicacao SET citacao = citacao || '!'");
    const muitas = conferirReconstrucao(pasta, banco);
    expect(muitas.igual).toBe(false);
    expect(muitas.diferencas).toHaveLength(50);
    // a lista parou em 50: a interface sabe que há mais (revisão da Tarefa 5, M2/M-1)
    expect(muitas.truncado).toBe(true);
  });

  test('colunas de texto (citação, anotação, comentário rápido, dúvida…) dizem só "difere"; as codificadas mostram o valor [Opus I-1]', () => {
    const { pasta, banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'nota do teste' }] }, contexto());
    banco.exec("UPDATE aplicacao SET citacao = 'citação secreta' WHERE id = 3");
    banco.exec("UPDATE anotacao SET texto = 'anotação secreta' WHERE id = 1");
    banco.exec("UPDATE comentario_estado SET comentario_rapido = 'rápido secreto', duvida = 'dúvida secreta', estado = 'analisado' WHERE video = 'L' AND id = 'C0002'");
    const r = conferirReconstrucao(pasta, banco);
    expect(r.diferencas).toEqual([
      expect.stringMatching(/^aplicacao 3 \([LE]:C\d{4}\): coluna citacao difere$/),
      'comentario_estado L:C0002: coluna duvida difere',
      'comentario_estado L:C0002: coluna estado: no banco "analisado", na reconstrução "nao_revisado"',
      'comentario_estado L:C0002: coluna comentario_rapido difere',
      'anotacao 1 (L:C0001): coluna texto difere',
    ]);
    expect(r.diferencas.join('\n')).not.toMatch(/secret/);
  });

  test('esquema do banco: coluna, índice, gatilho e visão só no banco atual, e user_version diferente [Fable M3 / Opus M-3]', () => {
    const { pasta, banco } = novoProjeto();
    banco.exec("ALTER TABLE comentario_estado ADD COLUMN extra TEXT NOT NULL DEFAULT 'x'");
    banco.exec('CREATE INDEX indice_extra ON comentario (autor)');
    banco.exec("CREATE TRIGGER gatilho_extra AFTER UPDATE ON comentario BEGIN SELECT 1; END");
    banco.exec('CREATE VIEW visao_extra AS SELECT texto FROM comentario');
    banco.exec('PRAGMA user_version = 3');
    const r = conferirReconstrucao(pasta, banco);
    expect(r.diferencas).toEqual([
      'user_version: no banco 3, na reconstrução 2',
      'gatilho gatilho_extra: só no banco, falta na reconstrução',
      'índice indice_extra: só no banco, falta na reconstrução',
      'visão visao_extra: só no banco, falta na reconstrução',
      'comentario_estado: coluna extra só no banco atual',
    ]);
    expect(r.diferencas.join('\n')).not.toMatch(/SELECT|autor/);
  });

  test('índice com a definição mudada: difere, sem mostrar o SQL', () => {
    const { pasta, banco } = novoProjeto();
    banco.exec('DROP INDEX evento_alvo');
    banco.exec('CREATE INDEX evento_alvo ON evento (alvo, tipo)');
    expect(conferirReconstrucao(pasta, banco).diferencas).toEqual(['índice evento_alvo: difere']);
  });

  test('tabela desconhecida: a linha é descrita só pela chave primária [Opus M-4]', () => {
    const pasta = mkdtempSync(join(tmpdir(), 'sis-reconstruir-tabela-'));
    pastasDaThread.push(pasta);
    const a = abrirBanco(join(pasta, 'a.sqlite'));
    const b = abrirBanco(join(pasta, 'b.sqlite'));
    try {
      for (const x of [a, b]) x.exec('CREATE TABLE extra (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
      a.exec("INSERT INTO extra VALUES ('chave-1', 'valor secreto'), ('chave-2', 'igual')");
      b.exec("INSERT INTO extra VALUES ('chave-1', 'outro secreto'), ('chave-3', 'só aqui secreto')");
      expect(compararBancos(a, b).diferencas).toEqual([
        'extra ["chave-1"]: coluna v difere',
        'extra ["chave-2"]: só no banco, falta na reconstrução',
        'extra ["chave-3"]: existe na reconstrução e falta no banco',
      ]);
    } finally {
      a.fechar();
      b.fechar();
    }
  });

  test('evento que não se aplica na reconstrução é uma diferença', () => {
    const { pasta, banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'nota' }] }, contexto());
    aplicarLote(banco, { descricao: 'y', operacoes: [{ tipo: 'anotacao.editar', alvo: L('C0001'), anotacaoId: 1, texto: 'outra' }] }, contexto());
    // corrompe o evento de criação por fora (o hash deixa de conferir; aqui interessa a reconstrução)
    banco.exec("UPDATE evento SET depois = replace(depois, '\"anotacaoId\":1', '\"anotacaoId\":7') WHERE tipo = 'anotacao.criar'");
    const r = conferirReconstrucao(pasta, banco);
    expect(r.igual).toBe(false);
    expect(r.diferencas[0]).toMatch(/^o evento 3 \(anotacao\.editar L:C0001\) não se aplica na reconstrução/);
  });

  test('qdpx_guid entra na comparação: linha mudada, a mais ou a menos por fora [I5]', () => {
    const { pasta, banco } = novoProjeto();
    gravarGuid(banco, 'codigo', 'ATLAS-1', GUID_A);
    gravarGuid(banco, 'selecao', 'codificacao:1000000', GUID_A);
    expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
    banco.exec(`UPDATE qdpx_guid SET guid = '${GUID_B}' WHERE tipo = 'codigo'`);
    banco.exec("DELETE FROM qdpx_guid WHERE tipo = 'selecao'");
    banco.exec(`INSERT INTO qdpx_guid VALUES ('usuario', 'Por Fora', '${GUID_B}')`);
    expect(conferirReconstrucao(pasta, banco).diferencas).toEqual([
      `qdpx_guid codigo:ATLAS-1: coluna guid: no banco "${GUID_B}", na reconstrução "${GUID_A}"`,
      'qdpx_guid usuario:Por Fora: só no banco, falta na reconstrução',
      'qdpx_guid selecao:codificacao:1000000: existe na reconstrução e falta no banco',
    ]);
  });

  test('as tabelas da origem e do registro também entram, sem mostrar o valor', () => {
    const { pasta, banco } = novoProjeto();
    banco.exec("UPDATE comentario SET texto = 'texto secreto por fora' WHERE video = 'L' AND id = 'C0001'");
    banco.exec('DELETE FROM momento WHERE (video, id, ordem) = (SELECT video, id, ordem FROM momento ORDER BY video, id, ordem LIMIT 1)');
    const r = conferirReconstrucao(pasta, banco);
    expect(r.igual).toBe(false);
    expect(r.diferencas).toEqual([
      'comentario L:C0001: coluna texto difere',
      expect.stringMatching(/^momento [LE]:C\d{4}(\.R\d{2})? ordem \d+: existe na reconstrução e falta no banco$/),
    ]);
    expect(r.diferencas.join('\n')).not.toMatch(/secreto/);
  });

  test('grupo_verificar e grupo_membro vêm do banco atual (contrato 2.3): mexidos por fora, não são diferença [Opus M-2]', () => {
    const { pasta, banco } = novoProjeto();
    banco.exec('DELETE FROM grupo_membro WHERE (grupo, video, id) = (SELECT grupo, video, id FROM grupo_membro ORDER BY grupo, video, id LIMIT 1)');
    banco.exec("UPDATE grupo_verificar SET titulo = 'Título mexido' WHERE id = 'r13-h3'");
    expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
  });

  test('origem que não confere com o manifesto: diferente e não substituível, com o motivo primeiro [Fable M4]', () => {
    const { pasta, banco } = novoProjeto();
    appendFileSync(join(pasta, 'origem', 'livro-de-codigos.md'), '\n');
    const c = casoDaThread(banco);
    const r = conferirMontagem({ pastaProjeto: pasta, copiaViva: c.copia, destino: c.destino });
    expect(r).toMatchObject({ igual: false, substituivel: false, sha256: null });
    expect(r.diferencas).toEqual(['O banco reconstruído não pode substituir o atual: a origem do projeto não confere com o manifesto (livro-de-codigos.md).']);
  });

  test('origem estragada (que nem se lê) não é montada: volta só o motivo da origem, sem erro e sem banco montado [Fable, re-check da Tarefa 5]', () => {
    const { pasta, banco } = novoProjeto();
    writeFileSync(join(pasta, 'origem', 'codigos.json'), '{ estragado');
    const c = casoDaThread(banco);
    const montagens: unknown[] = [];
    const r = conferirMontagem({ pastaProjeto: pasta, copiaViva: c.copia, destino: c.destino }, {}, { montar: (o) => void montagens.push(o) });
    expect(montagens).toEqual([]);
    expect(r).toMatchObject({ igual: false, substituivel: false, sha256: null, truncado: false });
    expect(r.diferencas).toEqual(['O banco reconstruído não pode substituir o atual: a origem do projeto não confere com o manifesto (codigos.json).']);
    expect(existsSync(c.destino)).toBe(false);
    // sem a montagem injetada, também não lança
    expect(conferirMontagem({ pastaProjeto: pasta, copiaViva: c.copia, destino: c.destino }).diferencas).toHaveLength(1);
  });

  test('esquema salvo fora do formato: diferente, com o motivo', () => {
    const { pasta, banco } = novoProjeto();
    banco.exec(`INSERT INTO esquema_agrupamento (nome, modo, conteudo, situacao, atualizado_em) VALUES ('X', 'agrupar', '{"formato":2}', 'rascunho', '')`);
    expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: false, diferencas: ['o esquema salvo 1 não está num formato válido'] });
  });

  test('não toca no banco vivo nem na pasta do projeto', () => {
    const { pasta, banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }] }, contexto());
    const antes = retrato(pasta);
    const tmpAntes = temporarias();
    expect(conferirReconstrucao(pasta, banco).igual).toBe(true);
    expect(retrato(pasta)).toEqual(antes);
    expect(temporarias()).toEqual(tmpAntes);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// conferirMontagem: o que o trabalho `reconstruir-conferir` roda na thread

const pastasDaThread: string[] = [];
afterAll(() => {
  for (const p of pastasDaThread.splice(0)) rmSync(p, { recursive: true, force: true });
});
/** Uma cópia instantânea do banco e o destino do banco montado, numa pasta nova. */
function casoDaThread(banco: Banco): { copia: string; destino: string } {
  const p = mkdtempSync(join(tmpdir(), 'sis-reconstruir-thread-'));
  pastasDaThread.push(p);
  const copia = join(p, 'copia.sqlite');
  copiaInstantanea(banco, copia);
  return { copia, destino: join(p, 'montado.sqlite') };
}
const ultimoDe = (b: Banco) => um<{ n: number; hash: string }>(b, 'SELECT n, hash FROM evento ORDER BY n DESC LIMIT 1');
const shaArquivo = (a: string) => createHash('sha256').update(readFileSync(a)).digest('hex');

describe('conferirMontagem', () => {
  test('igual: não é substituível e não precisa do SHA-256', () => {
    const { pasta, banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }] }, contexto());
    const c = casoDaThread(banco);
    expect(conferirMontagem({ pastaProjeto: pasta, copiaViva: c.copia, destino: c.destino })).toEqual({
      igual: true, diferencas: [], truncado: false, substituivel: false, evento: ultimoDe(banco).n, hash: ultimoDe(banco).hash, sha256: null,
    });
  });

  test('UPDATE por fora: diferente e substituível, com o SHA-256 do banco montado e o último evento da cópia', () => {
    const { pasta, banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }] }, contexto());
    banco.exec("UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0001'");
    const c = casoDaThread(banco);
    const r = conferirMontagem({ pastaProjeto: pasta, copiaViva: c.copia, destino: c.destino });
    expect(r).toMatchObject({ igual: false, substituivel: true, evento: ultimoDe(banco).n, hash: ultimoDe(banco).hash });
    expect(r.diferencas).toHaveLength(1);
    expect(r.sha256).toBe(shaArquivo(c.destino));
  });

  test('evento que não se aplica: diferente, nunca substituível, sem banco montado [C1]', () => {
    const { pasta, banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'nota' }] }, contexto());
    aplicarLote(banco, { descricao: 'y', operacoes: [{ tipo: 'anotacao.editar', alvo: L('C0001'), anotacaoId: 1, texto: 'outra' }] }, contexto());
    banco.exec("UPDATE evento SET depois = replace(depois, '\"anotacaoId\":1', '\"anotacaoId\":7') WHERE tipo = 'anotacao.criar'");
    const c = casoDaThread(banco);
    const r = conferirMontagem({ pastaProjeto: pasta, copiaViva: c.copia, destino: c.destino });
    expect(r).toMatchObject({ igual: false, substituivel: false, sha256: null });
    expect(r.diferencas).toEqual([expect.stringMatching(/^o evento 3 \(anotacao\.editar L:C0001\) não se aplica na reconstrução/)]);
    expect(existsSync(c.destino)).toBe(false);
  });

  test('registro de mudanças que não confere no banco montado: diferente, não substituível, com o motivo primeiro [C1]', () => {
    const { pasta, banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }] }, contexto());
    banco.exec("UPDATE lote SET autor = 'Outra Pessoa' WHERE n = 2"); // o hash do evento 2 deixa de conferir
    banco.exec("UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0001'");
    const c = casoDaThread(banco);
    const r = conferirMontagem({ pastaProjeto: pasta, copiaViva: c.copia, destino: c.destino });
    expect(r).toMatchObject({ igual: false, substituivel: false, sha256: null });
    expect(r.diferencas[0]).toBe('O banco reconstruído não pode substituir o atual: o registro de mudanças não confere (evento 2).');
    expect(r.diferencas[1]).toMatch(/^comentario_estado L:C0001: coluna estado/);
  });

  test('integrity_check do banco montado que não dá ok: não substituível [C1]', () => {
    const { pasta, banco } = novoProjeto();
    banco.exec("UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0001'");
    const c = casoDaThread(banco);
    // a montagem de verdade, e depois um índice cujas colunas não batem com o que está gravado nele (o integrity_check acusa)
    const estragar = (o: Parameters<typeof montarEstado>[0], ctx?: Parameters<typeof montarEstado>[1]) => {
      montarEstado(o, ctx);
      const db = new DatabaseSync(o.destino, { defensive: false });
      try {
        db.exec('PRAGMA writable_schema = ON');
        db.exec("UPDATE sqlite_master SET sql = replace(sql, '(video, comentario)', '(comentario, video)') WHERE name = 'aplicacao_comentario'");
      } finally {
        db.close();
      }
    };
    const r = conferirMontagem({ pastaProjeto: pasta, copiaViva: c.copia, destino: c.destino }, {}, { montar: estragar });
    expect(r).toMatchObject({ igual: false, substituivel: false, sha256: null });
    expect(r.diferencas[0]).toBe('O banco reconstruído não pode substituir o atual: a conferência de integridade do banco não deu certo.');
  });

  test('trabalhoReconstruir: entrada estrita', async () => {
    const { pasta, banco } = novoProjeto();
    const c = casoDaThread(banco);
    // a cópia instantânea está na pasta do trabalho, com o nome combinado (casoDaThread a grava como copia.sqlite)
    const ctx = { progresso: () => undefined, cancelado: () => false, pastaTemp: dirname(c.copia) };
    await expect(trabalhoReconstruir({ pastaProjeto: pasta, destino: c.destino, extra: 1 }, ctx)).rejects.toThrow();
    await expect(trabalhoReconstruir({ pastaProjeto: pasta, copiaViva: c.copia, destino: c.destino }, ctx)).rejects.toThrow();
    await expect(trabalhoReconstruir({ pastaProjeto: pasta }, ctx)).rejects.toThrow();
    expect(await trabalhoReconstruir({ pastaProjeto: pasta, destino: c.destino }, ctx)).toMatchObject({ igual: true });
  });
});
