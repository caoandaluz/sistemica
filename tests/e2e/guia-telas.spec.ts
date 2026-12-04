import { mkdirSync, realpathSync } from 'node:fs';
import { join, relative, isAbsolute, resolve } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { lancar, pacoteFicticio, pastaTemporaria } from './ajuda';

// As 14 telas reais do guia de instalação e primeiro uso (Etapa 5, Tarefa 3), capturadas com o pacote FICTÍCIO, na
// janela de 1440 x 900, só o conteúdo. Pula sem `SISTEMICA_GUIA_TELAS=<pasta de saída>`; a pasta tem de ficar fora do
// repositório (conferida por `realpath`). Nunca usa dados reais: só `pacoteFicticio()` e pastas de dados temporárias.

const SAIDA = process.env.SISTEMICA_GUIA_TELAS;
test.skip(!SAIDA, 'Defina SISTEMICA_GUIA_TELAS=<pasta de saída, fora do repositório> para capturar as telas do guia.');

/** A pasta de saída, criada se preciso; recusa se, resolvida por `realpath`, cair dentro da árvore do repositório. */
function pastaDeSaida(): string {
  const pasta = resolve(SAIDA!);
  const raiz = realpathSync(process.cwd());
  // confere antes de criar: o que já existe no caminho é resolvido por realpath
  mkdirSync(pasta, { recursive: true });
  const real = realpathSync(pasta);
  const rel = relative(raiz.toLowerCase(), real.toLowerCase());
  if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) throw new Error(`A pasta de saída (${real}) está dentro do repositório (${raiz}); use uma pasta de fora.`);
  return real;
}

/** Janela de 1440 x 900 de conteúdo, sem animação, sem cursor piscando. */
async function preparar(app: ElectronApplication, page: Page): Promise<void> {
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0]!;
    if (w.isMaximized()) w.unmaximize();
    w.setContentSize(1440, 900);
    w.center();
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}' });
  await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight].join('x'))).toBe('1440x900');
}

/** Espera o estado pronto: nada "carregando"/em andamento, duas pinturas seguidas e um respiro; depois captura. */
async function pronta(page: Page, pasta: string, nome: string): Promise<void> {
  await expect(page.getByText(/carregando|preparando|instalando|aguarde/i)).toHaveCount(0);
  await expect(page.locator('[role=progressbar]')).toHaveCount(0);
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(pasta, `${nome}.png`), fullPage: false, scale: 'css' });
}

const agoraNao = async (page: Page) => {
  const b = page.getByRole('button', { name: 'Agora não' });
  if (await b.isVisible()) await b.click();
  await expect(b).toHaveCount(0);
};

