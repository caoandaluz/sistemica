// Decisões de harmonização embutidas sem trechos de comentário (decisão D3 da Etapa 4). Com SISTEMICA_DADOS_REAIS,
// confere contra o arquivo original da pesquisa; sem ele, só a forma e o próprio verificador. Só imprime números.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { conferir, normalizar, textoEmbutido, trechosEntreAspas } from '../../scripts/conferir-harmonizacao';
import { HARMONIZACAO } from '../../src/origem/harmonizacao';

const R = process.env.SISTEMICA_DADOS_REAIS;
const ORIGINAL = R ? join(R, 'analise', 'Decisoes de harmonizacao v1.4.md') : '';

describe('decisões de harmonização embutidas', () => {
  test('nove decisões, H1 a H9, com título e texto', () => {
    expect(HARMONIZACAO.map((h) => h.id)).toEqual(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8', 'H9']);
    for (const h of HARMONIZACAO) {
      expect(h.titulo.length).toBeGreaterThan(3);
      expect(h.texto.length).toBeGreaterThan(40);
    }
  });

  test('o verificador acha um trecho copiado e ignora acentos e pontuação', () => {
    const original = 'Regra. O comentário dizia "Isto é um trecho bem longo de exemplo" e mais nada.';
    expect(trechosEntreAspas(original)).toHaveLength(1);
    expect(conferir(original, 'Aqui: isto e um TRECHO, bem longo.').coincidencias).toBeGreaterThan(0);
    expect(conferir(original, 'Paráfrase sem nada em comum com aquilo.').coincidencias).toBe(0);
    expect(normalizar('Ação, já!')).toEqual(['acao', 'ja']);
  });

  test('o verificador lê aspas curvas, crases, itálico, citação em bloco e aspas em duas linhas', () => {
    const original = [
      'A ‘primeira frase longa de exemplo’ aqui.',
      'Uma `segunda frase longa de exemplo` ali.',
      'E *terceira frase longa de exemplo* lá.',
      '> quarta frase longa de exemplo',
      'Por fim "quinta frase',
      'longa de exemplo" e "curto" também.',
    ].join('\n');
    expect(trechosEntreAspas(original).map((t) => normalizar(t)[0])).toEqual(
      expect.arrayContaining(['primeira', 'segunda', 'terceira', 'quarta', 'quinta', 'curto']),
    );
    const r = conferir(original, 'nada; quinta frase longa de exemplo; e curto');
    expect(r.trechos).toBe(5);
    expect(r.coincidencias).toBeGreaterThan(0);
    expect(r.curtosPresentes).toBe(1);
  });

  test.skipIf(!R || !existsSync(ORIGINAL))('nenhum trecho entre aspas do original aparece no texto embutido', () => {
    const r = conferir(readFileSync(ORIGINAL, 'utf8'), textoEmbutido());
    console.log(`harmonização: ${r.trechos} trechos com 4+ palavras; ${r.coincidencias} coincidências`);
    expect(r.trechos).toBeGreaterThan(0);
    expect(r.coincidencias).toBe(0);
  });
});
