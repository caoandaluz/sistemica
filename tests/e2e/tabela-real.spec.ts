import { existsSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { entrarNoProjeto, lancar } from './ajuda';
import { conferirTempo } from './tempo';

// Desempenho com o pacote real (4.335 linhas). Roda só localmente, com SISTEMICA_PACOTE_REAL apontando para o pacote.
// Não imprime texto de comentário, só tempos e contagens.
const PACOTE = process.env.SISTEMICA_PACOTE_REAL;

test.skip(!PACOTE || !existsSync(PACOTE), 'sem SISTEMICA_PACOTE_REAL');

test('tabela real: primeira linha em menos de 2 s, rolagem sem travar e poucos nós no DOM', async () => {
  test.setTimeout(300_000);
  // primeira abertura: instala o pacote real (leva alguns segundos) e fecha
  const inicio = Date.now();
  const primeira = await lancar({ pacote: PACOTE! });
  try {
    await entrarNoProjeto(primeira.page, 'Teste');
    await primeira.page.locator('[data-testid=linha]').first().waitFor({ timeout: 120_000 });
    console.log('instalar e abrir o pacote real (ms):', Date.now() - inicio);
  } finally {
    await primeira.app.close();
  }

  // segunda abertura: o projeto já instalado; mede da escolha do projeto até a primeira linha
  const { app, page } = await lancar({ dadosApp: primeira.dadosApp });
  try {
    await expect(page.getByRole('button', { name: /Laje e Eduardo/ })).toBeVisible();
    const t0 = Date.now();
    await page.getByRole('button', { name: /Laje e Eduardo/ }).click();
    await page.locator('[data-testid=linha]').first().waitFor();
    const primeiraLinhaMs = Date.now() - t0;
    console.log('primeira linha visível (ms):', primeiraLinhaMs);
    conferirTempo('primeira linha visível', primeiraLinhaMs, 2000, { estrito: true });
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
    conferirTempo('maior intervalo entre quadros', maiorIntervalo, 100, { estrito: true });

    const nos = await page.locator('[data-testid=linha]').count();
    console.log('nós de linha no DOM:', nos);
    expect(nos).toBeLessThan(120);
  } finally {
    await app.close();
  }
});
