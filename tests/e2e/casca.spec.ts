import { _electron as electron, expect, test } from '@playwright/test';
import { esperarPronto } from './ajuda';

test('abre, mostra a versão e não faz requisição de rede', async () => {
  const app = await electron.launch({ args: ['.'], env: { ...process.env, SISTEMICA_TESTE: '1' } });
  const page = await app.firstWindow();
  await esperarPronto(page);
  const externas: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith('sistemica:')) externas.push(r.url());
  });
  await expect(page.getByTestId('versao')).toHaveText(/^\d+\.\d+\.\d+$/);
  expect(page.url()).toBe('sistemica://app/index.html');

  // janela nova e navegação para fora são negadas
  expect(await page.evaluate(() => window.open('https://example.com'))).toBeNull();
  await page.evaluate(() => {
    location.href = 'https://example.com/';
  });
  await page.waitForTimeout(500);
  expect(page.url()).toBe('sistemica://app/index.html');

  // fetch para fora é recusado (CSP connect-src 'none' e rede bloqueada)
  const fetchFora = await page.evaluate(() =>
    fetch('https://example.com/').then(
      () => 'passou',
      () => 'recusado',
    ),
  );
  expect(fetchFora).toBe('recusado');

  // a página não tem Node
  expect(await page.evaluate(() => typeof (globalThis as { require?: unknown }).require)).toBe('undefined');
  expect(await page.evaluate(() => typeof (globalThis as { process?: unknown }).process)).toBe('undefined');

  const canceladasNoPrincipal = await app.evaluate(() => (globalThis as { __sistemicaCanceladas?: string[] }).__sistemicaCanceladas ?? null);
  expect(canceladasNoPrincipal).not.toBeNull();
  // nenhum pedido de rede chegou a sair: o fetch acima é barrado pela CSP antes da sessão
  expect(canceladasNoPrincipal!.filter((u) => !u.startsWith('https://example.com'))).toEqual([]);
  expect(externas.filter((u) => !u.startsWith('https://example.com'))).toEqual([]);
  await app.close();
});
