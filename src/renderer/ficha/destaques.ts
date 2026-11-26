import type { AplicacaoFicha } from '../../compartilhado/tipos';
import { limitesDeGrafema } from '../../origem/texto';

export type Fatia = { texto: string; codigos: string[] };

/** Menor limite de grafema >= p (borda de fim empurrada para fora). */
function paraFora(limites: number[], p: number, sentido: 'antes' | 'depois'): number {
  let lo = 0;
  let hi = limites.length - 1;
  // busca binária do último limite <= p (antes) ou do primeiro limite >= p (depois)
  if (sentido === 'antes') {
    while (lo < hi) {
      const meio = (lo + hi + 1) >> 1;
      if ((limites[meio] ?? 0) <= p) lo = meio;
      else hi = meio - 1;
    }
  } else {
    while (lo < hi) {
      const meio = (lo + hi) >> 1;
      if ((limites[meio] ?? 0) >= p) hi = meio;
      else lo = meio + 1;
    }
  }
  return limites[lo] ?? 0;
}

/**
 * Divide o texto em fatias consecutivas (somadas dão o texto exato). Cada fatia leva os códigos cujas citações a cobrem.
 * As faixas vêm em pontos de código; cada borda vai ao limite de grafema mais próximo por fora, para uma bandeira ou um
 * emoji com tom de pele nunca ficar partido. Citação não localizada não gera destaque.
 */
export function fatiasDestacadas(texto: string, aplicacoes: AplicacaoFicha[]): Fatia[] {
  const pontos = Array.from(texto);
  const n = pontos.length;
  if (n === 0) return [];
  const limites = limitesDeGrafema(texto);

  const cobertas: { inicio: number; fim: number; codigo: string }[] = [];
  for (const a of aplicacoes) {
    if (!a.citacaoLocalizada) continue;
    for (const f of a.faixas) {
      const i = Math.max(0, Math.min(n, f.inicio));
      const j = Math.max(0, Math.min(n, f.fim));
      if (j <= i) continue;
      const inicio = paraFora(limites, i, 'antes');
      const fim = paraFora(limites, j, 'depois');
      if (fim > inicio) cobertas.push({ inicio, fim, codigo: a.codigo });
    }
  }

  const cortes = new Set<number>([0, n]);
  for (const c of cobertas) {
    cortes.add(c.inicio);
    cortes.add(c.fim);
  }
  const ordenados = [...cortes].sort((x, y) => x - y);

  const fatias: Fatia[] = [];
  for (let k = 0; k + 1 < ordenados.length; k++) {
    const de = ordenados[k] as number;
    const ate = ordenados[k + 1] as number;
    const codigos: string[] = [];
    for (const c of cobertas) {
      if (c.inicio <= de && c.fim >= ate && !codigos.includes(c.codigo)) codigos.push(c.codigo);
    }
    const pedaco = pontos.slice(de, ate).join('');
    const ultima = fatias[fatias.length - 1];
    if (ultima && ultima.codigos.length === codigos.length && ultima.codigos.every((x, i) => x === codigos[i])) ultima.texto += pedaco;
    else fatias.push({ texto: pedaco, codigos });
  }
  return fatias;
}
