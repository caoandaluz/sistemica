// A linha do tempo da aba Histórico (contrato 4, v1.9): os lotes que passam no filtro, 50 por página (cursor), "Ver mais"
// eventos de um lote grande e "Exportar o registro" com o filtro atual. Só leitura: nada aqui grava dado do projeto.
import type { Alvo, EventoResumo, FiltroHistorico, LoteResumo, PilhaEstado } from '../../compartilhado/tipos';
import { apiReal } from '../ficha/acoes';
import { normalizarFiltro } from '../historico/modeloHistorico';
import { aoAbrirProjeto, MENSAGEM_SEM_PROJETO } from './app';
import { comProgresso } from './historicoTarefa';
import { criarLoja } from './loja';
import { ir } from './navegacao';

export type EstadoHistorico = {
  filtro: FiltroHistorico;
  lotes: LoteResumo[];
  /** O cursor da próxima página (o `n` do último lote mostrado); `null` na última. */
  proximo: number | null;
  carregado: boolean;
  /** Uma página está sendo lida (a primeira ou "Carregar mais"). */
  carregando: boolean;
  falhou: boolean;
  autores: string[];
  /** "Exportar o registro" em andamento. */
  exportando: boolean;
  /** Lotes cujo "Ver mais" está sendo lido. */
  lendoEventos: number[];
};

function inicial(): EstadoHistorico {
  return { filtro: {}, lotes: [], proximo: null, carregado: false, carregando: false, falhou: false, autores: [], exportando: false, lendoEventos: [] };
}

export const lojaHistorico = criarLoja<EstadoHistorico>(inicial());

/** Zera a tela (outro projeto). */
export function reiniciarHistorico(): void {
  busca++;
  lojaHistorico.definir(inicial());
}

// a linha do tempo de um projeto não vale para o seguinte
aoAbrirProjeto(() => reiniciarHistorico());

/** Cada leitura do começo da lista ganha um número; a resposta de uma leitura que já ficou para trás é descartada. */
let busca = 0;

/** O que muda na pilha quando algo é gravado: a linha do tempo se relê quando isto muda. */
export function chaveDaPilha(p: PilhaEstado): string {
  return `${p.desfazer ?? ''}|${p.refazer ?? ''}|${p.ultimoLoteEm ?? ''}`;
}

/**
 * Junta a primeira página recém-lida à lista que já estava na tela: os lotes novos entram no topo e o que estava carregado
 * (outras páginas, "Ver mais" aberto) fica, junto com o cursor de "Carregar mais". Se a página nova não encosta no que
 * estava carregado (muita coisa gravada entre uma leitura e outra), a lista é trocada, para não deixar buraco.
 */
export function juntarPrimeiraPagina(atual: EstadoHistorico, lotes: LoteResumo[], proximo: number | null): Pick<EstadoHistorico, 'lotes' | 'proximo'> {
  const maisAntigoDaNova = lotes[lotes.length - 1]?.n;
  const maisNovoDoAtual = atual.lotes[0]?.n;
  if (maisAntigoDaNova === undefined || maisNovoDoAtual === undefined || maisNovoDoAtual < maisAntigoDaNova) return { lotes, proximo };
  const jaTem = new Map(atual.lotes.map((l) => [l.n, l]));
  const maisAntigoDoAtual = atual.lotes[atual.lotes.length - 1]!.n;
  const novos = lotes.map((l) => jaTem.get(l.n) ?? l);
  const abaixo = atual.lotes.filter((l) => l.n < maisAntigoDaNova);
  return { lotes: [...novos, ...abaixo], proximo: maisAntigoDoAtual < maisAntigoDaNova ? atual.proximo : proximo };
}

/**
 * Relê a primeira página com o filtro atual e troca a lista inteira; com `manter`, junta a página nova ao que já estava
 * (uma gravação ou um Ctrl+Z não fecha "Carregar mais" nem "Ver mais"). Falha de leitura não apaga o que a tela já tinha.
 */
export async function carregarHistorico(opcoes: { manter?: boolean } = {}): Promise<void> {
  const a = apiReal();
  const minha = ++busca;
  const filtro = lojaHistorico.obter().filtro;
  if (!a?.historico?.buscar) {
    lojaHistorico.definir({ falhou: true, carregado: true, carregando: false });
    return;
  }
  lojaHistorico.definir({ carregando: true });
  try {
    const r = await a.historico.buscar({ filtro, cursor: null });
    if (minha !== busca) return;
    if (!('lotes' in r)) {
      lojaHistorico.definir({ falhou: true, carregado: true, carregando: false });
      return;
    }
    const nova = opcoes.manter ? juntarPrimeiraPagina(lojaHistorico.obter(), r.lotes, r.proximo) : { lotes: r.lotes, proximo: r.proximo };
    lojaHistorico.definir({ ...nova, carregado: true, carregando: false, falhou: false });
  } catch {
    if (minha === busca) lojaHistorico.definir({ falhou: true, carregado: true, carregando: false });
  }
}

