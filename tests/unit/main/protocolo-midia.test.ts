import { copyFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, afterEach, expect, test } from 'vitest';
import { fluxosAbertos, limparRegistro, registrarMidia } from '../../../src/main/midia-registro';
import { tratarPedido } from '../../../src/main/protocolo';
import { limparTemporarias, temporaria } from '../../temporarias';

afterAll(limparTemporarias);

const fixture = resolve('tests/fixtures/midia/teste-20s.mp4');
const TAM = statSync(fixture).size;
const esperarFluxos = async (n: number) => {
  for (let i = 0; i < 50 && fluxosAbertos() !== n; i++) await new Promise((r) => setTimeout(r, 20));
  return fluxosAbertos();
};

afterEach(() => limparRegistro());

test('id desconhecido = 404', async () => expect((await tratarPedido(new Request('sistemica://midia/video/X'))).status).toBe(404));
test('id fora do padrão = 404', async () => {
  registrarMidia('T', fixture);
  for (const u of ['sistemica://midia/video/%2e%2e%2fsegredo', 'sistemica://midia/video/../../segredo', 'sistemica://midia/video/T/x', 'sistemica://midia/audio/T', 'sistemica://midia/video/'])
    expect((await tratarPedido(new Request(u))).status, u).toBe(404);
});
test('registrar recusa id inválido', () => expect(() => registrarMidia('../x', fixture)).toThrow());

test('faixa válida = 206 com Content-Range', async () => {
  registrarMidia('T', fixture);
  const r = await tratarPedido(new Request('sistemica://midia/video/T', { headers: { Range: 'bytes=0-99' } }));
  expect(r.status).toBe(206);
  expect(r.headers.get('Content-Range')).toBe(`bytes 0-99/${TAM}`);
  expect(r.headers.get('Content-Length')).toBe('100');
  expect(r.headers.get('Accept-Ranges')).toBe('bytes');
  expect(r.headers.get('Content-Type')).toBe('video/mp4');
  expect((await r.arrayBuffer()).byteLength).toBe(100);
  expect(await esperarFluxos(0)).toBe(0);
});

test('sem Range = 200 completo', async () => {
  registrarMidia('T', fixture);
  const r = await tratarPedido(new Request('sistemica://midia/video/T'));
  expect(r.status).toBe(200);
  expect((await r.arrayBuffer()).byteLength).toBe(TAM);
});

test('faixa inválida = 416', async () => {
  registrarMidia('T', fixture);
  const r = await tratarPedido(new Request('sistemica://midia/video/T', { headers: { Range: 'bytes=999999999-' } }));
  expect(r.status).toBe(416);
  expect(r.headers.get('Content-Range')).toBe(`bytes */${TAM}`);
});

test('vídeo de zero bytes = 200 vazio, sem exceção', async () => {
  const vazio = join(temporaria(join(tmpdir(), 'sistemica-vazio-')), 'v.mp4');
  writeFileSync(vazio, '');
  registrarMidia('V', vazio);
  const r = await tratarPedido(new Request('sistemica://midia/video/V'));
  expect(r.status).toBe(200);
  expect((await r.arrayBuffer()).byteLength).toBe(0);
});

test('arquivo registrado que sumiu = 404, sem exceção', async () => {
  registrarMidia('T', join(tmpdir(), 'nao-existe-sistemica.mp4'));
  expect((await tratarPedido(new Request('sistemica://midia/video/T'))).status).toBe(404);
});

test('corpo cancelado fecha o fluxo de leitura', async () => {
  registrarMidia('T', fixture);
  const r = await tratarPedido(new Request('sistemica://midia/video/T', { headers: { Range: 'bytes=0-' } }));
  const leitor = r.body!.getReader();
  await leitor.read();
  await leitor.cancel();
  expect(await esperarFluxos(0)).toBe(0);
});

test('pedido abortado fecha o fluxo de leitura', async () => {
  registrarMidia('T', fixture);
  const ac = new AbortController();
  const r = await tratarPedido(new Request('sistemica://midia/video/T', { headers: { Range: 'bytes=0-' }, signal: ac.signal }));
  const leitor = r.body!.getReader();
  await leitor.read();
  ac.abort();
  expect(await esperarFluxos(0)).toBe(0);
});

test("caminho com acento, apóstrofo e espaço (Review Focus 2)", async () => {
  const pasta = join(temporaria(join(tmpdir(), 'sistemica-')), "João D'Ávila", 'Área de Trabalho – teste');
  mkdirSync(pasta, { recursive: true });
  const destino = join(pasta, 'vídeo L.mp4');
  copyFileSync(fixture, destino);
  registrarMidia('L', destino);
  const r = await tratarPedido(new Request('sistemica://midia/video/L', { headers: { Range: 'bytes=10-19' } }));
  expect(r.status).toBe(206);
  expect((await r.arrayBuffer()).byteLength).toBe(10);
});

test('rota app continua servida pelo mesmo manipulador', async () =>
  expect((await tratarPedido(new Request('sistemica://app/%2e%2e%2fpackage.json'))).status).toBe(404));
