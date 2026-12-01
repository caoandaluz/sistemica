import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { lerCodigos } from '../../../src/origem/codigos';
import { lerRegras } from '../../../src/origem/livro-md';
import { fixture } from './fixture';

// As regras de aplicação do livro de códigos (contrato 4, `livro.regras`, v1.9): as linhas `| Rn | … |` da tabela
// "Regras de aplicação"; sem a tabela, nenhuma regra.

describe('lerRegras', () => {
  test('sem a seção, nenhuma regra', () => {
    expect(lerRegras('# Livro\n\n## Supercategorias\n\n| Código | Definição |\n|---|---|\n| R1 — Não é regra | x |\n')).toEqual([]);
    expect(lerRegras('')).toEqual([]);
  });

  test('as linhas Rn da tabela, na ordem, com título e texto; cabeçalho, separador e outras linhas ficam de fora', () => {
    const md = [
      '# Livro',
      '',
      '## Regras de aplicação',
      '',
      'Texto antes da tabela.',
      '',
      '| Regra | Título | Como aplicar |',
      '|---|---|---|',
      '| R1 | Literal primeiro | Só vale o que está escrito. |',
      '| R2 | Pai | O pai entra quando a resposta depende dele. |',
      '| nota | não é regra | x |',
      '| **R10** | Com negrito | O id pode vir em negrito. |',
      '',
      '## Outra seção',
      '',
      '| R3 | Fora da seção | não entra |',
    ].join('\n');
    expect(lerRegras(md)).toEqual([
      { id: 'R1', titulo: 'Literal primeiro', texto: 'Só vale o que está escrito.' },
      { id: 'R2', titulo: 'Pai', texto: 'O pai entra quando a resposta depende dele.' },
      { id: 'R10', titulo: 'Com negrito', texto: 'O id pode vir em negrito.' },
    ]);
  });

  test('título da seção sem acento, em outro nível e com CRLF; barra escapada fica no texto; coluna a mais vai junto ao texto', () => {
    const md = '### 2. Regras de Aplicacao (v1.4)\r\n\r\n| R1 | A \\| B | texto | mais |\r\n| R2 | só texto |\r\n';
    expect(lerRegras(md)).toEqual([
      { id: 'R1', titulo: 'A | B', texto: 'texto | mais' },
      { id: 'R2', titulo: '', texto: 'só texto' },
    ]);
  });

  test('só abre a seção um título que começa com "Regras de aplicação" (tirados a numeração e o negrito)', () => {
    const tabela = '\n| R1 | t | x |\n';
    expect(lerRegras(`## Exceções às regras de aplicação${tabela}`)).toEqual([]);
    expect(lerRegras(`## Notas sobre as Regras de Aplicação${tabela}`)).toEqual([]);
    expect(lerRegras(`## Regras de aplicacao${tabela}`)).toHaveLength(1);
    expect(lerRegras(`## REGRAS DE APLICAÇÃO (R1 a R20)${tabela}`)).toHaveLength(1);
    expect(lerRegras(`### 3a. Regras de aplicação${tabela}`)).toHaveLength(1);
    expect(lerRegras(`## **Regras de aplicação**${tabela}`)).toHaveLength(1);
    expect(lerRegras(`## 3.1 Regras de aplicação${tabela}`)).toHaveLength(1);
    expect(lerRegras(`## 3.1. Regras de aplicação${tabela}`)).toHaveLength(1);
    expect(lerRegras(`## 3.Regras de aplicação${tabela}`)).toHaveLength(1);
    // uma seção de exceções depois da de regras fecha a de regras
    expect(lerRegras(`## Regras de aplicação${tabela}\n## Exceções às regras de aplicação\n| R2 | t | y |\n`).map((r) => r.id)).toEqual(['R1']);
  });

  test('o livro fictício tem R1 a R3, e os códigos continuam os mesmos 34', () => {
    const md = readFileSync(fixture('livro-de-codigos.md'), 'utf8');
    expect(lerRegras(md).map((r) => r.id)).toEqual(['R1', 'R2', 'R3']);
    for (const r of lerRegras(md)) {
      expect(r.titulo.length).toBeGreaterThan(0);
      expect(r.texto.length).toBeGreaterThan(0);
    }
    expect(lerCodigos(md)).toHaveLength(34);
  });
});
