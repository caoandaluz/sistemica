import { describe, expect, it } from 'vitest';
import type { CodigoLivro, Esquema } from '../../../../src/compartilhado/esquema';
import { gruposDosCodigos } from '../../../../src/renderer/ficha/gruposDoEsquema';

const livro: CodigoLivro[] = [
  { id: 'A', nome: 'Apoio', supercategoria: 'Obras', ordem: 1, ativo: true },
  { id: 'B', nome: 'Crítica', supercategoria: 'Obras', ordem: 2, ativo: true },
  { id: 'C', nome: 'Outro', supercategoria: 'Valores', ordem: 3, ativo: true },
  { id: 'D', nome: 'Velho', supercategoria: 'Valores', ordem: 4, ativo: false },
  { id: 'SEM', nome: 'Sem tema', supercategoria: 'Sem tema', ordem: 5, ativo: true },
];
const esquema = (grupos: Esquema['grupos']): Esquema => ({ formato: 1, nome: 'Proposta', grupos });

describe('gruposDosCodigos (o grupo do esquema ativo na Ficha)', () => {
  it('sem esquema ativo, nenhum código tem grupo', () => {
    expect(gruposDosCodigos(null, livro).size).toBe(0);
  });

  it('cada código leva o nome e o modo do seu grupo; fora de grupo, nada', () => {
    const m = gruposDosCodigos(
      esquema([
        { id: 'g1', nome: 'Obra', modo: 'agrupar', codigos: ['A', 'B'] },
        { id: 'g2', nome: 'Tudo junto', modo: 'fundir', codigos: ['C'] },
      ]),
      livro,
    );
    expect(m.get('A')).toEqual({ nome: 'Obra', modo: 'agrupar' });
    expect(m.get('B')).toEqual({ nome: 'Obra', modo: 'agrupar' });
    expect(m.get('C')).toEqual({ nome: 'Tudo junto', modo: 'fundir' });
    expect(m.has('SEM')).toBe(false);
  });

  it('lê pelo esquemaVigente: código desativado sai, grupo vazio some e nome igual ao de uma supercategoria ganha o sufixo', () => {
    const m = gruposDosCodigos(
      esquema([
        { id: 'g1', nome: 'Obras', modo: 'agrupar', codigos: ['A'] },
        { id: 'g2', nome: 'Velhos', modo: 'agrupar', codigos: ['D'] },
      ]),
      livro,
    );
    expect(m.get('A')).toEqual({ nome: 'Obras (grupo)', modo: 'agrupar' });
    expect(m.has('D')).toBe(false);
  });
});
