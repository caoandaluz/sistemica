// O menu do programa (revisão final do Fable, I1; desenho S5: sem DevTools na versão final). Sem menu próprio, o
// Electron põe o dele, em inglês, com Recarregar (Ctrl ou ⌘+R recarrega a tela sem a descarga ao fechar: some o que
// estava sendo digitado) e Ferramentas do desenvolvedor. No Windows e no Linux, nenhum menu (a barra dentro da janela
// some; copiar, colar e desfazer nos campos de texto são do próprio Chromium). No Mac, onde a barra de menus está sempre
// à vista e ⌘C, ⌘V e ⌘Z dos campos de texto só funcionam pelos papéis de Editar, um menu próprio em português, sem
// recarregar nem DevTools. O ⌘Z fora de um campo continua sendo o desfazer do programa: a página recebe a tecla antes do
// menu e a Casca a consome (`src/renderer/casca/Casca.tsx`); num campo, ela a deixa passar e o papel `undo` desfaz o campo.
// Só tipos do Electron aqui: o modelo e a conferência rodam também nos testes de unidade e na fumaça.
import type { Menu, MenuItemConstructorOptions } from 'electron';

/** Papéis que o menu nunca pode ter, em minúsculas. */
export const PAPEIS_PROIBIDOS = ['reload', 'forcereload', 'toggledevtools'] as const;

/** Papéis que o menu do Mac precisa ter (os de Editar), em minúsculas. */
export const PAPEIS_EXIGIDOS_MAC = ['undo', 'redo', 'cut', 'copy', 'paste', 'selectall'] as const;

/** O modelo do menu: `null` (nenhum menu) fora do Mac. */
export function modeloDoMenu(plataforma: NodeJS.Platform, nome = 'Sistemica'): MenuItemConstructorOptions[] | null {
  if (plataforma !== 'darwin') return null;
  const sep: MenuItemConstructorOptions = { type: 'separator' };
  return [
    {
      label: nome,
      submenu: [
        { role: 'about', label: `Sobre o ${nome}` },
        sep,
        { role: 'hide', label: `Ocultar o ${nome}` },
        { role: 'hideOthers', label: 'Ocultar os outros' },
        { role: 'unhide', label: 'Mostrar tudo' },
        sep,
        { role: 'quit', label: `Encerrar o ${nome}` },
      ],
    },
    {
      label: 'Editar',
      submenu: [
        { role: 'undo', label: 'Desfazer' },
        { role: 'redo', label: 'Refazer' },
        sep,
        { role: 'cut', label: 'Recortar' },
        { role: 'copy', label: 'Copiar' },
        { role: 'paste', label: 'Colar' },
        { role: 'selectAll', label: 'Selecionar tudo' },
      ],
    },
    {
      label: 'Visualizar',
      submenu: [
        { role: 'resetZoom', label: 'Tamanho real' },
        { role: 'zoomIn', label: 'Aumentar' },
        { role: 'zoomOut', label: 'Diminuir' },
        sep,
        { role: 'togglefullscreen', label: 'Tela cheia' },
      ],
    },
    {
      label: 'Janela',
      role: 'window',
      submenu: [
        { role: 'minimize', label: 'Minimizar' },
        { role: 'zoom', label: 'Zoom' },
        sep,
        { role: 'front', label: 'Trazer tudo para a frente' },
      ],
    },
  ];
}

/** Os papéis de um modelo, em profundidade e em minúsculas. */
export function papeisDoModelo(itens: readonly MenuItemConstructorOptions[]): string[] {
  return itens.flatMap((i) => [
    ...(i.role ? [i.role.toLowerCase()] : []),
    ...(Array.isArray(i.submenu) ? papeisDoModelo(i.submenu as MenuItemConstructorOptions[]) : []),
  ]);
}

/** Os papéis de um menu já montado (`Menu.getApplicationMenu()`), em minúsculas; `null` sem menu. */
export function papeisDoMenu(menu: Menu | null): string[] | null {
  if (!menu) return null;
  const coletar = (m: Menu): string[] =>
    m.items.flatMap((i) => [...(i.role ? [i.role.toLowerCase()] : []), ...(i.submenu ? coletar(i.submenu) : [])]);
  return coletar(menu);
}

/** O que está errado no menu (`papeis`: os papéis dele; `null`: sem menu). Lista vazia: certo. */
export function problemasDoMenu(papeis: readonly string[] | null, plataforma: NodeJS.Platform | string): string[] {
  const p = (papeis ?? []).map((x) => x.toLowerCase());
  const problemas = PAPEIS_PROIBIDOS.filter((x) => p.includes(x)).map((x) => `papel proibido: ${x}`);
  if (plataforma === 'darwin') problemas.push(...PAPEIS_EXIGIDOS_MAC.filter((x) => !p.includes(x)).map((x) => `papel ausente: ${x}`));
  return problemas;
}
