import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { Alvo, LinhaTabela } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar, pacoteFicticio, pastaTemporaria } from './ajuda';

// Revisão final da Etapa 1: o que está num campo em edição sobrevive ao fechar a janela (descarga registrada na partida,
// para qualquer tela), a ação logo depois de um campo gravar ao sair não é recusada, e o Início explica cada resposta
// de "Abrir pacote" em português (com o aviso desenhado também ali).

const linhaDe = async (page: Page, alvo: Alvo) => ((await page.evaluate((a) => window.sistemica.tabela.linhas({ alvos: [a] }), alvo)) as LinhaTabela[])[0]!;

async function alvoDaPrimeiraLinha(page: Page): Promise<Alvo> {
  const l = page.locator('[data-testid=linha]').first();
  return { video: (await l.getAttribute('data-video')) as Alvo['video'], id: (await l.getAttribute('data-id'))! };
}

test('Tabela mestre: comentário rápido digitado e janela fechada logo em seguida (sem Enter): ao reabrir, o texto está lá', async () => {
  let { app, page, dadosApp } = await lancar({ pacote: await pacoteFicticio() });
  await entrarNoProjeto(page, 'Pesquisador Teste');
  await expect(page.getByTestId('grade')).toBeVisible();
  const alvo = await alvoDaPrimeiraLinha(page);

  await page.locator('[data-testid=linha]').first().locator('[data-coluna=comentarioRapido]').click();
  await page.getByTestId('editor-texto').fill('digitado pouco antes de fechar');
  await app.close(); // nem Enter nem sair do campo: a descarga ao fechar confirma o editor

  ({ app, page } = await lancar({ dadosApp }));
  try {
    await entrarNoProjeto(page);
    expect((await linhaDe(page, alvo)).comentarioRapido).toBe('digitado pouco antes de fechar');
    await expect(page.locator('[data-testid=linha]').first().locator('[data-coluna=comentarioRapido]')).toHaveText('digitado pouco antes de fechar');
  } finally {
    await app.close();
  }
});

test('Ficha: Origem digitada e janela fechada logo em seguida, sem nunca ter saído do campo: ao reabrir, está gravada', async () => {
  let { app, page, dadosApp } = await lancar({ pacote: await pacoteFicticio() });
  await entrarNoProjeto(page, 'Pesquisador Teste');
  const alvo = await alvoDaPrimeiraLinha(page);
  await page.getByRole('button', { name: /^Abrir a ficha de/ }).first().click();
  await expect(page.getByTestId('ficha')).toBeVisible();

  await page.getByTestId('faixa-categorias').getByLabel('Origem:').fill('Origem antes de fechar');
  await app.close();

  ({ app, page } = await lancar({ dadosApp }));
  try {
    await entrarNoProjeto(page);
    expect((await linhaDe(page, alvo)).origem).toBe('Origem antes de fechar');
  } finally {
    await app.close();
  }
});

test('Ficha: digitar a Origem e clicar direto num estado grava os dois (o clique espera a gravação do campo, não é recusado)', async () => {
  const { app, page } = await lancar({ pacote: await pacoteFicticio() });
  try {
    await entrarNoProjeto(page, 'Pesquisador Teste');
    const alvo = await alvoDaPrimeiraLinha(page);
    await page.getByRole('button', { name: /^Abrir a ficha de/ }).first().click();
    const faixa = page.getByTestId('faixa-categorias');
    const [estado, rotulo] = (await linhaDe(page, alvo)).estado === 'analisado' ? ['confiavel', 'Confiável'] : ['analisado', 'Analisado'];
    await faixa.getByLabel('Origem:').fill('Origem e estado');
    await faixa.getByRole('button', { name: rotulo, exact: true }).click(); // o clique tira o foco: a origem grava antes
    await expect(faixa.getByRole('button', { name: rotulo, exact: true })).toHaveAttribute('aria-pressed', 'true');
    const l = await linhaDe(page, alvo);
    expect({ origem: l.origem, estado: l.estado }).toEqual({ origem: 'Origem e estado', estado });
    await expect(page.getByText('Aguarde a ação anterior terminar')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('Início: pacote já instalado explica e oferece abrir o projeto instalado', async () => {
  const pacote = await pacoteFicticio();
  let { app, page, dadosApp } = await lancar({ pacote });
  await entrarNoProjeto(page, 'Pesquisador Teste');
  await app.close();

  ({ app, page } = await lancar({ pacote, dadosApp }));
  try {
    await page.getByRole('button', { name: 'Abrir pacote' }).click();
    const erro = page.getByTestId('inicio-erro');
    await expect(erro).toContainText('Este projeto já está instalado neste computador.');
    await expect(erro).not.toContainText('ja-instalado');
    await erro.getByRole('button', { name: 'Abrir o projeto instalado' }).click();
    await expect(page.getByRole('tablist', { name: 'Telas' })).toBeVisible();
  } finally {
    await app.close();
  }
});

test('Início: arquivo que não é pacote mostra o motivo em português, não o código do erro', async () => {
  const falso = join(pastaTemporaria('sistemica-e2e-falso-'), 'nao-e-zip.zip');
  writeFileSync(falso, 'isto não é um zip');
  const { app, page } = await lancar({ pacote: falso });
  try {
    await page.getByLabel('Seu nome').fill('Pesquisador Teste');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Abrir pacote' }).click();
    const erro = page.getByTestId('inicio-erro');
    await expect(erro).toHaveText('Este pacote não pode ser instalado. O arquivo não é um pacote .zip legível.');
  } finally {
    await app.close();
  }
});

test('Início: falha ao gravar o nome na primeira vez aparece como aviso (o aviso é desenhado também no Início)', async () => {
  const dadosApp = pastaTemporaria('sistemica-e2e-dados-');
  mkdirSync(join(dadosApp, 'preferencias.json.provisorio')); // o provisório não abre para escrita: a gravação falha
  const { app, page } = await lancar({ dadosApp });
  try {
    await page.getByLabel('Seu nome').fill('Pesquisador Teste');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('status')).toContainText('Não foi possível gravar a configuração. Tente de novo.');
    await expect(page.getByLabel('Seu nome')).toBeVisible(); // continua pedindo o nome
  } finally {
    await app.close();
  }
});
