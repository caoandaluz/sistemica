// API exposta pelo preload em `window.sistemica` (contrato 4), agrupada pelo prefixo do canal: `tabela.obter` vira
// `tabela.obter()`. Cada método recebe a entrada do canal como está no contrato (objeto ou alvo) e devolve a saída
// do canal. Canal de dados sem projeto aberto devolve `{ erro: 'sem-projeto' }`.
import type { EntradaLote } from '../compartilhado/operacoes';
import type {
  Alvo, CodigoInfo, EstadoEmbutido, EventoResumo, Ficha, LinhaTabela, PilhaEstado, Preferencias, Recusa, ResultadoDesfazer, ResultadoLote, Segmento, SemProjeto, VideoId,
} from '../compartilhado/tipos';

export type ProvaBanco = { motor: 'node:sqlite'; versaoSqlite: string; pragmas: Record<string, unknown>; ok: boolean; erro?: string };

export type ProjetoInstalado = { idProjeto: string; titulo: string; ultimaAbertura: string | null };
/**
 * `cancelado`: o diálogo foi fechado sem escolher; os outros erros vêm com `detalhe` em português (contrato 1.5).
 * `ja-instalado` traz o `idProjeto` do projeto que já está instalado, para a interface oferecer abri-lo.
 */
export type RespostaAbrirPacote =
  | { idProjeto: string }
  | { erro: 'ja-instalado'; detalhe: string; idProjeto: string }
  | { erro: 'cancelado' | 'invalido' | 'falha'; detalhe?: string };
export type RespostaAbrirProjeto =
  | { somenteLeitura: boolean; motivo?: string; videoDisponivel: Record<VideoId, boolean> }
  | { erro: 'banco-danificado'; backups: unknown[] };
export type RespostaReconstruir = { igual: boolean; diferencas: string[] };

export interface ApiSistemica {
  versao(): Promise<string>;
  /** Canal de prova da Etapa 0 e do --fumaca. */
  provaBanco(): Promise<ProvaBanco>;
  preferencias: {
    obter(): Promise<Preferencias>;
    /** Valor fora do esquema é recusado (a promessa rejeita) e nada é gravado. */
    mudar<K extends keyof Preferencias>(p: { chave: K; valor: Preferencias[K] }): Promise<void>;
  };
  projeto: {
    abrirPacote(): Promise<RespostaAbrirPacote>;
    /**
     * Projeto da pesquisa embutido no instalador "com projeto": sem entrada, o estado agora; com `{ esperar: true }`,
     * o estado quando a instalação feita na partida terminar.
     */
    embutido(p?: { esperar: true }): Promise<EstadoEmbutido>;
    listar(): Promise<ProjetoInstalado[]>;
    /** Fecha o projeto que estiver aberto antes de abrir este. */
    abrir(p: { idProjeto: string }): Promise<RespostaAbrirProjeto>;
    mostrarPasta(): Promise<void | SemProjeto>;
  };
  tabela: {
    obter(): Promise<LinhaTabela[] | SemProjeto>;
    linhas(p: { alvos: Alvo[] }): Promise<LinhaTabela[] | SemProjeto>;
  };
  comentario: { obter(alvo: Alvo): Promise<Ficha | SemProjeto> };
  transcricao: { obter(p: { video: VideoId }): Promise<Segmento[] | SemProjeto> };
  livro: { obter(): Promise<CodigoInfo[] | SemProjeto> };
  /** Toda recusa (permissão, formato, só leitura, sem nome, conflito) volta como `Recusa`, com a pilha. */
  lote: { aplicar(entrada: EntradaLote): Promise<ResultadoLote | Recusa | SemProjeto> };
  desfazer(): Promise<ResultadoDesfazer | Recusa | SemProjeto>;
  refazer(): Promise<ResultadoDesfazer | Recusa | SemProjeto>;
  pilha: { obter(): Promise<PilhaEstado | SemProjeto> };
  /** 50 eventos por página, mais recentes primeiro; `pagina` começa em 0. */
  historico: { consultar(p: { alvo?: Alvo; pagina: number }): Promise<EventoResumo[] | SemProjeto> };
  reconstruir: { conferir(): Promise<RespostaReconstruir | SemProjeto> };
  /**
   * Descarga ao fechar: `fn` roda quando o principal avisa que a janela vai fechar (ele espera até 3 s por todas).
   * Devolve a função que desfaz o registro.
   */
  aoAntesDeFechar(fn: () => Promise<void>): () => void;
}

declare global {
  interface Window {
    sistemica: ApiSistemica;
  }
}
