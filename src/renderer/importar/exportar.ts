// As exportações pela interface (contrato 2.8, 2.10, 1.5 e 4, v1.9; Tarefa 11): a tabela mestre (inteira ou a vista da
// Tabela mestre), o QDPX e o pacote do projeto. O principal abre o diálogo de salvar, roda o trabalho fora da janela (com
// `tarefa.progresso` e `tarefa.cancelar`) e grava pelo `.parcial`; aqui só se descarregam as edições pendentes antes (a
// cópia instantânea leva o que acabou de ser digitado), se acompanha o progresso e se traduz a resposta numa mensagem.
import { ROTULOS_TRABALHO } from '../../compartilhado/rotulos-trabalho';
import type { CodigoInfo, FiltroTabela, ResultadoExportar, SemProjeto, VistaExportada } from '../../compartilhado/tipos';
import { api } from '../api';
import { descarregarAoFechar } from '../casca/descargaAoFechar';
import { MENSAGEM_SEM_PROJETO, mostrarAviso } from '../estado/app';
import { comProgresso } from '../estado/historicoTarefa';
import { COLUNA_POR_ID, rotuloDoValor } from '../tabela/colunas';
import { lojaTabela } from '../tabela/lojaTabela';
import type { Ordem } from '../tabela/ordenar';
import { cortarEmUnidades } from './grafemas';

/** Teto da vista exportada (contrato 4, `VistaExportada`) e da descrição. */
export const MAXIMO_VISTA = 5_000;
const MAXIMO_DESCRICAO = 1_000;

export const MENSAGEM_CANCELADA = 'Exportação cancelada. Nada foi gravado.';
const SEM_LIGACAO = 'Sem ligação com o programa.';
const FALHA = 'Não foi possível exportar. Tente de novo.';

/** A descrição do filtro e da classificação da Tabela mestre, que vai para a Leia primeiro da planilha (até 1.000 caracteres). */
export function descreverVista(filtro: FiltroTabela, ordem: Ordem, codigos: Map<string, CodigoInfo>): string {
  const partes: string[] = [];
  if (filtro.condicoes.length > 0) {
    const condicoes = filtro.condicoes.map((c) => {
      const titulo = COLUNA_POR_ID[c.coluna].titulo;
      if (c.tipo === 'contem') return `${titulo} contém "${c.texto}"`;
      if (c.valores.length === 0) return `${titulo}: nenhum valor`;
      return `${titulo} = ${c.valores.map((v) => rotuloDoValor(c.coluna, v, codigos)).join(', ')}`;
    });
    partes.push(`Filtro (${filtro.modo === 'e' ? 'todas as condições' : 'qualquer condição'}): ${condicoes.join('; ')}.`);
  }
  if (ordem.length > 0) {
    partes.push(`Classificada por ${ordem.map((o) => `${COLUNA_POR_ID[o.coluna].titulo} (${o.sentido === 'asc' ? 'A a Z' : 'Z a A'})`).join(', depois ')}.`);
  }
  return cortarEmUnidades(partes.join(' '), MAXIMO_DESCRICAO);
}

export type SituacaoVista = { ok: true; n: number; total: number; vista: VistaExportada } | { ok: false; motivo: string };

/** A vista da Tabela mestre como ela está agora (os alvos na ordem da vista), ou por que ela não se exporta. */
export function situacaoDaVista(): SituacaoVista {
  const { carregado, linhas, vista, filtro, ordem, codigos } = lojaTabela.obter();
  if (!carregado) return { ok: false, motivo: 'Abra a Tabela mestre e filtre os comentários para exportar só a vista.' };
  if (filtro.condicoes.length === 0 && ordem.length === 0) return { ok: false, motivo: 'A Tabela mestre está sem filtro e sem classificação: a vista é a tabela inteira.' };
  if (vista.length === 0) return { ok: false, motivo: 'Nenhum comentário passa pelos filtros da Tabela mestre.' };
  if (vista.length > MAXIMO_VISTA) return { ok: false, motivo: 'A vista tem mais de 5.000 comentários: exporte a tabela inteira ou filtre mais.' };
  return {
    ok: true, n: vista.length, total: linhas.length,
    vista: { alvos: vista.map((a) => ({ video: a.video, id: a.id })), descricao: descreverVista(filtro, ordem, codigos) },
  };
}

