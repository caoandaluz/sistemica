import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { Progresso } from '../../src/compartilhado/tipos';
import { lancar, pacoteFicticio, pastaTemporaria } from './ajuda';

// Trabalhos fora da janela e a saída (contrato 4, v1.9; Review Focus 5), com o canal de teste `teste.trabalhoLento`
// (contrato 4.1): um trabalho que só espera, com progresso e cancelamento cooperativo, sobre a cópia instantânea do
// projeto aberto na pasta do trabalho, gravando devagar no `.parcial` do destino do gancho `SISTEMICA_EXPORTAR_PARA`.
// Fechar a janela no meio dele: o programa espera até 10 s, cancela e sai em menos de 12 s, sem `.parcial` no destino,
// com o arquivo anterior intacto e sem a pasta temporária do trabalho.

const DESTINO = 'teste-lento.txt';
const pastasDeTrabalho = () => readdirSync(tmpdir()).filter((n) => n.startsWith('sistemica-trabalho-'));

type Janela = Window & { __progressos?: Progresso[]; __resposta?: unknown };

/** Instala e abre o projeto fictício, informa o nome e passa a guardar os progressos em `window.__progressos`. */
async function abrirProjeto(page: Page): Promise<string> {
  await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
  const pacote = await page.evaluate(() => window.sistemica.projeto.abrirPacote());
  if (!('idProjeto' in pacote)) throw new Error(`pacote não instalou: ${pacote.erro}`);
  expect(await page.evaluate((idProjeto) => window.sistemica.projeto.abrir({ idProjeto }), pacote.idProjeto)).toMatchObject({ somenteLeitura: false });
  await page.evaluate(() => {
    const w = window as Janela;
    w.__progressos = [];
    window.sistemica.tarefa.aoProgresso((p) => w.__progressos!.push(p));
  });
  return pacote.idProjeto;
}

/** Começa o trabalho lento sem esperar a resposta (que fica em `window.__resposta`). */
async function comecar(page: Page, ms: number): Promise<void> {
  await page.evaluate((ms) => {
    const w = window as Janela;
    w.__resposta = undefined;
    void window.sistemica.teste.trabalhoLento({ ms }).then((r) => (w.__resposta = r), (e: Error) => (w.__resposta = { rejeitou: e.message }));
  }, ms);
}

const progressos = (page: Page) => page.evaluate(() => (window as Janela).__progressos ?? []);
const resposta = (page: Page) => page.evaluate(() => (window as Janela).__resposta);

/** Espera um progresso com `feito > 0` do trabalho novo e devolve o id dele. */
async function esperarAndando(page: Page, jaVistos: number): Promise<string> {
  await expect.poll(async () => (await progressos(page)).slice(jaVistos).some((p) => p.feito > 0), { timeout: 30_000 }).toBe(true);
  const novos = (await progressos(page)).slice(jaVistos);
  expect(novos[0]).toMatchObject({ rotulo: 'Trabalho de teste', feito: 0, total: null });
  return novos[0]!.id;
}

const atrasoLaco = (app: ElectronApplication) => app.evaluate(() => (globalThis as { __sistemicaAtrasoLaco?: number }).__sistemicaAtrasoLaco ?? -1);

