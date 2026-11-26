import { describe, expect, it } from 'vitest';
import { aplicarFiltro, contarValores } from '../../../src/renderer/tabela/filtros';
import { rotuloDoValor, VAZIO } from '../../../src/renderer/tabela/colunas';
import { aplic, CODIGOS, linha } from './linhas-teste';

const ids = (ls: { id: string }[]) => ls.map((l) => l.id);

describe('filtros', () => {
  it('filtro de valores: estado em [analisar, confiavel]', () => {
    const ls = [linha({ id: 'a', estado: 'analisar' }), linha({ id: 'b', estado: 'nao_revisado' }), linha({ id: 'c', estado: 'confiavel' })];
    const r = aplicarFiltro(ls, { modo: 'e', condicoes: [{ coluna: 'estado', tipo: 'valores', valores: ['analisar', 'confiavel'] }] }, CODIGOS);
    expect(ids(r)).toEqual(['a', 'c']);
  });

  it('filtro contém, sem acento e sem caixa: texto contém "imigracao" acha "Imigração"', () => {
    const ls = [linha({ id: 'a', texto: 'A Imigração é tema' }), linha({ id: 'b', texto: 'nada a ver' })];
    const r = aplicarFiltro(ls, { modo: 'e', condicoes: [{ coluna: 'texto', tipo: 'contem', texto: 'imigracao' }] }, CODIGOS);
    expect(ids(r)).toEqual(['a']);
    const r2 = aplicarFiltro(ls, { modo: 'e', condicoes: [{ coluna: 'texto', tipo: 'contem', texto: 'IMIGRAÇÃO' }] }, CODIGOS);
    expect(ids(r2)).toEqual(['a']);
  });

  it('modo e × ou com duas condições', () => {
    const ls = [
      linha({ id: 'a', estado: 'analisar', curtidas: 5 }),
      linha({ id: 'b', estado: 'analisar', curtidas: 1 }),
      linha({ id: 'c', estado: 'confiavel', curtidas: 5 }),
      linha({ id: 'd', estado: 'confiavel', curtidas: 1 }),
    ];
    const condicoes = [
      { coluna: 'estado' as const, tipo: 'valores' as const, valores: ['analisar'] },
      { coluna: 'curtidas' as const, tipo: 'valores' as const, valores: ['5'] },
    ];
    expect(ids(aplicarFiltro(ls, { modo: 'e', condicoes }, CODIGOS))).toEqual(['a']);
    expect(ids(aplicarFiltro(ls, { modo: 'ou', condicoes }, CODIGOS))).toEqual(['a', 'b', 'c']);
  });

  it('sem condições passa tudo; valores vazios não passam nada', () => {
    const ls = [linha({ id: 'a' }), linha({ id: 'b' })];
    expect(aplicarFiltro(ls, { modo: 'e', condicoes: [] }, CODIGOS)).toHaveLength(2);
    expect(aplicarFiltro(ls, { modo: 'e', condicoes: [{ coluna: 'estado', tipo: 'valores', valores: [] }] }, CODIGOS)).toHaveLength(0);
  });

  it('coluna de vários valores (códigos): linha passa se algum valor está marcado', () => {
    const ls = [
      linha({ id: 'a', codigos: [aplic('APOIO-OBRA'), aplic('IMIGRACAO')] }),
      linha({ id: 'b', codigos: [aplic('DEMORA-OBRA')] }),
      linha({ id: 'c', codigos: [aplic('IMIGRACAO', 'r17')] }),
    ];
    const r = aplicarFiltro(ls, { modo: 'e', condicoes: [{ coluna: 'codigos', tipo: 'valores', valores: ['IMIGRACAO', 'DEMORA-OBRA'] }] }, CODIGOS);
    expect(ids(r)).toEqual(['a', 'b', 'c']);
    const so = aplicarFiltro(ls, { modo: 'e', condicoes: [{ coluna: 'codigos', tipo: 'valores', valores: ['APOIO-OBRA'] }] }, CODIGOS);
    expect(ids(so)).toEqual(['a']);
  });

  it('(vazio) filtra linhas sem valor', () => {
    const ls = [linha({ id: 'a', codigos: [aplic('APOIO-OBRA')], comentarioRapido: 'x' }), linha({ id: 'b' })];
    expect(ids(aplicarFiltro(ls, { modo: 'e', condicoes: [{ coluna: 'codigos', tipo: 'valores', valores: [VAZIO] }] }, CODIGOS))).toEqual(['b']);
    expect(ids(aplicarFiltro(ls, { modo: 'e', condicoes: [{ coluna: 'comentarioRapido', tipo: 'valores', valores: [VAZIO] }] }, CODIGOS))).toEqual(['b']);
    expect(ids(aplicarFiltro(ls, { modo: 'e', condicoes: [{ coluna: 'ironia', tipo: 'valores', valores: [VAZIO] }] }, CODIGOS))).toEqual(['a', 'b']);
  });

  it('contarValores de códigos conta comentários, não aplicações (código repetido conta 1)', () => {
    const ls = [
      linha({ id: 'a', codigos: [aplic('APOIO-OBRA'), aplic('APOIO-OBRA', 'r17'), aplic('APOIO-OBRA')] }),
      linha({ id: 'b', codigos: [aplic('APOIO-OBRA'), aplic('DEMORA-OBRA')] }),
      linha({ id: 'c' }),
    ];
    expect(contarValores(ls, 'codigos', CODIGOS)).toEqual([
      { valor: 'APOIO-OBRA', n: 2 },
      { valor: VAZIO, n: 1 },
      { valor: 'DEMORA-OBRA', n: 1 },
    ]);
  });

  it('contarValores ordena por n decrescente e depois em ordem alfabética', () => {
    const ls = [linha({ id: 'a', autor: 'zé' }), linha({ id: 'b', autor: 'ana' }), linha({ id: 'c', autor: 'Zé' }), linha({ id: 'd', autor: 'bia' })];
    const r = contarValores(ls, 'autor', CODIGOS);
    expect(r.map((x) => x.valor)).toEqual(['ana', 'bia', 'zé', 'Zé']);
    expect(r.map((x) => x.n)).toEqual([1, 1, 1, 1]);
    expect(contarValores([...ls, linha({ id: 'e', autor: 'bia' })], 'autor', CODIGOS)[0]).toEqual({ valor: 'bia', n: 2 });
  });

  it('filtro por código guarda o id: sobrevive a renomear o código e não mistura nomes iguais', () => {
    const ls = [linha({ id: 'a', codigos: [aplic('APOIO-OBRA')] }), linha({ id: 'b', codigos: [aplic('OUTRO')] })];
    const filtro = { modo: 'e' as const, condicoes: [{ coluna: 'codigos' as const, tipo: 'valores' as const, valores: ['APOIO-OBRA'] }] };
    const renomeado = new Map(CODIGOS);
    renomeado.set('APOIO-OBRA', { ...CODIGOS.get('APOIO-OBRA')!, nome: 'Apoio à construção' });
    expect(ids(aplicarFiltro(ls, filtro, renomeado))).toEqual(['a']);
    // dois códigos com o mesmo nome continuam distintos
    const iguais = new Map(CODIGOS);
    iguais.set('OUTRO', { ...CODIGOS.get('APOIO-OBRA')!, id: 'OUTRO' });
    expect(ids(aplicarFiltro(ls, filtro, iguais))).toEqual(['a']);
    expect(contarValores(ls, 'codigos', iguais).map((v) => v.valor).sort()).toEqual(['APOIO-OBRA', 'OUTRO']);
  });

  it('rótulos dos valores: estado e posição guardam a sigla, a tela mostra o nome', () => {
    expect(rotuloDoValor('estado', 'nao_confiavel')).toBe('Não confiável');
    expect(rotuloDoValor('posicao', 'C')).toBe('contrário');
    expect(rotuloDoValor('video', 'E')).toBe('Eduardo');
    expect(rotuloDoValor('codigos', 'IMIGRACAO', CODIGOS)).toBe('Islã e imigração');
  });
});
