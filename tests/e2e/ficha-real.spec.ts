import { existsSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { entrarNoProjeto, lancar } from './ajuda';
import { conferirTempo } from './tempo';

// Desempenho da Ficha com o pacote real. Roda só localmente, com SISTEMICA_PACOTE_REAL apontando para o pacote.
// Não imprime texto de comentário, só tempos e contagens. Nenhum som: só se muda `currentTime`, nunca se dá play.
const PACOTE = process.env.SISTEMICA_PACOTE_REAL;

test.skip(!PACOTE || !existsSync(PACOTE), 'sem SISTEMICA_PACOTE_REAL');

type Alvo = { video: 'L' | 'E'; id: string };

/** Pela Tabela mestre: filtra pelo id e clica no botão de ficha da linha exata (vídeo e id). */
async function abrirPelaTabela(page: Page, alvo: Alvo) {
  const etiquetas = page.getByTestId('etiqueta-filtro');
  while ((await etiquetas.count()) > 0) await etiquetas.first().getByRole('button', { name: /Remover condição/ }).click();
  await page.getByTestId('menu-condicao').click();
  await page.getByLabel('Coluna da condição').selectOption('id');
  await page.getByLabel('Texto da condição').fill(alvo.id);
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(etiquetas).toHaveCount(1);
  const rotulo = alvo.video === 'L' ? 'Laje' : 'Eduardo';
  const linha = page
    .getByTestId('linha')
    .filter({ has: page.locator('.cel-id', { hasText: new RegExp(`^${alvo.id.replace('.', '\\.')}$`) }) })
    .filter({ has: page.locator('.cel-video', { hasText: rotulo }) });
  await linha.first().waitFor();
  const botao = linha.first().getByRole('button', { name: /^Abrir a ficha de/ });
  const t0 = Date.now();
  await botao.click();
  await page.locator('[data-testid=segmento][aria-current=true]').waitFor();
  const ms = Date.now() - t0;
  await expect(page.getByTestId('ficha-id')).toContainText(alvo.id);
  return ms;
}

test('ficha real: 20 fichas com momento abrem em menos de 1 s, com o segmento destacado; busca no vídeo em menos de 0,5 s', async () => {
  test.setTimeout(600_000);
  const primeira = await lancar({ pacote: PACOTE! });
  try {
    await entrarNoProjeto(primeira.page, 'Teste');
    await primeira.page.locator('[data-testid=linha]').first().waitFor({ timeout: 120_000 });
  } finally {
    await primeira.app.close();
  }

  const { app, page } = await lancar({ dadosApp: primeira.dadosApp });
  try {
    await page.getByRole('button', { name: /Laje e Eduardo/ }).click();
    await page.locator('[data-testid=linha]').first().waitFor();

    // 20 comentários com momento, espalhados pela tabela (10 de cada vídeo, quando houver)
    const linhas = await page.evaluate(() => (window as unknown as { sistemica: { tabela: { obter(): Promise<{ video: 'L' | 'E'; id: string; momentos: string[] }[]> } } }).sistemica.tabela.obter());
    const com = linhas.filter((l) => l.momentos.length > 0 && !l.id.includes('.')); // o filtro por texto acha os comentários de primeiro nível pelo id
    const escolher = (v: 'L' | 'E') => {
      const dele = com.filter((l) => l.video === v);
      const passo = Math.max(1, Math.floor(dele.length / 10));
      return dele.filter((_, i) => i % passo === 0).slice(0, 10);
    };
    const alvos: Alvo[] = [...escolher('L'), ...escolher('E')].slice(0, 20).map((l) => ({ video: l.video, id: l.id }));
    console.log('comentários com momento:', com.length, '| fichas medidas:', alvos.length);
    expect(alvos.length).toBe(20);

    const tempos: number[] = [];
    for (const alvo of alvos) {
      await page.getByRole('tab', { name: 'Tabela mestre' }).click();
      await expect(page.getByTestId('grade')).toBeVisible();
      tempos.push(await abrirPelaTabela(page, alvo));
    }
    console.log('abrir a ficha com segmento destacado (ms):', tempos.join(' '), '| máximo:', Math.max(...tempos));
    for (const t of tempos) conferirTempo('abrir a ficha com segmento destacado', t, 1000, { estrito: true });

    // busca pelo segmento: leva o vídeo (ou, sem vídeo no pacote, clica no segmento) para longe e espera o destaque
    const v = page.getByTestId('video-ficha');
    const temVideo = (await v.count()) > 0;
    const todos = page.getByTestId('segmento');
    const n = await todos.count();
    console.log('segmentos na transcrição aberta:', n, '| vídeo disponível:', temVideo);
    const alvoId = await todos.nth(Math.floor(n * 0.8)).getAttribute('data-id');
    const antes = await page.locator('[data-testid=segmento][aria-current=true]').getAttribute('data-id');
    const inicio = await page.evaluate(async (id) => {
      const api = (window as unknown as { sistemica: { transcricao: { obter(p: { video: string }): Promise<{ id: number; inicio: number }[]> } } }).sistemica;
      const video = document.querySelector('[data-testid=ficha-id]')?.textContent?.startsWith('Laje') ? 'L' : 'E';
      return (await api.transcricao.obter({ video })).find((x) => String(x.id) === id)?.inicio ?? 0;
    }, alvoId);
    const t0 = Date.now();
    if (temVideo) {
      await v.evaluate((el: HTMLVideoElement, t) => {
        el.muted = true;
        el.currentTime = t; // só muda o instante; nunca dá play
      }, inicio);
    } else {
      await todos.nth(Math.floor(n * 0.8)).click();
    }
    await page.locator(`[data-testid=segmento][data-id="${alvoId}"][aria-current=true]`).waitFor();
    const busca = Date.now() - t0;
    console.log('busca pelo segmento (ms):', busca, '| mudou de segmento:', antes !== alvoId);
    conferirTempo('busca pelo segmento', busca, 500, { estrito: true });
    if (temVideo) expect(await v.evaluate((el: HTMLVideoElement) => el.paused)).toBe(true);
  } finally {
    await app.close();
  }
});