test('trabalho lento: progresso, cancelar pelo id e fechar o projeto cancelam sem deixar .parcial nem pasta temporária', async () => {
  const exportarPara = pastaTemporaria('sistemica-e2e-saida-');
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), exportarPara });
  try {
    const idProjeto = await abrirProjeto(page);
    const antesDeTudo = pastasDeTrabalho();

    // curto: termina, com o primeiro progresso em 0 e o destino gravado pelo .parcial
    await comecar(page, 350);
    await expect.poll(() => resposta(page), { timeout: 30_000 }).toEqual({ ok: true });
    const primeiros = await progressos(page);
    expect(primeiros.map((p) => p.feito)).toEqual([0, 100, 200, 300, 350]);
    expect(readFileSync(join(exportarPara, DESTINO), 'utf8')).toBe('100\n200\n300\n350\n');
    expect(readdirSync(exportarPara)).toEqual([DESTINO]);
    writeFileSync(join(exportarPara, DESTINO), 'anterior');

    // cancelar pelo id: { erro: 'cancelado' }, o anterior intacto, nada de .parcial, a pasta do trabalho sai
    await comecar(page, 600_000);
    const id = await esperarAndando(page, primeiros.length);
    expect(existsSync(join(exportarPara, `${DESTINO}.parcial`))).toBe(true);
    const durante = pastasDeTrabalho().filter((n) => !antesDeTudo.includes(n));
    expect(durante).toHaveLength(1);
    expect(readdirSync(join(tmpdir(), durante[0]!))).toEqual(['copia.sqlite']);
    expect(await page.evaluate((id) => window.sistemica.tarefa.cancelar({ id }), id)).toEqual({ ok: true });
    await expect.poll(() => resposta(page), { timeout: 10_000 }).toEqual({ erro: 'cancelado' });
    expect(await page.evaluate((id) => window.sistemica.tarefa.cancelar({ id }), id)).toEqual({ ok: false });
    expect(readdirSync(exportarPara)).toEqual([DESTINO]);
    expect(readFileSync(join(exportarPara, DESTINO), 'utf8')).toBe('anterior');
    expect(pastasDeTrabalho()).toEqual(antesDeTudo);

    // fechar o projeto (abrir de novo fecha o atual) cancela o trabalho de leitura
    const vistos = (await progressos(page)).length;
    await comecar(page, 600_000);
    await esperarAndando(page, vistos);
    expect(await page.evaluate((idProjeto) => window.sistemica.projeto.abrir({ idProjeto }), idProjeto)).toMatchObject({ somenteLeitura: false });
    await expect.poll(() => resposta(page), { timeout: 10_000 }).toEqual({ erro: 'cancelado' });
    expect(readdirSync(exportarPara)).toEqual([DESTINO]);
    expect(pastasDeTrabalho()).toEqual(antesDeTudo);
  } finally {
    await app.close();
  }
});

test('fechar a janela no meio de um trabalho longo: sai em menos de 12 s, sem .parcial, o anterior intacto e a pasta temporária vazia', async () => {
  const exportarPara = pastaTemporaria('sistemica-e2e-saida-');
  writeFileSync(join(exportarPara, DESTINO), 'anterior');
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), exportarPara });
  let saiu = false;
  try {
    await abrirProjeto(page);
    const antesDeTudo = pastasDeTrabalho();
    await comecar(page, 600_000);
    await esperarAndando(page, 0);
    expect(existsSync(join(exportarPara, `${DESTINO}.parcial`))).toBe(true);
    expect(pastasDeTrabalho().filter((n) => !antesDeTudo.includes(n))).toHaveLength(1);

    // o laço do principal não fica preso enquanto o trabalho roda na thread (atraso máximo desde a leitura anterior)
    await atrasoLaco(app);
    await page.waitForTimeout(2000);
    const atraso = await atrasoLaco(app);
    console.log(`atraso máximo do laço do principal com o trabalho rodando: ${atraso} ms`);
    expect(atraso).toBeGreaterThanOrEqual(0);
    expect(atraso).toBeLessThanOrEqual(100);

    const fechou = app.waitForEvent('close', { timeout: 30_000 });
    const t0 = Date.now();
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.close();
    });
    await fechou;
    saiu = true;
    const ms = Date.now() - t0;
    console.log(`saída com um trabalho longo em andamento: ${ms} ms`);
    expect(ms).toBeLessThan(12_000);
    // esperou o trabalho até o prazo de 10 s antes de cancelar
    expect(ms).toBeGreaterThanOrEqual(9_000);
    expect(readdirSync(exportarPara)).toEqual([DESTINO]);
    expect(readFileSync(join(exportarPara, DESTINO), 'utf8')).toBe('anterior');
    // a varredura da saída apaga também as pastas deste processo que tivessem ficado presas
    expect(pastasDeTrabalho()).toEqual([]);
  } finally {
    if (!saiu) await app.close();
  }
});
