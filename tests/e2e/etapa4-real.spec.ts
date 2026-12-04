import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { AnaliseImportacao, Progresso } from '../../src/compartilhado/tipos';
import { ROTULO_ESTADO } from '../../src/compartilhado/rotulos';
import { entrarNoProjeto, lancar, pastaTemporaria } from './ajuda';
import { conferirTempo } from './tempo';

// Medidas da Etapa 4 com os dados reais (Tarefa 17, Step 3). Rodam só localmente, sempre numa pasta de dados
// temporária, e só imprimem tempos, tamanhos e contagens: nunca texto de comentário, de código ou de ator.
// - SISTEMICA_PACOTE_REAL: o pacote real. Exporta xlsx, csv, ods, QDPX e o pacote (tempos, tamanhos, atraso do laço);
//   reimporta o xlsx sem mudança (zero itens) e com uma célula mudada (um item); analisa o QDPX exportado (zero itens);
//   confere a reconstrução; abre o Histórico e o Livro; reabre o pacote exportado numa pasta de dados vazia.
// - SISTEMICA_REAL_GUARDAR (opcional, uma pasta fora do repositório): guarda ali o xlsx e o ods exportados, para a
//   conferência no LibreOffice (feita à parte, só com contagens). Quem roda apaga a pasta depois.
const PACOTE = process.env.SISTEMICA_PACOTE_REAL;
const GUARDAR = process.env.SISTEMICA_REAL_GUARDAR;

type Janela = Window & { __progressos?: Progresso[]; __resposta?: unknown; __ouvindo?: boolean };
type Medida = { ms: number; janelaCopia: number; atrasoNaCopia: number; atraso: number; resposta: unknown };

const atrasoLaco = (app: ElectronApplication) => app.evaluate(() => (globalThis as { __sistemicaAtrasoLaco?: number }).__sistemicaAtrasoLaco ?? -1);

/**
 * Roda uma chamada longa do preload (`chamada`, pelo nome; ver a lista abaixo) e mede o
 * tempo até a resposta, a janela até o primeiro progresso com total (a cópia instantânea) e o atraso máximo do laço do
 * principal fora dessa janela.
 */
async function medir(app: ElectronApplication, page: Page, chamada: string): Promise<Medida> {
  await page.evaluate(() => {
    const w = window as Janela;
    w.__progressos = [];
    w.__resposta = undefined;
    if (w.__ouvindo) return;
    w.__ouvindo = true;
    window.sistemica.tarefa.aoProgresso((p) => w.__progressos!.push(p));
  });
  await atrasoLaco(app); // zera a medida
  const t0 = Date.now();
  await page.evaluate((c) => {
    const w = window as Janela;
    const s = window.sistemica;
    // sem eval na página (CSP): a chamada vem por nome
    const chamadas: Record<string, () => Promise<unknown>> = {
      xlsx: () => s.exportar.planilha({ formato: 'xlsx' }),
      csv: () => s.exportar.planilha({ formato: 'csv' }),
      ods: () => s.exportar.planilha({ formato: 'ods' }),
      qdpx: () => s.exportar.qdpx(),
      pacote: () => s.projeto.exportarPacote({ comVideos: false }),
      'analisar-xlsx': () => s.importar.analisar({ formato: 'xlsx' }),
      'analisar-qdpx': () => s.importar.analisar({ formato: 'qdpx' }),
      reconstruir: () => s.reconstruir.conferir(),
    };
    void chamadas[c]!().then((r) => (w.__resposta = r), (e: Error) => (w.__resposta = { rejeitou: e.message }));
  }, chamada);
  const comecou = () =>
    page.evaluate(() => {
      const w = window as Janela;
      return (w.__progressos ?? []).some((p) => p.total !== null) || w.__resposta !== undefined;
    });
  await expect.poll(comecou, { timeout: 180_000, intervals: [10] }).toBe(true);
  const janelaCopia = Date.now() - t0;
  const atrasoNaCopia = await atrasoLaco(app); // ler zera: daqui em diante, fora da janela da cópia
  let atraso = 0;
  let resposta: unknown;
  for (;;) {
    resposta = await page.evaluate(() => (window as Janela).__resposta);
    atraso = Math.max(atraso, await atrasoLaco(app));
    if (resposta !== undefined) break;
    expect(Date.now() - t0).toBeLessThan(600_000);
    await page.waitForTimeout(50);
  }
  return { ms: Date.now() - t0, janelaCopia, atrasoNaCopia, atraso, resposta };
}

