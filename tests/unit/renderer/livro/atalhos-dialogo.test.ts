import { describe, expect, it } from 'vitest';
import { confirmacaoModalAberta } from '../../../../src/renderer/estado/atalhos';

// Um diálogo modal marcado com `data-sem-desfazer` (criar ponto, Sobre, Salvar esquema, Renomear categoria) também segura o
// Ctrl+Z global quando o foco cai fora dele (um clique no texto da janela leva o foco ao corpo da página).

type Elemento = Record<string, string>;

/** Um `document` mínimo: `querySelector` entende seletores só de atributos (`[a="v"]`, `[a]`), como os de `atalhos.ts`. */
function pagina(elementos: Elemento[]) {
  return {
    querySelector(seletor: string): unknown {
      const exigidos = [...seletor.matchAll(/\[([a-z-]+)(?:="([^"]*)")?\]/g)].map((m) => ({ nome: m[1]!, valor: m[2] }));
      return elementos.find((e) => exigidos.every((x) => x.nome in e && (x.valor === undefined || e[x.nome] === x.valor))) ?? null;
    },
  };
}

const alertdialog: Elemento = { role: 'alertdialog', 'aria-modal': 'true' };
const semDesfazer: Elemento = { role: 'dialog', 'aria-modal': 'true', 'data-sem-desfazer': '' };
const revisaoRapida: Elemento = { role: 'dialog', 'aria-modal': 'true' };

describe('Ctrl+Z por trás de um diálogo modal', () => {
  it('diálogo modal com data-sem-desfazer aberto: não vale', () => {
    expect(confirmacaoModalAberta(pagina([semDesfazer]))).toBe(true);
  });
  it('só um alertdialog modal (DialogoConfirmar): continua não valendo', () => {
    expect(confirmacaoModalAberta(pagina([alertdialog]))).toBe(true);
  });
  it('uma janela só aria-modal, sem data-sem-desfazer (a Revisão rápida, que depende do Ctrl+Z): vale', () => {
    expect(confirmacaoModalAberta(pagina([revisaoRapida]))).toBe(false);
  });
  it('data-sem-desfazer sem aria-modal: não segura o atalho de fora (só vale dentro dele, por alvoEmConfirmacao)', () => {
    expect(confirmacaoModalAberta(pagina([{ 'data-sem-desfazer': '' }]))).toBe(false);
  });
  it('sem nenhum diálogo: vale', () => {
    expect(confirmacaoModalAberta(pagina([]))).toBe(false);
  });
});
