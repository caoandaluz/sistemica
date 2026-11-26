import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { entrarNoProjeto, lancar, pacoteFicticio } from './ajuda';

// Vídeo e transcrição sincronizados na Ficha, com o preload real e o pacote fictício. O vídeo do pacote fictício é o
// clipe de teste de 20 s. Nenhum teste toca som: o app nunca dá play sozinho e os testes só mudam `currentTime`
// (com `muted` ligado antes de qualquer coisa).
//
// Comentário usado: L C0013 ("recorrido del video"), com 16 momentos; os primeiros começam em 0, 4, 9 e 14 s e casam
// com os segmentos 0 a 3 de L (0-4, 4-9, 9-14, 14-19). E C0009 tem um momento em 01:08 (além dos 20 s do clipe).

async function abrir(dadosApp?: string): Promise<{ app: ElectronApplication; page: Page; dadosApp: string }> {
  return lancar({ pacote: await pacoteFicticio(), ...(dadosApp ? { dadosApp } : {}) });
}

async function abrirFicha(page: Page, texto: string) {
  await page.getByRole('tab', { name: 'Tabela mestre' }).click();
  await expect(page.getByTestId('grade')).toBeVisible();
  const etiquetas = page.getByTestId('etiqueta-filtro');
  while ((await etiquetas.count()) > 0) await etiquetas.first().getByRole('button', { name: /Remover condição/ }).click();
  await page.getByTestId('menu-condicao').click();
  await page.getByLabel('Texto da condição').fill(texto);
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(etiquetas).toHaveCount(1);
  await page.getByRole('button', { name: /^Abrir a ficha de/ }).first().click();
  await expect(page.getByTestId('ficha')).toBeVisible();
}

async function entrarEAbrir(page: Page, texto: string) {
  await entrarNoProjeto(page, 'Teste');
  await expect(page.getByTestId('grade')).toBeVisible();
  await abrirFicha(page, texto);
}

const video = (page: Page) => page.getByTestId('video-ficha');
const atual = (page: Page) => page.locator('[data-testid=segmento][aria-current=true]');

async function metadados(v: Locator) {
  await v.evaluate((el: HTMLVideoElement) => {
    el.muted = true;
    return el.readyState >= 1 ? undefined : new Promise<void>((res) => el.addEventListener('loadedmetadata', () => res(), { once: true }));
  });
}

const tempo = (v: Locator) => v.evaluate((el: HTMLVideoElement) => el.currentTime);

test('Ficha: o vídeo abre parado no início do trecho e a transcrição destaca o segmento', async () => {
  const { app, page } = await abrir();
  await entrarEAbrir(page, 'recorrido del video');
  const v = video(page);
  await metadados(v);

  await expect(v).toHaveAttribute('preload', 'metadata');
  expect(await v.evaluate((el: HTMLVideoElement) => el.autoplay)).toBe(false);
  expect(await v.evaluate((el: HTMLVideoElement) => el.paused)).toBe(true);
  expect(await tempo(v)).toBeLessThan(0.5);
  await expect(atual(page)).toHaveCount(1);
  await expect(atual(page)).toHaveAttribute('data-id', '0');
  await expect(page.getByTestId('rolando-com-video')).toBeVisible();
  await expect(page.getByTestId('quadro-video').getByRole('button', { name: 'Explicação' })).toBeVisible();
  await expect(page.getByTestId('quadro-transcricao').getByRole('button', { name: 'Explicação' })).toBeVisible();
  // os momentos aparecem como botões; o texto da transcrição vem como texto
  expect(await page.getByTestId('momento').count()).toBe(16);
  await expect(page.getByTestId('segmento').first()).toContainText('Hoy hablamos del puente');
  await app.close();
});

test('Ficha: momento além do clipe posiciona o vídeo no fim, parado', async () => {
  const { app, page } = await abrir();
  await entrarEAbrir(page, 'trecho do decreto'); // E C0009: momento em 01:08
  const v = video(page);
  await metadados(v);
  await expect.poll(() => tempo(v)).toBeGreaterThan(19); // o clipe tem 20 s; o destino (68 s) é limitado à duração
  expect(await v.evaluate((el: HTMLVideoElement) => el.paused)).toBe(true);
  await expect(page.getByTestId('momento')).toContainText('01:08');
  await app.close();
});

