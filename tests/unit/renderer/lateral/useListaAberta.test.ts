import { describe, expect, test } from 'vitest';
import { escFechaLista } from '../../../../src/renderer/lateral/useListaAberta';

// Quando o Esc fecha a lista aberta numa janela lateral (revisão final da Etapa 3): nunca com um diálogo aberto, mesmo com
// o foco fora dele (a tecla vem do fundo da página, não de dentro do diálogo); o diálogo tem o seu próprio Esc.

const doc = (abertos: string[]) => ({
  querySelector: (seletor: string) => (abertos.some((a) => seletor.includes(a)) ? ({} as Element) : null),
});
const esc = (outro: Partial<Pick<KeyboardEvent, 'key' | 'defaultPrevented'>> = {}) => ({ key: 'Escape', defaultPrevented: false, target: null, ...outro });

describe('escFechaLista', () => {
  test('Esc sem nada aberto fecha; outra tecla ou Esc já tratado, não', () => {
    expect(escFechaLista(esc(), doc([]))).toBe(true);
    expect(escFechaLista(esc({ key: 'Enter' }), doc([]))).toBe(false);
    expect(escFechaLista(esc({ defaultPrevented: true }), doc([]))).toBe(false);
  });

  test('com um diálogo (role=dialog ou alertdialog), o balão do "i" ou os detalhes abertos, o Esc é deles', () => {
    expect(escFechaLista(esc(), doc(['[role="dialog"]']))).toBe(false);
    expect(escFechaLista(esc(), doc(['[role="alertdialog"]']))).toBe(false);
    expect(escFechaLista(esc(), doc(['[role="tooltip"]']))).toBe(false);
    expect(escFechaLista(esc(), doc(['.detalhes']))).toBe(false);
  });
});
