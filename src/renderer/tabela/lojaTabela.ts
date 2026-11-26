import { chaveAlvo, type Alvo, type CodigoInfo, type ColunaId, type FiltroTabela, type LinhaTabela } from '../../compartilhado/tipos';
import type { Operacao } from '../../compartilhado/operacoes';
import { api } from '../api';
import { aoMudarAlvos, lojaApp, mostrarAviso, tentarTrava } from '../estado/app';
import { criarLoja } from '../estado/loja';
import { COLUNAS_PADRAO } from './colunas';
import { aplicarFiltro } from './filtros';
import { ordenar, type Ordem } from './ordenar';

export type EstadoTabela = {
  linhas: LinhaTabela[];
  filtro: FiltroTabela;
  ordem: Ordem;
  colunasVisiveis: ColunaId[];
  /** Colunas congeladas depois de ID (0 a 3). */
  congeladas: number;
  /** Ordem visível, fixada até "Atualizar" (E2). */
  vista: Alvo[];
  selecionados: Set<string>;
  /** Última linha marcada (chave do alvo): ponto de partida do Shift+clique. */
  ancora: string | null;
  codigos: Map<string, CodigoInfo>;
  carregado: boolean;
  falhou: boolean;
  /** Projeto e versão de "Atualizar" da última carga bem-sucedida; só recarrega quando muda. */
  cargaDe: string | null;
};

export const FILTRO_VAZIO: FiltroTabela = { modo: 'e', condicoes: [] };

function inicial(): EstadoTabela {
  return {
    linhas: [],
    filtro: FILTRO_VAZIO,
    ordem: [],
    colunasVisiveis: [...COLUNAS_PADRAO],
    congeladas: 0,
    vista: [],
    selecionados: new Set(),
    ancora: null,
    codigos: new Map(),
    carregado: false,
    falhou: false,
    cargaDe: null,
  };
}

export const lojaTabela = criarLoja<EstadoTabela>(inicial());

export function reiniciarTabela(): void {
  lojaTabela.definir(inicial());
}

const indices = new WeakMap<LinhaTabela[], Map<string, LinhaTabela>>();

/** Linha de um alvo na lista atual (índice guardado por lista, refeito quando a lista troca). */
export function linhaDoAlvo(linhas: LinhaTabela[], a: Alvo): LinhaTabela | undefined {
  let idx = indices.get(linhas);
  if (!idx) {
    idx = new Map(linhas.map((l) => [chaveAlvo(l), l]));
    indices.set(linhas, idx);
  }
  return idx.get(chaveAlvo(a));
}

/** Reaplica filtro e ordem às linhas atuais. É o que "Atualizar" e as mudanças de filtro e de ordem chamam. */
export function atualizarVista(): void {
  const { linhas, filtro, ordem, codigos, selecionados } = lojaTabela.obter();
  const visiveis = ordenar(aplicarFiltro(linhas, filtro, codigos), ordem, codigos);
  const existentes = new Set(linhas.map(chaveAlvo));
  const mantidos = [...selecionados].filter((k) => existentes.has(k));
  lojaTabela.definir({
    vista: visiveis.map((l) => ({ video: l.video, id: l.id })),
    ...(mantidos.length !== selecionados.size ? { selecionados: new Set(mantidos) } : {}),
  });
}

/** Troca linhas pelo alvo sem refiltrar nem reclassificar (E2): a linha editada fica onde está. */
export function substituirLinhas(novas: LinhaTabela[]): void {
  const { linhas } = lojaTabela.obter();
  const porAlvo = new Map(novas.map((l) => [chaveAlvo(l), l]));
  if (porAlvo.size === 0) return;
  let mudou = false;
  const proximas = linhas.map((l) => {
    const n = porAlvo.get(chaveAlvo(l));
    if (!n) return l;
    mudou = true;
    return n;
  });
  if (mudou) lojaTabela.definir({ linhas: proximas });
}

export function mudarFiltro(filtro: FiltroTabela): void {
  lojaTabela.definir({ filtro });
  atualizarVista();
}

export function mudarOrdem(ordem: Ordem): void {
  lojaTabela.definir({ ordem });
  atualizarVista();
}

export function mudarColunas(colunasVisiveis: ColunaId[]): void {
  lojaTabela.definir({ colunasVisiveis });
}

export function mudarCongeladas(n: number): void {
  lojaTabela.definir({ congeladas: Math.max(0, Math.min(3, Math.trunc(n))) });
}

export function alternarSelecao(a: Alvo): void {
  const k = chaveAlvo(a);
  const s = new Set(lojaTabela.obter().selecionados);
  if (!s.delete(k)) s.add(k);
  lojaTabela.definir({ selecionados: s, ancora: k });
}

