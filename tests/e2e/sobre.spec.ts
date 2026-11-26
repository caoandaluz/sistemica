import { expect, test } from '@playwright/test';
import { entrarNoProjeto, lancar, pacoteFicticio } from './ajuda';

// Crédito do desenvolvedor na abertura e janela "Sobre" (Tarefa 9b).

const CREDITO = 'Desenvolvido por Alexandre Prados - alexandreprados@live.com';
const LINHA = 'Revisão e exploração da codificação dos comentários (Laje e Eduardo)';

test('Início mostra o crédito; "Sobre" abre com versão e crédito e fecha com Esc; Configurações abre o mesmo diálogo', async () => {
  const { app, page } = await lancar({ pacote: await pacoteFicticio() });
  try {
    await page.getByLabel('Seu nome').fill('Pesquisador Teste');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByText('Olá, Pesquisador Teste.')).toBeVisible();

    // crédito e versão no rodapé do Início
    const rodape = page.locator('footer.rodape');
    await expect(rodape.getByText(CREDITO)).toBeVisible();
    await expect(page.getByTestId('versao')).toHaveText(/^\d+\.\d+\.\d+$/);

    // "Sobre" abre, mostra versão e crédito, fecha com Esc e devolve o foco
    const sobre = rodape.getByRole('button', { name: 'Sobre', exact: true });
    await sobre.click();
    const janela = page.getByRole('dialog', { name: 'Sobre o Sistemica' });
    await expect(janela).toBeVisible();
    await expect(janela).toHaveAttribute('aria-modal', 'true');
    await expect(page.getByTestId('sobre-versao')).toHaveText(/^\d+\.\d+\.\d+$/);
    await expect(janela.getByText(CREDITO)).toBeVisible();
    await expect(janela.getByText(LINHA)).toBeVisible();
    await expect(janela.getByRole('button', { name: 'Fechar' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(janela.getByRole('button', { name: 'Fechar' })).toBeFocused(); // foco preso
    await page.keyboard.press('Escape');
    await expect(janela).toHaveCount(0);
    await expect(sobre).toBeFocused();

    // com um projeto aberto: Configurações -> "Sobre o Sistemica"
    await page.getByRole('button', { name: 'Abrir pacote' }).click();
    await expect(page.getByTestId('grade')).toBeVisible();
    await page.getByRole('button', { name: 'Configurações', exact: true }).click();
    await page.getByRole('button', { name: 'Sobre o Sistemica', exact: true }).click();
    await expect(janela).toBeVisible();
    await expect(page.getByTestId('sobre-versao')).toHaveText(/^\d+\.\d+\.\d+$/);
    await expect(janela.getByText(CREDITO)).toBeVisible();
    await janela.getByRole('button', { name: 'Fechar' }).click();
    await expect(janela).toHaveCount(0);
  } finally {
    await app.close();
  }
});
