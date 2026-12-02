// `scripts/checar-atalhos.mjs` (no CI, depois de `checar-dados`): atalho só do Windows nos testes de ponta a ponta falha;
// `ControlOrMeta` passa; exceção só com `// atalho-ok: <motivo>` na mesma linha ou na de cima.
import { describe, expect, test } from 'vitest';
import { conferirPasta, conferirTexto } from '../../../scripts/checar-atalhos.mjs';

describe('checar-atalhos', () => {
  test("acha 'Control+…' e 'Meta+…' numa tecla, com qualquer aspa", () => {
    const texto = [
      "await page.keyboard.press('Control+z');",
      'await campo.press("Meta+a");',
      'await page.keyboard.press(`Control+Shift+z`);',
    ].join('\n');
    expect(conferirTexto('x.spec.ts', texto)).toEqual([
      "x.spec.ts:1: await page.keyboard.press('Control+z');",
      'x.spec.ts:2: await campo.press("Meta+a");',
      'x.spec.ts:3: await page.keyboard.press(`Control+Shift+z`);',
    ]);
  });

  test("acha 'Control' e 'Meta' em modifiers, sozinhos ou com outras teclas", () => {
    expect(conferirTexto('x.spec.ts', "await a.click({ modifiers: ['Control'] });\nawait b.click({ modifiers: ['Shift', 'Meta'] });")).toHaveLength(2);
  });

  test('ControlOrMeta, Shift e texto que só cita a tecla passam', () => {
    const texto = [
      "await page.keyboard.press('ControlOrMeta+z');",
      "await a.click({ modifiers: ['ControlOrMeta'] });",
      "await a.click({ modifiers: ['Shift'] });",
      '// Ctrl+Z desfaz; Control sozinho não é atalho',
    ].join('\n');
    expect(conferirTexto('x.spec.ts', texto)).toEqual([]);
  });

  test('exceção só com "// atalho-ok: <motivo>" na mesma linha ou na de cima', () => {
    expect(conferirTexto('x.spec.ts', "await p.press('Control+z'); // atalho-ok: só o Windows tem esta tecla")).toEqual([]);
    expect(conferirTexto('x.spec.ts', "// atalho-ok: o programa só aceita Ctrl aqui\nawait p.press('Control+z');")).toEqual([]);
    // sem motivo, ou longe demais, não vale
    expect(conferirTexto('x.spec.ts', "await p.press('Control+z'); // atalho-ok:")).toHaveLength(1);
    expect(conferirTexto('x.spec.ts', "// atalho-ok: motivo\n\nawait p.press('Control+z');")).toHaveLength(1);
  });

  test('os testes de ponta a ponta do repositório passam', () => {
    expect(conferirPasta('tests/e2e')).toEqual([]);
  });
});
