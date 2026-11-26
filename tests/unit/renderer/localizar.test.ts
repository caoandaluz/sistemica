import { describe, expect, it } from 'vitest';
import { COLUNAS } from '../../../src/renderer/tabela/colunas';
import { localizarEmTudo } from '../../../src/renderer/tabela/localizar';
import { aplic, CODIGOS, linha } from './linhas-teste';

const TODAS = COLUNAS.map((c) => c.id);

describe('localizar', () => {
  const ls = [
    linha({ id: 'a', texto: 'A imigração preocupa' }),
    linha({ id: 'b', texto: 'nada', comentarioRapido: 'IMIGRAÇÃO duvidosa' }),
    linha({ id: 'c', texto: 'nada', codigos: [aplic('IMIGRACAO')] }),
    linha({ id: 'd', texto: 'nada de nada' }),
  ];

  it('acha em texto, comentário rápido e nome de código, sem acento e sem caixa', () => {
    const r = localizarEmTudo(ls, 'imigracao', CODIGOS, TODAS);
    expect(r).toEqual([
      { indice: 0, coluna: 'texto' },
      { indice: 1, coluna: 'comentarioRapido' },
      { indice: 2, coluna: 'codigos' },
    ]);
  });

  it('uma célula por ocorrência de coluna, mesmo com várias repetições', () => {
    const r = localizarEmTudo([linha({ id: 'a', texto: 'obra obra obra' })], 'obra', CODIGOS, TODAS);
    expect(r).toEqual([{ indice: 0, coluna: 'texto' }]);
  });

  it('termo vazio não acha nada', () => {
    expect(localizarEmTudo(ls, '   ', CODIGOS, TODAS)).toEqual([]);
  });

  it('acha também no rótulo exibido (estado) e no id', () => {
    const r = localizarEmTudo([linha({ id: 'C0042', estado: 'analisar' })], 'c0042', CODIGOS, TODAS);
    expect(r).toEqual([{ indice: 0, coluna: 'id' }]);
    expect(localizarEmTudo([linha({ id: 'x', estado: 'nao_confiavel' })], 'nao confiavel', CODIGOS, TODAS)).toEqual([{ indice: 0, coluna: 'estado' }]);
  });

  it('ignora colunas escondidas: só acha onde a grade mostra', () => {
    const l = [linha({ id: 'x', autor: 'maria', curtidas: 77, texto: 'nada' })];
    expect(localizarEmTudo(l, 'maria', CODIGOS, ['id', 'texto'])).toEqual([]);
    expect(localizarEmTudo(l, 'maria', CODIGOS, ['id', 'autor', 'texto'])).toEqual([{ indice: 0, coluna: 'autor' }]);
    expect(localizarEmTudo(l, '77', CODIGOS, ['id', 'texto'])).toEqual([]);
  });
});
