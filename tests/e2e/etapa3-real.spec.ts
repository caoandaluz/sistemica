import { cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { BackupInfo, LinhaTabela } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar, pastaTemporaria } from './ajuda';
import { conferirTempo } from './tempo';

// Medidas da Etapa 3 com os dados reais (Tarefa 10, Step 1). Rodam só localmente e sempre numa pasta de dados
// temporária; só imprimem tempos e contagens, nunca texto de comentário, de categoria ou de ator.
// - SISTEMICA_PACOTE_REAL: o pacote real. Cada tela da Etapa 3 (Painel, Tabelas e gráficos, janelas laterais, Agrupar)
//   fica pronta em até 1 s, e cada troca de recorte em até 300 ms.
// - SISTEMICA_PROJETO_V1: a pasta de um projeto instalado pela Etapa 2 (banco v1), fora do repositório e fora da pasta
//   de projetos do programa instalado. O teste copia a pasta para os dados temporários e abre a cópia para escrita: a
//   migração, a sugestão de atores, o esquema proposto e os backups, com os tempos.
const PACOTE = process.env.SISTEMICA_PACOTE_REAL;
const PROJETO_V1 = process.env.SISTEMICA_PROJETO_V1;

type Alvo = string | { tab: string };
type Espera = { existe: string } | { muda: string };

/**
 * Clica e espera o efeito pintado (dois quadros), devolvendo os milissegundos. `existe`: um seletor que passa a existir;
 * `muda`: os elementos do seletor (aria-label, ou o texto) ficam diferentes do que eram antes do clique.
 */
