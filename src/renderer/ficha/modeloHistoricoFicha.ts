// As linhas do histórico da Ficha (sem React). Um passo agrupado de anotação (as gravações seguidas de uma anotação, e o
// desfazer ou refazer dele, um lote de compensação por gravação) vira uma linha só, pela mesma regra da linha do tempo
// (`agruparLotes`, historico/modeloHistorico.ts); os demais eventos ficam um por linha, como sempre. A Ficha só tem os
// eventos deste comentário: cada lote entra com os eventos dele que estão na lista e com o total do lote no todo
// (`eventosDoLote`), então um lote que também toca outro comentário nunca entra num passo agrupado, como na pilha. Um
// passo cortado entre páginas se junta quando a página seguinte chega.
import type { EventoDaFicha, LoteResumo } from '../../compartilhado/tipos';
import { agruparLotes } from '../historico/modeloHistorico';

export type LinhaFicha = {
  /** O `n` do evento mais novo da linha. */
  chave: string;
  tipo: string;
  /** Data, autor e descrição de quem começou o passo (o lote mais antigo), como na linha do tempo. */
  criadoEm: string;
  autor: string;
  descricaoLote: string;
  /** Do primeiro evento da linha (o mais antigo). */
  antes: string;
  /** Do último evento da linha (o mais novo). */
  depois: string;
  /** Quantas gravações (lotes) a linha junta: 1 fora de um passo agrupado. */
  gravacoes: number;
};

const linhaDoEvento = (e: EventoDaFicha): LinhaFicha => ({
  chave: String(e.n), tipo: e.tipo, criadoEm: e.criadoEm, autor: e.autor, descricaoLote: e.descricaoLote, antes: e.antes, depois: e.depois, gravacoes: 1,
});

/** As linhas da Ficha, dos eventos de `historico.consultar` (do mais novo para o mais antigo). */
export function linhasDaFicha(eventos: readonly EventoDaFicha[]): LinhaFicha[] {
  // os lotes, na ordem em que aparecem (do mais novo para o mais antigo), com os eventos deles em ordem de `n`
  const porLote = new Map<number, EventoDaFicha[]>();
  for (const e of eventos) {
    const l = porLote.get(e.lote);
    if (l) l.push(e);
    else porLote.set(e.lote, [e]);
  }
  const lotes: LoteResumo[] = [...porLote.entries()].map(([n, evs]) => {
    const asc = [...evs].sort((a, b) => a.n - b.n);
    const e0 = asc[0]!;
    return { n, autor: e0.autor, criadoEm: e0.criadoEm, descricao: e0.descricaoLote, desfazivel: true, desfazLote: e0.desfazLote, eventos: asc, totalEventos: e0.eventosDoLote };
  });
  const linhas: LinhaFicha[] = [];
  for (const item of agruparLotes(lotes)) {
    if (!item.passoAgrupado) {
      // um evento por linha, do mais novo para o mais antigo
      for (const e of [...(item.lotes[0]!.eventos as EventoDaFicha[])].reverse()) linhas.push(linhaDoEvento(e));
      continue;
    }
    const novo = item.lotes[0]!;
    const antigo = item.lotes[item.lotes.length - 1]!;
    const todos = item.lotes.flatMap((l) => l.eventos);
    linhas.push({
      chave: String(novo.eventos[novo.eventos.length - 1]!.n),
      // o passo que cria a anotação aparece como criação (com o texto final), também no seu desfazer
      tipo: todos.some((e) => e.tipo === 'anotacao.criar') ? 'anotacao.criar' : 'anotacao.editar',
      criadoEm: antigo.criadoEm,
      autor: antigo.autor,
      descricaoLote: antigo.descricao,
      antes: antigo.eventos[0]!.antes,
      depois: novo.eventos[novo.eventos.length - 1]!.depois,
      gravacoes: item.lotes.length,
    });
  }
  return linhas;
}
