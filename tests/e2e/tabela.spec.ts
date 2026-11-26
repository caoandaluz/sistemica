import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';

// liberar depois da Tarefa 5: precisa do preload real (tabela.obter, livro.obter, preferencias) e do pacote fictício
// (SISTEMICA_PACOTE_FICTICIO aponta para o pacote .zip gerado da pasta tests/fixtures/projeto-ficticio).
test.skip(true, 'liberar depois da Tarefa 5');

const pastas: string[] = [];
test.afterAll(() => {
  for (const p of pastas) rmSync(p, { recursive: true, force: true });
});
function pastaTemporaria(): string {
  const p = mkdtempSync(join(tmpdir(), 'sistemica-tabela-'));
  pastas.push(p);
  return p;
}

const PACOTE = process.env.SISTEMICA_PACOTE_FICTICIO ?? resolve('tests/fixtures/pacote-ficticio.zip');

async function abrir(dados: string): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SISTEMICA_TESTE: '1', SISTEMICA_DADOS_APP: dados, SISTEMICA_PACOTE: PACOTE },
  });
  const page = await app.firstWindow();
  return { app, page };
}

async function entrarNaTabela(page: Page) {
  const nome = page.getByLabel('Seu nome');
  if (await nome.isVisible().catch(() => false)) {
    await nome.fill('Teste');
    await page.getByRole('button', { name: 'Continuar' }).click();
  }
  const projeto = page.getByRole('button', { name: /Projeto|fictício/i }).first();
  if (await projeto.isVisible().catch(() => false)) await projeto.click();
  else await page.getByRole('button', { name: 'Abrir pacote' }).click();
  await expect(page.getByTestId('grade')).toBeVisible();
}

test('Tabela mestre: filtro pelo funil, etiqueta, classificar, colunas, detalhes e texto não confiável', async () => {
  const dados = pastaTemporaria();
  const { app, page } = await abrir(dados);
  await entrarNaTabela(page);

  const contador = page.getByTestId('contador');
  await expect(contador).toContainText('48 de 48');

  // funil do Estado: desmarcar "Não revisado" reduz o contador e cria uma etiqueta
  await page.getByRole('button', { name: 'Filtrar Estado' }).click();
  const funil = page.getByRole('dialog', { name: 'Filtro de Estado' });
  await funil.getByLabel('Não revisado').uncheck();
  await funil.getByRole('button', { name: 'OK' }).click();
  await expect(contador).not.toContainText('48 de 48');
  const etiqueta = page.getByTestId('etiqueta-filtro');
  await expect(etiqueta).toHaveCount(1);
  await etiqueta.getByRole('button', { name: /Remover condição/ }).click();
  await expect(etiqueta).toHaveCount(0);
  await expect(contador).toContainText('48 de 48');

  // classificar por curtidas, maior primeiro (a coluna começa escondida: mostrar antes)
  await page.getByTestId('menu-colunas').click();
  await page.getByRole('dialog', { name: 'Colunas' }).getByLabel('Curtidas', { exact: true }).check();
  await page.getByTestId('menu-colunas').click();
  await page.getByRole('button', { name: 'Filtrar Curtidas' }).click();
  await page.getByRole('button', { name: 'Classificar de Z a A' }).click();
  const curtidas = await page.locator('[data-testid=linha] .cel-curtidas').allTextContents();
  const numeros = curtidas.map(Number);
  expect([...numeros].sort((a, b) => b - a)).toEqual(numeros);

  // esconder e mostrar uma coluna
  await page.getByTestId('menu-colunas').click();
  const colunasDialogo = page.getByRole('dialog', { name: 'Colunas' });
  await colunasDialogo.getByLabel('Ironia', { exact: true }).uncheck();
  await expect(page.locator('[role=columnheader][data-coluna=ironia]')).toHaveCount(0);
  await colunasDialogo.getByLabel('Ironia', { exact: true }).check();
  await expect(page.locator('[role=columnheader][data-coluna=ironia]')).toHaveCount(1);
  await page.keyboard.press('Escape');

  // texto não confiável: aparece como texto, nenhum img na grade
  await page.getByLabel('Localizar em toda a tabela').fill('onerror');
  await page.getByLabel('Localizar em toda a tabela').press('Enter');
  await expect(page.locator('.grade .cel-texto', { hasText: '<img src=x onerror=alert(1)>' }).first()).toBeVisible();
  expect(await page.locator('.grade img').count()).toBe(0);

  // olho: abre os detalhes; Esc fecha
  await page.locator('[data-testid=linha]', { hasText: 'onerror' }).first().getByRole('button', { name: /Ver detalhes/ }).click();
  await expect(page.getByTestId('detalhes')).toBeVisible();
  await expect(page.getByTestId('detalhes-texto')).toContainText('<img src=x onerror=alert(1)>');
  expect(await page.locator('.detalhes img').count()).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('detalhes')).toHaveCount(0);

  await app.close();
});

test('Tabela mestre: filtro salvo sobrevive a fechar e abrir o app', async () => {
  const dados = pastaTemporaria();
  let { app, page } = await abrir(dados);
  await entrarNaTabela(page);

  await page.getByTestId('menu-condicao').click();
  await page.getByLabel('Texto da condição').fill('obra');
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await expect(page.getByTestId('etiqueta-filtro')).toHaveCount(1);
  await page.getByTestId('menu-filtros-salvos').click();
  await page.getByLabel('Nome do filtro').fill('Obras');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByTestId('filtro-salvo')).toHaveCount(1);
  await app.close();

  ({ app, page } = await abrir(dados));
  await entrarNaTabela(page);
  await page.getByTestId('menu-filtros-salvos').click();
  await expect(page.getByTestId('filtro-salvo')).toHaveCount(1);
  await page.getByRole('button', { name: 'Aplicar Obras' }).click();
  await expect(page.getByTestId('etiqueta-filtro')).toHaveCount(1);
  await app.close();
});