/** "Carregar mais": a página seguinte, pelo cursor; acrescenta sem repetir lote. */
export async function carregarMais(): Promise<void> {
  const a = apiReal();
  const { proximo, filtro, carregando } = lojaHistorico.obter();
  if (!a?.historico?.buscar || proximo === null || carregando) return;
  const minha = busca;
  lojaHistorico.definir({ carregando: true });
  try {
    const r = await a.historico.buscar({ filtro, cursor: proximo });
    if (minha !== busca) return;
    if (!('lotes' in r)) {
      lojaHistorico.definir({ falhou: true, carregando: false });
      return;
    }
    lojaHistorico.definir((s) => {
      const tem = new Set(s.lotes.map((l) => l.n));
      return { lotes: [...s.lotes, ...r.lotes.filter((l) => !tem.has(l.n))], proximo: r.proximo, carregando: false, falhou: false };
    });
  } catch {
    if (minha === busca) lojaHistorico.definir({ falhou: true, carregando: false });
  }
}

/** Muda o filtro e recomeça da primeira página. */
export async function mudarFiltro(filtro: FiltroHistorico): Promise<void> {
  lojaHistorico.definir({ filtro: normalizarFiltro(filtro) });
  await carregarHistorico();
}

export async function carregarAutores(): Promise<void> {
  const a = apiReal();
  if (!a?.historico?.autores) return;
  try {
    const r = await a.historico.autores();
    if (Array.isArray(r)) lojaHistorico.definir({ autores: r });
  } catch {
    // o menu de pessoas fica como estava
  }
}

/** "Ver mais": os próximos 200 eventos do lote, depois do último que já está na tela. */
export async function verMaisEventos(n: number): Promise<void> {
  const a = apiReal();
  const lote = lojaHistorico.obter().lotes.find((l) => l.n === n);
  if (!a?.historico?.eventos || !lote || lote.eventos.length === 0 || lojaHistorico.obter().lendoEventos.includes(n)) return;
  const ultimo = lote.eventos[lote.eventos.length - 1]!.n;
  const minha = busca;
  lojaHistorico.definir((s) => ({ lendoEventos: [...s.lendoEventos, n] }));
  try {
    const r = await a.historico.eventos({ lote: n, depois: ultimo });
    if (minha !== busca || !('eventos' in r)) return;
    lojaHistorico.definir((s) => ({
      lotes: s.lotes.map((l) => {
        if (l.n !== n) return l;
        const tem = new Set(l.eventos.map((e) => e.n));
        return { ...l, eventos: [...l.eventos, ...r.eventos.filter((e: EventoResumo) => !tem.has(e.n))] };
      }),
    }));
  } catch {
    // "Ver mais" continua na tela para tentar de novo
  } finally {
    lojaHistorico.definir((s) => ({ lendoEventos: s.lendoEventos.filter((x) => x !== n) }));
  }
}

const MENSAGEM_FALHA_EXPORTAR = 'Não foi possível exportar o registro. Tente de novo.';
export const ROTULO_EXPORTAR_REGISTRO = 'Exportando o registro';

/**
 * "Exportar o registro" com o filtro atual: o diálogo de salvar é do principal. `'cancelado'` quando o diálogo é fechado
 * sem escolher ou o pesquisador cancela o trabalho; `'ok'` quando gravou; senão a mensagem do erro.
 */
export async function exportarRegistro(formato: 'xlsx' | 'csv'): Promise<'ok' | 'cancelado' | { erro: string }> {
  const a = apiReal();
  if (!a?.historico?.exportar) return { erro: MENSAGEM_FALHA_EXPORTAR };
  const exportar = a.historico.exportar;
  const filtro = lojaHistorico.obter().filtro;
  lojaHistorico.definir({ exportando: true });
  try {
    const r = await comProgresso(ROTULO_EXPORTAR_REGISTRO, () => exportar({ filtro, formato }));
    if ('ok' in r) return 'ok';
    if (r.erro === 'cancelado') return 'cancelado';
    return { erro: r.erro === 'sem-projeto' ? MENSAGEM_SEM_PROJETO : r.erro };
  } catch {
    return { erro: MENSAGEM_FALHA_EXPORTAR };
  } finally {
    lojaHistorico.definir({ exportando: false });
  }
}

/** Um comentário da linha do tempo abre a Ficha dele. */
export function abrirFichaDoComentario(alvo: Alvo): void {
  ir({ aba: 'ficha', alvo: { video: alvo.video, id: alvo.id } });
}
