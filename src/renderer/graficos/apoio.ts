// Apoio puro dos componentes de gráfico (sem React, sem DOM): números seguros, teclado, cores e escala. Tudo
// determinístico, para os testes e para o PNG saírem iguais aos da tela.
import type { Posicao } from '../../compartilhado/tipos';

/** Número finito e não negativo (um dado quebrado vira 0, nunca NaN nos atributos do SVG). */
export function num(x: unknown): number {
  return typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0;
}

/** Arredonda a 2 casas para o SVG não carregar ruído de ponto flutuante. */
export function r2(x: number): number {
  return Math.round(x * 100) / 100;
}

export const milhar = (n: number): string => num(n).toLocaleString('pt-BR');

export const comentarios = (n: number): string => `${milhar(n)} ${n === 1 ? 'comentário' : 'comentários'}`;

/** Enter e espaço ativam uma marca clicável. */
export function ehTeclaDeAtivar(tecla: string): boolean {
  return tecla === 'Enter' || tecla === ' ' || tecla === 'Spacebar';
}

export type Celula = { l: number; c: number };

/**
 * Tabindex móvel da matriz: a célula seguinte a uma tecla de navegação (setas; Home/End na linha; Ctrl+Home/End na
 * matriz), sem sair dela. `null` para qualquer outra tecla (o gráfico não a trata).
 */
export function proximaCelula(atual: Celula, tecla: string, n: number, ctrl = false): Celula | null {
  if (n <= 0) return null;
  const ult = n - 1;
  const { l, c } = atual;
  switch (tecla) {
    case 'ArrowUp':
      return { l: Math.max(0, l - 1), c };
    case 'ArrowDown':
      return { l: Math.min(ult, l + 1), c };
    case 'ArrowLeft':
      return { l, c: Math.max(0, c - 1) };
    case 'ArrowRight':
      return { l, c: Math.min(ult, c + 1) };
    case 'Home':
      return ctrl ? { l: 0, c: 0 } : { l, c: 0 };
    case 'End':
      return ctrl ? { l: ult, c: ult } : { l, c: ult };
    default:
      return null;
  }
}

/** Tabindex móvel de uma fileira (linha do tempo): setas, Home e End. `null` para outra tecla. */
export function proximoIndice(atual: number, tecla: string, total: number): number | null {
  if (total <= 0) return null;
  const ult = total - 1;
  switch (tecla) {
    case 'ArrowLeft':
    case 'ArrowUp':
      return Math.max(0, atual - 1);
    case 'ArrowRight':
    case 'ArrowDown':
      return Math.min(ult, atual + 1);
    case 'Home':
      return 0;
    case 'End':
      return ult;
    default:
      return null;
  }
}

// ---- cores ----

export const COR_TEXTO_ESCURO = '#1b2430';
export const COR_TEXTO_CLARO = '#ffffff';

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function luminancia(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razão de contraste WCAG entre duas cores `#rrggbb`. */
export function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** Texto branco ou escuro, o que tiver mais contraste com o fundo. */
export function corLegivel(fundo: string): string {
  return contraste(fundo, COR_TEXTO_CLARO) >= contraste(fundo, COR_TEXTO_ESCURO) ? COR_TEXTO_CLARO : COR_TEXTO_ESCURO;
}

/** Mistura `a` e `b` (`#rrggbb`) em `t` (0 = a, 1 = b). */
export function misturar(a: string, b: string, t: number): string {
  const k = Math.min(1, Math.max(0, t));
  const [ra, rb] = [rgb(a), rgb(b)];
  return `#${[0, 1, 2].map((i) => Math.round(ra[i]! + (rb[i]! - ra[i]!) * k).toString(16).padStart(2, '0')).join('')}`;
}

/** Posição em relação ao vídeo: três cores que não são as de Laje e Eduardo; o texto (porcentagem e rótulo) vai junto. */
export const COR_POSICAO: Record<Posicao, string> = { A: '#2f7d4e', C: '#a4373a', I: '#5f6b7a' };

/** Cores das supercategorias nas bolhas (sem azul nem laranja, que são de Laje e Eduardo); o nome vai sempre escrito. */
export const PALETA_GRUPOS = ['#6b4fa3', '#17776b', '#a8326e', '#6f6410', '#3f7a2a', '#5a5f6b', '#b0283c', '#8a3d8f'] as const;

// ---- escala ----

/** Teto "redondo" para o eixo de contagens (inteiros, até uns 4 passos) e as marcas do eixo. */
export function escalaNice(maximo: number): { topo: number; marcas: number[] } {
  const m = num(maximo);
  if (m <= 0) return { topo: 1, marcas: [0, 1] };
  const bruto = m / 4;
  const exp = 10 ** Math.floor(Math.log10(bruto));
  const f = bruto / exp;
  const passo = Math.max(1, (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp);
  const topo = Math.ceil(m / passo) * passo;
  const marcas: number[] = [];
  for (let v = 0; v <= topo + 1e-9; v += passo) marcas.push(Math.round(v));
  return { topo, marcas };
}
