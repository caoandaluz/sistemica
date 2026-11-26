import { chaveAlvo, type Alvo, type CodigoInfo, type ColunaId, type FiltroTabela, type LinhaTabela } from '../../compartilhado/tipos';
import { api } from '../api';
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
  lojaTabela.definir({ selecionados: s });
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
