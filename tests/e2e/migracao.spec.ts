import { execFile } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import type { BackupInfo } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar, pacoteFicticio, pastaTemporaria } from './ajuda';

// Migração do banco v1 para a v2 pela interface (contrato 1.8, v1.8), com o preload real e o pacote fictício: o projeto
// instalado é rebaixado para a v1 com node:sqlite (sem `ator_info`, sem `esquema_agrupamento.atualizado_em`,
// `user_version = 1`) e reaberto. Abre para escrita, o banco fica v2, o backup "Antes de atualizar o banco" aparece em
// Salvamentos, e as gravações da abertura vêm depois da migração: o lote da sugestão de atores (com um ator fictício
// injetado por `SISTEMICA_SUGESTAO_ATORES`) e o esquema proposto, criado uma vez só.

const SUGESTAO = JSON.stringify({ 'Ana Exemplo': { pais: 'Brasil', tipo: 'pessoa' } });

type Linha = Record<string, string | number | null>;

test('banco v1 reaberto: migra para a v2, abre para escrita, com o backup antes-migracao, a sugestão e o esquema proposto', async () => {
  const primeira = await lancar({ pacote: await pacoteFicticio(), sugestaoAtores: SUGESTAO });
  const { dadosApp } = primeira;
  let idProjeto = '';
  try {
    await entrarNoProjeto(primeira.page, 'Pesquisador Teste');
    await expect(primeira.page.getByTestId('grade')).toBeVisible();
    // o backup de abertura sai logo depois de abrir para escrita; fechar espera por ele de qualquer jeito
    await expect.poll(() => primeira.page.evaluate(() => window.sistemica.backup.listar()).then((l) => (Array.isArray(l) ? l.length : 0))).toBe(1);
    idProjeto = readdirSync(join(dadosApp, 'projetos'))[0]!;
  } finally {
    await primeira.app.close();
  }

  // o projeto volta a ser um banco da Etapa 2 (v1)
  const arquivo = join(dadosApp, 'projetos', idProjeto, 'projeto.sqlite');
  const { DatabaseSync } = await import('node:sqlite');
  let db = new DatabaseSync(arquivo);
  try {
    expect((db.prepare('PRAGMA user_version').get() as Linha).user_version).toBe(2);
    db.exec('DROP TABLE ator_info');
    db.exec('ALTER TABLE esquema_agrupamento DROP COLUMN atualizado_em');
    db.exec('PRAGMA user_version = 1');
  } finally {
    db.close();
  }

  const segunda = await lancar({ dadosApp, sugestaoAtores: SUGESTAO });
  const { page } = segunda;
  try {
    await entrarNoProjeto(page, 'Pesquisador Teste');
    await expect(page.getByTestId('grade')).toBeVisible();
    // aberto para escrita: sem a faixa de só leitura, e criar ponto está ligado
    await expect(page.getByTestId('faixa-so-leitura')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Criar ponto de salvamento', exact: true })).toBeEnabled();

    // Salvamentos: o backup antes-migracao, com o motivo em português e protegido
    await page.getByRole('tab', { name: 'Histórico', exact: true }).click();
    await expect(page.getByTestId('salvamentos')).toBeVisible();
    const migracao = page.locator('[data-testid=backup][data-motivo=antes-migracao]');
    await expect(async () => {
      await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
      await expect(migracao).toHaveCount(1, { timeout: 1000 });
    }).toPass({ timeout: 30_000 });
    await expect(migracao).toContainText('Antes de atualizar o banco');
    await expect(migracao).toContainText('Sim');

    // pelos canais: a sugestão do ator fictício e o esquema proposto
    const atores = await page.evaluate(() => window.sistemica.atores.listar());
    expect(atores).toContainEqual({ ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao', comSugestao: true });
    const esquemas = await page.evaluate(() => window.sistemica.esquema.listar());
    expect(Array.isArray(esquemas) ? esquemas.map((e) => e.nome) : esquemas).toEqual(['Proposta do especialista']);
    // o backup de abertura vem depois de tudo: espera por ele antes de fechar
    await expect.poll(() => page.evaluate(() => window.sistemica.backup.listar()).then((l) => (Array.isArray(l) ? l.filter((b) => b.motivo === 'abertura').length : 0))).toBe(2);
  } finally {
    await segunda.app.close();
  }

  db = new DatabaseSync(arquivo, { readOnly: true });
  try {
    expect((db.prepare('PRAGMA user_version').get() as Linha).user_version).toBe(2);
    const lotes = db.prepare('SELECT n, autor, descricao FROM lote ORDER BY n').all() as Linha[];
    const n = (pred: (l: Linha) => boolean) => lotes.filter(pred).map((l) => l.n as number);
    const migracao = n((l) => l.descricao === 'Atualização do banco para a versão 2');
    const sugestoes = n((l) => /^Sugestão de atores \(versão \d+\.\d+\.\d+\)$/.test(String(l.descricao)));
    const propostos = n((l) => String(l.descricao).startsWith('Esquema proposto criado'));
    expect(migracao).toHaveLength(1);
    // a primeira abertura gravou a sugestão e o proposto; depois da migração (ator_info nova e vazia), a sugestão volta,
    // e o proposto não (o evento esquema.propor já existe)
    expect(sugestoes).toHaveLength(2);
    expect(sugestoes[1]!).toBeGreaterThan(migracao[0]!);
    expect(propostos).toHaveLength(1);
    expect(propostos[0]!).toBeLessThan(migracao[0]!);
    for (const l of lotes.filter((x) => [...migracao, ...sugestoes, ...propostos].includes(x.n as number))) expect(l.autor).toBe('programa');
    expect(db.prepare("SELECT count(*) AS n FROM evento WHERE tipo = 'esquema.propor'").get()).toEqual({ n: 1 });
    expect(db.prepare('SELECT ator, pais, tipo, fonte FROM ator_info').all()).toEqual([{ ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao' }]);
    expect(db.prepare('SELECT nome, situacao, atualizado_em FROM esquema_agrupamento').all()).toEqual([{ nome: 'Proposta do especialista', situacao: 'rascunho', atualizado_em: '' }]);
  } finally {
    db.close();
  }
});

// Carry da Tarefa 2b: um banco v1 de verdade, criado pelo caminho da Etapa 2 (`criarBancoDaOrigem(..., 1)`, sem nenhuma
// gravação da Etapa 3), aberto uma vez pelo Electron. Numa só abertura, nesta ordem: o backup antes-migracao, a
// migração, o lote da sugestão de atores, o esquema proposto e o backup de abertura.
test('banco v1 criado como na Etapa 2: numa só abertura, migração, sugestão, proposta e backup, nessa ordem', async () => {
  const dadosApp = pastaTemporaria('sistemica-e2e-dados-v1-');
  const raiz = join(dadosApp, 'projetos');
  mkdirSync(raiz, { recursive: true });
  const exigir = createRequire(__filename);
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['--import', pathToFileURL(exigir.resolve('tsx')).href, '--import', pathToFileURL(join(__dirname, '..', 'unit', 'main', 'importar-raw.mjs')).href, join(__dirname, 'fazer-projeto-v1.ts'), await pacoteFicticio(), raiz],
    { timeout: 120_000 },
  );
  const idProjeto = stdout.trim();
  const arquivo = join(raiz, idProjeto, 'projeto.sqlite');
  const { DatabaseSync } = await import('node:sqlite');
  let db = new DatabaseSync(arquivo, { readOnly: true });
  try {
    expect((db.prepare('PRAGMA user_version').get() as Linha).user_version).toBe(1);
    expect(db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name = 'ator_info'").get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT count(*) AS n FROM lote').get()).toEqual({ n: 1 });
  } finally {
    db.close();
  }

  const { app, page } = await lancar({ dadosApp, sugestaoAtores: SUGESTAO });
  let backups: BackupInfo[] = [];
  try {
    await entrarNoProjeto(page, 'Pesquisador Teste');
    await expect(page.getByTestId('grade')).toBeVisible();
    await expect(page.getByTestId('faixa-so-leitura')).toHaveCount(0);
    await expect
      .poll(async () => {
        const l = await page.evaluate(() => window.sistemica.backup.listar());
        backups = Array.isArray(l) ? l : [];
        return backups.map((b) => b.motivo).sort();
      })
      .toEqual(['abertura', 'antes-migracao']);
    const atores = await page.evaluate(() => window.sistemica.atores.listar());
    expect(atores).toContainEqual({ ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao', comSugestao: true });
    const esquemas = await page.evaluate(() => window.sistemica.esquema.listar());
    expect(Array.isArray(esquemas) ? esquemas.map((e) => e.nome) : esquemas).toEqual(['Proposta do especialista']);
  } finally {
    await app.close();
  }

  db = new DatabaseSync(arquivo, { readOnly: true });
  try {
    expect((db.prepare('PRAGMA user_version').get() as Linha).user_version).toBe(2);
    const lotes = db.prepare('SELECT n, autor, descricao FROM lote ORDER BY n').all() as Linha[];
    // o lote de projeto.criar e os três da abertura, um de cada, nesta ordem
    expect(lotes).toHaveLength(4);
    expect(lotes[1]!.descricao).toBe('Atualização do banco para a versão 2');
    expect(String(lotes[2]!.descricao)).toMatch(/^Sugestão de atores \(versão \d+\.\d+\.\d+\)$/);
    expect(String(lotes[3]!.descricao)).toMatch(/^Esquema proposto criado/);
    for (const l of lotes.slice(1)) expect(l.autor).toBe('programa');
    const eventoDe = (n: number) => (db.prepare('SELECT max(n) AS e FROM evento WHERE lote = ?').get(n) as { e: number }).e;
    const tipos = db.prepare('SELECT tipo FROM evento ORDER BY n').all() as { tipo: string }[];
    expect(tipos.map((t) => t.tipo)).toEqual(['projeto.criar', 'projeto.migrar', 'ator.classificar', 'esquema.propor']);
    // o backup antes-migracao guarda o banco de antes (só o evento 1); o de abertura, o banco com tudo gravado
    const antes = backups.find((b) => b.motivo === 'antes-migracao')!;
    const abertura = backups.find((b) => b.motivo === 'abertura')!;
    expect(antes.evento).toBe(1);
    expect(antes.protegido).toBe(true);
    expect(abertura.evento).toBe(eventoDe(lotes[3]!.n as number));
    expect(antes.criadoEm <= abertura.criadoEm).toBe(true);
    expect(db.prepare('SELECT ator, pais, tipo, fonte FROM ator_info').all()).toEqual([{ ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao' }]);
  } finally {
    db.close();
  }
});
