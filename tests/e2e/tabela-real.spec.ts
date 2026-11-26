import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';

// Desempenho com o pacote real (4.335 linhas). Roda só localmente, com SISTEMICA_PACOTE_REAL apontando para o pacote.
// liberar depois da Tarefa 5 (precisa do preload real).
const PACOTE = process.env.SISTEMICA_PACOTE_REAL;

test.skip(!PACOTE || !existsSync(PACOTE), 'sem SISTEMICA_PACOTE_REAL');
test.skip(true, 'liberar depois da Tarefa 5');

test('tabela real: primeira linha em menos de 2 s, rolagem sem travar e poucos nós no DOM', async () => {
  const dados = mkdtempSync(join(tmpdir(), 'sistemica-real-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SISTEMICA_TESTE: '1', SISTEMICA_DADOS_APP: dados, SISTEMICA_PACOTE: PACOTE! },
  });
  try {
  const page = await app.firstWindow();
  const nome = page.getByLabel('Seu nome');
  if (await nome.isVisible().catch(() => false)) {
    await nome.fill('Teste');
    await page.getByRole('button', { name: 'Continuar' }).click();
  }
  await page.getByRole('button', { name: 'Abrir pacote' }).click(); // instala o pacote real e abre o projeto

  const t0 = Date.now();
  await page.locator('[data-testid=linha]').first().waitFor();
  const primeiraLinhaMs = Date.now() - t0;
  console.log('primeira linha visível (ms):', primeiraLinhaMs);
  expect(primeiraLinhaMs).toBeLessThan(2000);
  await expect(page.getByTestId('contador')).toContainText('4.335');

  // rola do topo ao fim em 40 passos e mede o maior intervalo entre quadros
  const maiorIntervalo = await page.getByTestId('grade').evaluate(async (g) => {
    const max = g.scrollHeight - g.clientHeight;
    let maior = 0;
    let ultimo = performance.now();
    let parar = false;
    const medir = (agora: number) => {
      maior = Math.max(maior, agora - ultimo);
      ultimo = agora;
      if (!parar) requestAnimationFrame(medir);
    };
    requestAnimationFrame(medir);
    for (let i = 1; i <= 40; i++) {
      g.scrollTop = (max * i) / 40;
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    parar = true;
    return maior;
  });
  console.log('maior intervalo entre quadros (ms):', Math.round(maiorIntervalo));
  expect(maiorIntervalo).toBeLessThan(100);

  const nos = await page.locator('[data-testid=linha]').count();
  console.log('nós de linha no DOM:', nos);
  expect(nos).toBeLessThan(120);
  } finally {
    await app.close();
    rmSync(dados, { recursive: true, force: true });
  }
});
