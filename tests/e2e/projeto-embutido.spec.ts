import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { lancar, pacoteFicticio, PARTIDA_MS, pastaTemporaria } from './ajuda';

// Instalador "com projeto": o pacote embutido (aqui, simulado pelo gancho SISTEMICA_PROJETO_EMBUTIDO, que só vale fora
// do instalador e com SISTEMICA_TESTE) é instalado na partida pelo mesmo caminho de "Abrir pacote", e o Início mostra
// o projeto pronto para abrir, sem ninguém escolher arquivo.

/** Uma pasta que faz as vezes de `resources/projeto` do instalador, com `zip` dentro. */
function pastaEmbutida(zip: string): string {
  const pasta = join(pastaTemporaria('sistemica-e2e-embutido-'), 'projeto');
  mkdirSync(pasta);
  copyFileSync(zip, join(pasta, 'Sistemica-projeto.zip'));
  return pasta;
}

async function informarNome(page: Page): Promise<void> {
  const campo = page.getByLabel('Seu nome');
  await expect(campo).toBeVisible({ timeout: PARTIDA_MS });
  await campo.fill('Pesquisador Teste');
  await page.getByRole('button', { name: 'Continuar' }).click();
}

const chamadasDe = (app: ElectronApplication, canal: string) =>
  app.evaluate((_e, c) => (globalThis as unknown as { __sistemicaChamadas: Record<string, number> }).__sistemicaChamadas[c] ?? 0, canal);

test('pacote embutido: o projeto aparece pronto no Início (depois do nome) e abre, sem "Abrir pacote"', async () => {
  const embutido = pastaEmbutida(await pacoteFicticio());
  let { app, page, dadosApp } = await lancar({ embutido });
  try {
    await informarNome(page);
    const projeto = page.getByRole('button', { name: /Laje e Eduardo/ });
    await expect(projeto).toHaveCount(1, { timeout: PARTIDA_MS });
    await expect(page.getByTestId('inicio-preparando')).toHaveCount(0);
    await expect(page.getByTestId('inicio-erro')).toHaveCount(0);
    await projeto.click();
    await expect(page.getByRole('tablist', { name: 'Telas' })).toBeVisible({ timeout: 2 * PARTIDA_MS });
    await expect(page.locator('[data-testid=linha]').first()).toBeVisible();
    expect(await chamadasDe(app, 'projeto.abrirPacote')).toBe(0);
  } finally {
    await app.close();
  }
  // o resultado ficou registrado (fora da pasta do projeto) e o pacote não é apagado fora do instalador
  const registro = JSON.parse(readFileSync(join(dadosApp, 'projeto-embutido.json'), 'utf8')) as { pacotes: Record<string, { resultado: string }> };
  expect(Object.values(registro.pacotes).map((p) => p.resultado)).toEqual(['instalado']);
  expect(existsSync(join(embutido, 'Sistemica-projeto.zip'))).toBe(true);

  // partida seguinte, com o mesmo pacote embutido: nada a preparar, o mesmo projeto, sem aviso
  ({ app, page } = await lancar({ dadosApp, embutido }));
  try {
    await expect(page.getByRole('button', { name: /Laje e Eduardo/ })).toHaveCount(1, { timeout: PARTIDA_MS });
    await expect(page.getByTestId('inicio-preparando')).toHaveCount(0);
    await expect(page.getByTestId('inicio-erro')).toHaveCount(0);
    expect(await page.evaluate(() => window.sistemica.projeto.embutido())).toEqual({ estado: 'nenhum' });
  } finally {
    await app.close();
  }
});

test('pacote embutido recusado: o Início explica em português e oferece "Abrir pacote"', async () => {
  const falso = join(pastaTemporaria('sistemica-e2e-falso-'), 'falso.zip');
  writeFileSync(falso, 'isto não é um pacote');
  const { app, page } = await lancar({ embutido: pastaEmbutida(falso) });
  try {
    await informarNome(page);
    const erro = page.getByTestId('inicio-erro');
    await expect(erro).toContainText('O projeto da pesquisa que veio com o instalador não pôde ser instalado.', { timeout: PARTIDA_MS });
    await expect(erro).toContainText('Use "Abrir pacote"');
    await expect(page.getByText('Nenhum projeto instalado ainda')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Abrir pacote' })).toBeEnabled();
  } finally {
    await app.close();
  }
});

test('pacote embutido recusado e depois "Abrir pacote" dá certo: o aviso antigo some e não volta ao voltar ao Início', async () => {
  const falso = join(pastaTemporaria('sistemica-e2e-falso-'), 'falso.zip');
  writeFileSync(falso, 'isto não é um pacote');
  const { app, page } = await lancar({ embutido: pastaEmbutida(falso), pacote: await pacoteFicticio() });
  try {
    await informarNome(page);
    await expect(page.getByTestId('inicio-erro')).toBeVisible({ timeout: PARTIDA_MS });
    await page.getByRole('button', { name: 'Abrir pacote' }).click();
    await expect(page.getByRole('tablist', { name: 'Telas' })).toBeVisible({ timeout: 2 * PARTIDA_MS });
    await page.getByRole('button', { name: 'Voltar ao início', exact: true }).click();
    await expect(page.getByRole('button', { name: /Laje e Eduardo/ })).toHaveCount(1);
    await expect(page.getByTestId('inicio-erro')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('pacote embutido de um projeto já instalado: o Início avisa que o existente foi mantido, uma vez só', async () => {
  const pacote = await pacoteFicticio();
  let { app, page, dadosApp } = await lancar({ pacote });
  await informarNome(page);
  await page.getByRole('button', { name: 'Abrir pacote' }).click();
  await expect(page.getByRole('tablist', { name: 'Telas' })).toBeVisible({ timeout: 2 * PARTIDA_MS });
  await app.close();

  ({ app, page } = await lancar({ dadosApp, embutido: pastaEmbutida(pacote) }));
  try {
    const aviso = page.getByTestId('inicio-aviso');
    await expect(aviso).toHaveText(/já estava instalado neste computador\. O projeto que já existia foi mantido/, { timeout: PARTIDA_MS });
    await expect(page.getByTestId('inicio-erro')).toHaveCount(0);
    const projeto = page.getByRole('button', { name: /Laje e Eduardo/ });
    await expect(projeto).toHaveCount(1);
    // abrir o projeto e voltar ao Início: o aviso não volta
    await projeto.click();
    await expect(page.getByRole('tablist', { name: 'Telas' })).toBeVisible({ timeout: 2 * PARTIDA_MS });
    await page.getByRole('button', { name: 'Voltar ao início', exact: true }).click();
    await expect(page.getByRole('button', { name: /Laje e Eduardo/ })).toHaveCount(1);
    await expect(page.getByTestId('inicio-aviso')).toHaveCount(0);
  } finally {
    await app.close();
  }
});