test('Ficha: clicar num segmento move o vídeo, sem dar play', async () => {
  const { app, page } = await abrir();
  await entrarEAbrir(page, 'recorrido del video');
  const v = video(page);
  await metadados(v);

  const seeked = v.evaluate((el: HTMLVideoElement) => new Promise<number>((res) => el.addEventListener('seeked', () => res(el.currentTime), { once: true })));
  await page.locator('[data-testid=segmento][data-id="2"]').click(); // 00:09-00:14
  expect(Math.abs((await seeked) - 9)).toBeLessThan(0.5);
  expect(await v.evaluate((el: HTMLVideoElement) => el.paused)).toBe(true);
  await expect(atual(page)).toHaveAttribute('data-id', '2');
  await app.close();
});

test('Ficha: mover o vídeo destaca o segmento certo', async () => {
  const { app, page } = await abrir();
  await entrarEAbrir(page, 'recorrido del video');
  const v = video(page);
  await metadados(v);

  await v.evaluate((el: HTMLVideoElement) => {
    el.currentTime = 16;
  });
  await expect(atual(page)).toHaveAttribute('data-id', '3'); // 00:14-00:19
  await v.evaluate((el: HTMLVideoElement) => {
    el.currentTime = 5;
  });
  await expect(atual(page)).toHaveAttribute('data-id', '1'); // 00:04-00:09
  expect(await v.evaluate((el: HTMLVideoElement) => el.paused)).toBe(true);
  await app.close();
});

test('Ficha: rolar a transcrição suspende o seguimento; "voltar a seguir" retoma', async () => {
  const { app, page } = await abrir();
  await entrarEAbrir(page, 'recorrido del video');
  const v = video(page);
  await metadados(v);

  const lista = page.getByTestId('lista-segmentos');
  await expect(page.getByTestId('voltar-a-seguir')).toHaveCount(0);
  await lista.hover();
  await page.mouse.wheel(0, 200);
  await expect(page.getByTestId('voltar-a-seguir')).toBeVisible();
  await expect(page.getByTestId('rolando-com-video')).toHaveCount(0);

  // com o seguimento suspenso, o destaque continua acompanhando o vídeo
  await v.evaluate((el: HTMLVideoElement) => {
    el.currentTime = 10;
  });
  await expect(atual(page)).toHaveAttribute('data-id', '2');

  await page.getByTestId('voltar-a-seguir').click();
  await expect(page.getByTestId('voltar-a-seguir')).toHaveCount(0);
  await expect(page.getByTestId('rolando-com-video')).toBeVisible();
  await app.close();
});

test('Ficha: botão de momento leva o vídeo ao instante; momento sem trecho avisa', async () => {
  const { app, page } = await abrir();
  await entrarEAbrir(page, 'recorrido del video');
  const v = video(page);
  await metadados(v);

  const seeked = v.evaluate((el: HTMLVideoElement) => new Promise<number>((res) => el.addEventListener('seeked', () => res(el.currentTime), { once: true })));
  await page.getByTestId('momento').filter({ hasText: '00:09' }).first().click();
  expect(Math.abs((await seeked) - 9)).toBeLessThan(0.5);
  await expect(atual(page)).toHaveAttribute('data-id', '2');
  expect(await v.evaluate((el: HTMLVideoElement) => el.paused)).toBe(true);

  await app.close();
});

test('Ficha: momento que não casa mostra "sem trecho correspondente na transcrição"', async () => {
  const { app, page } = await abrir();
  await entrarEAbrir(page, 'Ese minuto de silencio'); // L C0014
  await expect(page.getByTestId('ficha-id')).toHaveText('Laje · C0014');
  await expect(page.getByTestId('momento')).toContainText('sem trecho correspondente na transcrição');
  await app.close();
});

test('Ficha: vídeo ausente do projeto mostra o aviso e a transcrição continua', async () => {
  const primeira = await abrir();
  await entrarNoProjeto(primeira.page, 'Teste');
  await expect(primeira.page.getByTestId('grade')).toBeVisible();
  await primeira.app.close();

  const raiz = join(primeira.dadosApp, 'projetos');
  const projeto = readdirSync(raiz)[0] as string;
  rmSync(join(raiz, projeto, 'midia', 'video-L.mp4'));

  const { app, page } = await abrir(primeira.dadosApp);
  await entrarEAbrir(page, 'recorrido del video');
  await expect(page.getByTestId('video-indisponivel')).toHaveText('Vídeo não encontrado no projeto; a transcrição continua disponível');
  await expect(page.getByTestId('video-ficha')).toHaveCount(0);
  await expect(page.getByTestId('segmento').first()).toContainText('Hoy hablamos del puente');
  await expect(atual(page)).toHaveCount(1); // o segmento do início do momento continua destacado
  await app.close();
});