/** O que a tela mostra depois de uma exportação. */
export type ResultadoTela = { ok: boolean; texto: string };

/**
 * Entrega o resultado de uma exportação longa: à tela, se ela ainda está montada; senão (o usuário foi para outra aba no
 * meio do trabalho), ao aviso do programa, para o resultado não se perder.
 */
/**
 * Leva o foco para `el` só quando ele se perdeu (no `<body>`): antes de exportar, a descarga das edições tira o foco do
 * botão clicado; se o usuário já foi para outro lugar, o foco fica onde ele está.
 */
export function focarSeOFocoSumiu(el: HTMLElement | null | undefined): void {
  if (!el || typeof document === 'undefined') return;
  const ativo = document.activeElement;
  if (ativo === null || ativo === document.body) el.focus();
}

export function entregarResultado(
montada: () => boolean, mostrar: (r: ResultadoTela) => void): (r: ResultadoTela) => void {
  return (r) => {
    if (montada()) mostrar(r);
    else mostrarAviso({ texto: r.texto });
  };
}

async function exportando(rotulo: string, chamada: () => Promise<ResultadoExportar | SemProjeto>, pronto: string): Promise<ResultadoTela> {
  try {
    await descarregarAoFechar(); // a edição que acabou de sair do campo entra na cópia
    const r = await comProgresso(rotulo, chamada);
    if ('ok' in r) return { ok: true, texto: pronto };
    if (r.erro === 'cancelado') return { ok: false, texto: MENSAGEM_CANCELADA };
    if (r.erro === 'sem-projeto') return { ok: false, texto: MENSAGEM_SEM_PROJETO };
    return { ok: false, texto: r.erro };
  } catch {
    return { ok: false, texto: FALHA };
  }
}

export type OpcoesPlanilha = { formato: 'xlsx' | 'csv' | 'ods'; separador: ';' | ','; soVista: boolean };

/** A tabela mestre (xlsx, csv com o separador, ods), inteira ou só a vista da Tabela mestre. */
export async function exportarPlanilha(o: OpcoesPlanilha): Promise<ResultadoTela> {
  const exportar = api()?.exportar;
  if (!exportar) return { ok: false, texto: SEM_LIGACAO };
  let vista: VistaExportada | undefined;
  if (o.soVista) {
    const s = situacaoDaVista();
    if (!s.ok) return { ok: false, texto: s.motivo };
    vista = s.vista;
  }
  const entrada = { formato: o.formato, ...(o.formato === 'csv' ? { separador: o.separador } : {}), ...(vista ? { vista } : {}) };
  return exportando(ROTULOS_TRABALHO.planilha, () => exportar.planilha(entrada), vista ? 'Vista da tabela mestre exportada.' : 'Tabela mestre exportada.');
}

/** O QDPX para o ATLAS.ti. */
export async function exportarQdpx(): Promise<ResultadoTela> {
  const exportar = api()?.exportar;
  if (!exportar) return { ok: false, texto: SEM_LIGACAO };
  return exportando(ROTULOS_TRABALHO.qdpx, () => exportar.qdpx(), 'QDPX exportado.');
}

/** O pacote do projeto, com ou sem os vídeos (os dois têm de estar disponíveis). */
export async function exportarPacote(comVideos: boolean): Promise<ResultadoTela> {
  const exportarPacoteDoProjeto = api()?.projeto.exportarPacote;
  if (!exportarPacoteDoProjeto) return { ok: false, texto: SEM_LIGACAO };
  return exportando(ROTULOS_TRABALHO.pacote, () => exportarPacoteDoProjeto({ comVideos }), comVideos ? 'Pacote do projeto exportado, com os vídeos.' : 'Pacote do projeto exportado.');
}

/** Bytes como texto curto ("3,8 MB", "812 MB", "1,2 GB"). */
export function tamanhoAproximado(bytes: number): string {
  const unidades: [number, string][] = [[1e9, 'GB'], [1e6, 'MB'], [1e3, 'kB']];
  for (const [base, nome] of unidades) {
    if (bytes >= base) {
      const v = bytes / base;
      return `${v.toLocaleString('pt-BR', { maximumFractionDigits: v < 10 ? 1 : 0 })} ${nome}`;
    }
  }
  return `${bytes} bytes`;
}
