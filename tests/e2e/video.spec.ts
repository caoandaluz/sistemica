import { resolve } from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';
import { esperarPronto } from './ajuda';

test('vídeo busca para 00:00:12 e dispara seeked', async () => {
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SISTEMICA_TESTE: '1', SISTEMICA_MIDIA: `T=${resolve('tests/fixtures/midia/teste-20s.mp4')}`, SISTEMICA_VIDEO: 'T' },
  });
  const page = await app.firstWindow();
  await esperarPronto(page);
  const video = page.getByTestId('video');
  await expect(video).toBeVisible();
  // espera os metadados
  await video.evaluate((v: HTMLVideoElement) =>
    v.readyState >= 1 ? undefined : new Promise<void>((res) => v.addEventListener('loadedmetadata', () => res(), { once: true })),
  );
  expect(await video.evaluate((v: HTMLVideoElement) => Math.round(v.duration))).toBe(20);
  const ok = await video.evaluate(
    (v: HTMLVideoElement) =>
      new Promise<boolean>((res) => {
        v.addEventListener('seeked', () => res(Math.abs(v.currentTime - 12) < 0.5), { once: true });
        v.currentTime = 12;
      }),
  );
  expect(ok).toBe(true);
  // toca sem som por meio segundo
  const tocou = await video.evaluate(async (v: HTMLVideoElement) => {
    v.muted = true;
    await v.play();
    await new Promise((r) => setTimeout(r, 500));
    v.pause();
    return v.currentTime > 12;
  });
  expect(tocou).toBe(true);
  const faixas = await app.evaluate(() => (globalThis as { __sistemicaFaixas?: number[] }).__sistemicaFaixas ?? []);
  expect(faixas.length).toBeGreaterThan(0);
  await app.close();
});
