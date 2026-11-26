import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { lerCodigos, ORDEM_CODIGOS } from '../../../src/origem/codigos';
import { fixture } from './fixture';

describe('ORDEM_CODIGOS', () => {
  test('34 ids distintos, de ESQ a SEM', () => {
    expect(ORDEM_CODIGOS).toHaveLength(34);
    expect(new Set(ORDEM_CODIGOS).size).toBe(34);
    expect(ORDEM_CODIGOS[0]).toBe('ESQ');
    expect(ORDEM_CODIGOS.at(-1)).toBe('SEM');
  });
});

describe('lerCodigos (fictício)', () => {
  const codigos = lerCodigos(readFileSync(fixture('livro-de-codigos.md'), 'utf8'));
  test('34 códigos, inclui SEM, ids distintos', () => {
    expect(codigos).toHaveLength(34);
    expect(codigos.some((c) => c.id === 'SEM')).toBe(true);
    expect(new Set(codigos.map((c) => c.id)).size).toBe(34);
  });
  test('ids fictícios: mantém a ordem do livro, ordem 1..34', () => {
    expect(codigos[0]!.id).toBe('APOIO-OBRA');
    expect(codigos.map((c) => c.ordem)).toEqual(Array.from({ length: 34 }, (_, i) => i + 1));
  });
  test('campos do livro', () => {
    const c = codigos.find((x) => x.id === 'APOIO-OBRA')!;
    expect(c).toMatchObject({ nome: 'Apoio à obra', supercategoria: 'Posição' });
    expect(c.definicao).toContain('defende que a obra deve ser feita');
    expect(c.inclui).toContain('puente');
    expect(c.naoInclui).toContain('APOIO-DADOS');
  });
});

describe('lerCodigos (formato real)', () => {
  const livro = [
    '# Livro',
    '## Erros a evitar',
    '| Erro | Exemplo | Como evitar |',
    '|---|---|---|',
    '| MEU ERRO — não é código | a | b |',
    '## Supercategorias',
    '### 9. Não temáticos',
    '| Código | Definição |',
    '|---|---|',
    '| SEM — Sem tema identificável | Sem tema. |',
    '### 3. Eleição (categoria macro)',
    '| Código | Definição | Inclui | Não inclui |',
    '|---|---|---|---|',
    '| FRAUDE — Eleição › Integridade eleitoral | Fraude. | "urnas" | |',
    '### 3a. Caso Bolsonaro',
    '| Código | Definição | Inclui |',
    '|---|---|---|',
    '| PRESO — Prisão de Bolsonaro | Preso. | "#livre" |',
    '### 8. Apoio e ataque ao discurso (R7, R12, R14)',
    '| Código | Definição | Inclui | Não inclui | Posição |',
    '|---|---|---|---|---|',
    '| APOIO — Apoio ao discurso | Elogio. | "Muy cierto" | | alinhado |',
    '### 1. Ódio à esquerda',
    '| Código | Definição | Inclui | Não inclui |',
    '|---|---|---|---|',
    '| ESQ — Esquerda como inimiga | A esquerda. | "zurdos" | partido |',
  ].join('\n');
  const codigos = lerCodigos(livro);
  test('ids reais saem na ordem de ORDEM_CODIGOS, ignorando tabelas que não são de códigos', () => {
    expect(codigos.map((c) => c.id)).toEqual(['ESQ', 'FRAUDE', 'PRESO', 'APOIO', 'SEM']);
    expect(codigos.map((c) => c.ordem)).toEqual([1, 2, 3, 4, 5]);
  });
  test('supercategoria sem numeração nem parênteses; colunas ausentes ficam vazias', () => {
    const por = Object.fromEntries(codigos.map((c) => [c.id, c]));
    expect(por.ESQ!.supercategoria).toBe('Ódio à esquerda');
    expect(por.FRAUDE!.supercategoria).toBe('Eleição');
    expect(por.PRESO!.supercategoria).toBe('Caso Bolsonaro');
    expect(por.APOIO!.supercategoria).toBe('Apoio e ataque ao discurso');
    expect(por.SEM).toMatchObject({ nome: 'Sem tema identificável', inclui: '', naoInclui: '' });
    expect(por.FRAUDE!.nome).toBe('Eleição › Integridade eleitoral');
  });
});
