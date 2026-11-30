// Limites de tempo dos pontos a pontos (decisão da revisão final da Etapa 3). Na máquina de desenvolvimento valem os
// limites exatos do plano (tela ≤ 1 s, recorte ≤ 300 ms…); no CI (`process.env.CI`, runners windows-latest e mac,
// mais lentos e variáveis), o limite é multiplicado por 3, para o CI pegar regressões grandes sem falhar por ruído. O
// valor medido sempre vai para a saída do teste, com o limite que valeu.
import { expect } from '@playwright/test';

/** Quantas vezes o limite cresce no CI. */
export const FOLGA_CI = 3;

/** O limite que vale nesta rodada: o exato, ou `FOLGA_CI` vezes ele no CI. */
export function limiteDeTempo(limite: number): number {
  return process.env.CI ? limite * FOLGA_CI : limite;
}

/**
 * Confere um tempo medido (ms) contra o limite (≤, ou < com `estrito`), registrando o medido. Use em toda asserção de
 * tempo dos pontos a pontos.
 */
export function conferirTempo(rotulo: string, ms: number, limite: number, opcoes: { estrito?: boolean } = {}): void {
  const vale = limiteDeTempo(limite);
  const ci = process.env.CI ? ` (${FOLGA_CI} × ${limite} no CI)` : '';
  console.log(`[tempo] ${rotulo}: ${Math.round(ms)} ms; limite ${opcoes.estrito ? '<' : '≤'} ${vale} ms${ci}`);
  if (opcoes.estrito) expect(ms, rotulo).toBeLessThan(vale);
  else expect(ms, rotulo).toBeLessThanOrEqual(vale);
}
