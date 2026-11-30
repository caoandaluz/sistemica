import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { filtrarLista } from '../../../../src/renderer/componentes/ListaComentarios';
import { Quadro } from '../../../../src/renderer/graficos/Quadro';
import { linha } from '../linhas-teste';

const PERIGOSO = '<img src=x onerror=alert(1)>';

describe('ListaComentarios: filtro', () => {
  const linhas = [
    linha({ video: 'L', id: 'C0001', texto: 'Falou da ELEIÇÃO de novo', autor: 'ana' }),
    linha({ video: 'E', id: 'C0001', texto: 'nada a ver', autor: 'José' }),
    linha({ video: 'E', id: 'C0002', texto: PERIGOSO, autor: 'beto' }),
  ];
  const alvos = [
    { video: 'E' as const, id: 'C0002' },
    { video: 'L' as const, id: 'C0001' },
    { video: 'E' as const, id: 'C0001' },
    { video: 'L' as const, id: 'C9999' }, // fora da tabela: some
  ];

  it('mantém a ordem dos alvos e tira os que não estão na tabela', () => {
    expect(filtrarLista(linhas, alvos, '').map((l) => `${l.video}:${l.id}`)).toEqual(['E:C0002', 'L:C0001', 'E:C0001']);
  });

  it('busca sem acento nem caixa no texto, no autor e no ID', () => {
    expect(filtrarLista(linhas, alvos, 'eleicao').map((l) => l.id)).toEqual(['C0001']);
    expect(filtrarLista(linhas, alvos, 'jose').map((l) => `${l.video}:${l.id}`)).toEqual(['E:C0001']);
    expect(filtrarLista(linhas, alvos, ' c0002 ').map((l) => l.id)).toEqual(['C0002']);
    expect(filtrarLista(linhas, alvos, 'onerror')).toHaveLength(1);
    expect(filtrarLista(linhas, alvos, 'zzz')).toEqual([]);
  });
});

describe('Quadro', () => {
  it('título, "i" e exportar; título não confiável sai como texto', () => {
    const html = renderToStaticMarkup(
      createElement(Quadro, { titulo: PERIGOSO, info: 'Explica o quadro.', tabela: () => ({ colunas: [], linhas: [] }) }, createElement('p', null, 'corpo')),
    );
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img');
    expect(html).toContain('aria-label="Explicação"');
    for (const f of ['PNG', 'xlsx', 'csv']) expect(html).toContain(`em ${f}"`);
    expect(html).toContain('corpo');
  });

  it('sem tabela só PNG; sem gráfico (png: false) nenhum botão de exportar', () => {
    const soPng = renderToStaticMarkup(createElement(Quadro, { titulo: 'A', info: 'i' }, 'x'));
    expect(soPng).toContain('Exportar A em PNG');
    expect(soPng).not.toContain('em xlsx');
    const nada = renderToStaticMarkup(createElement(Quadro, { titulo: 'A', info: 'i', png: false }, 'x'));
    expect(nada).not.toContain('Exportar A');
  });
});
