import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, join, relative, resolve, sep, isAbsolute } from 'node:path';
import { CSP } from './seguranca';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

const nao = () => new Response('', { status: 404, headers: { 'Content-Type': 'text/plain' } });

/** Resolve o arquivo pedido dentro de `raiz`; `null` se o pedido for inválido ou sair da pasta. */
export function resolverDentro(raiz: string, caminhoUrl: string): string | null {
  let rel: string;
  try {
    rel = decodeURIComponent(caminhoUrl);
  } catch {
    return null;
  }
  if (/[\0\\:]/.test(rel)) return null;
  const partes = rel.split('/').filter((p) => p !== '');
  if (partes.some((p) => p === '.' || p === '..')) return null;
  if (partes.length === 0) partes.push('index.html');
  const base = resolve(raiz);
  const alvo = resolve(base, ...partes);
  const r = relative(base, alvo);
  if (r === '' || r.startsWith('..') || isAbsolute(r) || r.split(sep).includes('..')) return null;
  return join(base, r);
}

export async function tratarApp(req: Request, raiz: string = join(__dirname, '../renderer')): Promise<Response> {
  let u: URL;
  try {
    u = new URL(req.url);
  } catch {
    return nao();
  }
  if (u.protocol !== 'sistemica:' || u.hostname !== 'app') return nao();
  const arquivo = resolverDentro(raiz, u.pathname);
  if (!arquivo) return nao();
  try {
    const s = await stat(arquivo);
    if (!s.isFile()) return nao();
    // atalho simbólico não sai da pasta (revisão, achado 13); dentro do app.asar não há atalhos
    if (!/\.asar([\\/]|$)/.test(arquivo)) {
      const [raizReal, alvoReal] = await Promise.all([realpath(raiz), realpath(arquivo)]);
      if (!alvoReal.startsWith(raizReal + sep)) return nao();
    }
    const corpo = await readFile(arquivo);
    return new Response(corpo, {
      status: 200,
      headers: {
        'Content-Type': MIME[extname(arquivo).toLowerCase()] ?? 'application/octet-stream',
        'Content-Security-Policy': CSP,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return nao();
  }
}
