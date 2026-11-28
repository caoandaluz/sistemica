// Pastas temporárias de um arquivo de teste: `temporaria` cria como `mkdtempSync` e anota; `limparTemporarias`
// (no `afterAll`) apaga as anotadas. A pasta da rodada (rodada-temporaria.ts) apaga o resto no fim da rodada; esta
// limpeza não deixa as pastas se acumularem durante a rodada nem quando um teste roda fora dela.
import { mkdtempSync, rmSync } from 'node:fs';

const criadas: string[] = [];

export function temporaria(prefixo: string): string {
  const p = mkdtempSync(prefixo);
  criadas.push(p);
  return p;
}

/** Apaga as pastas criadas por `temporaria` neste arquivo; uma presa (banco ainda aberto) fica para a rodada apagar. */
export function limparTemporarias(): void {
  for (const p of criadas.splice(0)) {
    try {
      rmSync(p, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      /* arquivo preso: a limpeza da rodada apaga */
    }
  }
}