async function medir(page: Page, alvo: Alvo, espera: Espera): Promise<number> {
  return page.evaluate(
    async ({ alvo: a, espera: e }) => {
      const botao =
        typeof a === 'string'
          ? document.querySelector<HTMLElement>(a)
          : ([...document.querySelectorAll<HTMLElement>('[role=tablist][aria-label="Telas"] [role=tab]')].find((b) => b.textContent === a.tab) ?? null);
      if (!botao) throw new Error('alvo do clique não encontrado');
      const marcas = (s: string) => [...document.querySelectorAll(s)].map((x) => x.getAttribute('aria-label') ?? x.textContent).join('|');
      const antes = 'muda' in e ? marcas(e.muda) : '';
      const pronto = () => ('existe' in e ? document.querySelector(e.existe) !== null : marcas(e.muda) !== antes && marcas(e.muda) !== '');
      const t0 = performance.now();
      botao.click();
      while (!pronto()) {
        if (performance.now() - t0 > 20_000) throw new Error('não ficou pronto');
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      return performance.now() - t0;
    },
    { alvo, espera },
  );
}

const radio = (v: string, dentro = '') => `${dentro}[data-testid=barra-recorte] input[type=radio][value="${v}"]`;
const caixaR17 = (dentro = '') => `${dentro}[data-testid=barra-recorte] input[type=checkbox]`;
const lateral = (aria: string) => `nav[aria-label="Painéis laterais"] button[aria-label="${aria}"]`;

/** As cinco trocas de recorte (Laje, Eduardo, os dois, sem R17, com R17), cada uma esperando `muda` mudar. */
async function trocasDeRecorte(page: Page, tempos: Record<string, number>, prefixo: string, muda: string, dentro = ''): Promise<void> {
  tempos[`${prefixo}: recorte Laje`] = await medir(page, radio('L', dentro), { muda });
  tempos[`${prefixo}: recorte Eduardo`] = await medir(page, radio('E', dentro), { muda });
  tempos[`${prefixo}: recorte os dois`] = await medir(page, radio('ambos', dentro), { muda });
  tempos[`${prefixo}: recorte sem R17`] = await medir(page, caixaR17(dentro), { muda });
  tempos[`${prefixo}: recorte com R17`] = await medir(page, caixaR17(dentro), { muda });
}

test('etapa 3 real: cada tela em até 1 s e cada troca de recorte em até 300 ms', async () => {
  test.skip(!PACOTE || !existsSync(PACOTE), 'sem SISTEMICA_PACOTE_REAL');
  test.setTimeout(600_000);
  const { app, page } = await lancar({ pacote: PACOTE! });
  try {
    await entrarNoProjeto(page, 'Pesquisador Teste');
    await expect(page.getByTestId('grade')).toBeVisible();
    const linhas = (await page.evaluate(() => window.sistemica.tabela.obter())) as LinhaTabela[];
    console.log(`comentários: ${linhas.length} (L ${linhas.filter((l) => l.video === 'L').length}, E ${linhas.filter((l) => l.video === 'E').length})`);
    expect(linhas.length).toBe(4335);
    const agoraNao = page.getByRole('button', { name: 'Agora não' });
    if (await agoraNao.isVisible()) await agoraNao.click();
    const tempos: Record<string, number> = {};
    const telas: string[] = [];

    // ---- Painel: a primeira vez inclui o índice do recorte ----
    tempos['Painel'] = await medir(page, { tab: 'Painel' }, { existe: 'section[aria-label="Supercategorias"] svg.grafico-svg' });
    telas.push('Painel');
    await trocasDeRecorte(page, tempos, 'Painel', '[data-testid=painel] [data-testid^=cartao-painel-] [data-testid=valor], section[aria-label="Supercategorias"] svg.grafico-svg [role=button]');

    // ---- Tabelas e gráficos: cada análise ----
    // [id, título, tem tabela, tem gráfico]: pronta quando o gráfico (ou, sem gráfico, a tabela) está na tela
    const analises: [string, string, boolean, boolean][] = [
      ['categoria-video', 'Categoria × vídeo', true, true],
      ['categoria-posicao', 'Categoria × posição', true, true],
      ['categoria-ironia', 'Categoria × ironia', true, false],
      ['categoria-camada', 'Categoria × camada', true, false],
      ['super-video', 'Supercategoria × vídeo', true, true],
      ['coocorrencia', 'Coocorrência de categorias', false, true],
      ['atores-pais', 'Atores por país', true, false],
      ['origem-video', 'Origem por vídeo', true, true],
      ['contagem', 'Categorias por comentário', true, true],
    ];
    // a primeira análise (categoria × vídeo) ao abrir a aba
    tempos['Tabelas e gráficos: abrir a aba'] = await medir(page, { tab: 'Tabelas e gráficos' }, { existe: 'section[aria-label="Categoria × vídeo"] table[data-testid=tg-tabela]' });
    telas.push('Tabelas e gráficos: abrir a aba');
    for (const a of analises.slice(1)) {
      const nome = `Tabelas e gráficos: ${a[1]}`;
      tempos[nome] = await medir(page, `[data-testid=indice-${a[0]}]`, { existe: a[3] ? `section[aria-label="${a[1]}"] svg.grafico-svg` : `section[aria-label="${a[1]}"] table[data-testid=tg-tabela]` });
      telas.push(nome);
    }
    // recorte com a análise mais pesada na tela (a matriz)
    await page.locator('[data-testid=indice-coocorrencia]').click();
    await expect(page.locator('section[aria-label="Coocorrência de categorias"] svg.grafico-svg')).toBeVisible();
    await trocasDeRecorte(page, tempos, 'Coocorrência', 'section[aria-label="Coocorrência de categorias"] svg.grafico-svg [role=button]');

    // ---- janelas laterais (abertas sobre o Painel) ----
    await page.getByRole('tab', { name: 'Painel', exact: true }).click();
    await expect(page.getByTestId('painel')).toBeVisible();
    const janelas: [string, string, string?][] = [
      ['Bolhas', 'bolhas'],
      ['L × E', 'lxe'],
      ['Posição', 'posicao'],
      ['Origem', 'origem'],
      ['Datas', 'datas'],
      ['Vídeo', 'video'],
      ['Juntos', 'juntos'],
      ['Atores', 'atores', '[data-testid=janela-atores] [data-testid=atores-tabela]'],
    ];
    for (const [aria, id, espera] of janelas) {
      tempos[`Janela ${aria}`] = await medir(page, lateral(aria), { existe: espera ?? `[data-testid=janela-${id}] svg.grafico-svg` });
      telas.push(`Janela ${aria}`);
    }
    await page.locator(lateral('Bolhas')).click();
    await expect(page.locator('[data-testid=janela-bolhas] svg.grafico-svg')).toBeVisible();
    await trocasDeRecorte(page, tempos, 'Bolhas', '[data-testid=janela-bolhas] svg.grafico-svg [role=button]');

    // ---- Agrupar ----
    tempos['Janela Agrupar'] = await medir(page, lateral('Agrupar'), { existe: '[data-testid=janela-agrupar] [data-testid=agrupar-listbox] [role=option]' });
    telas.push('Janela Agrupar');
    await trocasDeRecorte(page, tempos, 'Agrupar', '[data-testid=janela-agrupar] [data-testid=agrupar-listbox] [role=option]', '[data-testid=janela-agrupar] ');

    console.log('TEMPOS DA ETAPA 3 (dados reais):', JSON.stringify(Object.fromEntries(Object.entries(tempos).map(([k, v]) => [k, Math.round(v)]))));
    for (const k of telas) conferirTempo(k, tempos[k]!, 1000);
    for (const k of Object.keys(tempos).filter((x) => x.includes(': recorte '))) conferirTempo(k, tempos[k]!, 300);
  } finally {
    await app.close();
  }
});

test('etapa 3 real: projeto da Etapa 2 (banco v1) aberto para escrita é migrado, com sugestão, proposta e backups', async () => {
  test.skip(!PROJETO_V1 || !existsSync(join(PROJETO_V1, 'projeto.sqlite')), 'sem SISTEMICA_PROJETO_V1');
  test.setTimeout(600_000);
  const dadosApp = pastaTemporaria('sistemica-e2e-dados-v1-real-');
  const id = basename(PROJETO_V1!);
  const pasta = join(dadosApp, 'projetos', id);
  // a cópia preserva as datas (instalacao.json confere o tamanho e a data dos vídeos)
  cpSync(PROJETO_V1!, pasta, { recursive: true, preserveTimestamps: true });
  const arquivo = join(pasta, 'projeto.sqlite');
  const { DatabaseSync } = await import('node:sqlite');
  type Linha = Record<string, string | number | null>;
  let db = new DatabaseSync(arquivo, { readOnly: true });
  let lotesAntes = 0;
  let eventosAntes = 0;
  try {
    expect((db.prepare('PRAGMA user_version').get() as Linha).user_version).toBe(1);
    lotesAntes = (db.prepare('SELECT count(*) AS n FROM lote').get() as { n: number }).n;
    eventosAntes = (db.prepare('SELECT max(n) AS n FROM evento').get() as { n: number }).n;
  } finally {
    db.close();
  }
  const backupsAntes = readdirSync(join(pasta, 'backups')).filter((n) => n.endsWith('.json')).length;
  console.log(`antes: user_version 1, ${lotesAntes} lote(s), último evento ${eventosAntes}, ${backupsAntes} backup(s)`);

  const { app, page } = await lancar({ dadosApp });
  let backups: BackupInfo[] = [];
  let ms = 0;
  try {
    // o nome, e então o projeto instalado na lista do Início
    const campo = page.getByLabel('Seu nome');
    await expect(campo).toBeVisible({ timeout: 60_000 });
    await campo.fill('Pesquisador Teste');
    await page.getByRole('button', { name: 'Continuar' }).click();
    const projeto = page.getByRole('button', { name: /Laje e Eduardo/ }).first();
    await expect(projeto).toBeVisible({ timeout: 60_000 });
    const t0 = Date.now();
    await projeto.click();
    await page.locator('[data-testid=linha]').first().waitFor({ timeout: 120_000 });
    ms = Date.now() - t0;
    await expect(page.getByTestId('faixa-so-leitura')).toHaveCount(0);
    await expect
      .poll(
        async () => {
          const l = await page.evaluate(() => window.sistemica.backup.listar());
          backups = Array.isArray(l) ? l : [];
          return ['antes-migracao', 'abertura'].every((m) => backups.filter((b) => b.motivo === m).length === (m === 'abertura' ? backupsAntes + 1 : 1));
        },
        { timeout: 60_000 },
      )
      .toBe(true);
    const esquemas = await page.evaluate(() => window.sistemica.esquema.listar());
    expect(Array.isArray(esquemas) ? esquemas.map((e) => e.nome) : esquemas).toEqual(['Proposta do especialista']);
    const atores = await page.evaluate(() => window.sistemica.atores.listar());
    const fontes = Array.isArray(atores) ? atores.reduce<Record<string, number>>((m, a) => ({ ...m, [a.fonte]: (m[a.fonte] ?? 0) + 1 }), {}) : {};
    console.log(`atores por fonte depois de abrir: ${JSON.stringify(fontes)}`);
  } finally {
    await app.close();
  }

  db = new DatabaseSync(arquivo, { readOnly: true });
  try {
    expect((db.prepare('PRAGMA user_version').get() as Linha).user_version).toBe(2);
    const novos = db.prepare('SELECT n, autor, criado_em, descricao FROM lote WHERE n > ? ORDER BY n').all(lotesAntes) as Linha[];
    expect(novos).toHaveLength(3);
    expect(novos[0]!.descricao).toBe('Atualização do banco para a versão 2');
    const versao = (JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8')) as { version: string }).version;
    expect(String(novos[1]!.descricao)).toBe(`Sugestão de atores (versão ${versao})`);
    expect(String(novos[2]!.descricao)).toMatch(/^Esquema proposto criado/);
    for (const l of novos) expect(l.autor).toBe('programa');
    const nEventos = (lote: number) => (db.prepare('SELECT count(*) AS n FROM evento WHERE lote = ?').get(lote) as { n: number }).n;
    const sugeridos = nEventos(novos[1]!.n as number);
    const infos = db.prepare('SELECT fonte, count(*) AS n FROM ator_info GROUP BY fonte').all() as Linha[];
    const proposto = db.prepare('SELECT conteudo FROM esquema_agrupamento').all() as { conteudo: string }[];
    const grupos = (JSON.parse(proposto[0]!.conteudo) as { grupos: unknown[] }).grupos.length;
    const antes = backups.find((b) => b.motivo === 'antes-migracao')!;
    const abertura = backups.filter((b) => b.motivo === 'abertura').sort((x, y) => (x.criadoEm < y.criadoEm ? 1 : -1))[0]!;
    expect(antes.evento).toBe(eventosAntes);
    expect(antes.protegido).toBe(true);
    const ultimo = (db.prepare('SELECT max(n) AS n FROM evento').get() as { n: number }).n;
    expect(abertura.evento).toBe(ultimo);
    expect(antes.criadoEm <= abertura.criadoEm).toBe(true);
    const migrar = Date.parse(String(novos[0]!.criado_em));
    const propor = Date.parse(String(novos[2]!.criado_em));
    console.log(
      `depois: user_version 2; lotes novos: migração, sugestão (${sugeridos} atores), proposta (${grupos} grupos); ator_info ${JSON.stringify(infos)}; ` +
        `backup antes-migracao (evento ${antes.evento}, ${antes.bytes} bytes, protegido) e de abertura (evento ${abertura.evento}); ` +
        `da migração ao proposto gravado: ${propor - migrar} ms; do clique no projeto à primeira linha da Tabela: ${ms} ms`,
    );
    // a migração acontece uma vez por projeto (dois backups, a migração e as gravações da abertura): teto de 5 s; a
    // abertura de todo dia segue com as metas da Etapa 2
    conferirTempo('do clique no projeto v1 à primeira linha da Tabela (com a migração)', ms, 5000);
  } finally {
    db.close();
  }
});
