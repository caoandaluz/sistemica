// Migração do banco v1 para a v2 (contrato 1.8, "Migração do banco v1", e 2, v1.8) sobre o projeto fictício
// instalado como na Etapa 2: banco v1 (`user_version = 1`) com lotes de dados, um ponto e um esquema salvo. Aberto para
// escrita, migra depois da trava e antes do backup de abertura: backup `antes-migracao` (protegido pelo nome) e, numa
// transação, o DDL da v2, `user_version = 2` e o lote `projeto.migrar`. Backup que falha ou erro na transação: o banco
// fica v1 e o projeto reabre só para leitura, com o motivo do contrato. Só leitura nunca migra; o v1 aberto assim
// funciona (reconstrução igual). Também a morte do processo no meio da migração.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import type { BackupInfo } from '../../../src/compartilhado/tipos';
import { ROTULO_MOTIVO_BACKUP } from '../../../src/compartilhado/rotulos';
import { listarBackups, rotacionar } from '../../../src/main/backup/backups';
import { abrirBanco, type Banco } from '../../../src/main/db/abrir';
import { linhasTabela } from '../../../src/main/db/consultas';
import { criarBancoDaOrigem } from '../../../src/main/db/criar';
import {
  aplicarMigracoes, colunaExiste, DESCRICAO_MIGRACAO, MENSAGEM_MIGRACAO_BACKUP, MENSAGEM_MIGRACAO_FALHOU, migrarComBackup, tabelaExiste, VERSAO_BANCO,
} from '../../../src/main/db/migracoes';
import { aplicarLote } from '../../../src/main/db/motor';
import { criarPonto } from '../../../src/main/db/pontos';
import { conferirReconstrucao, copiarEsquemas } from '../../../src/main/db/reconstruir';
import { limparRegistro } from '../../../src/main/midia-registro';
import { conferirCadeia, gravarInstalacao, MENSAGEM_NUVEM, videoInstalado } from '../../../src/main/projeto/checagens';
import { instalarPacote } from '../../../src/main/projeto/pacote';
import { abrirComMigracao, abrirProjeto, fecharProjeto, type ErroAbertura, type ProjetoAberto } from '../../../src/main/projeto/projetos';
import { ARQUIVO_TRAVA, MENSAGEM_OUTRA_MAQUINA } from '../../../src/main/projeto/trava';
import { limparAjuda, pacoteFicticio, projetoFicticio } from './ajuda-pacote';
import { cadeiaQuebrada, contexto } from './projeto-teste';

// pasta temporária própria (projetos, reconstruções e o filho), como em pontos.test.ts: o teste da Etapa 1 que confere
// que a reconstrução não deixa pasta em tmpdir() olha a pasta da rodada, dividida pelos arquivos em paralelo
const VARIAVEIS = ['TMP', 'TEMP', 'TMPDIR'] as const;
const ambienteAntes = new Map<string, string | undefined>();
let propria = '';
/** Raiz com o projeto fictício instalado com banco v1 e trabalhado, como um projeto da Etapa 2. */
let modelo = '';
let id = '';
let k = 0;
const abertos: ProjetoAberto[] = [];

const ESQUEMA_SALVO = '{"formato":1,"nome":"Esquema salvo na Etapa 2","grupos":[]}';