test('telas do guia, com o pacote fictício', async () => {
  test.setTimeout(420_000);
  const pasta = pastaDeSaida();
  const pacote = await pacoteFicticio();
  const dadosApp = pastaTemporaria('sistemica-e2e-guia-dados-');

  // 1ª abertura: pede o nome e mostra o Início sem projetos
  {
    const { app, page } = await lancar({ pacote, dadosApp });
    try {
      await preparar(app, page);
      await expect(page.getByLabel('Seu nome')).toBeVisible();
      await page.getByLabel('Seu nome').fill('Maria Silva');
      await pronta(page, pasta, '01-nome');
      await page.getByRole('button', { name: 'Continuar' }).click();
      await expect(page.getByText('Olá, Maria Silva.')).toBeVisible();
      await expect(page.getByText('Nenhum projeto instalado ainda')).toBeVisible();
      await pronta(page, pasta, '02-abrir-pacote');
      await page.getByRole('button', { name: 'Abrir pacote' }).click();
      await expect(page.getByRole('tablist', { name: 'Telas' })).toBeVisible({ timeout: 120_000 });
      await expect(page.getByTestId('grade')).toBeVisible();
    } finally {
      await app.close();
    }
  }

  // o mesmo pacote de novo: "já instalado"
  {
    const { app, page } = await lancar({ pacote, dadosApp });
    try {
      await preparar(app, page);
      await page.getByRole('button', { name: 'Abrir pacote' }).click();
      const erro = page.getByTestId('inicio-erro');
      await expect(erro).toContainText('Este projeto já está instalado neste computador.');
      await expect(erro.getByRole('button', { name: 'Abrir o projeto instalado' })).toBeVisible();
      await pronta(page, pasta, '03-ja-instalado');
    } finally {
      await app.close();
    }
  }

  // o Início com o projeto na lista, e depois o projeto
  const { app, page } = await lancar({ pacote, dadosApp });
  try {
    await preparar(app, page);
    const cartao = page.getByRole('button', { name: /Laje e Eduardo/ });
    await expect(cartao.first()).toBeVisible();
    await pronta(page, pasta, '04-inicio-projeto');
    await cartao.first().click();
    await expect(page.getByTestId('grade')).toBeVisible({ timeout: 120_000 });
    await agoraNao(page);

    const aba = (n: string) => page.getByRole('tab', { name: n, exact: true });

    await aba('Painel').click();
    await expect(aba('Painel')).toHaveAttribute('aria-selected', 'true');
    await pronta(page, pasta, '05-painel');

    await aba('Tabela mestre').click();
    await expect(page.getByTestId('grade')).toBeVisible();
    await pronta(page, pasta, '06-tabela');

    // Ficha: um comentário com vídeo, parado num ponto da transcrição
    await page.getByTestId('menu-condicao').click();
    await page.getByLabel('Texto da condição').fill('recorrido del video');
    await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('etiqueta-filtro')).toHaveCount(1);
    await page.getByRole('button', { name: /^Abrir a ficha de/ }).first().click();
    await expect(page.getByTestId('ficha')).toBeVisible();
    const video = page.getByTestId('video-ficha');
    await video.evaluate((el: HTMLVideoElement) => {
      el.muted = true;
      return el.readyState >= 1 ? undefined : new Promise<void>((res) => el.addEventListener('loadedmetadata', () => res(), { once: true }));
    });
    await video.evaluate((el: HTMLVideoElement) => new Promise<void>((res) => {
      el.addEventListener('seeked', () => res(), { once: true });
      el.currentTime = 5;
    }));
    await expect(page.locator('[data-testid=segmento][aria-current=true]')).toHaveAttribute('data-id', '1');
    expect(await video.evaluate((el: HTMLVideoElement) => el.paused)).toBe(true);
    await pronta(page, pasta, '07-ficha');

    // sem o gancho de conferência, os grupos de Verificar aguardam o pesquisador
    await aba('Revisão').click();
    await expect(page.getByTestId('revisao-lista')).toBeVisible();
    await pronta(page, pasta, '08-revisao');
    await page.getByTestId('chip-r13-h3').click();
    await expect(page.getByTestId('painel-verificar')).toBeVisible();
    await expect(page.getByTestId('aguardando-conferencia')).toContainText('Aguardando conferência do pesquisador');
    await pronta(page, pasta, '09-verificar-aguardando');

    await aba('Importar e exportar').click();
    await expect(aba('Importar e exportar')).toHaveAttribute('aria-selected', 'true');
    await pronta(page, pasta, '10-importar-exportar');

    await aba('Histórico').click();
    await expect(aba('Histórico')).toHaveAttribute('aria-selected', 'true');
    await pronta(page, pasta, '11-historico');

    await aba('Livro de códigos').click();
    await expect(aba('Livro de códigos')).toHaveAttribute('aria-selected', 'true');
    await pronta(page, pasta, '12-livro');

    await page.getByRole('button', { name: 'Configurações', exact: true }).click();
    const ajuda = page.getByTestId('cfg-ajuda');
    await expect(ajuda.getByRole('heading', { name: 'Ajuda' })).toBeVisible();
    await page.getByLabel('Modo administrador').check();
    await expect(page.getByLabel('Modo administrador')).toBeChecked();
    const diag = ajuda.getByRole('button', { name: 'Exportar diagnóstico', exact: true });
    await diag.scrollIntoViewIfNeeded();
    await expect(diag).toBeInViewport();
    await pronta(page, pasta, '13-configuracoes');

    await page.getByRole('button', { name: 'Sobre o Sistemica', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Sobre o Sistemica' })).toBeVisible();
    await expect(page.getByTestId('sobre-versao')).toHaveText('1.0.0');
    await pronta(page, pasta, '14-sobre');
  } finally {
    await app.close();
  }
});
