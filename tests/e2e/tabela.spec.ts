import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { entrarNoProjeto, lancar, pacoteFicticio } from './ajuda';

// Tabela mestre com o preload real e o pacote fictício (48 comentários elegíveis).

async function abrir(dadosApp?: string): Promise<{ app: ElectronApplication; page: Page; dadosApp: string }> {
  return lancar({ pacote: await pacoteFicticio(), ...(dadosApp ? { dadosApp } : {}) });
}

async function entrarNaTabela(page: Page) {
  await entrarNoProjeto(page, 'Teste');
  await expect(page.getByTestId('grade')).toBeVisible();
}

test('Tabela mestre: filtro pelo funil, etiqueta, classificar, colunas, detalhes e texto não confiável', async () => {
  const { app, page } = await abrir();
  await entrarNaTabela(page);

  const contador = page.getByTestId('contador');
  await expect(contador).toContainText('48 de 48');

  // no fictício todos começam "Não revisado": um lote muda um deles, e "Atualizar" recarrega a tabela
  // (relativo ao último lote da abertura para escrita, que grava lotes do programa)
  const [ultimo] = (await page.evaluate(() => window.sistemica.historico.consultar({ pagina: 0 }))) as { lote: number }[];
  const r = await page.evaluate(() =>
    window.sistemica.lote.aplicar({ descricao: 'Analisar', operacoes: [{ tipo: 'estado.mudar', alvo: { video: 'L', id: 'C0001' }, valor: 'analisar' }] }),
  );
  expect(r).toMatchObject({ lote: ultimo!.lote + 1 });
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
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
  let { app, page, dadosApp } = await abrir();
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

  ({ app, page } = await abrir(dadosApp));
  await entrarNaTabela(page);
  await page.getByTestId('menu-filtros-salvos').click();
  await expect(page.getByTestId('filtro-salvo')).toHaveCount(1);
  await page.getByRole('button', { name: 'Aplicar Obras' }).click();
  await expect(page.getByTestId('etiqueta-filtro')).toHaveCount(1);
  await app.close();
});

test('Tabela mestre: reabrir o projeto pelo Início busca as linhas de novo (o banco mudou por fora da tela), sem "Atualizar"', async () => {
  const { app, page } = await abrir();
  try {
    await entrarNaTabela(page);
    const estado = page.locator('[data-testid=linha][data-video=L][data-id=C0001] [data-coluna=estado]');
    await expect(estado).toHaveText('Não revisado');
    // um filtro na tela, que não deve passar para a reabertura
    await page.getByTestId('menu-condicao').click();
    await page.getByLabel('Texto da condição').fill('obra');
    await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('etiqueta-filtro')).toHaveCount(1);
    // o banco muda sem passar pela tela (como numa restauração guiada pelo Início): a Tabela guardada não sabe
    const r = await page.evaluate(() =>
      window.sistemica.lote.aplicar({ descricao: 'Analisar', operacoes: [{ tipo: 'estado.mudar', alvo: { video: 'L', id: 'C0001' }, valor: 'analisar' }] }),
    );
    expect(r).toHaveProperty('lote');
    await page.getByRole('button', { name: 'Voltar ao início' }).click();
    await page.getByRole('button', { name: /Laje e Eduardo/ }).first().click();
    await expect(page.getByTestId('grade')).toBeVisible();
    // as linhas foram buscadas de novo: o estado novo aparece sem "Atualizar", e o filtro do projeto anterior não ficou
    await expect(page.getByTestId('etiqueta-filtro')).toHaveCount(0);
    await expect(page.getByTestId('contador')).toContainText('48 de 48');
    await expect(estado).toHaveText('Analisar');
  } finally {
    await app.close();
  }
});
