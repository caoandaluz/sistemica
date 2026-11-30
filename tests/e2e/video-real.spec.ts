import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';
import { conferirTempo } from './tempo';

// Prova com o vídeo real de 47 min. Roda só localmente, com SISTEMICA_DADOS_REAIS apontando para a pasta da pesquisa.
const DADOS = process.env.SISTEMICA_DADOS_REAIS;
const VIDEO = DADOS ? join(DADOS, 'videos', 'uZIhM5ARXNs_720p.mp4') : '';

test.skip(!DADOS || !existsSync(VIDEO), 'sem SISTEMICA_DADOS_REAIS');

test('20 buscas no vídeo de 47 min, cada uma em menos de 0,5 s, com faixas distintas e fluxos fechados', async () => {
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SISTEMICA_TESTE: '1', SISTEMICA_MIDIA: `E=${VIDEO}`, SISTEMICA_VIDEO: 'E' },
  });
  const page = await app.firstWindow();
  const video = page.getByTestId('video');
  await video.evaluate((v: HTMLVideoElement) =>
    v.readyState >= 1 ? undefined : new Promise<void>((res) => v.addEventListener('loadedmetadata', () => res(), { once: true })),
  );
  const duracao = await video.evaluate((v: HTMLVideoElement) => v.duration);
  expect(duracao).toBeGreaterThan(46 * 60);

  // 20 posições espalhadas de 30 s a 46 min, fora de ordem
  const alvos = Array.from({ length: 20 }, (_, i) => 30 + ((i * 7) % 20) * ((46 * 60 - 30) / 19));
  const tempos: number[] = [];
  for (const alvo of alvos) {
    const ms = await video.evaluate(
      (v: HTMLVideoElement, t: number) =>
        new Promise<number>((res, rej) => {
          const t0 = performance.now();
          const fim = setTimeout(() => rej(new Error('seeked não veio em 5 s')), 5000);
          v.addEventListener(
            'seeked',
            () => {
              clearTimeout(fim);
              res(Math.abs(v.currentTime - t) < 1 ? performance.now() - t0 : -1);
            },
            { once: true },
          );
          v.currentTime = t;
        }),
      alvo,
    );
    tempos.push(ms);
  }
  console.log('tempos de busca (ms):', tempos.map((t) => Math.round(t)).join(', '));
  for (const t of tempos) {
    expect(t).toBeGreaterThanOrEqual(0);
    conferirTempo('busca no vídeo', t, 500, { estrito: true });
  }
  const faixas = await app.evaluate(() => (globalThis as { __sistemicaFaixas?: number[] }).__sistemicaFaixas ?? []);
  expect(new Set(faixas).size).toBeGreaterThanOrEqual(10);

  // ao sair da página, nenhum fluxo de leitura pode ficar aberto
  await page.evaluate(() => {
    const v = document.querySelector('video')!;
    v.pause();
    v.removeAttribute('src');
    v.load();
  });
  const fluxos = await app.evaluate(async () => {
    const f = (globalThis as { __sistemicaFluxos?: () => number }).__sistemicaFluxos!;
    for (let i = 0; i < 100 && f() !== 0; i++) await new Promise((r) => setTimeout(r, 50));
    return f();
  });
  expect(fluxos).toBe(0);
  await app.close();
});
