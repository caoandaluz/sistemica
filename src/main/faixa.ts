export type Faixa = { inicio: number; fim: number };

/**
 * Interpreta um cabeçalho Range de uma única faixa em bytes.
 * `null`: sem cabeçalho (responder 200 com o arquivo todo). `'invalida'`: responder 416.
 */
export function interpretarFaixa(cabecalho: string | null | undefined, tamanho: number): Faixa | 'invalida' | null {
  if (cabecalho == null || cabecalho.trim() === '') return null;
  if (!Number.isSafeInteger(tamanho) || tamanho <= 0) return 'invalida';
  const m = /^bytes=(\d*)-(\d*)$/.exec(cabecalho.trim());
  if (!m) return 'invalida';
  const [, a = '', b = ''] = m;
  if (a === '' && b === '') return 'invalida';
  const ultimo = tamanho - 1;
  if (a === '') {
    const n = Number(b);
    if (!(n > 0)) return 'invalida';
    return { inicio: Math.max(0, tamanho - Math.min(n, tamanho)), fim: ultimo };
  }
  const inicio = Number(a);
  if (!Number.isSafeInteger(inicio) || inicio > ultimo) return 'invalida';
  if (b === '') return { inicio, fim: ultimo };
  const fimPedido = Number(b);
  if (fimPedido < inicio) return 'invalida';
  return { inicio, fim: Math.min(fimPedido, ultimo) };
}