beforeAll(async () => {
  propria = mkdtempSync(join(tmpdir(), 'sis-migracoes-'));
  for (const v of VARIAVEIS) {
    ambienteAntes.set(v, process.env[v]);
    process.env[v] = propria;
  }
  const zip = await pacoteFicticio(join(propria, 'pacote.zip'));
  modelo = join(propria, 'modelo');
  const r = await instalarPacote(zip, modelo, { criarBanco: (pasta) => criarBancoDaOrigem(pasta, '2026-11-28T12:00:00.000Z', 1) });
  if (!('idProjeto' in r) || 'erro' in r) throw new Error('o pacote fictício não instalou');
  id = r.idProjeto;
  // o trabalho feito na Etapa 2: lotes de dados, um ponto e uma linha em esquema_agrupamento (fora do registro)
  const b = abrirBanco(join(modelo, id, 'projeto.sqlite'));
  try {
    expect(b.pragma('user_version')).toBe(1);
    const alvos = b.prepare('SELECT video, id, posicao FROM comentario_estado ORDER BY video, id LIMIT 3').all() as { video: 'L' | 'E'; id: string; posicao: string }[];
    const [a, c, d] = alvos.map((x) => ({ ...x, alvo: { video: x.video, id: x.id } }));
    const ctx = contexto();
    aplicarLote(b, { descricao: 'revisão', operacoes: [{ tipo: 'posicao.mudar', alvo: a!.alvo, valor: a!.posicao === 'A' ? 'C' : 'A' }, { tipo: 'estado.mudar', alvo: c!.alvo, valor: 'analisado' }] }, ctx);
    aplicarLote(b, { descricao: 'nota', operacoes: [{ tipo: 'anotacao.criar', alvo: d!.alvo, texto: 'nota da Etapa 2' }] }, ctx);
    aplicarLote(b, { descricao: 'atores', operacoes: [{ tipo: 'atores.mudar', alvo: a!.alvo, valor: [{ ator: 'Ator Fictício', regra: '' }] }] }, ctx);
    criarPonto(b, 'Fim da Etapa 2', ctx);
    b.prepare("INSERT INTO esquema_agrupamento (nome, modo, conteudo, situacao) VALUES ('Esquema salvo na Etapa 2', 'agrupar', ?, 'rascunho')").run(ESQUEMA_SALVO);
  } finally {
    b.fechar();
  }
}, 180_000);

afterEach(async () => {
  for (const p of abertos.splice(0)) {
    fecharProjeto(p);
    await p.conferenciaVideos;
  }
  limparRegistro();
});

afterAll(() => {
  for (const p of abertos.splice(0)) fecharProjeto(p);
  limparAjuda();
  for (const v of VARIAVEIS) {
    const antes = ambienteAntes.get(v);
    if (antes === undefined) delete process.env[v];
    else process.env[v] = antes;
  }
  if (propria) rmSync(propria, { recursive: true, force: true });
});

// --- utilidades -----------------------------------------------------------------------------------------------------

/** Cópia do projeto v1 numa raiz nova (dentro de `sub`, para a pasta de nuvem). */
function copia(sub = ''): { raiz: string; dir: string } {
  const raiz = join(propria, `copia-${k++}`, sub, 'projetos');
  const dir = join(raiz, id);
  cpSync(join(modelo, id), dir, { recursive: true });
  // a cópia não guarda a data dos arquivos com a precisão do NTFS: instalacao.json volta a valer para ela
  gravarInstalacao(dir, { formato: 1, videos: { L: videoInstalado(dir, 'L'), E: videoInstalado(dir, 'E') } });
  return { raiz, dir };
}

const sha = (arq: string) => createHash('sha256').update(readFileSync(arq)).digest('hex');
const shaDoBanco = (dir: string) => sha(join(dir, 'projeto.sqlite'));

type Linha = Record<string, unknown>;
const um = <T>(b: Banco, sql: string, ...p: (string | number | null)[]) => b.prepare(sql).get(...p) as T;
const conta = (b: Banco, sql: string, ...p: (string | number | null)[]) => um<{ n: number }>(b, sql, ...p).n;
const versao = (b: Banco) => Number(b.pragma('user_version'));
const eventos = (b: Banco) => b.prepare('SELECT * FROM evento ORDER BY n').all() as Linha[];
const lotes = (b: Banco) => b.prepare('SELECT * FROM lote ORDER BY n').all() as Linha[];
const migracoes = (b: Banco) => conta(b, "SELECT count(*) AS n FROM evento WHERE tipo = 'projeto.migrar'");

/** As tabelas do banco v1 fora do registro de eventos, linha a linha; de `esquema_agrupamento`, sem a coluna da v2. */
const TABELAS_V1 = [
  'comentario', 'codigo', 'aplicacao', 'comentario_estado', 'ator_comentario', 'momento', 'anotacao', 'ponto_salvamento', 'esquema_agrupamento',
  'projeto_config', 'grupo_verificar', 'grupo_membro', 'qdpx_guid',
];
function estado(b: Banco): Record<string, string[]> {
  const r: Record<string, string[]> = {};
  for (const t of TABELAS_V1)
    r[t] = (b.prepare(`SELECT * FROM ${t}`).all() as Linha[])
      .map((l) => {
        const { atualizado_em: _, ...v1 } = l;
        return JSON.stringify(t === 'esquema_agrupamento' ? v1 : l);
      })
      .sort();
  return r;
}

/** O banco v1 como está, para comparar depois: estado, eventos, lotes e o último evento. */
function fotografar(b: Banco) {
  const evs = eventos(b);
  return { estado: estado(b), eventos: evs, lotes: lotes(b), ultimo: Number(evs.at(-1)!.n) };
}

