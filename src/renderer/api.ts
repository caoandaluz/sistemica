import type { ApiSistemica } from '../preload/api';

export type { ProjetoInstalado, RespostaAbrirPacote, RespostaAbrirProjeto } from '../preload/api';
export type RespostaDesfazer = Awaited<ReturnType<ApiSistemica['desfazer']>>;

/**
 * Parte da API do contrato (docs/contratos.md, seção 4) usada pela casca. Os tipos vêm do preload (`ApiSistemica`,
 * fonte única): um campo que o principal devolve (`detalhe`, `{ erro: 'sem-projeto' }`) não some por um tipo copiado.
 */
export type ApiCasca = Pick<ApiSistemica, 'preferencias' | 'pilha' | 'desfazer' | 'refazer'> & {
  /** `embutido` só existe no preload real (o instalador "com projeto"); sem ele, o Início não espera nada. */
  projeto: Pick<ApiSistemica['projeto'], 'abrirPacote' | 'listar' | 'abrir'> &
    Partial<Pick<ApiSistemica['projeto'], 'embutido' | 'restaurarGuiado' | 'exportarPacote' | 'tamanhoPacote'>>;
  /** Tabela mestre (Tarefa 7): o principal real traz os três; a tela se vira sem eles. */
  tabela?: Pick<ApiSistemica['tabela'], 'obter'> & Partial<Pick<ApiSistemica['tabela'], 'linhas'>>;
  livro?: ApiSistemica['livro'];
  comentario?: ApiSistemica['comentario'];
  /** Toda mudança de dado passa por aqui (ou por desfazer e refazer): uma ação do usuário, um lote. */
  lote?: ApiSistemica['lote'];
  /** Grupos de Verificar e as respostas em bloco (Revisão). */
  verificar?: ApiSistemica['verificar'];
  /** Contagem dos revisados de hoje (cartão da Revisão). */
  revisao?: ApiSistemica['revisao'];
  /** Pontos de salvamento e backups (Tarefa 8). */
  ponto?: ApiSistemica['ponto'];
  backup?: ApiSistemica['backup'];
  /** Histórico de eventos (o número do último evento vai no recorte das exportações). */
  historico?: ApiSistemica['historico'];
  /** Esquema ativo e atores (análise, Etapa 3). */
  esquema?: ApiSistemica['esquema'];
  atores?: ApiSistemica['atores'];
  /** Exportar tabela e gráfico (contrato 4, v1.8). */
  exportar?: ApiSistemica['exportar'];
  /** O diagnóstico (contrato 4, v1.10): Configurações e a tela de início, com e sem projeto aberto. */
  diagnostico?: ApiSistemica['diagnostico'];
  /** Importar a planilha e o QDPX (contrato 2.9 e 4, v1.9; tela Importar e exportar). */
  importar?: ApiSistemica['importar'];
  /** Trabalhos fora da janela: o progresso (`tarefa.progresso`) e o cancelamento (contrato 4, v1.9). */
  tarefa?: ApiSistemica['tarefa'];
  /** Descarga ao fechar a janela (só o preload real tem). */
  aoAntesDeFechar?: ApiSistemica['aoAntesDeFechar'];
};

let atual: ApiCasca | null = null;

/** Só para testes de unidade. */
export function definirApi(a: ApiCasca | null): void {
  atual = a;
}

export function api(): ApiCasca | null {
  return atual;
}

function completa(a: unknown): a is ApiCasca {
  const x = a as Partial<ApiCasca> | undefined;
  return (
    !!x &&
    typeof x.preferencias?.obter === 'function' &&
    typeof x.projeto?.listar === 'function' &&
    typeof x.pilha?.obter === 'function' &&
    typeof x.desfazer === 'function' &&
    typeof x.refazer === 'function'
  );
}

/** Usa `window.sistemica` quando ele tem os métodos; a simulação só existe em desenvolvimento. */
export async function prepararApi(): Promise<void> {
  const real: unknown = (window as { sistemica?: unknown }).sistemica;
  if (completa(real)) {
    atual = real;
  } else if (import.meta.env.DEV) {
    const { criarApiSimulada } = await import('./api-simulada');
    atual = criarApiSimulada();
  }
}
