import { chaveAlvo, type Alvo, type GrupoResumo } from '../../compartilhado/tipos';
import { api } from '../api';
import { aoAbrirProjeto, aoMudarAlvos, aoRecarregarTudo } from '../estado/app';
import { definirFila } from '../estado/fila';
import { ir } from '../estado/navegacao';
import { vizinhos } from '../ficha/fila';
import { criarLoja } from '../estado/loja';
import { lojaTabela } from '../tabela/lojaTabela';
import { linhasDaRevisao } from './filtroRevisao';

export type EstadoTelaRevisao = {
  grupo: string | 'todos';
  busca: string;
  soPendentes: boolean;
  selecionados: Set<string>;
  /** Última linha marcada (chave do alvo): ponto de partida do Shift+clique. */
  ancora: string | null;
  /** Ordem mostrada, fixada até "Atualizar" (E2); é também a fila da revisão rápida (Tarefa 7). */
  vista: Alvo[];
  /** `cargaDe` da Tabela com que a vista foi feita: só refaz quando uma carga nova chega. */
  vistaDe: string | null;
  grupos: GrupoResumo[];
  gruposCarregados: boolean;
  /** A última leitura de `verificar.grupos` falhou e ainda não há grupos lidos (o Painel oferece tentar de novo). */
  gruposFalhou: boolean;
  revisadosHoje: number | null;
  /** Comentário aberto na janela "Revisão rápida" (`null`: janela fechada). */
  rapida: Alvo | null;
};

function inicial(): EstadoTelaRevisao {
  return {
    grupo: 'todos',
    busca: '',
    soPendentes: true,
    selecionados: new Set(),
    ancora: null,
    vista: [],
    vistaDe: null,
    grupos: [],
    gruposCarregados: false,
    gruposFalhou: false,
    revisadosHoje: null,
    rapida: null,
  };
}

export const lojaRevisao = criarLoja<EstadoTelaRevisao>(inicial());

export function reiniciarRevisao(): void {
  lojaRevisao.definir(inicial());
}

// abrir um projeto começa do zero: grupo, busca, seleção e janela de um projeto anterior não passam para o seguinte
aoAbrirProjeto(reiniciarRevisao);

export function abrirRapida(alvo: Alvo): void {
  lojaRevisao.definir({ rapida: { video: alvo.video, id: alvo.id } });
}

export function fecharRapida(): void {
  lojaRevisao.definir({ rapida: null });
}

/** O comentário que vem depois deste na ordem mostrada (`null` no fim da lista). */
export function proximoDaVista(alvo: Alvo): Alvo | null {
  return vizinhos(lojaRevisao.obter().vista, alvo).proximo;
}

/** Abre a Ficha com a ordem da Revisão como fila: "Próximo da fila" e "Anterior" andam pela vista daqui. */
export function abrirFichaPelaRevisao(alvo: Alvo): void {
  definirFila('revisao', lojaRevisao.obter().vista);
  ir({ aba: 'ficha', alvo: { video: alvo.video, id: alvo.id } });
}

/**
 * Refaz a vista com o filtro de agora, sobre as linhas da Tabela mestre (uma cópia só, `lojaTabela`). É o que "Atualizar"
 * e as mudanças de filtro chamam; uma edição feita na tela não passa por aqui, e a linha editada fica onde está (E2).
 */
export function refazerVista(): void {
  const { linhas, cargaDe } = lojaTabela.obter();
  const { grupo, busca, soPendentes, selecionados } = lojaRevisao.obter();
  const vista = linhasDaRevisao(linhas, { grupo, busca, soPendentes }).map((l) => ({ video: l.video, id: l.id }));
  const existentes = new Set(linhas.map(chaveAlvo));
  const mantidos = [...selecionados].filter((k) => existentes.has(k));
  lojaRevisao.definir({ vista, vistaDe: cargaDe, ...(mantidos.length !== selecionados.size ? { selecionados: new Set(mantidos) } : {}) });
}

export function mudarGrupo(grupo: string | 'todos'): void {
  lojaRevisao.definir({ grupo });
  refazerVista();
}

export function mudarBusca(busca: string): void {
  lojaRevisao.definir({ busca });
  refazerVista();
}

export function mudarSoPendentes(soPendentes: boolean): void {
  lojaRevisao.definir({ soPendentes });
  refazerVista();
}

function alternar(a: Alvo): void {
  const k = chaveAlvo(a);
  const s = new Set(lojaRevisao.obter().selecionados);
  if (!s.delete(k)) s.add(k);
  lojaRevisao.definir({ selecionados: s, ancora: k });
}

/** Marca a linha `indice` da vista: sozinha (alterna), ou, com Shift, todo o intervalo desde a última marcada. */
export function marcarLinha(indice: number, intervalo: boolean): void {
  const { vista, selecionados, ancora } = lojaRevisao.obter();
  const alvo = vista[indice];
  if (!alvo) return;
  const de = ancora === null ? -1 : vista.findIndex((a) => chaveAlvo(a) === ancora);
  if (!intervalo || de < 0) return alternar(alvo);
  const s = new Set(selecionados);
  for (let i = Math.min(de, indice); i <= Math.max(de, indice); i++) s.add(chaveAlvo(vista[i]!));
  lojaRevisao.definir({ selecionados: s, ancora: chaveAlvo(alvo) });
}

/** Marca todas as linhas da vista; se todas já estavam marcadas, desmarca. */
export function alternarSelecaoDaVista(): void {
  const { vista, selecionados } = lojaRevisao.obter();
  const chaves = vista.map(chaveAlvo);
  const todas = chaves.length > 0 && chaves.every((k) => selecionados.has(k));
  const s = new Set(selecionados);
  for (const k of chaves) {
    if (todas) s.delete(k);
    else s.add(k);
  }
  lojaRevisao.definir({ selecionados: s });
}

/** Selecionados que estão na vista agora, na ordem da vista: só neles agem as ações em bloco. */
export function selecionadosVisiveis(): Alvo[] {
  const { vista, selecionados } = lojaRevisao.obter();
  return vista.filter((a) => selecionados.has(chaveAlvo(a)));
}

export async function carregarGrupos(): Promise<void> {
  const a = api();
  if (!a?.verificar) {
    lojaRevisao.definir({ gruposFalhou: true });
    return;
  }
  try {
    const grupos = await a.verificar.grupos();
    if (Array.isArray(grupos)) lojaRevisao.definir({ grupos, gruposCarregados: true, gruposFalhou: false });
    else lojaRevisao.definir({ gruposFalhou: true });
  } catch {
    // a tela segue com os grupos que já tinha; a próxima mudança tenta de novo
    lojaRevisao.definir({ gruposFalhou: true });
  }
}

export async function carregarRevisadosHoje(): Promise<void> {
  const a = api();
  if (!a?.revisao) return;
  try {
    const n = await a.revisao.revisadosHoje();
    if (typeof n === 'number') lojaRevisao.definir({ revisadosHoje: n });
  } catch {
    // idem
  }
}

// lote, desfazer e refazer mudam estados e respostas: depois de a Revisão ter sido aberta, grupos e contagem acompanham
aoMudarAlvos(async () => {
  if (!lojaRevisao.obter().gruposCarregados) return;
  await Promise.all([carregarGrupos(), carregarRevisadosHoje()]);
});

// restaurar um ponto ou um backup muda estados e respostas de qualquer comentário: grupos e contagem se relêem inteiros
aoRecarregarTudo(async () => {
  if (!lojaRevisao.obter().gruposCarregados) return;
  await Promise.all([carregarGrupos(), carregarRevisadosHoje()]);
});
