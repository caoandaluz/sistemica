import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { createWriteStream } from 'node:fs';
import { expect, test } from '@playwright/test';
import yazl from 'yazl';
import type { Progresso } from '../../src/compartilhado/tipos';
import { montarBancoHostil } from '../apoio/banco-hostil';
import { lerZip } from '../apoio/ler-zip';
import { lancar, pacoteFicticio, pastaTemporaria } from './ajuda';

// Saída do programa com uma thread dos trabalhos presa numa chamada nativa (revisão final do Fable, I2): um pacote com
// o trabalho cujo banco foi feito para travar a leitura do esquema (`tests/apoio/banco-hostil.ts`) prende a thread no
// SQLite, onde `terminate()` não chega. Antes, fechar a janela deixava o processo vivo (com um núcleo ocupado),
// segurando a instância única: o programa não abria de novo. Agora a fila responde sem a thread, e a saída, sobrando
// thread presa, sai à força: o processo termina em menos de 15 s (10 s de espera, o cancelamento e a saída).

type Janela = Window & { __progressos?: Progresso[] };

/** O pacote fictício com `trabalho/info.json` e um `trabalho/projeto.sqlite` hostil (680 ponteiros em 6 níveis). */
async function pacoteHostil(): Promise<string> {
  const pasta = pastaTemporaria('sistemica-e2e-hostil-');
  const entradas = await lerZip(await pacoteFicticio());
  const manifesto = JSON.parse(entradas.find((e) => e.nome === 'manifesto.json')!.dados.toString('utf8')) as { idProjeto: string };
  const banco = join(pasta, 'hostil.sqlite');
  montarBancoHostil(banco);
  const info = {
    formato: 1,
    versaoPrograma: '1.0.0',
    exportadoEm: '2026-12-02T12:00:00.000Z',
    comVideos: entradas.some((e) => e.nome.startsWith('midia/') && !e.nome.endsWith('/')),
    idProjeto: manifesto.idProjeto,
    ultimoEvento: 1,
    hashUltimoEvento: 'a'.repeat(64),
  };
  const zip = new yazl.ZipFile();
  for (const e of entradas) {
    if (e.nome.endsWith('/')) zip.addEmptyDirectory(e.nome);
    else zip.addBuffer(e.dados, e.nome, { compress: e.metodo === 8 });
  }
  zip.addBuffer(Buffer.from(JSON.stringify(info)), 'trabalho/info.json');
  zip.addFile(banco, 'trabalho/projeto.sqlite');
  zip.end();
  const destino = join(pasta, 'pacote-hostil.zip');
  await new Promise<void>((res, rej) => {
    zip.outputStream.pipe(createWriteStream(destino)).on('close', () => res()).on('error', rej);
  });
  return destino;
}

test('fechar com a thread presa na conferência do banco do pacote: o processo termina em menos de 15 s', async () => {
  test.setTimeout(120_000);
  const { app, page } = await lancar({ pacote: await pacoteHostil() });
  const processo = app.process();
  const saiu = new Promise<number>((res) => {
    if (processo.exitCode !== null || processo.signalCode !== null) res(Date.now());
    else processo.once('exit', () => res(Date.now()));
  });
  try {
    const nome = page.getByLabel('Seu nome');
    await nome.fill('Pesquisador Teste');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.evaluate(() => {
      const w = window as Janela;
      w.__progressos = [];
      window.sistemica.tarefa.aoProgresso((p) => w.__progressos!.push(p));
    });
    await page.getByRole('button', { name: 'Abrir pacote' }).click();
    // a thread começou a conferência (o primeiro aviso dela) e, um instante depois, está presa na leitura do esquema
    await expect
      .poll(() => page.evaluate(() => ((window as Janela).__progressos ?? []).filter((p) => p.rotulo === 'Conferindo o banco do pacote').length), { timeout: 60_000 })
      .toBeGreaterThanOrEqual(2);
    await page.waitForTimeout(1000);

    const t0 = Date.now();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
    const fim = await Promise.race([saiu, new Promise<null>((r) => setTimeout(() => r(null), 25_000))]);
    expect(fim, 'o processo continuou vivo 25 s depois de fechar a janela').not.toBeNull();
    const ms = fim! - t0;
    console.log(`saída com thread presa: ${ms} ms`);
    expect(ms).toBeLessThan(15_000);
  } finally {
    // o processo que ficou vivo (a falha que este teste pega) não pode sobrar: no Windows, a árvore inteira
    if (processo.exitCode === null && processo.signalCode === null && processo.pid !== undefined) {
      if (process.platform === 'win32') spawnSync('taskkill', ['/F', '/T', '/PID', String(processo.pid)]);
      else processo.kill('SIGKILL');
    }
  }
});
