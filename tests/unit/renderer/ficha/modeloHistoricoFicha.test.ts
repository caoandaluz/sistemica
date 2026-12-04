// O histórico da Ficha junta um passo agrupado de anotação (as gravações seguidas, e o desfazer ou refazer dele) numa
// linha só, pela mesma regra da linha do tempo (`agruparLotes`, modeloHistorico.ts); o resto fica um evento por linha.
import { describe, expect, test } from 'vitest';
import type { EventoDaFicha } from '../../../../src/compartilhado/tipos';
import { linhasDaFicha } from '../../../../src/renderer/ficha/modeloHistoricoFicha';

const ALVO = 'L:C0001';
let relogio = Date.UTC(2026, 11, 1, 13, 0, 0);
/** Um evento num lote próprio (n do evento = n do lote, como num projeto sem outros eventos no meio). */
function ev(lote: number, tipo: string, antes: unknown, depois: unknown, descricaoLote: string, desfazLote: number | null = null, passoS = 10): EventoDaFicha {
  relogio += passoS * 1000;
  return {
    n: lote, lote, autor: 'Ana', criadoEm: new Date(relogio).toISOString(), tipo, alvo: ALVO,
    antes: antes === null ? 'null' : JSON.stringify(antes), depois: depois === null ? 'null' : JSON.stringify(depois), descricaoLote, desfazLote, eventosDoLote: 1,
  };
}
const nota = (texto: string) => ({ anotacaoId: 1, autor: 'Ana', criada_em: '2026-12-01T13:00:00.000Z', texto });
/** Do mais novo para o mais antigo, como `historico.consultar` devolve. */
const novosPrimeiro = (evs: EventoDaFicha[]) => [...evs].reverse();

describe('linhasDaFicha', () => {
  test('três gravações seguidas de uma anotação: uma linha, do texto de antes ao último, com o número de gravações; descrição, autor e data de quem começou (como na linha do tempo)', () => {
    const evs = [
      ev(2, 'anotacao.criar', null, nota('a'), 'Anotar'),
      ev(3, 'anotacao.editar', nota('a'), nota('ab'), 'Editar anotação'),
      ev(4, 'anotacao.editar', nota('ab'), nota('abc'), 'Editar anotação'),
    ];
    const l = linhasDaFicha(novosPrimeiro(evs));
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ chave: '4', tipo: 'anotacao.criar', antes: 'null', depois: JSON.stringify(nota('abc')), gravacoes: 3, descricaoLote: 'Anotar', autor: 'Ana' });
    expect(l[0]!.criadoEm).toBe(evs[0]!.criadoEm);
  });

  test('o Ctrl+Z de um passo agrupado (um lote de compensação por gravação) é uma linha só "(Desfazer: …)"', () => {
    const evs = [
      ev(2, 'anotacao.criar', null, nota('a'), 'Anotar'),
      ev(3, 'anotacao.editar', nota('a'), nota('ab'), 'Editar anotação'),
      ev(4, 'anotacao.editar', nota('ab'), nota('abc'), 'Editar anotação'),
      // a compensação: do último lote ao primeiro, cada um com o seu desfazLote
      ev(5, 'anotacao.editar', nota('abc'), nota('ab'), 'Desfazer: Anotar', 4, 60),
      ev(6, 'anotacao.editar', nota('ab'), nota('a'), 'Desfazer: Anotar', 3, 0),
      ev(7, 'anotacao.criar', nota('a'), null, 'Desfazer: Anotar', 2, 0),
    ];
    const l = linhasDaFicha(novosPrimeiro(evs));
    expect(l.map((x) => [x.descricaoLote, x.gravacoes])).toEqual([
      ['Desfazer: Anotar', 3],
      ['Anotar', 3],
    ]);
    expect(l[0]).toMatchObject({ antes: JSON.stringify(nota('abc')), depois: 'null' });
  });

  test('fora de um passo agrupado: um evento por linha, como antes (também vários eventos de um lote)', () => {
    const evs = [
      ev(2, 'anotacao.criar', null, nota('a'), 'Anotar'),
      // mais de 2 minutos depois: passo separado
      ev(3, 'anotacao.editar', nota('a'), nota('ab'), 'Editar anotação', null, 180),
      ev(4, 'estado.mudar', 'nao_revisado', 'analisar', 'Revisão rápida de L C0001'),
    ];
    // um segundo evento no lote 4 (a revisão rápida grava estado e posição juntos)
    const segundo: EventoDaFicha = { ...evs[2]!, n: 5, tipo: 'posicao.mudar', antes: '"A"', depois: '"C"' };
    const l = linhasDaFicha([segundo, ...novosPrimeiro(evs)]);
    expect(l.map((x) => [x.chave, x.tipo, x.gravacoes])).toEqual([
      ['5', 'posicao.mudar', 1],
      ['4', 'estado.mudar', 1],
      ['3', 'anotacao.editar', 1],
      ['2', 'anotacao.criar', 1],
    ]);
  });

  test('o desfazer de duas gravações separadas (dois Ctrl+Z) fica em duas linhas', () => {
    const evs = [
      ev(2, 'estado.mudar', 'nao_revisado', 'analisar', 'Marcar'),
      ev(3, 'estado.mudar', 'analisar', 'confiavel', 'Marcar'),
      ev(4, 'estado.mudar', 'confiavel', 'analisar', 'Desfazer: Marcar', 3),
      ev(5, 'estado.mudar', 'analisar', 'nao_revisado', 'Desfazer: Marcar', 2),
    ];
    expect(linhasDaFicha(novosPrimeiro(evs))).toHaveLength(4);
  });

  test('um lote que também toca outro comentário (eventosDoLote maior que os eventos daqui) não entra num passo agrupado', () => {
    // a criação foi num lote com a anotação de outro comentário: a pilha não junta (juntaComTopo), e a Ficha também não
    const evs = [{ ...ev(2, 'anotacao.criar', null, nota('a'), 'Anotar dois'), eventosDoLote: 2 }, ev(3, 'anotacao.editar', nota('a'), nota('ab'), 'Editar anotação')];
    expect(linhasDaFicha(novosPrimeiro(evs)).map((x) => [x.chave, x.gravacoes])).toEqual([
      ['3', 1],
      ['2', 1],
    ]);
    // com o lote inteiro aqui, junta
    expect(linhasDaFicha(novosPrimeiro([{ ...evs[0]!, eventosDoLote: 1 }, evs[1]!]))).toHaveLength(1);
  });
});
