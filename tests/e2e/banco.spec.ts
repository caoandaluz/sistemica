import { _electron as electron, expect, test } from '@playwright/test';
import { esperarPronto } from './ajuda';

test('prova.banco no app: grava, lê e confere os pragmas', async () => {
  const app = await electron.launch({ args: ['.'], env: { ...process.env, SISTEMICA_TESTE: '1' } });
  const page = await app.firstWindow();
  await esperarPronto(page);
  await expect(page.getByTestId('versao')).toHaveText(/\d/);
  const r = await page.evaluate(() => window.sistemica.provaBanco());
  expect(r).toMatchObject({ motor: 'node:sqlite', ok: true, pragmas: { journal_mode: 'delete', synchronous: 2, foreign_keys: 1, trusted_schema: 0, busy_timeout: 5000 } });
  expect(r.versaoSqlite).toMatch(/^3\.\d+\.\d+$/);
  await app.close();
});
