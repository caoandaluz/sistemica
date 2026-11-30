// Porcentagens seguras (contrato 2.6): base 0 vira `null` ("sem dados"), nunca NaN nem Infinity. Funções puras.

export const SEM_DADOS = 'sem dados';

/** `n` sobre `base`, de 0 a 100; `null` quando a base é 0 (recorte vazio). */
export function pct(n: number, base: number): number | null {
  return base > 0 ? (n / base) * 100 : null;
}

/** "37%", "12,5%" (vírgula decimal), ou "sem dados" na base 0. */
export function textoPct(p: number | null, casas = 0): string {
  if (p === null || !Number.isFinite(p)) return SEM_DADOS;
  return `${p.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas })}%`;
}

/** `n / base >= limiar%`, em aritmética inteira (sem erro de ponto flutuante no limite); base 0 nunca atinge. */
export function atingeLimiar(n: number, base: number, limiarPct: number): boolean {
  return base > 0 && n * 100 >= limiarPct * base;
}
