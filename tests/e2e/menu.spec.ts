import { expect, test } from '@playwright/test';
import { problemasDoMenu } from '../../src/main/menu';
import { lancar } from './ajuda';

// O menu do programa (revisão final do Fable, I1; desenho S5): o menu padrão do Electron trazia Recarregar (que
// recarrega a tela sem a descarga ao fechar) e Ferramentas do desenvolvedor. No Windows e no Linux, sem menu; no Mac,
// um menu próprio com os papéis de Editar (⌘C, ⌘V e ⌘Z nos campos de texto) e sem recarregar nem DevTools. O ⌘Z do
// programa e o do campo de texto seguem como em `casca-interface.spec.ts` ("Ctrl+Z num campo não desfaz").

test('o menu do programa não tem recarregar nem DevTools; no Mac tem copiar, colar e desfazer', async () => {
  const { app } = await lancar();
  try {
    const { papeis, plataforma } = await app.evaluate(({ Menu }) => {
      type Item = { role?: string; submenu?: { items: Item[] } | null };
      const coletar = (itens: readonly Item[]): string[] =>
        itens.flatMap((i) => [...(i.role ? [i.role.toLowerCase()] : []), ...(i.submenu ? coletar(i.submenu.items) : [])]);
      const menu = Menu.getApplicationMenu() as { items: Item[] } | null;
      return { papeis: menu ? coletar(menu.items) : null, plataforma: process.platform };
    });
    expect(problemasDoMenu(papeis, plataforma)).toEqual([]);
    for (const proibido of ['reload', 'forcereload', 'toggledevtools']) expect(papeis ?? []).not.toContain(proibido);
    if (plataforma === 'darwin') for (const p of ['copy', 'paste', 'undo']) expect(papeis).toContain(p);
    else expect(papeis).toBeNull();
  } finally {
    await app.close();
  }
});
