import { expect, test, type ElectronApplication } from '@playwright/test';
import { lancar, pacoteFicticio } from './ajuda';

// Casca da interface com o principal real (Tarefa 6, Step 4).

const chamadas = (app: ElectronApplication) => app.evaluate(() => ({ ...(globalThis as { __sistemicaChamadas?: Record<string, number> }).__sistemicaChamadas }));

const ABAS = ['Painel', 'Tabela mestre', 'Ficha', 'Revisão', 'Tabelas e gráficos', 'Importar e exportar', 'Histórico', 'Livro de códigos'];
const ICONES = [
  'Voltar ao início', 'Bolhas', 'L × E', 'Vídeo', 'Juntos', 'Atores', 'Origem', 'Posição', 'Datas', 'Configurações',
  'Desfazer', 'Refazer', 'Atualizar', 'Criar ponto de salvamento',
];

test('primeira abertura pede o nome; Abrir pacote instala e abre; abas e ícones; Voltar; Ctrl+Z num campo não desfaz', async () => {
  const { app, page } = await lancar({ pacote: await pacoteFicticio() });
  try {
    // primeira abertura: o nome antes de tudo
    const nome = page.getByLabel('Seu nome');
    await expect(nome).toBeVisible();
    await expect(page.getByRole('button', { name: 'Abrir pacote' })).toHaveCount(0);
    await nome.fill('Pesquisador Teste');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByText('Olá, Pesquisador Teste.')).toBeVisible();
    await expect(page.getByText('Nenhum projeto instalado ainda')).toBeVisible();

    // Abrir pacote (gancho SISTEMICA_PACOTE no lugar do diálogo) instala e abre o projeto
    await page.getByRole('button', { name: 'Abrir pacote' }).click();
    await expect(page.getByRole('tablist', { name: 'Telas' })).toBeVisible();
    await expect(page.getByTestId('grade')).toBeVisible();

    // abas e ícones com rótulo acessível
    for (const rotulo of ABAS) await expect(page.getByRole('tab', { name: rotulo, exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Tabela mestre' })).toHaveAttribute('aria-selected', 'true');
    for (const rotulo of ICONES) await expect(page.getByRole('button', { name: rotulo, exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Desfazer', exact: true })).toBeDisabled();

    // Voltar volta para a tela anterior
    await page.getByRole('tab', { name: 'Painel' }).click();
    await expect(page.getByRole('tab', { name: 'Painel' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'Tabela mestre' })).toHaveAttribute('aria-selected', 'true');

    // Ctrl+Z dentro de um campo de texto fica com o campo; fora dele, chama desfazer no principal
    await page.getByRole('button', { name: 'Configurações', exact: true }).click();
    const campo = page.getByLabel('Seu nome');
    await campo.click();
    await campo.press('End');
    await campo.press('ControlOrMeta+z');
    await page.waitForTimeout(300);
    expect((await chamadas(app)).desfazer ?? 0).toBe(0);
    await page.getByRole('heading', { name: 'Configurações' }).click();
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => (await chamadas(app)).desfazer ?? 0).toBe(1);

    // Voltar das Configurações volta para a aba
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Configurações' })).toHaveCount(0);
    await expect(page.getByTestId('grade')).toBeVisible();
  } finally {
    await app.close();
  }
});
