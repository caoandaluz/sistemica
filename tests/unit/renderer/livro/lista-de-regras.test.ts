import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ListaDeRegras } from '../../../../src/renderer/livro/ListaDeRegras';

const html = (itens: { id: string; titulo: string; texto: string }[], vazio = 'nada') => renderToStaticMarkup(createElement(ListaDeRegras, { itens, vazio }));

describe('ListaDeRegras', () => {
  it('regra de título vazio (as 20 do livro real): o rótulo é o id, sem separador vazio', () => {
    const h = html([{ id: 'R1', titulo: '', texto: 'Texto da regra um.' }]);
    expect(h).toContain('<dt>R1</dt>');
    expect(h).not.toContain('—');
    expect(h).toContain('<dd>Texto da regra um.</dd>');
  });
  it('regra com título: "R2 — título"', () => {
    expect(html([{ id: 'R2', titulo: 'Contexto do pai', texto: 'x' }])).toContain('<dt>R2 — Contexto do pai</dt>');
  });
  it('o texto sai sem ** nem *, mantendo o conteúdo', () => {
    const h = html([{ id: 'R3', titulo: '', texto: 'Vale **sempre** que o *autor* disser' }]);
    expect(h).toContain('<dd>Vale sempre que o autor disser</dd>');
    expect(h).not.toContain('*');
  });
  it('texto dos dados é só texto: HTML dentro da regra sai escapado', () => {
    const h = html([{ id: 'R4', titulo: '<b>t</b>', texto: '<img src=x onerror=alert(1)>' }]);
    expect(h).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(h).toContain('&lt;b&gt;t&lt;/b&gt;');
    expect(h).not.toContain('<img');
    expect(h).not.toContain('<b>');
  });
  it('lista vazia: a mensagem', () => {
    expect(html([], 'Sem regras.')).toContain('Sem regras.');
  });
});