/** O arquivo novo na pasta (o único que não estava em `antes`). */
function novo(pasta: string, antes: Set<string>): string {
  const n = readdirSync(pasta).filter((a) => !antes.has(a) && !a.endsWith('.parcial'));
  expect(n).toHaveLength(1);
  antes.add(n[0]!);
  return join(pasta, n[0]!);
}

const mib = (arquivo: string) => (statSync(arquivo).size / 1024 / 1024).toFixed(1);

/** Abre uma aba e espera os seletores, medindo do clique ao desenho (dois quadros depois). */
async function abrirAba(page: Page, aba: string, prontos: string[]): Promise<number> {
  return page.evaluate(
    async ({ aba: a, prontos: s }) => {
      const botao = [...document.querySelectorAll<HTMLElement>('[role=tab]')].find((b) => b.textContent === a);
      if (!botao) throw new Error('aba não encontrada');
      const t0 = performance.now();
      botao.click();
      while (!s.every((x) => document.querySelector(x) !== null)) {
        if (performance.now() - t0 > 30_000) throw new Error('a aba não ficou pronta');
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      return performance.now() - t0;
    },
    { aba, prontos },
  );
}

test('etapa 4 real: exportar, reimportar, QDPX, reconstruir, Histórico, Livro e pacote numa pasta de dados vazia', async () => {
  test.skip(!PACOTE || !existsSync(PACOTE), 'sem SISTEMICA_PACOTE_REAL');
  test.setTimeout(1_800_000);
  const pasta = pastaTemporaria('sistemica-e2e-real4-saida-');
  const entrada = pastaTemporaria('sistemica-e2e-real4-entrada-');
  const xlsxEntrada = join(entrada, 'planilha.xlsx');
  const qdpxEntrada = join(entrada, 'volta.qdpx');
  const antes = new Set<string>();
  const linhaTempo: string[] = [];
  const registrar = (s: string) => {
    linhaTempo.push(s);
    console.log(`[real] ${s}`);
  };

  const primeira = await lancar({ pacote: PACOTE!, exportarPara: pasta, importarDe: xlsxEntrada });
  let tabela: unknown;
  let zip = '';
  let xlsx = '';
  let qdpx = '';
  try {
    const { app, page } = primeira;
    await entrarNoProjeto(page, 'Pesquisador Teste');
    await expect(page.getByTestId('grade')).toBeVisible();
    const agoraNao = page.getByRole('button', { name: 'Agora não' });
    if (await agoraNao.isVisible()) await agoraNao.click();
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    tabela = await page.evaluate(() => window.sistemica.tabela.obter());
    registrar(`comentários: ${(tabela as unknown[]).length}`);

    // ---- exportações ----
    for (const formato of ['xlsx', 'csv', 'ods'] as const) {
      const m = await medir(app, page, formato);
      expect(m.resposta).toEqual({ ok: true });
      const arq = novo(pasta, antes);
      if (formato === 'xlsx') xlsx = arq;
      if (GUARDAR && formato !== 'csv') {
        mkdirSync(GUARDAR, { recursive: true });
        copyFileSync(arq, join(GUARDAR, `real.${formato}`));
      }
      registrar(`exportar ${formato}: ${m.ms} ms, ${mib(arq)} MiB; cópia ${m.janelaCopia} ms (atraso nela ${m.atrasoNaCopia} ms); atraso fora ${m.atraso} ms`);
      conferirTempo(`real: exportar ${formato}`, m.ms, 20_000);
      conferirTempo(`real: atraso do laço fora da cópia (${formato})`, m.atraso, 100);
    }
    {
      const m = await medir(app, page, 'qdpx');
      expect(m.resposta).toEqual({ ok: true });
      qdpx = novo(pasta, antes);
      registrar(`exportar QDPX: ${m.ms} ms, ${mib(qdpx)} MiB; cópia ${m.janelaCopia} ms (atraso nela ${m.atrasoNaCopia} ms); atraso fora ${m.atraso} ms`);
      conferirTempo('real: atraso do laço fora da cópia (QDPX)', m.atraso, 100);
    }
    {
      const m = await medir(app, page, 'pacote');
      expect(m.resposta).toEqual({ ok: true });
      zip = novo(pasta, antes);
      registrar(`exportar o pacote sem vídeos: ${m.ms} ms, ${mib(zip)} MiB; cópia ${m.janelaCopia} ms (atraso nela ${m.atrasoNaCopia} ms); atraso fora ${m.atraso} ms`);
      conferirTempo('real: atraso do laço fora da cópia (pacote)', m.atraso, 100);
    }

    // ---- reimportar o xlsx: sem mudança, zero itens; uma célula mudada, um item ----
    copyFileSync(xlsx, xlsxEntrada);
    {
      const m = await medir(app, page, 'analisar-xlsx');
      const a = m.resposta as AnaliseImportacao;
      expect(a).toMatchObject({ formato: 'xlsx', erros: [] });
      registrar(`analisar o xlsx sem mudança: ${m.ms} ms; itens ${a.itens.length}, avisos ${a.avisos.length}, erros ${a.erros.length}; atraso fora ${m.atraso} ms`);
      expect(a.itens).toEqual([]);
      conferirTempo('real: analisar o xlsx', m.ms, 15_000);
      conferirTempo('real: atraso do laço fora da cópia (análise do xlsx)', m.atraso, 100);
      await page.evaluate((id) => window.sistemica.importar.descartar({ idAnalise: id }), a.idAnalise);
    }
    {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(xlsx);
      const ws = wb.getWorksheet('Comentários')!;
      let col = 0;
      ws.getRow(1).eachCell((c, i) => void (c.value === 'Estado de revisão' && !col && (col = i)));
      expect(col).toBeGreaterThan(0);
      const atual = ws.getCell(2, col).value;
      ws.getCell(2, col).value = atual === ROTULO_ESTADO.analisar ? ROTULO_ESTADO.confiavel : ROTULO_ESTADO.analisar;
      writeFileSync(xlsxEntrada, Buffer.from(await wb.xlsx.writeBuffer()));
      const m = await medir(app, page, 'analisar-xlsx');
      const a = m.resposta as AnaliseImportacao;
      registrar(`analisar o xlsx com uma célula mudada: ${m.ms} ms; itens ${a.itens.length}, avisos ${a.avisos.length}, erros ${a.erros.length}`);
      expect(a.erros).toEqual([]);
      expect(a.itens).toHaveLength(1);
      expect(a.itens[0]!.id).toMatch(/:estado$/);
      await page.evaluate((id) => window.sistemica.importar.descartar({ idAnalise: id }), a.idAnalise);
    }

    // ---- reconstruir: conferir com a origem ----
    {
      const m = await medir(app, page, 'reconstruir');
      const r = m.resposta as { igual: boolean; diferencas: unknown[] };
      registrar(`reconstruir conferir: ${m.ms} ms; igual ${r.igual}, diferenças ${r.diferencas.length}; cópia ${m.janelaCopia} ms; atraso fora ${m.atraso} ms`);
      expect(r).toEqual({ igual: true, diferencas: [] });
      conferirTempo('real: atraso do laço fora da cópia (reconstruir)', m.atraso, 100);
    }

    // ---- Histórico e Livro ----
    const hist = await abrirAba(page, 'Histórico', ['[data-testid=lote] [data-testid=evento]']);
    const nLotes = await page.getByTestId('lote').count();
    registrar(`Histórico: ${Math.round(hist)} ms até o primeiro lote desenhado (${nLotes} lotes na página)`);
    conferirTempo('real: Histórico, primeira página', hist, 300);
    const livro = await abrirAba(page, 'Livro de códigos', ['[data-testid=livro-codigo]', '[data-testid=livro-regra]', '[data-testid=livro-exemplo]']);
    registrar(`Livro: ${Math.round(livro)} ms até códigos, regras e exemplos`);
    conferirTempo('real: Livro de códigos', livro, 1000);
  } finally {
    await primeira.app.close();
  }

  // ---- o QDPX exportado, analisado de volta sem mudança: zero itens ----
  copyFileSync(qdpx, qdpxEntrada);
  const segunda = await lancar({ dadosApp: primeira.dadosApp, importarDe: qdpxEntrada });
  try {
    const { app, page } = segunda;
    await entrarNoProjeto(segunda.page, 'Pesquisador Teste');
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    const m = await medir(app, page, 'analisar-qdpx');
    const a = m.resposta as AnaliseImportacao;
    registrar(`analisar o QDPX sem mudança: ${m.ms} ms; itens ${a.itens.length}, avisos ${a.avisos.length}, erros ${a.erros.length}; atraso fora ${m.atraso} ms`);
    expect(a).toMatchObject({ formato: 'qdpx', itens: [], erros: [] });
    conferirTempo('real: analisar o QDPX', m.ms, 15_000);
    conferirTempo('real: atraso do laço fora da cópia (análise do QDPX)', m.atraso, 100);
  } finally {
    await segunda.app.close();
  }

  // ---- o pacote exportado, aberto numa pasta de dados vazia ("outro computador") ----
  const terceira = await lancar({ pacote: zip });
  try {
    const { app, page } = terceira;
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    await atrasoLaco(app);
    const t0 = Date.now();
    await page.evaluate(() => {
      const w = window as Janela;
      w.__resposta = undefined;
      void window.sistemica.projeto.abrirPacote().then((r) => (w.__resposta = r), (e: Error) => (w.__resposta = { rejeitou: e.message }));
    });
    let atraso = 0;
    let resposta: unknown;
    for (;;) {
      resposta = await page.evaluate(() => (window as Janela).__resposta);
      atraso = Math.max(atraso, await atrasoLaco(app));
      if (resposta !== undefined) break;
      expect(Date.now() - t0).toBeLessThan(600_000);
      await page.waitForTimeout(50);
    }
    const ms = Date.now() - t0;
    expect(resposta).toMatchObject({ idProjeto: expect.any(String) });
    const { idProjeto } = resposta as { idProjeto: string };
    const t1 = Date.now();
    expect(await page.evaluate((id) => window.sistemica.projeto.abrir({ idProjeto: id }), idProjeto)).toMatchObject({ somenteLeitura: false });
    const abrir = Date.now() - t1;
    const igual = JSON.stringify(await page.evaluate(() => window.sistemica.tabela.obter())) === JSON.stringify(tabela);
    registrar(`abrir o pacote exportado numa pasta vazia: ${ms} ms (atraso máximo do laço ${atraso} ms); projeto.abrir ${abrir} ms; tabela igual ${igual}`);
    expect(igual).toBe(true);
  } finally {
    await terceira.app.close();
  }
});

// - SISTEMICA_APP_030 (opcional, com SISTEMICA_PACOTE_REAL): a pasta de um checkout da 0.3.0 já construído (`out/`), de
//   onde o mesmo Electron roda a 0.3.0 numa pasta de dados temporária para instalar o pacote real. A versão atual abre depois
//   esse projeto (Step 4 da Tarefa 17): sem migração nem lote novo além do backup de abertura, e exporta e reimporta o
//   xlsx com zero itens.
const APP_030 = process.env.SISTEMICA_APP_030;
/** A versão atual do programa (0.4.0 na Etapa 4; 1.0.0 na Etapa 5), para o título e o registro. */
const VERSAO = (JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8')) as { version: string }).version;

test(`etapa 4 real: um projeto da 0.3.0 abre pela ${VERSAO} sem migração, exporta e reimporta`, async () => {
  test.skip(!PACOTE || !existsSync(PACOTE) || !APP_030 || !existsSync(join(APP_030, 'out', 'main', 'index.js')), 'sem SISTEMICA_PACOTE_REAL ou SISTEMICA_APP_030');
  test.setTimeout(900_000);
  const { _electron: electron } = await import('@playwright/test');
  const { DatabaseSync } = await import('node:sqlite');
  const dadosApp = pastaTemporaria('sistemica-e2e-real030-dados-');
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !k.startsWith('SISTEMICA_')) env[k] = v;
  Object.assign(env, { SISTEMICA_TESTE: '1', SISTEMICA_DADOS_APP: dadosApp, SISTEMICA_PACOTE: PACOTE! });
  const velho = await electron.launch({ args: [APP_030!], cwd: APP_030!, env });
  try {
    const page = await velho.firstWindow();
    await page.waitForFunction(() => (document.getElementById('raiz')?.childElementCount ?? 0) > 0, null, { timeout: 60_000 });
    expect(await page.evaluate(() => (window.sistemica as unknown as { versao: () => Promise<string> }).versao())).toBe('0.3.0');
    await entrarNoProjeto(page, 'Pesquisador Teste');
    await expect(page.getByTestId('grade')).toBeVisible();
  } finally {
    await velho.close();
  }
  const [id] = readdirSync(join(dadosApp, 'projetos'));
  const banco = join(dadosApp, 'projetos', id!, 'projeto.sqlite');
  const ler = () => {
    const db = new DatabaseSync(banco, { readOnly: true });
    try {
      const uv = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
      const lotes = (db.prepare('SELECT COUNT(*) AS n FROM lote').get() as { n: number }).n;
      const eventos = (db.prepare('SELECT COUNT(*) AS n FROM evento').get() as { n: number }).n;
      const migrar = (db.prepare("SELECT COUNT(*) AS n FROM evento WHERE tipo = 'projeto.migrar'").get() as { n: number }).n;
      return { uv, lotes, eventos, migrar };
    } finally {
      db.close();
    }
  };
  const antes = ler();
  console.log(`[real] projeto da 0.3.0: user_version ${antes.uv}, ${antes.lotes} lotes, ${antes.eventos} eventos`);

  const pasta = pastaTemporaria('sistemica-e2e-real030-saida-');
  const xlsxEntrada = join(pastaTemporaria('sistemica-e2e-real030-entrada-'), 'planilha.xlsx');
  const novoApp = await lancar({ dadosApp, exportarPara: pasta, importarDe: xlsxEntrada });
  try {
    const { app, page } = novoApp;
    expect(await page.evaluate(() => window.sistemica.versao())).toBe(VERSAO);
    const t0 = Date.now();
    await entrarNoProjeto(page, 'Pesquisador Teste');
    await expect(page.getByTestId('grade')).toBeVisible();
    const abrir = Date.now() - t0;
    const depois = ler();
    console.log(`[real] aberto pela ${VERSAO} em ${abrir} ms: user_version ${depois.uv}, ${depois.lotes} lotes, ${depois.eventos} eventos, projeto.migrar ${depois.migrar}`);
    expect(depois.uv).toBe(2);
    expect(depois.migrar).toBe(0);
    expect(depois.eventos).toBe(antes.eventos);
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    const x = await medir(app, page, 'xlsx');
    expect(x.resposta).toEqual({ ok: true });
    copyFileSync(novo(pasta, new Set()), xlsxEntrada);
    const a = (await medir(app, page, 'analisar-xlsx')).resposta as AnaliseImportacao;
    console.log(`[real] 0.3.0 → ${VERSAO}: exportar ${x.ms} ms; reimportar: itens ${a.itens.length}, avisos ${a.avisos.length}, erros ${a.erros.length}`);
    expect(a).toMatchObject({ formato: 'xlsx', itens: [], erros: [] });
  } finally {
    await novoApp.app.close();
  }
});
