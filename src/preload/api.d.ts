// API exposta pelo preload em `window.sistemica` (contrato 4), agrupada pelo prefixo do canal: `tabela.obter` vira
// `tabela.obter()`. Cada método recebe a entrada do canal como está no contrato (objeto ou alvo) e devolve a saída
// do canal. Canal de dados sem projeto aberto devolve `{ erro: 'sem-projeto' }`.
import type { EntradaLote } from '../compartilhado/operacoes';
import type {
  Alvo, AnaliseImportacao, AtorInfo, BackupInfo, CodigoInfo, EntradaExportarGrafico, EntradaExportarPlanilha, EntradaExportarTabela, Esquema, EsquemaSalvo, EstadoEmbutido, EventoDaFicha, EventoResumo, Ficha,
  GrupoResumo, LinhaTabela, PilhaEstado, PontoInfo, Preferencias, Progresso, Recusa, RecusaReaberta, RespostaAbrirProjeto, ResultadoDesfazer, ResultadoExportar,
  ResultadoLote, Segmento, SemProjeto, TipoAtor, VideoId,
} from '../compartilhado/tipos';
import type { ExemploCodigo, FiltroHistorico, LoteResumo, RegraLivro } from '../compartilhado/tipos';
import type { PedidoConfirmacao } from '../compartilhado/tipos';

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
/**
 * Conferência com a origem (contrato 4, v1.9): no máximo 50 diferenças; `idConferencia` só quando houve diferença e o
 * banco reconstruído pode substituir o atual (todos os eventos aplicados, registro e integridade conferidos); `truncado`
 * (seção 4.3) só quando havia mais de 50 diferenças e a lista parou nas 50 primeiras.
 */
