// API exposta pelo preload em `window.sistemica` (contrato 4), agrupada pelo prefixo do canal: `tabela.obter` vira
// `tabela.obter()`. Cada método recebe a entrada do canal como está no contrato (objeto ou alvo) e devolve a saída
// do canal. Canal de dados sem projeto aberto devolve `{ erro: 'sem-projeto' }`.
import type { EntradaLote } from '../compartilhado/operacoes';
import type {
  Alvo, AtorInfo, BackupInfo, CodigoInfo, EntradaExportarGrafico, EntradaExportarTabela, Esquema, EsquemaSalvo, EstadoEmbutido, EventoResumo, Ficha,
  GrupoResumo, LinhaTabela, PilhaEstado, PontoInfo, Preferencias, Recusa, RespostaAbrirProjeto, ResultadoDesfazer, ResultadoExportar, ResultadoLote,
  Segmento, SemProjeto, TipoAtor, VideoId,
} from '../compartilhado/tipos';

export type { RespostaAbrirProjeto } from '../compartilhado/tipos';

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
export type RespostaReconstruir = { igual: boolean; diferencas: string[] };

export interface ApiSistemica {
  versao(): Promise<string>;
  /** Canal de prova da Etapa 0 e do --fumaca. */
  provaBanco(): Promise<ProvaBanco>;
  preferencias: {
    obter(): Promise<Preferencias>;
    /** Valor fora do esquema é recusado (a promessa rejeita) e nada é gravado. `pastaCopias` sempre é recusada (só `backup.escolherPasta`). */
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
    /**
     * Restauração guiada (sem modo administrador): só para o projeto cuja última abertura nesta sessão deu
     * `banco-danificado`, `banco-ausente` ou só leitura por cadeia quebrada (com `backups`). Fecha o projeto aberto,
     * restaura o backup e reabre pelas checagens.
     */
    restaurarGuiado(p: { idProjeto: string; idBackup: string }): Promise<RespostaAbrirProjeto | { erro: 'recusado'; detalhe: string }>;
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
  /** Grupos de Verificar (contrato 1.3 e 3.2, v1.6). */
  verificar: {
    /** Na ordem da origem; `conferido` diz se as respostas em bloco estão ligadas para o grupo. */
    grupos(): Promise<GrupoResumo[] | SemProjeto>;
    /** Membros do grupo, Laje antes de Eduardo, por id. Grupo inexistente rejeita a promessa. */
    membros(p: { grupo: string }): Promise<Alvo[] | SemProjeto>;
    /**
     * Responde (`null` limpa) num lote só, um passo de desfazer, no modo comum. Grupo não conferido, sem respostas,
     * conflito com uma mudança feita depois da resposta atual, só leitura ou sem nome voltam como `Recusa`; a mesma
     * resposta volta com `lote: 0` e um aviso. Operações puladas (comentário mexido à mão) vêm em `avisos`.
     */
    responder(p: { grupo: string; resposta: 'sim' | 'nao' | null }): Promise<ResultadoLote | Recusa | SemProjeto>;
  };
  revisao: {
    /** Comentários distintos cujo último `estado.mudar` de hoje (fuso local) levou a um estado revisado. */
    revisadosHoje(): Promise<number | SemProjeto>;
  };
  /** Pontos de salvamento (contrato 3.4, v1.6). */
  ponto: {
    /**
     * Marca o estado atual com um nome (1 a 120 caracteres depois de trim), no modo comum; não entra na pilha. Nome
     * fora do tamanho, só leitura ou sem o nome de quem usa voltam como `Recusa`.
     */
    criar(p: { nome: string }): Promise<{ id: number } | Recusa | SemProjeto>;
    /** Mais recentes primeiro (os automáticos "antes de restaurar …" com `automatico: true`). */
    listar(): Promise<PontoInfo[] | SemProjeto>;
    /**
     * Modo administrador. Cria antes o ponto "antes de restaurar <nome>" e grava um lote, fora da pilha, que reverte as
     * mudanças feitas depois do ponto; a pilha zera. A interface descarrega as edições pendentes antes de chamar. Ponto
     * inexistente ou registro que não confere com o estado ("... Use Reconstruir.") voltam como `Recusa`, sem gravar nada.
     */
    restaurar(p: { id: number }): Promise<ResultadoLote | Recusa | SemProjeto>;
  };
  /** Esquemas por grupo (contrato 2.5 e 4, v1.8). */
  esquema: {
    /** Os esquemas salvos (até 50), na ordem em que foram criados. */
    listar(): Promise<EsquemaSalvo[] | SemProjeto>;
    /**
     * Sem `id`, cria; com `id`, troca o conteúdo. Fora do registro (sem lote, sem desfazer). Esquema fora da forma, que
     * não confere com o livro, nome repetido, 50 já salvos ou só leitura voltam como `Recusa`.
     */
    salvar(p: { id?: number; conteudo: Esquema }): Promise<{ id: number } | Recusa | SemProjeto>;
    apagar(p: { id: number }): Promise<{ ok: true } | Recusa | SemProjeto>;
    /** O esquema aplicado, ou `null`. */
    ativo(): Promise<Esquema | null | SemProjeto>;
    /**
     * Modo administrador. Aplica o esquema salvo `id` (ou `null`, desativa): backup `antes-esquema` antes (falha recusa)
     * e um lote com o evento `esquema.ativar`, um passo de desfazer; `mudou: ['esquema']`.
     */
    ativar(p: { id: number | null }): Promise<ResultadoLote | Recusa | SemProjeto>;
  };
  /** Atores e a sua classificação (contrato 2.7 e 4, v1.8). */
  atores: {
    /** Todos os atores dos comentários e os classificados, com `fonte` (`pesquisador`, `sugestao` ou `nenhuma`). */
    listar(): Promise<AtorInfo[] | SemProjeto>;
    /**
     * Modo comum, um passo de desfazer. `{ ator, pais, tipo }` grava a classificação do pesquisador; `limpar` volta à
     * sugestão embutida. Ator desconhecido, entrada fora dos limites, só leitura ou sem nome voltam como `Recusa`.
     */
    classificar(p: { ator: string; pais: string; tipo: TipoAtor } | { ator: string; limpar: true }): Promise<ResultadoLote | Recusa | SemProjeto>;
  };
  /**
   * Exportar (contrato 4, v1.8), sem projeto aberto também. Nenhum caminho passa por aqui: o principal saneia o `nome`,
   * força a extensão e abre o diálogo de salvar; `{ erro: 'cancelado' }` se fechado sem escolher. Entrada fora dos
   * limites do contrato é recusada (a promessa rejeita).
   */
  exportar: {
    /**
     * xlsx ou csv: título, cabeçalho, linhas e rodapé (título e rodapé com o recorte). Até 5.000 linhas e 100 colunas,
     * cada linha com tantas células quantas colunas; célula texto (até 500), número finito ou `null`.
     */
    tabela(p: EntradaExportarTabela): Promise<ResultadoExportar>;
    /** PNG em base64 cru (sem `data:`), até 8.000.000 caracteres e 8.000 px por lado; regravado pelo principal. */
    grafico(p: EntradaExportarGrafico): Promise<ResultadoExportar>;
  };
  /** Backups do projeto aberto (contrato 3.5). Nenhum caminho passa por aqui: os diálogos são do principal. */
  backup: {
    /** Backup `manual` agora. */
    criar(): Promise<{ ok: true; id: string } | { erro: string }>;
    /** Mais recentes primeiro. */
    listar(): Promise<BackupInfo[] | SemProjeto>;
    /** Modo administrador. Fecha o projeto, restaura e reabre (a pilha zera): a interface recarrega tudo. */
    restaurar(p: { id: string }): Promise<RespostaAbrirProjeto | Recusa | SemProjeto>;
    /** Diálogo de salvar; `{ erro: 'cancelado' }` se fechado sem escolher. */
    exportar(p: { id: string }): Promise<{ ok: true } | { erro: string }>;
    /** Diálogo de pasta; grava a preferência `pastaCopias`. */
    escolherPasta(): Promise<{ pasta: string } | { erro: 'cancelado' }>;
    /** Evento `backup.aviso` (uma vez por motivo e sessão); avisos de antes da inscrição chegam na hora. Devolve a função que desfaz a inscrição. */
    aoAvisar(fn: (msg: string) => void): () => void;
  };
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
