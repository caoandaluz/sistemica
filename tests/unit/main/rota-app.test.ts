import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { tratarApp } from '../../../src/main/rota-app';
import { limparTemporarias, temporaria } from '../../temporarias';

afterAll(limparTemporarias);

let raizTmp = '';
beforeAll(() => {
  const base = temporaria(join(tmpdir(), 'sistemica-rota-'));
  raizTmp = join(base, 'renderer');
  mkdirSync(join(raizTmp, 'assets'), { recursive: true });
  writeFileSync(join(raizTmp, 'index.html'), '<!doctype html><title>t</title>');
  writeFileSync(join(raizTmp, 'a.js'), 'export {}');
  writeFileSync(join(raizTmp, 'assets', 'b.css'), 'body{}');
  writeFileSync(join(base, 'segredo.txt'), 'não pode sair');
});

for (const u of [
  'sistemica://app/%2e%2e%2fpackage.json',
  'sistemica://app/..%5c..%5cpackage.json',
  'sistemica://app/C:/Windows/win.ini',
  'sistemica://app/index.html%00.js',
  'sistemica://app/%2e%2e/segredo.txt',
  'sistemica://app/../segredo.txt',
  'sistemica://app/%E0%A4%A',
  'sistemica://outro/index.html',
  'sistemica://app/assets',
  'sistemica://app/nao-existe.js',
])
  test(`recusado: ${u}`, async () => expect((await tratarApp(new Request(u), raizTmp)).status).toBe(404));

test('módulo com MIME de JavaScript', async () =>
  expect((await tratarApp(new Request('sistemica://app/a.js'), raizTmp)).headers.get('Content-Type')).toMatch(/text\/javascript/));

test('index.html com CSP e nosniff', async () => {
  const r = await tratarApp(new Request('sistemica://app/index.html'), raizTmp);
  expect(r.status).toBe(200);
  expect(r.headers.get('Content-Type')).toMatch(/text\/html/);
  expect(r.headers.get('Content-Security-Policy')).toContain("connect-src 'none'");
  expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(await r.text()).toContain('<title>t</title>');
});

test('subpasta', async () => {
  const r = await tratarApp(new Request('sistemica://app/assets/b.css'), raizTmp);
  expect(r.status).toBe(200);
  expect(r.headers.get('Content-Type')).toMatch(/text\/css/);
});

test('atalho simbólico para fora da pasta = 404', async () => {
  const { symlinkSync } = await import('node:fs');
  try {
    symlinkSync(join(raizTmp, '..', 'segredo.txt'), join(raizTmp, 'atalho.txt'), 'file');
  } catch {
    return; // Windows sem permissão para criar atalho simbólico: nada a testar
  }
  expect((await tratarApp(new Request('sistemica://app/atalho.txt'), raizTmp)).status).toBe(404);
});

test('raiz sem arquivo vira index.html', async () =>
  expect((await tratarApp(new Request('sistemica://app/'), raizTmp)).status).toBe(200));
