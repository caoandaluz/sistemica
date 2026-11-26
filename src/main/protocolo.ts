import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { interpretarFaixa } from './faixa';
import { caminhoDaMidia, fluxoAberto, fluxoFechado } from './midia-registro';
import { tratarApp } from './rota-app';

/** Inícios de faixa servidos (registrados só quando `registrarFaixas` está ligado, para os testes). */
export const faixasServidas: number[] = [];
let registrarFaixas = false;
export function ligarRegistroDeFaixas(): void {
  registrarFaixas = true;
}

const nao = (status = 404) => new Response('', { status, headers: { 'Content-Type': 'text/plain' } });

function fluxo(caminho: string, inicio: number, fim: number, sinal?: AbortSignal): ReadableStream<Uint8Array> {
  const rs = createReadStream(caminho, { start: inicio, end: fim, highWaterMark: 256 * 1024 });
  fluxoAberto();
  rs.once('close', fluxoFechado);
  const aoAbortar = () => rs.destroy();
  if (sinal) {
    if (sinal.aborted) rs.destroy();
    else sinal.addEventListener('abort', aoAbortar, { once: true });
    rs.once('close', () => sinal.removeEventListener('abort', aoAbortar));
  }
  return Readable.toWeb(rs) as ReadableStream<Uint8Array>;
}

async function tratarMidia(u: URL, req: Request): Promise<Response> {
  const partes = u.pathname.split('/');
  // esperado: ['', 'video', '<id>']
  if (partes.length !== 3 || partes[0] !== '' || partes[1] !== 'video') return nao();
  const caminho = caminhoDaMidia(partes[2] ?? '');
  if (!caminho) return nao();
  let tamanho: number;
  try {
    const s = await stat(caminho);
    if (!s.isFile()) return nao();
    tamanho = s.size;
  } catch {
    return nao();
  }
  const base = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (tamanho === 0) return new Response('', { status: 200, headers: { ...base, 'Content-Length': '0' } }); // revisão, achado 10
  const faixa = interpretarFaixa(req.headers.get('Range'), tamanho);
  if (faixa === 'invalida') return new Response('', { status: 416, headers: { ...base, 'Content-Range': `bytes */${tamanho}` } });
  if (faixa === null) {
    return new Response(fluxo(caminho, 0, tamanho - 1, req.signal), { status: 200, headers: { ...base, 'Content-Length': String(tamanho) } });
  }
  if (registrarFaixas) faixasServidas.push(faixa.inicio);
  return new Response(fluxo(caminho, faixa.inicio, faixa.fim, req.signal), {
    status: 206,
    headers: { ...base, 'Content-Length': String(faixa.fim - faixa.inicio + 1), 'Content-Range': `bytes ${faixa.inicio}-${faixa.fim}/${tamanho}` },
  });
}

/** Manipulador único do esquema `sistemica:` (rotas `app` e `midia`). Nunca lança. */
export async function tratarPedido(req: Request): Promise<Response> {
  try {
    const u = new URL(req.url);
    if (u.protocol !== 'sistemica:') return nao();
    if (u.hostname === 'app') return await tratarApp(req);
    if (u.hostname === 'midia') return await tratarMidia(u, req);
    return nao();
  } catch {
    return nao(500);
  }
}
