import { describe, expect, it } from 'vitest';
import { localizarEmTudo } from '../../../src/renderer/tabela/localizar';
import { aplic, CODIGOS, linha } from './linhas-teste';

describe('localizar', () => {
  const ls = [
    linha({ id: 'a', texto: 'A imigração preocupa' }),
    linha({ id: 'b', texto: 'nada', comentarioRapido: 'IMIGRAÇÃO duvidosa' }),
    linha({ id: 'c', texto: 'nada', codigos: [aplic('IMIGRACAO')] }),
    linha({ id: 'd', texto: 'nada de nada' }),
  ];

  it('acha em texto, comentário rápido e nome de código, sem acento e sem caixa', () => {
    const r = localizarEmTudo(ls, 'imigracao', CODIGOS);
    expect(r).toEqual([
      { indice: 0, coluna: 'texto' },
      { indice: 1, coluna: 'comentarioRapido' },
      { indice: 2, coluna: 'codigos' },
    ]);
  });

  it('uma célula por ocorrência de coluna, mesmo com várias repetições', () => {
    const r = localizarEmTudo([linha({ id: 'a', texto: 'obra obra obra' })], 'obra', CODIGOS);
    expect(r).toEqual([{ indice: 0, coluna: 'texto' }]);
  });

  it('termo vazio não acha nada', () => {
    expect(localizarEmTudo(ls, '   ', CODIGOS)).toEqual([]);
  });

  it('acha também no rótulo exibido (estado) e no id', () => {
    const r = localizarEmTudo([linha({ id: 'C0042', estado: 'analisar' })], 'c0042', CODIGOS);
    expect(r).toEqual([{ indice: 0, coluna: 'id' }]);
    expect(localizarEmTudo([linha({ id: 'x', estado: 'nao_confiavel' })], 'nao confiavel', CODIGOS)).toEqual([{ indice: 0, coluna: 'estado' }]);
  });
});