export type RespostaReconstruir = { igual: boolean; diferencas: string[]; idConferencia?: string; truncado?: true };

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
    /**
     * Pacote do projeto com o trabalho (contrato 1.5, v1.9): o diálogo de salvar, o zip montado fora da janela (com
     * `tarefa.progresso` e `tarefa.cancelar`), gravado pelo `.parcial`; funciona em só leitura. Com `comVideos`, os dois
     * vídeos têm de estar disponíveis. Recusas e falhas voltam em `erro`, em português.
     */
    exportarPacote(p: { comVideos: boolean }): Promise<ResultadoExportar | { erro: 'cancelado' } | SemProjeto>;
    /** Tamanho estimado do pacote, em bytes, sem e com os vídeos disponíveis (só `stat`, sem compressão). */
    tamanhoPacote(): Promise<{ semVideos: number; comVideos: number } | SemProjeto>;
  };
  tabela: {
    obter(): Promise<LinhaTabela[] | SemProjeto>;
    linhas(p: { alvos: Alvo[] }): Promise<LinhaTabela[] | SemProjeto>;
  };
  comentario: { obter(alvo: Alvo): Promise<Ficha | SemProjeto> };
  transcricao: { obter(p: { video: VideoId }): Promise<Segmento[] | SemProjeto> };
  livro: {
    obter(): Promise<CodigoInfo[] | SemProjeto>;
    /**
     * (v1.9) As regras de aplicação do livro do projeto (as linhas `| Rn | … |` da tabela "Regras de aplicação"; vazia
     * sem a tabela), as decisões de harmonização H1 a H9 embutidas (reescritas, sem trechos de comentário) e o critério.
     */
    regras(): Promise<{ regras: RegraLivro[]; harmonizacao: RegraLivro[]; criterioHarmonizacao: string } | SemProjeto>;
    /** (v1.9) Até 3 citações de aplicações ativas do código, as literais antes, pela ordem do id (não escolhidas pelo livro). */
    exemplos(p: { codigo: string }): Promise<ExemploCodigo[] | SemProjeto>;
  };
  /** Toda recusa (permissão, formato, só leitura, sem nome, conflito) volta como `Recusa`, com a pilha. */
  lote: { aplicar(entrada: EntradaLote): Promise<ResultadoLote | Recusa | SemProjeto> };
  desfazer(): Promise<ResultadoDesfazer | Recusa | SemProjeto>;
  refazer(): Promise<ResultadoDesfazer | Recusa | SemProjeto>;
  pilha: { obter(): Promise<PilhaEstado | SemProjeto> };
  historico: {
    /** O histórico de um comentário (a Ficha): 50 eventos por página, mais recentes primeiro; `pagina` começa em 0. */
    consultar(p: { alvo?: Alvo; pagina: number }): Promise<EventoDaFicha[] | SemProjeto>;
    /**
     * (v1.9) Os lotes em que algum evento passa no filtro (autor e datas do lote; tipos e alvo de um mesmo evento), 50 por
     * página, mais recentes primeiro. `cursor`: `null` na primeira página, depois o `proximo` da anterior (`null` na
     * última). Cada lote traz os 200 primeiros eventos e `totalEventos`. Filtro fora dos limites rejeita a promessa.
     */
    buscar(p: { filtro: FiltroHistorico; cursor: number | null }): Promise<{ lotes: LoteResumo[]; proximo: number | null } | SemProjeto>;
    /** (v1.9) "Ver mais": os próximos 200 eventos do lote depois do evento `depois`; `proximo` nulo no fim. */
    eventos(p: { lote: number; depois: number }): Promise<{ eventos: EventoResumo[]; proximo: number | null } | SemProjeto>;
    /** (v1.9) Os autores distintos dos lotes, em ordem alfabética. */
    autores(): Promise<string[] | SemProjeto>;
    /**
     * (v1.9) O registro (os eventos que passam no filtro) em xlsx ou csv: diálogo de salvar, trabalho fora da janela (com
     * `tarefa.progresso` e `tarefa.cancelar`), gravado pelo `.parcial`; funciona em só leitura. Fechado sem escolher:
     * `{ erro: 'cancelado' }`.
     */
    exportar(p: { filtro: FiltroHistorico; formato: 'xlsx' | 'csv' }): Promise<ResultadoExportar | SemProjeto>;
  };
  reconstruir: {
    /**
     * Monta o banco pela origem e pelos eventos fora da janela (com `tarefa.progresso` e `tarefa.cancelar`) e compara com o
     * atual; funciona em só leitura. Cancelado, `{ erro: 'cancelado' }`; falha, `{ erro }` em português.
     */
    conferir(): Promise<RespostaReconstruir | { erro: string } | SemProjeto>;
    /**
     * Modo administrador: guarda o banco reconstruído como backup `reconstrucao`, restaura-o (com o `antes-restauracao`) e
     * reabre o projeto (a interface recarrega tudo). Conferência vencida ou de outra, projeto mudado depois dela, só
     * leitura ou sem o modo: `Recusa`, sem mexer em nada.
     */
    substituir(p: { idConferencia: string }): Promise<RespostaAbrirProjeto | Recusa | RecusaReaberta | SemProjeto>;
  };
  /** Grupos de Verificar (contrato 1.3 e 3.2, v1.6). */
  verificar: {
    /** Na ordem da origem; `conferido` diz se as respostas em bloco estão ligadas para o grupo. */
    grupos(): Promise<GrupoResumo[] | SemProjeto>;
    /** Membros do grupo, Laje antes de Eduardo, por id. Grupo inexistente rejeita a promessa. */
    membros(p: { grupo: string }): Promise<Alvo[] | SemProjeto>;
    /**
     * Responde (`null` limpa) num lote só, um passo de desfazer, no modo comum, sempre para o grupo inteiro. Grupo não
     * conferido, sem respostas, só leitura ou sem nome voltam como `Recusa`; a mesma resposta volta com `lote: 0` e um
     * aviso. (v1.9, D1 e D6) Comentário do grupo mexido à mão (ou por outra resposta ou importação) e `confirmar`
     * ausente ou diferente do último evento: nada é gravado e volta `PedidoConfirmacao`; reenvie com `confirmar` igual ao
     * `evento` do pedido. Sem conflito, grava sempre. Os `avisos` dizem quantas mudanças já estavam como a resposta pede
     * e em quais comentários as mudanças foram substituídas.
     */
    responder(p: { grupo: string; resposta: 'sim' | 'nao' | null; confirmar?: number }): Promise<ResultadoLote | Recusa | SemProjeto | PedidoConfirmacao>;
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
    /**
     * A tabela mestre (contrato 2.8, v1.9) em xlsx, csv (`separador` só nele, padrão `;`) ou ods, inteira ou só a vista
     * filtrada (alvos na ordem da vista, de 1 a 5.000, e a descrição do filtro). Projeto aberto (também em só leitura);
     * trabalho fora da janela, com `tarefa.progresso` e `tarefa.cancelar`. Alvo da vista que não existe: `{ erro }`, sem
     * arquivo. Sem projeto: `{ erro: 'sem-projeto' }`.
     */
    planilha(p: EntradaExportarPlanilha): Promise<ResultadoExportar>;
    /**
     * O QDPX para o ATLAS.ti (contrato 2.10, v1.9): um documento por comentário elegível, os códigos, as codificações e a
     * marca. Projeto aberto (também em só leitura); trabalho fora da janela, com `tarefa.progresso` e `tarefa.cancelar`.
     * Sem projeto: `{ erro: 'sem-projeto' }`.
     */
    qdpx(): Promise<ResultadoExportar>;
    /**
     * A pasta inicial dos diálogos das exportações (preferência `pastaExportacao`, contrato 2.4): o diálogo de pasta do
     * principal, ou `{ padrao: true }` para voltar a Documentos/Sistemica, sem diálogo.
     */
    escolherPasta(p?: { padrao: true }): Promise<{ pasta: string | null } | { erro: 'cancelado' }>;
  };
  /**
   * Importar (contrato 2.9 e 4, v1.9). Modo administrador em `analisar` e `aplicar` (desligado: `Recusa`, sem diálogo);
   * em só leitura, `Recusa`. Nenhum caminho passa por aqui: o diálogo de abrir é do principal.
   */
  importar: {
    /**
     * Abre o diálogo (a planilha exportada pelo Sistemica, .xlsx, ou, Tarefa 9, o QDPX devolvido pelo ATLAS.ti, .qdpx) e
     * analisa o arquivo fora da janela (com `tarefa.progresso` e `tarefa.cancelar`), em três vias. A análise fica guardada
     * no principal (uma por projeto; a nova substitui a anterior). Recusas (marca, tetos, arquivo hostil ou ilegível,
     * thread sem memória): `Recusa`, sem texto de comentário.
     */
    analisar(p: { formato: 'xlsx' | 'qdpx' }): Promise<AnaliseImportacao | Recusa | { erro: 'cancelado' } | SemProjeto>;
    /**
     * Aplica os itens escolhidos da análise num lote só, um passo de desfazer, com o backup `antes-importacao` antes.
     * Análise desconhecida, dependência não escolhida, mais de 5.000 mudanças, projeto mudado depois da análise: `Recusa`.
     * Depois de gravar (também com `lote: 0`), a análise é apagada.
     */
    aplicar(p: { idAnalise: string; escolhidos: string[] }): Promise<ResultadoLote | Recusa | SemProjeto>;
    /** Apaga a análise guardada (id desconhecido também dá `ok`). */
    descartar(p: { idAnalise: string }): Promise<{ ok: true }>;
  };
  /** Backups do projeto aberto (contrato 3.5). Nenhum caminho passa por aqui: os diálogos são do principal. */
  backup: {
    /** Backup `manual` agora. Em só leitura, `Recusa` (contrato 4.2, v1.9); sem projeto, `{ erro: 'sem-projeto' }`. */
    criar(): Promise<{ ok: true; id: string } | { erro: string } | Recusa>;
    /** Mais recentes primeiro. */
    listar(): Promise<BackupInfo[] | SemProjeto>;
    /** Modo administrador. Fecha o projeto, restaura e reabre (a pilha zera): a interface recarrega tudo. */
    restaurar(p: { id: string }): Promise<RespostaAbrirProjeto | Recusa | RecusaReaberta | SemProjeto>;
    /** Diálogo de salvar; `{ erro: 'cancelado' }` se fechado sem escolher. */
    exportar(p: { id: string }): Promise<{ ok: true } | { erro: string }>;
    /** Diálogo de pasta; grava a preferência `pastaCopias`. */
    escolherPasta(): Promise<{ pasta: string } | { erro: 'cancelado' }>;
    /** Evento `backup.aviso` (uma vez por motivo e sessão); avisos de antes da inscrição chegam na hora. Devolve a função que desfaz a inscrição. */
    aoAvisar(fn: (msg: string) => void): () => void;
  };
  /**
   * O diagnóstico (contrato 4, v1.10; E4): com e sem projeto aberto, também em só leitura. O principal monta o zip
   * (`diagnostico.json` e os registros do diário, nunca texto de comentário, nome ou caminho), abre o diálogo de salvar
   * e grava; `{ erro: 'cancelado' }` se fechado sem escolher.
   */
  diagnostico: { exportar(): Promise<ResultadoExportar> };
  /** Trabalhos fora da janela (contrato 4, v1.9): exportar, analisar uma importação, conferir a reconstrução… */
  tarefa: {
    /** Pede o fim do trabalho `id` (o do progresso); `ok: false` se não há trabalho com esse id em andamento. */
    cancelar(p: { id: string }): Promise<{ ok: boolean }>;
    /**
     * Evento `tarefa.progresso`: o primeiro de cada trabalho chega com `feito: 0` assim que ele começa. Devolve a
     * função que desfaz a inscrição.
     */
    aoProgresso(fn: (p: Progresso) => void): () => void;
  };
  /**
   * Canal de teste (contrato 4.1, v1.9): só existe com `SISTEMICA_TESTE=1`, fora do instalador; sem ele, a promessa
   * rejeita. Um trabalho fora da janela que só espera `ms` (até 600.000), com progresso e cancelamento.
   */
  teste: { trabalhoLento(p: { ms: number }): Promise<{ ok: true } | { erro: string }> };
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
