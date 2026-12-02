// O menu do programa (revisão final do Fable, I1; desenho S5: sem DevTools na versão final). No Windows e no Linux, sem
// menu (o padrão do Electron trazia Recarregar e Ferramentas do desenvolvedor); no Mac, um menu próprio em português,
// com os papéis de Editar (sem eles, ⌘C, ⌘V e ⌘Z param nos campos de texto) e sem recarregar nem DevTools.
import { describe, expect, test } from 'vitest';
import type { MenuItemConstructorOptions } from 'electron';
import { modeloDoMenu, PAPEIS_EXIGIDOS_MAC, PAPEIS_PROIBIDOS, papeisDoModelo, problemasDoMenu } from '../../../src/main/menu';

/** Todos os rótulos do modelo, em profundidade. */
function rotulos(itens: readonly MenuItemConstructorOptions[]): string[] {
  return itens.flatMap((i) => [
    ...(i.label ? [i.label] : []),
    ...(Array.isArray(i.submenu) ? rotulos(i.submenu as MenuItemConstructorOptions[]) : []),
  ]);
}

describe('modeloDoMenu', () => {
  test('Windows e Linux: sem menu', () => {
    expect(modeloDoMenu('win32')).toBeNull();
    expect(modeloDoMenu('linux')).toBeNull();
  });

  test('Mac: Editar com desfazer, refazer, recortar, copiar, colar e selecionar tudo; nada de recarregar nem DevTools', () => {
    const m = modeloDoMenu('darwin');
    expect(m).not.toBeNull();
    const papeis = papeisDoModelo(m!);
    for (const p of ['undo', 'redo', 'cut', 'copy', 'paste', 'selectall']) expect(papeis).toContain(p);
    for (const p of ['reload', 'forcereload', 'toggledevtools']) expect(papeis).not.toContain(p);
    // zoom, tela cheia, o menu do aplicativo e a janela
    for (const p of ['resetzoom', 'zoomin', 'zoomout', 'togglefullscreen', 'about', 'hide', 'hideothers', 'unhide', 'quit', 'minimize'])
      expect(papeis).toContain(p);
    expect(problemasDoMenu(papeis, 'darwin')).toEqual([]);
  });

  test('Mac: tudo em português, menus de primeiro nível Sistemica, Editar, Visualizar e Janela', () => {
    const m = modeloDoMenu('darwin')!;
    expect(m.map((i) => i.label)).toEqual(['Sistemica', 'Editar', 'Visualizar', 'Janela']);
    const todos = rotulos(m);
    expect(todos).toEqual(expect.arrayContaining(['Sobre o Sistemica', 'Ocultar o Sistemica', 'Ocultar os outros', 'Mostrar tudo', 'Encerrar o Sistemica']));
    expect(todos).toEqual(expect.arrayContaining(['Desfazer', 'Refazer', 'Recortar', 'Copiar', 'Colar', 'Selecionar tudo']));
    // todo item com papel tem rótulo próprio (sem o rótulo, o Electron põe o texto em inglês)
    const semRotulo = (itens: readonly MenuItemConstructorOptions[]): MenuItemConstructorOptions[] =>
      itens.flatMap((i) => [...(i.role && !i.label ? [i] : []), ...(Array.isArray(i.submenu) ? semRotulo(i.submenu as MenuItemConstructorOptions[]) : [])]);
    expect(semRotulo(m)).toEqual([]);
  });
});

describe('problemasDoMenu', () => {
  test('o menu padrão do Electron (recarregar, DevTools) é recusado em qualquer sistema', () => {
    const padrao = ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll', 'reload', 'forceReload', 'toggleDevTools', 'zoomIn'];
    expect(problemasDoMenu(padrao, 'win32')).toEqual(['reload', 'forcereload', 'toggledevtools'].map((p) => `papel proibido: ${p}`));
    expect(problemasDoMenu(padrao, 'darwin')).toHaveLength(3);
  });

  test('sem menu: certo no Windows e no Linux; no Mac faltam os papéis de Editar', () => {
    expect(problemasDoMenu(null, 'win32')).toEqual([]);
    expect(problemasDoMenu(null, 'linux')).toEqual([]);
    expect(problemasDoMenu(null, 'darwin')).toEqual(PAPEIS_EXIGIDOS_MAC.map((p) => `papel ausente: ${p}`));
  });

  test('as listas', () => {
    expect(PAPEIS_PROIBIDOS).toEqual(['reload', 'forcereload', 'toggledevtools']);
    expect(PAPEIS_EXIGIDOS_MAC).toEqual(expect.arrayContaining(['undo', 'copy', 'paste']));
  });
});
