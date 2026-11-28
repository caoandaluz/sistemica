import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { EmBreve } from '../../../src/renderer/casca/EmBreve';

// o Voltar lê a navegação (useSyncExternalStore), que não desenha fora do navegador
vi.mock('../../../src/renderer/componentes/Voltar', () => ({ Voltar: () => null }));

it('tela ainda não construída: aviso sem número de etapa', () => {
  const html = renderToStaticMarkup(createElement(EmBreve, { titulo: 'Painel' }));
  expect(html).toContain('Painel');
  expect(html).toContain('Esta parte ainda está em construção e chega numa próxima versão.');
  expect(html).not.toMatch(/etapa/i);
});