/** Marca a linha `indice` da vista: sozinha (alterna), ou, com Shift, todo o intervalo desde a última marcada. */
export function marcarLinha(indice: number, intervalo: boolean): void {
  const { vista, selecionados, ancora } = lojaTabela.obter();
  const alvo = vista[indice];
  if (!alvo) return;
  const k = chaveAlvo(alvo);
  const de = ancora === null ? -1 : vista.findIndex((a) => chaveAlvo(a) === ancora);
  if (!intervalo || de < 0) {
    alternarSelecao(alvo);
    return;
  }
  const s = new Set(selecionados);
  for (let i = Math.min(de, indice); i <= Math.max(de, indice); i++) s.add(chaveAlvo(vista[i]!));
  lojaTabela.definir({ selecionados: s, ancora: k });
}

/** Selecionados que estão na vista agora, na ordem da vista: só neles agem as "Ações nos selecionados". */
export function selecionadosVisiveis(): Alvo[] {
  const { vista, selecionados } = lojaTabela.obter();
  return vista.filter((a) => selecionados.has(chaveAlvo(a)));
}

/** Marca todas as linhas da vista; se todas já estavam marcadas, desmarca. */
export function alternarSelecaoDaVista(): void {
  const { vista, selecionados } = lojaTabela.obter();
  const chaves = vista.map(chaveAlvo);
  const todas = chaves.length > 0 && chaves.every((k) => selecionados.has(k));
  const s = new Set(selecionados);
  for (const k of chaves) {
    if (todas) s.delete(k);
    else s.add(k);
  }
  lojaTabela.definir({ selecionados: s });
}

/**
 * Busca linhas e livro de códigos e refaz a vista, mantendo filtro e ordem. Só carrega se ainda não carregou
 * esta `chave` (projeto + versão de Atualizar): voltar à aba não refiltra nem rebusca (E2).
 */
export async function carregarTabela(chave: string): Promise<void> {
  if (lojaTabela.obter().cargaDe === chave) return;
  const a = api();
  if (!a?.tabela) {
    lojaTabela.definir({ falhou: true, carregado: true });
    return;
  }
  try {
    const [linhas, livro] = await Promise.all([a.tabela.obter(), a.livro?.obter() ?? Promise.resolve([] as CodigoInfo[])]);
    lojaTabela.definir({ linhas, codigos: new Map(livro.map((c) => [c.id, c])), carregado: true, falhou: false, cargaDe: chave });
    atualizarVista();
  } catch {
    lojaTabela.definir({ falhou: true, carregado: true });
  }
}

/** Relê do principal as linhas dos alvos e as troca no lugar, sem refiltrar nem reclassificar (E2). */
export async function refrescarLinhas(alvos: Alvo[]): Promise<void> {
  const a = api();
  if (!a?.tabela?.linhas || alvos.length === 0) return;
  try {
    const novas = await a.tabela.linhas({ alvos });
    if (Array.isArray(novas)) substituirLinhas(novas);
  } catch {
    mostrarAviso({ texto: 'A mudança foi salva, mas não deu para atualizar a tela. Use Atualizar.' });
  }
}

// desfazer e refazer (feitos fora da tabela, como o Ctrl+Z da casca) também mudam linhas
aoMudarAlvos((alvos) => void refrescarLinhas(alvos));

/**
 * Manda uma ação do usuário como um lote só (um passo de desfazer). Depois relê as linhas mudadas e atualiza a pilha;
 * recusa vira aviso com o motivo. Devolve `true` quando algo foi gravado.
 */
export async function aplicarLote(descricao: string, operacoes: Operacao[]): Promise<boolean> {
  const a = api();
  if (!a?.lote) {
    mostrarAviso({ texto: 'Sem ligação com o programa.' });
    return false;
  }
  if (operacoes.length === 0) {
    mostrarAviso({ texto: 'Nada para mudar.' });
    return false;
  }
  const soltar = tentarTrava();
  if (!soltar) {
    mostrarAviso({ texto: 'Aguarde a ação anterior terminar e tente de novo.' });
    return false;
  }
  try {
    const r = await a.lote.aplicar({ descricao, operacoes });
    if ('erro' in r) {
      mostrarAviso({ texto: 'Abra um projeto antes de editar.' });
      return false;
    }
    lojaApp.definir({ pilha: r.pilha });
    if ('recusado' in r) {
      mostrarAviso({ texto: r.motivo });
      return false;
    }
    if (r.lote === 0) {
      mostrarAviso({ texto: r.avisos[0] ?? 'Nada mudou: já estava assim.' });
      return false;
    }
    if (r.avisos.length > 0) mostrarAviso({ texto: r.avisos.length === 1 ? r.avisos[0]! : `${r.avisos[0]} (e mais ${r.avisos.length - 1})` });
    await refrescarLinhas(r.alvos);
    return true;
  } catch {
    mostrarAviso({ texto: 'Não foi possível salvar. Tente de novo.' });
    return false;
  } finally {
    soltar();
  }
}
