import { describe, expect, it } from 'vitest';
import { codigosEditaveis, operacoesDeCodigos } from '../../../src/renderer/estado/codigosLote';
import { operacoesDeCodigos as daTabela } from '../../../src/renderer/tabela/edicao';
import { operacoesDeCodigos as daFicha } from '../../../src/renderer/ficha/acoes';
import { aplic, linha } from './linhas-teste';

const alvo = { video: 'E' as const, id: 'C0001' };
const apls = [aplic('A', 'literal', 1), aplic('A', 'literal', 2), aplic('B', 'r17', 3), aplic('SEM', 'literal', 4), aplic('C', 'literal', 5)];

describe('regra dos códigos, uma só para tabela e ficha', () => {
  it('só literais editáveis, sem SEM nem R17', () => {
    expect(codigosEditaveis(apls).map((a) => a.aplicacaoId)).toEqual([1, 2, 5]);
  });

  it('tira todas as aplicações literais do que saiu e acrescenta o que entrou', () => {
    const ops = operacoesDeCodigos(alvo, apls, new Set(['C', 'D', 'SEM', 'B']));
    expect(ops.map((o) => (o.tipo === 'codigo.remover' ? `-${o.aplicacaoId}` : o.tipo === 'codigo.adicionar' ? `+${o.codigo}` : '?'))).toEqual(['-1', '-2', '+D', '+B']);
    expect(ops.find((o) => o.tipo === 'codigo.adicionar')).toMatchObject({ citacao: '', fonte: 'especialista', camada: 'literal' });
  });

  it('as duas telas dão o mesmo resultado para os mesmos dados', () => {
    const l = linha({ id: 'C0001', video: 'E', codigos: apls });
    for (const marcados of [new Set<string>(), new Set(['A', 'C']), new Set(['C', 'X', 'SEM'])]) {
      expect(daTabela(l, marcados)).toEqual(daFicha(alvo, apls.map((a) => ({ ...a }) as never), marcados));
    }
  });
});