function integro(b: Banco): void {
  expect(b.prepare('PRAGMA integrity_check').all()).toEqual([{ integrity_check: 'ok' }]);
  expect(b.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  expect(cadeiaQuebrada(b)).toBeNull();
  expect(conferirCadeia(b)).toEqual({ ok: true });
}

/** Banco v1 inteiro: versão, sem nada da v2. */
function esperarV1(b: Banco): void {
  expect(versao(b)).toBe(1);
  expect(tabelaExiste(b, 'ator_info')).toBe(false);
  expect(colunaExiste(b, 'esquema_agrupamento', 'atualizado_em')).toBe(false);
  expect(migracoes(b)).toBe(0);
}

/** Banco v2 inteiro: versão, `ator_info` vazia, a coluna nova (`''` nas linhas antigas) e um único `projeto.migrar`. */
function esperarV2Migrado(b: Banco): void {
  expect(versao(b)).toBe(2);
  expect(tabelaExiste(b, 'ator_info')).toBe(true);
  expect(conta(b, 'SELECT count(*) AS n FROM ator_info')).toBe(0);
  expect(colunaExiste(b, 'esquema_agrupamento', 'atualizado_em')).toBe(true);
  expect(b.prepare('SELECT nome, atualizado_em FROM esquema_agrupamento').all()).toEqual([{ nome: 'Esquema salvo na Etapa 2', atualizado_em: '' }]);
  expect(migracoes(b)).toBe(1);
}

/** O que mudou da v1 para cá é só o lote da migração, no fim; o resto é igual, byte a byte. */
function esperarIntacto(b: Banco, antes: ReturnType<typeof fotografar>, migrado: boolean): void {
  expect(estado(b)).toEqual(antes.estado);
  const evs = eventos(b);
  expect(evs.slice(0, antes.eventos.length)).toEqual(antes.eventos);
  expect(lotes(b).slice(0, antes.lotes.length)).toEqual(antes.lotes);
  expect(evs.length).toBe(antes.eventos.length + (migrado ? 1 : 0));
}

const backupsDoMotivo = (dir: string, motivo: BackupInfo['motivo']) => listarBackups(dir).filter((b) => b.motivo === motivo);

/** Tudo o que está na pasta: caminho relativo, tamanho e data (para provar que só leitura não grava nada). */
function retrato(dir: string): string[] {
  const linhas: string[] = [];
  const andar = (d: string) => {
    for (const n of readdirSync(d, { withFileTypes: true })) {
      const c = join(d, n.name);
      if (n.isDirectory()) andar(c);
      else {
        const s = statSync(c);
        linhas.push(`${relative(dir, c)}|${s.size}|${s.mtimeMs}`);
      }
    }
  };
  andar(dir);
  return linhas.sort();
}

function aberto(r: ProjetoAberto | ErroAbertura): ProjetoAberto {
  if ('erro' in r) throw new Error(`esperava abrir: ${r.erro}`);
  abertos.push(r);
  return r;
}

function fechar(p: ProjetoAberto): void {
  abertos.splice(abertos.indexOf(p), 1);
  fecharProjeto(p);
}

async function semConsole<T>(fn: () => Promise<T>): Promise<T> {
  const e = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    return await fn();
  } finally {
    e.mockRestore();
  }
}

/** Um gatilho que recusa o lote: a transação da migração falha no último passo, depois do DDL. */
function recusarLotes(dir: string): void {
  const db = new DatabaseSync(join(dir, 'projeto.sqlite'));
  db.exec("CREATE TRIGGER recusa_lote BEFORE INSERT ON lote BEGIN SELECT RAISE(ABORT, 'lote recusado no teste'); END");
  db.close();
}

const esquemaDoBanco = (b: Banco) => b.prepare("SELECT type, name, tbl_name, sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all();

// --- aplicarMigracoes e tabelaExiste ---------------------------------------------------------------------------------

describe('aplicarMigracoes', () => {
  test('banco vazio: até 1 dá o esquema v1 (15 tabelas, sem nada da v2); até 2, o da v2; nunca volta nem passa da última', () => {
    const b = abrirBanco(join(propria, `vazio-${k++}.sqlite`));
    try {
      aplicarMigracoes(b, 1);
      expect(versao(b)).toBe(1);
      expect(conta(b, "SELECT count(*) AS n FROM sqlite_schema WHERE type = 'table'")).toBe(15);
      expect(tabelaExiste(b, 'ator_info')).toBe(false);
      expect(colunaExiste(b, 'esquema_agrupamento', 'atualizado_em')).toBe(false);
      aplicarMigracoes(b, 2);
      expect(versao(b)).toBe(2);
      expect(VERSAO_BANCO).toBe(2);
      expect(conta(b, "SELECT count(*) AS n FROM sqlite_schema WHERE type = 'table'")).toBe(16);
      expect(tabelaExiste(b, 'ator_info')).toBe(true);
      expect(colunaExiste(b, 'esquema_agrupamento', 'atualizado_em')).toBe(true);
      const esquema = esquemaDoBanco(b);
      aplicarMigracoes(b, 2); // já na 2: nada muda
      expect(esquemaDoBanco(b)).toEqual(esquema);
      expect(() => aplicarMigracoes(b, 1)).toThrow();
      expect(() => aplicarMigracoes(b, 3)).toThrow();
      expect(() => aplicarMigracoes(b, 0)).toThrow();
      expect(versao(b)).toBe(2);
    } finally {
      b.fechar();
    }
  });

  test('erro no meio desfaz a migração inteira: o banco fica na versão de antes', () => {
    const b = abrirBanco(join(propria, `vazio-${k++}.sqlite`));
    try {
      aplicarMigracoes(b, 1);
      // o ALTER TABLE (segundo comando da v2) falha com a coluna já lá; o CREATE TABLE ator_info (primeiro) é desfeito
      b.exec("ALTER TABLE esquema_agrupamento ADD COLUMN atualizado_em TEXT NOT NULL DEFAULT ''");
      expect(() => aplicarMigracoes(b, 2)).toThrow(/atualizado_em/);
      expect(versao(b)).toBe(1);
      expect(tabelaExiste(b, 'ator_info')).toBe(false);
    } finally {
      b.fechar();
    }
  });

  test('tabelaExiste e colunaExiste: só tabelas e colunas de verdade', () => {
    const { dir } = copia();
    const b = abrirBanco(join(dir, 'projeto.sqlite'), { somenteLeitura: true });
    try {
      expect(tabelaExiste(b, 'evento')).toBe(true);
      expect(tabelaExiste(b, 'evento_alvo')).toBe(false); // índice
      expect(tabelaExiste(b, "evento' OR '1'='1")).toBe(false);
      expect(colunaExiste(b, 'esquema_agrupamento', 'conteudo')).toBe(true);
      expect(colunaExiste(b, 'tabela_que_nao_existe', 'conteudo')).toBe(false);
    } finally {
      b.fechar();
    }
  });
});

describe('banco novo', () => {
  test('nasce v2 (o bloco inteiro do contrato 2), só com o projeto.criar, e com o mesmo esquema de um banco v1 migrado', async () => {
    const pasta = join(propria, `novo-${k++}`, 'projeto');
    cpSync(projetoFicticio(), pasta, { recursive: true });
    criarBancoDaOrigem(pasta, '2026-11-29T12:00:00.000Z');
    const novo = abrirBanco(join(pasta, 'projeto.sqlite'), { somenteLeitura: true });
    const { dir } = copia();
    const migrado = abrirBanco(join(dir, 'projeto.sqlite'));
    try {
      expect(versao(novo)).toBe(2);
      expect(tabelaExiste(novo, 'ator_info')).toBe(true);
      expect(colunaExiste(novo, 'esquema_agrupamento', 'atualizado_em')).toBe(true);
      expect(eventos(novo).map((e) => e.tipo)).toEqual(['projeto.criar']);
      expect(await migrarComBackup(migrado, dir, { idProjeto: id })).toMatchObject({ migrou: true });
      expect(esquemaDoBanco(migrado)).toEqual(esquemaDoBanco(novo));
    } finally {
      novo.fechar();
      migrado.fechar();
    }
  });
});

// --- migrarComBackup ---------------------------------------------------------------------------------------------

describe('migrarComBackup', { timeout: 120_000 }, () => {
  test('v1: backup antes-migracao protegido, depois o DDL, user_version 2 e o lote projeto.migrar; eventos e estado intactos, cadeia íntegra', async () => {
    const { dir } = copia();
    const b = abrirBanco(join(dir, 'projeto.sqlite'));
    try {
      const antes = fotografar(b);
      esperarV1(b);
      const r = await migrarComBackup(b, dir, { idProjeto: id, agora: () => '2026-11-29T10:00:00.000Z' });
      expect(r).toMatchObject({ migrou: true });
      esperarV2Migrado(b);
      esperarIntacto(b, antes, true);
      integro(b);

      // o evento e o lote da migração (contrato 1.8 e 3.2)
      const ev = eventos(b).at(-1)!;
      expect(ev).toMatchObject({ n: antes.ultimo + 1, classe: 'registro', tipo: 'projeto.migrar', versao: 1, alvo: id, antes: '{"de":1}', depois: '{"para":2}', motivo: '' });
      expect(lotes(b).at(-1)).toEqual({
        n: Number(antes.lotes.at(-1)!.n) + 1, autor: 'programa', criado_em: '2026-11-29T10:00:00.000Z', descricao: DESCRICAO_MIGRACAO, desfazivel: 0, desfaz_lote: null,
      });
      expect(DESCRICAO_MIGRACAO).toBe('Atualização do banco para a versão 2');

      // o backup antes-migracao: um só, do banco v1 inteiro, protegido pelo nome e pelo .json
      const [bk, ...outros] = backupsDoMotivo(dir, 'antes-migracao');
      expect(outros).toEqual([]);
      expect(bk).toMatchObject({ evento: antes.ultimo, protegido: true });
      expect(bk!.id).toMatch(new RegExp(`-e${antes.ultimo}-antes-migracao$`));
      expect(JSON.parse(readFileSync(join(dir, 'backups', `${bk!.id}.json`), 'utf8'))).toMatchObject({ motivo: 'antes-migracao', protegido: true });
      expect(listarBackups(dir)).toHaveLength(1);
      const c = abrirBanco(join(dir, 'backups', `${bk!.id}.sqlite`), { somenteLeitura: true });
      try {
        esperarV1(c);
        expect(eventos(c)).toEqual(antes.eventos);
        expect(estado(c)).toEqual(antes.estado);
      } finally {
        c.fechar();
      }
      expect(ROTULO_MOTIVO_BACKUP['antes-migracao']).toBe('Antes de atualizar o banco');
    } finally {
      b.fechar();
    }
  });

  test('banco v2: não migra, nem faz backup', async () => {
    const { dir } = copia();
    const b = abrirBanco(join(dir, 'projeto.sqlite'));
    try {
      expect(await migrarComBackup(b, dir, { idProjeto: id })).toMatchObject({ migrou: true });
      const depois = fotografar(b);
      const backups = listarBackups(dir);
      expect(await migrarComBackup(b, dir, { idProjeto: id })).toEqual({ migrou: false });
      esperarIntacto(b, depois, false);
      expect(listarBackups(dir)).toEqual(backups);
    } finally {
      b.fechar();
    }
  });

  test('backup que falha (espaço livre 0): o motivo do contrato, nada muda no banco nem em backups/', async () => {
    const { dir } = copia();
    const shaAntes = shaDoBanco(dir);
    const b = abrirBanco(join(dir, 'projeto.sqlite'));
    try {
      const antes = fotografar(b);
      const r = await semConsole(() => migrarComBackup(b, dir, { idProjeto: id, backup: { espacoLivre: () => 0 } }));
      expect(r).toEqual({ erro: MENSAGEM_MIGRACAO_BACKUP });
      expect(MENSAGEM_MIGRACAO_BACKUP).toBe('Não foi possível fazer a cópia de segurança antes de atualizar o banco. Libere espaço e abra de novo.');
      esperarV1(b);
      esperarIntacto(b, antes, false);
      expect(listarBackups(dir)).toEqual([]);
    } finally {
      b.fechar();
    }
    expect(shaDoBanco(dir)).toBe(shaAntes);
    expect(existsSync(join(dir, 'backups')) ? readdirSync(join(dir, 'backups')) : []).toEqual([]);
  });

  test('erro na transação (depois do DDL): desfeita, o banco fica v1 e o backup antes-migracao fica guardado', async () => {
    const { dir } = copia();
    recusarLotes(dir);
    const b = abrirBanco(join(dir, 'projeto.sqlite'));
    try {
      const antes = fotografar(b);
      const r = await semConsole(() => migrarComBackup(b, dir, { idProjeto: id }));
      expect(r).toEqual({ erro: MENSAGEM_MIGRACAO_FALHOU });
      expect(MENSAGEM_MIGRACAO_FALHOU).toBe(
        'Não foi possível atualizar o banco deste projeto. Ele foi aberto só para leitura; a cópia de segurança feita antes ficou guardada.',
      );
      esperarV1(b);
      esperarIntacto(b, antes, false);
      integro(b);
      expect(backupsDoMotivo(dir, 'antes-migracao')).toMatchObject([{ evento: antes.ultimo, protegido: true }]);
    } finally {
      b.fechar();
    }
  });

  test('antes-migracao é protegido pelo nome: nunca sai na rotação, nem com protegido: false no .json', () => {
    const agora = new Date(2026, 11, 29, 12, 0, 0);
    const dia = 24 * 60 * 60 * 1000;
    const dois = (n: number) => String(n).padStart(2, '0');
    const info = (dias: number, motivo: BackupInfo['motivo']): BackupInfo => {
      const d = new Date(agora.getTime() - dias * dia);
      const id = `${d.getFullYear()}${dois(d.getMonth() + 1)}${dois(d.getDate())}-120000-e${100 - dias}-${motivo}`;
      return { id, criadoEm: d.toISOString(), evento: 100 - dias, motivo, bytes: 1, protegido: false };
    };
    const recentes = Array.from({ length: 25 }, (_, i) => info(i, 'periodico'));
    const velhos = [info(60, 'antes-migracao'), info(61, 'abertura')];
    const apagar = rotacionar([...recentes, ...velhos], agora);
    expect(apagar).toContain(velhos[1]!.id);
    expect(apagar).not.toContain(velhos[0]!.id);
  });
});

// --- abrir o projeto (contrato 1.8) -------------------------------------------------------------------------------

describe('abrir o projeto v1 (contrato 1.8)', { timeout: 180_000 }, () => {
  test('para escrita: migra com a trava e antes do backup de abertura; a segunda abertura não migra; reconstrução igual', async () => {
    const { raiz, dir } = copia();
    const p = aberto(await abrirComMigracao(raiz, id));
    expect(p.somenteLeitura).toBe(false);
    expect(p.motivo).toBeUndefined();
    expect(existsSync(join(dir, ARQUIVO_TRAVA))).toBe(true);
    esperarV2Migrado(p.banco);
    integro(p.banco);
    expect(p.migracao?.backup).toMatchObject({ motivo: 'antes-migracao', protegido: true });
    expect(backupsDoMotivo(dir, 'antes-migracao')).toHaveLength(1);
    expect(conferirReconstrucao(dir, p.banco)).toEqual({ igual: true, diferencas: [] });
    const depois = fotografar(p.banco);
    fechar(p);
    expect(existsSync(join(dir, ARQUIVO_TRAVA))).toBe(false);

    const q = aberto(await abrirComMigracao(raiz, id));
    expect(q.somenteLeitura).toBe(false);
    expect(q.migracao).toBeUndefined();
    esperarIntacto(q.banco, depois, false);
    expect(migracoes(q.banco)).toBe(1);
    expect(backupsDoMotivo(dir, 'antes-migracao')).toHaveLength(1);
  });

  test('backup que falha (espaço 0): só leitura com o motivo, sem trava, nada muda no banco; a leitura funciona', async () => {
    const { raiz, dir } = copia();
    const shaAntes = shaDoBanco(dir);
    const p = aberto(await semConsole(() => abrirComMigracao(raiz, id, { backup: { espacoLivre: () => 0 } })));
    expect(p.somenteLeitura).toBe(true);
    expect(p.motivo).toBe(MENSAGEM_MIGRACAO_BACKUP);
    expect(p.trava).toBeNull();
    expect(existsSync(join(dir, ARQUIVO_TRAVA))).toBe(false);
    esperarV1(p.banco);
    expect(() => p.banco.exec("UPDATE comentario_estado SET duvida = duvida WHERE id = 'C0001'")).toThrow();
    expect(linhasTabela(p.banco).length).toBeGreaterThan(0);
    expect(conferirReconstrucao(dir, p.banco)).toEqual({ igual: true, diferencas: [] });
    fechar(p);
    expect(shaDoBanco(dir)).toBe(shaAntes);
    expect(listarBackups(dir)).toEqual([]);
  });

  test('erro na transação: só leitura com o outro motivo, sem trava; o banco fica v1 e o backup antes-migracao fica guardado', async () => {
    const { raiz, dir } = copia();
    recusarLotes(dir);
    const p = aberto(await semConsole(() => abrirComMigracao(raiz, id)));
    expect(p.somenteLeitura).toBe(true);
    expect(p.motivo).toBe(MENSAGEM_MIGRACAO_FALHOU);
    expect(existsSync(join(dir, ARQUIVO_TRAVA))).toBe(false);
    esperarV1(p.banco);
    expect(backupsDoMotivo(dir, 'antes-migracao')).toHaveLength(1);
  });

  test('v1 em só leitura (nuvem): abre como está, sem migrar nem gravar nada; ator_info ausente; reconstrução igual', async () => {
    const { raiz, dir } = copia('OneDrive');
    const antes = retrato(dir);
    const p = aberto(await abrirComMigracao(raiz, id));
    expect(p.somenteLeitura).toBe(true);
    expect(p.motivo).toBe(MENSAGEM_NUVEM);
    esperarV1(p.banco);
    expect(tabelaExiste(p.banco, 'ator_info')).toBe(false);
    expect(conferirReconstrucao(dir, p.banco)).toEqual({ igual: true, diferencas: [] });
    fechar(p);
    await p.conferenciaVideos;
    expect(retrato(dir)).toEqual(antes);
  });

  test('v1 em só leitura (trava viva de outra máquina): abre como está, sem migrar nem gravar nada', async () => {
    const { raiz, dir } = copia();
    const agora = new Date().toISOString();
    writeFileSync(join(dir, ARQUIVO_TRAVA), JSON.stringify({ formato: 1, pid: 4242, maquina: 'outro-computador', criadaEm: agora, renovadaEm: agora }));
    const antes = retrato(dir);
    const p = aberto(await abrirComMigracao(raiz, id));
    expect(p.somenteLeitura).toBe(true);
    expect(p.motivo).toBe(MENSAGEM_OUTRA_MAQUINA);
    esperarV1(p.banco);
    expect(p.migracao).toBeUndefined();
    fechar(p);
    await p.conferenciaVideos;
    expect(retrato(dir)).toEqual(antes);
  });

  test('user_version = 3: versao-nova, sem trava e sem backup', async () => {
    const { raiz, dir } = copia();
    const db = new DatabaseSync(join(dir, 'projeto.sqlite'));
    db.exec('PRAGMA user_version = 3');
    db.close();
    expect(await semConsole(() => abrirComMigracao(raiz, id))).toMatchObject({ erro: 'versao-nova' });
    expect(existsSync(join(dir, ARQUIVO_TRAVA))).toBe(false);
    expect(existsSync(join(dir, 'backups'))).toBe(false);
  });

  test('abrirProjeto com só leitura pedida: conexão só de leitura com o motivo dado, sem trava', () => {
    const { raiz, dir } = copia();
    const p = aberto(abrirProjeto(raiz, id, { somenteLeitura: 'motivo de teste' }));
    expect(p.somenteLeitura).toBe(true);
    expect(p.motivo).toBe('motivo de teste');
    expect(p.trava).toBeNull();
    expect(existsSync(join(dir, ARQUIVO_TRAVA))).toBe(false);
    expect(() => p.banco.exec('CREATE TABLE prova_escrita (x)')).toThrow();
  });
});

describe('reconstrução com banco v1', () => {
  test('a cópia dos esquemas salvos leva atualizado_em: vazio do banco v1, o valor do v2', () => {
    const { dir } = copia();
    const v1 = abrirBanco(join(dir, 'projeto.sqlite'), { somenteLeitura: true });
    const novo = abrirBanco(join(propria, `vazio-${k++}.sqlite`));
    try {
      aplicarMigracoes(novo, 2);
      copiarEsquemas(v1, novo);
      expect(novo.prepare('SELECT nome, modo, conteudo, situacao, atualizado_em FROM esquema_agrupamento').all()).toEqual([
        { nome: 'Esquema salvo na Etapa 2', modo: 'agrupar', conteudo: ESQUEMA_SALVO, situacao: 'rascunho', atualizado_em: '' },
      ]);
      novo.exec("UPDATE esquema_agrupamento SET atualizado_em = '2026-11-29T12:00:00.000Z'");
      const outro = abrirBanco(join(propria, `vazio-${k++}.sqlite`));
      try {
        aplicarMigracoes(outro, 2);
        copiarEsquemas(novo, outro);
        expect(outro.prepare('SELECT atualizado_em FROM esquema_agrupamento').all()).toEqual([{ atualizado_em: '2026-11-29T12:00:00.000Z' }]);
      } finally {
        outro.fechar();
      }
    } finally {
      v1.fechar();
      novo.fechar();
    }
  });
});

// --- morte do processo ------------------------------------------------------------------------------------------

describe('morte do processo no meio da migração', { timeout: 180_000 }, () => {
  const AQUI = dirname(fileURLToPath(import.meta.url));
  const exigir = createRequire(import.meta.url);
  const FILHO = join(AQUI, 'migracoes-filho.ts');
  const tsx = pathToFileURL(exigir.resolve('tsx')).href;
  const cru = pathToFileURL(join(AQUI, 'importar-raw.mjs')).href;
  const argumentos = (marca: string, quando: string, dir: string) => ['--import', tsx, '--import', cru, FILHO, marca, quando, dir, id];

  /** Roda o filho até ele parar no ponto pedido (o arquivo de marca aparece) e o mata ali (SIGKILL; no Windows, TerminateProcess). */
  function rodarEMatar(quando: string, dir: string): Promise<void> {
    const marca = join(propria, `marca-${k++}`, 'parado');
    mkdirSync(dirname(marca), { recursive: true });
    const filho = spawn(process.execPath, argumentos(marca, quando, dir), { stdio: ['ignore', 'ignore', 'pipe'] });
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

  const NOMES = { backup: 'no backup antes-migracao', meio: 'no meio da transação', commit: 'logo antes do COMMIT', depois: 'logo depois de migrar' } as const;
  for (const quando of ['backup', 'meio', 'commit', 'depois'] as const) {
    test(`morto ${NOMES[quando]}: reabre v1 íntegro ou v2 íntegro, nunca pela metade; a abertura seguinte migra uma vez só`, async () => {
      const { raiz, dir } = copia();
      const b0 = abrirBanco(join(dir, 'projeto.sqlite'), { somenteLeitura: true });
      const antes = fotografar(b0);
      b0.fechar();
      const shaAntes = shaDoBanco(dir);

      await rodarEMatar(quando, dir);
      const diarioQuente = existsSync(join(dir, 'projeto.sqlite-journal'));
      if (quando === 'meio' || quando === 'commit') {
        expect(diarioQuente, 'a morte tem de pegar a transação aberta').toBe(true);
        expect(shaDoBanco(dir), 'o banco foi mexido pela metade (páginas derramadas antes do COMMIT)').not.toBe(shaAntes);
      }

      // a abertura para escrita desfaz o diário quente antes de qualquer outra coisa
      const p = aberto(abrirProjeto(raiz, id));
      expect(p.somenteLeitura).toBe(false);
      expect(existsSync(join(dir, 'projeto.sqlite-journal'))).toBe(false);
      integro(p.banco);
      if (quando === 'depois') {
        esperarV2Migrado(p.banco);
        esperarIntacto(p.banco, antes, true);
      } else {
        esperarV1(p.banco);
        esperarIntacto(p.banco, antes, false);
      }
      // o backup antes-migracao: completo quando a morte veio depois dele; nunca pela metade
      expect(backupsDoMotivo(dir, 'antes-migracao')).toHaveLength(quando === 'backup' ? 0 : 1);
      fechar(p);

      // a abertura seguinte, pelo caminho do programa: migra (se ainda v1) uma vez só
      const q = aberto(await abrirComMigracao(raiz, id));
      expect(q.somenteLeitura).toBe(false);
      esperarV2Migrado(q.banco);
      esperarIntacto(q.banco, antes, true);
      integro(q.banco);
      expect(conferirReconstrucao(dir, q.banco)).toEqual({ igual: true, diferencas: [] });
    });
  }

  test('o filho sem ponto de parada migra e termina (a mesma migração que os outros matam)', async () => {
    const { dir } = copia();
    const marca = join(propria, `marca-${k++}`, 'parado');
    const filho = spawn(process.execPath, argumentos(marca, 'nunca', dir), { stdio: ['ignore', 'ignore', 'pipe'] });
    let erro = '';
    filho.stderr.on('data', (d: Buffer) => (erro += String(d)));
    const codigo = await new Promise<number | null>((res) => filho.on('exit', (c) => res(c)));
    expect(codigo, erro.slice(0, 500)).toBe(0);
    expect(existsSync(marca)).toBe(false);
    const b = abrirBanco(join(dir, 'projeto.sqlite'), { somenteLeitura: true });
    try {
      esperarV2Migrado(b);
      integro(b);
    } finally {
      b.fechar();
    }
  });
});

