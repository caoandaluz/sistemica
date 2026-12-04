// Catálogo IPC da Etapa 1 (contrato 4). Cada canal confere o remetente (só o quadro principal da janela, servido pelo
// esquema próprio), valida a entrada com zod e não devolve texto de comentário em mensagem de erro nem o grava no
// registro do console. Os canais de dados exigem projeto aberto; os que gravam (lote, desfazer, refazer) exigem
// também o nome de quem usa e um projeto que não esteja só em leitura. O modo administrador é conferido no motor.
// Etapa 2 (contrato 3.5): o projeto aberto para escrita tem a agenda de backups (abertura e periódico); fechar,
// restaurar e sair esperam o backup em andamento. Abrir passa pelas checagens do contrato 1.8 (em `abrirProjeto`); o
// projeto aberto para escrita renova a trava a cada 30 s; a restauração guiada (`projeto.restaurarGuiado`) só vale
// para o projeto cuja última abertura nesta sessão deu banco danificado, ausente ou cadeia quebrada. Verificar
// (contrato 1.3 e 3.2): responder a um grupo é um lote só, um passo de desfazer, no modo comum, só para grupo cujas
// respostas estão conferidas (`RESPOSTAS_CONFERIDAS`, ou o gancho de teste `SISTEMICA_CONFERIDAS`). Pontos de salvamento
// (contrato 3.4): criar é comum; restaurar exige o modo administrador e zera a pilha da sessão. Etapa 3 (contrato 1.8,
// v1.8): o banco v1 aberto para escrita é migrado para a v2 (`abrirComMigracao`); depois vêm o lote da sugestão de
// atores e o esquema proposto (`gravarNaAbertura`) e só então o backup de abertura. Esquemas (contrato 2.5 e 4): salvar e
// apagar ficam fora do registro (recusados em só leitura); ativar é evento, no modo administrador, com o backup
// `antes-esquema` antes, pela fila de backups (falha recusa). Atores (contrato 2.7): classificar é evento, no modo
// comum. Os resultados de lote, desfazer, refazer e restaurar ponto levam `mudou` (contrato 3.2). Exportar (contrato 4,
// v1.8): `exportar.tabela` e `exportar.grafico` não exigem projeto; o nome é saneado no principal e o destino vem do
// diálogo de salvar (ou do gancho de teste `SISTEMICA_EXPORTAR_PARA`); o PNG é conferido e regravado por `nativeImage`.
// Etapa 4 (contrato 4 e 4.2, v1.9): todo canal tem entrada em `PERMISSOES` (sem ela, o registro falha na partida) e
// `canal()` aplica as permissões num lugar só, antes da entrada e de qualquer diálogo: canal `admin` com o modo
// administrador desligado e canal que grava com o projeto só para leitura devolvem `Recusa`. Os trabalhos fora da
// janela mandam o progresso por `tarefa.progresso` e são cancelados por `tarefa.cancelar`; fechar o projeto cancela os
// de leitura e espera os de escrita, e sair espera as operações longas (backups, abertura e restauração em série,
// trabalhos) por até 10 s (`encerrar`). A tabela mestre (contrato 2.8) sai por `exportar.planilha`: a cópia instantânea na
// conexão do projeto aberto (também em só leitura), o trabalho `exportar-planilha` na thread e os bytes gravados pelo
// principal; o diálogo de salvar das exportações começa em `pastaExportacao` (ou Documentos/Sistemica), que só
// `exportar.escolherPasta` grava. O pacote do projeto (contrato 1.5, v1.9) sai por `projeto.exportarPacote`: a cópia
// instantânea na conexão do projeto, o trabalho `pacote-projeto` na thread, que grava o zip em fluxo no `.parcial` que o
// principal passa, e o nome final dado pelo principal; `projeto.tamanhoPacote` estima o tamanho só pelo `stat`.
// Reconstruir (contrato 4, v1.9): `reconstruir.conferir` monta o banco pela origem e pelos eventos na thread e guarda o
// banco montado (um só, apagado ao fechar o projeto, ao sair, numa conferência nova e depois de 1 h) quando ele pode
// substituir o atual; `reconstruir.substituir` (admin) o guarda como backup `reconstrucao` e o restaura pela restauração
// de backup. Importar a planilha (contrato 2.9 e 4, v1.9): `importar.analisar` (admin) abre o diálogo (ou usa o gancho
// `SISTEMICA_IMPORTAR_DE`) e só passa o caminho a um processo isolado, que lê o arquivo (revisão da Tarefa 7: a falta de
// memória fatal ao ler um arquivo hostil numa thread derrubaria o principal), e depois ao trabalho
// `analisar-importacao`, que compara na thread, sobre a cópia instantânea; a análise fica guardada no principal (uma por
// projeto; apagada ao fechar o projeto, por `importar.descartar` e depois de aplicar); `importar.aplicar` (admin) a
// confere de novo e grava um lote só, com o backup `antes-importacao` antes.
import {
  app, dialog, ipcMain, nativeImage, shell, type BrowserWindow, type IpcMainInvokeEvent, type MessageBoxOptions, type OpenDialogOptions,
  type SaveDialogOptions,
} from 'electron';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { z } from 'zod';
import { AlvoZ, EntradaLoteZ } from '../compartilhado/operacoes';
import { ROTULO_VIDEO } from '../compartilhado/rotulos';
import type {
  AnaliseImportacao, BackupInfo, MotivoBackup, Preferencias, Progresso, Recusa, RecusaReaberta, RespostaAbrirProjeto, ResultadoDesfazer, ResultadoExportar, ResultadoLote,
  Segmento, SemProjeto, VideoId,
} from '../compartilhado/tipos';
import { SUGESTAO_ATORES } from '../origem/atores-sugestao';
import { ESQUEMA_PROPOSTO } from '../origem/esquema-proposta';
import {
  EntradaPlanilhaZ, mensagemVistaInexistente, NOME_COPIA, nomeSugeridoPlanilha, ROTULO_PLANILHA, TRABALHO_PLANILHA,
} from '../exportar/planilha-entrada';
import { NOME_COPIA_QDPX, nomeSugeridoQdpx, ROTULO_QDPX, TRABALHO_QDPX } from '../exportar/qdpx-entrada';
import { AgendaBackup, INTERVALO_BACKUP_MS } from './backup/agenda';
import {
  conferirBackup, conferirCopia, criarBackup, ErroBackup, exportarBackup, guardarComoBackup, ID_BACKUP, limparSobras, listarBackups, MENSAGENS_BACKUP,
  restaurarBackup, ultimoEvento,
} from './backup/backups';
import { gravarNaAbertura } from './db/abertura';
import { classificarAtor, listarAtores, type MapaSugestao } from './db/atores';
import { RESPOSTAS_CONFERIDAS } from './db/conferidas';
import { codigosComContagem, ficha, historicoDoAlvo, linhasTabela, revisadosHoje } from './db/consultas';
import { apagarEsquema, ativarEsquema, ErroBackupEsquema, esquemaAtivo, listarEsquemas, salvarEsquema } from './db/esquemas';
import { copiaInstantanea } from './db/abrir';
import { aplicarLote, ErroOperacao, ErroPermissao, type Contexto } from './db/motor';
import { criarPonto, listarPontos, restaurarPonto } from './db/pontos';
import { apagarPastaDaConferencia, ConferenciaGuardada, MENSAGENS_RECONSTRUCAO, pastaDaConferencia } from './db/conferencia-guardada';
import {
  NOME_COPIA_RECONSTRUIR, NOME_RECONSTRUIDO, ROTULO_RECONSTRUIR, TRABALHO_RECONSTRUIR, type EntradaReconstruir, type ResultadoConferencia,
} from './db/reconstruir-entrada';
import { membrosDoGrupo, responderGrupo, resumoGrupos, todasConferidas } from './db/verificar';
import { registrarNoDiario } from './diario';
import {
  destinoDoDialogo, destinoNaPasta, exportarGrafico, ExportarGraficoZ, exportarTabela, ExportarTabelaZ, FILTRO_CSV_VIRGULA, FILTROS, sanearNome,
  type EscolherDestino,
} from './exportar/canais';
import { gravarBytes, gravarComParcial, pastaInicialDoDialogo } from './exportar/destino';
import { FILTRO_DIAGNOSTICO, MENSAGEM_DIAGNOSTICO, montarDiagnostico, nomeSugeridoDiagnostico } from './diagnostico';
import {
  CODIGOS_ARQUIVO, CODIGOS_ILEGIVEL, CODIGOS_INSEGURO, EntradaDescartarZ, EntradaImportarAnalisarZ, MENSAGENS_IMPORTAR, NOME_COPIA_IMPORTAR,
  NOME_LIDA_IMPORTAR, ROTULO_ANALISAR, ROTULO_ANALISAR_QDPX, TAREFA_LER_QDPX, TAREFA_LER_XLSX, TRABALHO_ANALISAR, type EntradaTrabalhoAnalisar,
} from './importar/analisar-entrada';
import { aplicarImportacao, EntradaAplicarZ } from './importar/aplicar';
import type { AnaliseGuardada } from './importar/comparar';
import { SessaoImportacao } from './importar/sessao';
import { exigirPermissao, MENSAGEM_ADMIN_CANAL, type Permissao } from './permissoes';
import {
  ErroPreferencia, gravarPastaCopias, gravarPastaExportacao, gravarPreferencias, lerPreferencias, mudarPreferencia, PreferenciasZ,
} from './preferencias';
import type { PreparoEmbutido } from './projeto/embutido';
import {
  ExportarPacoteZ, MENSAGEM_PACOTE_ESPACO, MENSAGEM_PACOTE_LEITURA, mensagemVideoIndisponivel, NOME_COPIA_PACOTE, nomeSugeridoPacote, ROTULO_PACOTE, tamanhoDoPacote,
  TRABALHO_PACOTE, type EntradaTrabalhoPacote, type ResultadoPacote,
} from './projeto/exportarPacote-entrada';
import { montarTrazidoNaThread } from './projeto/bancoTrazido-na-thread';
import { instalarPacote } from './projeto/pacote';
import { classificarErroAbertura } from './projeto/checagens';
import { pastaEmNuvem } from './projeto/nuvem';
import { abrirComMigracao, fecharProjeto, listarProjetos, type ErroAbertura, type ProjetoAberto } from './projeto/projetos';
import { adquirirTrava, RENOVAR_TRAVA_MS } from './projeto/trava';
import { provaBanco } from './prova';
import { PILHA_VAZIA, recusaDoProjeto } from './recusa';
import { removerAssinc } from './tentativas';
import { cancelarLeituras, cancelarTrabalho, ErroCancelado, ErroPrazo, rodarTrabalho } from './trabalho/fila';
import { rodarIsolado } from './trabalho/isolado';
import { esperarLongas, longasEmAndamento, registrarLonga } from './trabalho/longas';
// histórico completo e livro de códigos (Tarefa 10 da Etapa 4)
import { EntradaRegistroZ, NOME_COPIA_REGISTRO, nomeSugeridoRegistro, ROTULO_REGISTRO, TRABALHO_REGISTRO } from '../exportar/registro-entrada';
import { autoresDoHistorico, buscarHistorico, BuscarHistoricoZ, eventosDoLote, EventosDoLoteZ } from './db/historico';
import { exemplosDoCodigo, ExemplosZ, regrasDoLivro } from './db/livro';
// troca de resposta com confirmação (Tarefa 16 da Etapa 4)
import type { PedidoConfirmacao } from '../compartilhado/tipos';

export type OpcoesIpc = {
  janela: () => BrowserWindow | null;
  /** Servidor do electron-vite (só na build de desenvolvimento). */
  origemDev?: string | undefined;
  /** Raiz dos projetos instalados (contrato 1.5). */
  raiz: string;
  /** `<userData>/preferencias.json` (contrato 2.4). */
  arquivoPreferencias: string;
  /** Gancho de teste `SISTEMICA_PACOTE` (contrato 4.1): substitui o diálogo de `projeto.abrirPacote`. */
  pacoteDeTeste?: string | undefined;
  /** Cria o banco ao instalar um pacote (padrão: no processo principal; o app passa a versão numa thread à parte). */
  criarBanco?: (pasta: string) => unknown;
  /** Projeto embutido no instalador "com projeto", instalado na partida (`projeto.embutido`). */
  embutido?: PreparoEmbutido;
  /** Conta as chamadas por canal em `chamadas` (só com `SISTEMICA_TESTE`, fora do instalador). */
  contarChamadas?: boolean;
  /**
   * Gancho de teste `SISTEMICA_CONFERIDAS` (contrato 4.1; só com `SISTEMICA_TESTE`, fora do instalador): substitui
   * `RESPOSTAS_CONFERIDAS`; `'todos'` vale para todos os grupos com respostas do projeto aberto.
   */
  conferidas?: ReadonlyMap<string, string> | 'todos' | undefined;
  /**
   * Gancho de teste `SISTEMICA_SUGESTAO_ATORES` (contrato 4.1, v1.8; só com `SISTEMICA_TESTE`, fora do instalador):
   * substitui `SUGESTAO_ATORES`.
   */
  sugestaoAtores?: MapaSugestao | undefined;
  /**
   * Gancho de teste `SISTEMICA_EXPORTAR_PARA` (contrato 4.1, v1.8; só com `SISTEMICA_TESTE`, fora do instalador): uma
   * pasta que substitui o diálogo de todos os canais de exportar (v1.9: também `backup.exportar`).
   */
  exportarPara?: string | undefined;
  /**
   * Registra o canal de teste `teste.trabalhoLento` (contrato 4.1, v1.9): só com `SISTEMICA_TESTE=1` e fora do
   * instalador; a fumaça do instalador confere que ele não existe.
   */
  trabalhoLento?: boolean;
  /**
   * Gancho de teste `SISTEMICA_IMPORTAR_DE` (contrato 4.1, v1.9; só com `SISTEMICA_TESTE`, fora do instalador): um
   * arquivo que substitui o diálogo de `importar.analisar`; o principal passa esse caminho à thread.
   */
  importarDe?: string | undefined;
  /** Quanto vale a conferência da reconstrução guardada (padrão: 1 h, contrato 4); os testes encurtam. */
  validadeConferenciaMs?: number;
};

export const MENSAGEM_GENERICA = 'Não foi possível concluir a ação.';
/** A abertura de um pacote com o trabalho cancelada no meio da conferência do banco trazido. */
export const MENSAGEM_PACOTE_CANCELADO = 'A abertura do pacote foi cancelada. Nada foi instalado.';
export const MENSAGEM_EXPORTAR = 'Não foi possível gravar o arquivo exportado. Confira a pasta escolhida e tente de novo.';
export const MENSAGEM_SEM_NOME = 'Informe seu nome em Configurações.';
export const MENSAGEM_ADMIN_RESTAURAR = MENSAGEM_ADMIN_CANAL['backup.restaurar']!;
/** Falha, prazo ou thread que cai num trabalho fora da janela (contrato 4, v1.9): em português, sem texto de comentário. */
export const MENSAGEM_TRABALHO = 'O trabalho não terminou. Tente de novo; se continuar, feche e abra o programa.';
export const MENSAGEM_TRABALHO_PRAZO = 'O trabalho parou de avançar e foi interrompido. Tente de novo.';
export const MENSAGEM_TRABALHO_MEMORIA = 'O trabalho ficou sem memória e foi interrompido.';
const mensagemSoLeitura = (p: ProjetoAberto) =>
  p.motivo ? `Este projeto está aberto só para leitura: ${p.motivo}` : 'Este projeto está aberto só para leitura.';
export const MENSAGEM_GUIADA_RECUSADA =
  'A restauração guiada só vale para um projeto que acabou de abrir com o banco danificado, ausente ou com o registro de mudanças que não confere.';
export const MENSAGEM_GUIADA_NUVEM = 'O projeto está numa pasta sincronizada com a nuvem: o programa não grava nada nela, nem a restauração.';
const mensagemVideoDesligado = (v: VideoId) =>
  `O vídeo ${ROTULO_VIDEO[v]} não confere com o manifesto e foi desligado nesta sessão. O resto do projeto continua normal.`;
const SEM_PROJETO: SemProjeto = { erro: 'sem-projeto' };
const PRAZO_DESCARGA_MS = 3000;
/** Fechar o projeto (e sair) espera o backup em andamento por no máximo isto. */
export const PRAZO_BACKUP_MS = 10_000;

/** Chamadas por canal (gancho de teste `__sistemicaChamadas`). */
export const chamadas: Record<string, number> = {};

type Remetente = Pick<IpcMainInvokeEvent, 'sender' | 'senderFrame'>;

/** Só o quadro principal da janela principal, com a página servida pelo esquema próprio (ou o servidor de desenvolvimento). */
export function remetenteValido(e: Remetente, janela: BrowserWindow | null, origemDev?: string): boolean {
  const f = e.senderFrame;
  if (!f || !janela || janela.isDestroyed() || e.sender !== janela.webContents || f !== janela.webContents.mainFrame) return false;
  try {
    const u = new URL(f.url);
    if (u.protocol === 'sistemica:' && u.hostname === 'app') return true;
    return !!origemDev && u.origin === new URL(origemDev).origin;
  } catch {
    return false;
  }
}

/**
 * Registro no console de um erro inesperado: só o canal, a classe, o código e a mensagem. Erro de sintaxe (JSON) pode
 * citar o conteúdo lido: dele, só a classe.
 */
function registrar(canal: string, e: unknown): void {
  if (!(e instanceof Error)) {
    console.error(`[${canal}] falha sem classe`);
    return;
  }
  const { code } = e as { code?: unknown };
  const codigo = typeof code === 'string' ? ` (${code})` : '';
  console.error(`[${canal}] ${e.name}${codigo}${e instanceof SyntaxError ? '' : `: ${e.message}`}`);
}

/** A recusa de uma entrada fora do formato num canal que grava. */
export const MENSAGEM_ENTRADA_INVALIDA = 'A ação pedida não está num formato válido.';

/** Registro de uma entrada fora do formato: só o canal e os caminhos dos campos (nunca os valores). */
function registrarEntradaInvalida(canal: string, erro?: z.ZodError): void {
  const onde = erro ? erro.issues.map((i) => i.path.join('.') || '(raiz)').join(', ') : '(raiz)';
  console.error(`[${canal}] entrada inválida em ${onde}`);
}

const curto = (s: string) => (s.length > 200 ? `${s.slice(0, 199)}…` : s);

/** Erro simples do motor (aplicarEvento, gravarLote): mensagens só com números, tipos e alvos, sem texto. */
const erroDoMotor = (e: unknown): e is Error => e instanceof Error && e.constructor === Error && !('code' in e);

const Nada = z.undefined();
const EmbutidoZ = z.union([z.undefined(), z.object({ esperar: z.literal(true) }).strict()]);
const IdProjetoZ = z.object({ idProjeto: z.string().regex(/^[a-z0-9-]{8,64}$/) }).strict();
const PreferenciaZ = z.object({ chave: PreferenciasZ.keyof(), valor: z.unknown() }).strict();
const LinhasZ = z.object({ alvos: z.array(AlvoZ).max(5000) }).strict();
const TranscricaoZ = z.object({ video: z.enum(['L', 'E']) }).strict();
const HistoricoZ = z.object({ alvo: AlvoZ.optional(), pagina: z.number().int().min(0).max(1_000_000) }).strict();
// ids de backup só pela regex do contrato (3.5) e depois resolvidos contra listarBackups, nunca concatenados crus
const IdBackupZ = z.object({ id: z.string().max(120).regex(ID_BACKUP) }).strict();
const RestaurarGuiadoZ = z.object({ idProjeto: z.string().regex(/^[a-z0-9-]{8,64}$/), idBackup: z.string().max(120).regex(ID_BACKUP) }).strict();
const IdGrupo = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
const GrupoZ = z.object({ grupo: IdGrupo }).strict();
const ResponderZ = z
  .object({
    grupo: IdGrupo,
    resposta: z.union([z.literal('sim'), z.literal('nao'), z.null()]),
    // v1.9 (D1): o `evento` do PedidoConfirmacao mostrado
    confirmar: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  })
  .strict();
// o nome do ponto (1 a 120 caracteres depois do trim) é conferido em criarPonto; aqui só um teto para a entrada
const CriarPontoZ = z.object({ nome: z.string().max(10_000) }).strict();
const RestaurarPontoZ = z.object({ id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).strict();
const IdEsquema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
// o conteúdo (zod estrito e conferido com o livro) é validado em salvarEsquema
const SalvarEsquemaZ = z.object({ id: IdEsquema.optional(), conteudo: z.unknown() }).strict();
const ApagarEsquemaZ = z.object({ id: IdEsquema }).strict();
const AtivarEsquemaZ = z.object({ id: z.union([IdEsquema, z.null()]) }).strict();
const CancelarTarefaZ = z.object({ id: z.string().min(1).max(100) }).strict();
const SubstituirZ = z.object({ idConferencia: z.string().min(1).max(100) }).strict();
const TrabalhoLentoZ = z.object({ ms: z.number().int().min(0).max(600_000) }).strict();
const EscolherPastaExportacaoZ = z.union([z.undefined(), z.object({ padrao: z.literal(true) }).strict()]);

/** Resolve com a promessa ou depois de `ms`, o que vier primeiro (nunca rejeita). */
function comPrazo(p: Promise<unknown>, ms: number): Promise<void> {
  return new Promise<void>((pronto) => {
    const relogio = setTimeout(pronto, ms);
    void p.then(
      () => undefined,
      () => undefined,
    ).finally(() => {
      clearTimeout(relogio);
      pronto();
    });
  });
}

export type Canais = {
  /**
   * Fecha o projeto aberto: para a agenda de backups, cancela os trabalhos de leitura e espera os de escrita (só então
   * para a renovação da trava), espera o backup em andamento e fecha o banco. Sem `prazoMs`, a espera não tem limite
   * (abrir outro projeto, restaurar); ao sair, `encerrar` passa o que sobrou do prazo da saída.
   */
  fecharProjetoAtual(prazoMs?: number): Promise<void>;
  /**
   * Saída do programa (contrato 3.5, v1.7, e 4, v1.9): para a agenda de backups, espera as operações longas em andamento
   * (backups, abertura e restauração em série, trabalhos fora da janela, gravações de arquivo) até `inicio + prazoMs`,
   * cancela as que sobrarem (e espera, por até 3 s, tudo o que ainda estiver em andamento) e fecha o projeto com o que
   * restou do prazo. `inicio` é quando o fechamento começou (antes da descarga da interface). A saída é uma só: a
   * segunda chamada devolve a mesma promessa.
   */
  encerrar(prazoMs: number, inicio?: number): Promise<void>;
  /** Descarga ao fechar: manda `app.antesDeFechar` e espera `app.prontoParaFechar` por até 3 s. */
  descarregar(janela: BrowserWindow): Promise<void>;
  /** Renova a trava do projeto aberto para escrita (ao voltar de suspensão; o relógio de 30 s faz o mesmo). */
  renovarTrava(): void;
};

export function registrarCanais(o: OpcoesIpc): Canais {
  let atual: ProjetoAberto | null = null;
  let aoFicarPronto: (() => void) | null = null;
  // backups do projeto aberto (contrato 3.5): um por vez, pela fila; a agenda só existe com o projeto aberto para escrita
  let agenda: AgendaBackup | null = null;
  let filaBackup: Promise<unknown> = Promise.resolve();
  let eventoDoUltimoBackup = -1;
  // `backup.aviso`: uma vez por mensagem nesta sessão do projeto (desde a abertura)
  const avisosDados = new Set<string>();
  // projetos cuja última abertura nesta sessão deu banco danificado, ausente ou cadeia quebrada (restauração guiada)
  const restauraveis = new Set<string>();
  // a última abertura de projeto que falhou nesta sessão, para o diagnóstico (contrato 4, v1.10): só em memória, só o id
  // e o código `erro` da resposta, nunca o `detalhe` (que pode citar caminho)
  let ultimaFalhaAbertura: { idProjeto: string; erro: string } | null = null;
  let relogioTrava: ReturnType<typeof setInterval> | null = null;
  const sugestao: MapaSugestao = o.sugestaoAtores ?? SUGESTAO_ATORES;
  // o banco montado pela última conferência da reconstrução (um só; contrato 4, v1.9) [I12]
  const conferencias = new ConferenciaGuardada(o.validadeConferenciaMs);
  // a análise da importação guardada (uma por projeto; contrato 2.9)
  const sessaoImportacao = new SessaoImportacao();

  const avisar = (msg: string) => {
    if (avisosDados.has(msg)) return;
    avisosDados.add(msg);
    const j = o.janela();
    if (!j || j.isDestroyed()) return;
    try {
      j.webContents.send('backup.aviso', msg);
    } catch {
      /* janela fechando */
    }
  };

  // um backup por vez; cada um fica anotado entre as operações longas que a saída espera
  function naFila<T>(fn: () => Promise<T>): Promise<T> {
    const r = registrarLonga('backup', filaBackup.then(fn, fn));
    filaBackup = r.then(
      () => undefined,
      () => undefined,
    );
    return r;
  }

  // abrir e restaurar não se cruzam: no meio de uma restauração o projeto está fechado, e uma abertura pegaria o
  // banco que a restauração vai substituir. A série é uma operação longa: a saída a espera (até 10 s)
  let serieAbertura: Promise<unknown> = Promise.resolve();
  function emSerie<T>(fn: () => Promise<T>): Promise<T> {
    const r = registrarLonga('abertura ou restauração', serieAbertura.then(fn, fn));
    serieAbertura = r.then(
      () => undefined,
      () => undefined,
    );
    return r;
  }

  /** Diálogos do principal, contados em `__sistemicaChamadas` (`dialogo.*`) com o gancho de teste. */
  const contar = (nome: string) => {
    if (o.contarChamadas) chamadas[nome] = (chamadas[nome] ?? 0) + 1;
  };
  const dialogos = {
    abrir(opcoes: OpenDialogOptions) {
      contar('dialogo.abrir');
      const j = o.janela();
      return j ? dialog.showOpenDialog(j, opcoes) : dialog.showOpenDialog(opcoes);
    },
    salvar(opcoes: SaveDialogOptions) {
      contar('dialogo.salvar');
      const j = o.janela();
      return j ? dialog.showSaveDialog(j, opcoes) : dialog.showSaveDialog(opcoes);
    },
    mensagem(opcoes: MessageBoxOptions) {
      contar('dialogo.mensagem');
      const j = o.janela();
      return j ? dialog.showMessageBox(j, opcoes) : dialog.showMessageBox(opcoes);
    },
  };

  /** `tarefa.progresso` (contrato 4, v1.9): o progresso de um trabalho fora da janela vai para a janela. */
  const enviarProgresso = (p: Progresso) => {
    const j = o.janela();
    if (!j || j.isDestroyed()) return;
    try {
      j.webContents.send('tarefa.progresso', p);
    } catch {
      /* janela fechando */
    }
  };

  /**
   * Resposta de um trabalho fora da janela que não terminou (contrato 4, v1.9): cancelado → `{ erro: 'cancelado' }`;
   * prazo, thread que caiu ou falha → `{ erro }` em português, sem texto de comentário. O registro leva só a classe e o
   * código; com o projeto aberto para escrita, também `diario/erros.log`.
   */
  function falhaDoTrabalho(nome: string, e: unknown): { erro: string } {
    if (e instanceof ErroCancelado) return { erro: 'cancelado' };
    const x = e as { name?: unknown; code?: unknown; memoria?: unknown } | null;
    console.error(`[${nome}] ${typeof x?.name === 'string' ? x.name : 'falha sem classe'}${typeof x?.code === 'string' ? ` (${x.code})` : ''}`);
    const p = atual;
    if (p && !p.somenteLeitura) registrarNoDiario(p.pasta, nome, e);
    if (e instanceof ErroPrazo) return { erro: MENSAGEM_TRABALHO_PRAZO };
    if (x?.memoria === true) return { erro: MENSAGEM_TRABALHO_MEMORIA };
    return { erro: MENSAGEM_TRABALHO };
  }

  /** Backup do projeto `p` se ele ainda for o aberto para escrita (pode ter fechado enquanto esperava na fila). */
  async function backupDoProjeto(p: ProjetoAberto, motivo: MotivoBackup): Promise<BackupInfo | null> {
    if (atual !== p || p.somenteLeitura) return null;
    const r = await criarBackup(p.banco, p.pasta, motivo, { pastaCopias: pastaCopiasAtual(), idProjeto: p.idProjeto });
    if (atual === p) eventoDoUltimoBackup = Math.max(eventoDoUltimoBackup, r.info.evento);
    if (r.avisoEspelho) avisar(r.avisoEspelho);
    return r.info;
  }

  /** O intervalo do backup periódico (`intervaloBackup`, contrato 2.4, v1.9), em ms; preferências presas: o padrão. */
  function intervaloDoBackupMs(): number {
    try {
      return lerPreferencias(o.arquivoPreferencias).intervaloBackup * 60_000;
    } catch (e) {
      registrar('backup.intervalo', e);
      return INTERVALO_BACKUP_MS;
    }
  }

  /** Projeto aberto para escrita: limpa as sobras de queda, liga a agenda e faz o backup de abertura. */
  function iniciarBackups(p: ProjetoAberto): void {
    avisosDados.clear();
    eventoDoUltimoBackup = -1;
    if (p.somenteLeitura) return; // só leitura nunca grava na pasta
    try {
      limparSobras(p.pasta);
    } catch (e) {
      registrar('backup.limparSobras', e);
    }
    const ag = new AgendaBackup({
      intervaloMs: intervaloDoBackupMs(),
      fazer: async (motivo) => {
        await naFila(() => backupDoProjeto(p, motivo));
      },
      houveLoteDesde: () => atual === p && ultimoEvento(p.banco) > eventoDoUltimoBackup,
    });
    ag.aoAvisar(avisar);
    ag.iniciar();
    agenda = ag;
    void ag.fazerAgora('abertura');
  }

  // o projeto cuja trava é renovada: continua o mesmo enquanto o projeto fecha e espera os trabalhos de escrita, depois
  // que `atual` já ficou vazio
  let projetoDaTrava: ProjetoAberto | null = null;

  /** Renova a trava do projeto aberto; falha (disco) ou trava tomada por outro só vão para o registro. */
  function renovarTrava(): void {
    const p = projetoDaTrava;
    if (!p?.trava) return;
    try {
      if (!p.trava.renovar()) console.error('[trava] a trava da pasta não é mais deste programa; não foi renovada');
    } catch (e) {
      registrar('trava', e);
    }
  }

  function pararTrava(): void {
    if (relogioTrava) clearInterval(relogioTrava);
    relogioTrava = null;
    projetoDaTrava = null;
  }

  function iniciarTrava(p: ProjetoAberto): void {
    pararTrava();
    if (!p.trava) return;
    projetoDaTrava = p;
    relogioTrava = setInterval(renovarTrava, RENOVAR_TRAVA_MS);
    relogioTrava.unref?.();
  }

  /** Vídeo desligado pela conferência em segundo plano (contrato 1.8, i): avisa, se o projeto ainda é o aberto. */
  function acompanharVideos(p: ProjetoAberto): void {
    void p.conferenciaVideos.then((desligados) => {
      if (atual !== p) return;
      for (const v of desligados) avisar(mensagemVideoDesligado(v));
    });
  }

  const fecharProjetoAtual = async (prazoMs?: number): Promise<void> => {
    const p = atual;
    atual = null;
    const ag = agenda;
    agenda = null;
    // o banco montado guardado sai, e uma conferência que termine agora não é mais guardada (contrato 4, v1.9) [I12]
    const descarte = conferencias.fechar();
    // a análise da importação guardada sai, e a que terminar agora não é guardada (contrato 2.9)
    sessaoImportacao.fechar();
    const limite = prazoMs === undefined ? null : Date.now() + prazoMs;
    const esperar = (x: Promise<unknown>) => (limite === null ? x.then(() => undefined) : comPrazo(x, Math.max(0, limite - Date.now())));
    if (!p) {
      pararTrava();
      await esperar(descarte);
      return;
    }
    await esperar(descarte);
    // nenhum backup novo começa; o em andamento termina antes de o banco fechar
    const backups = Promise.all([ag ? ag.parar() : undefined, filaBackup]);
    // os trabalhos de leitura são cancelados e os de escrita, esperados; só então a trava deixa de ser renovada (contrato
    // 4, v1.9). Só a saída do programa tem prazo, depois do qual fecha do mesmo jeito
    await esperar(cancelarLeituras());
    pararTrava();
    await esperar(backups);
    try {
      fecharProjeto(p);
    } catch (e) {
      registrar('projeto.fechar', e);
    }
  };

  // a saída é uma só: fechar a janela começa, e o will-quit (que vem depois) espera a mesma, sem prazo novo
  let saida: Promise<void> | null = null;
  const encerrar = (prazoMs: number, inicio: number = Date.now()): Promise<void> => {
    saida ??= (async () => {
      const resta = () => Math.max(0, inicio + prazoMs - Date.now());
      void agenda?.parar(); // nenhum backup periódico começa durante a saída
      if ((await esperarLongas(resta())) === 'canceladas')
        console.error(`[saida] passou o prazo de ${prazoMs} ms: os trabalhos foram cancelados; ainda em andamento: ${longasEmAndamento().join(', ') || 'nada'}`);
      await fecharProjetoAtual(resta());
    })();
    return saida;
  };

  /** Backups da pasta do projeto, ou lista vazia se não se leem. */
  function backupsDe(idProjeto: string): BackupInfo[] {
    try {
      return listarBackups(resolve(o.raiz, idProjeto));
    } catch {
      return [];
    }
  }

  /** Pasta de cópias das preferências, para o espelho do backup; preferências presas: o backup sai sem o espelho. */
  function pastaCopiasAtual(): string | null {
    try {
      return lerPreferencias(o.arquivoPreferencias).pastaCopias;
    } catch (e) {
      registrar('backup', e);
      return null;
    }
  }

  /**
   * Abre o projeto pelas checagens do contrato 1.8 (fechando antes o que estiver aberto), migra o banco v1 aberto para
   * escrita (v1.8: com o backup `antes-migracao` antes; se não dá, o projeto volta só para leitura, com o motivo), zera
   * a pilha, liga a trava e os backups (só para escrita; o de abertura vem depois da migração) e acompanha a
   * conferência dos vídeos. Guarda se o projeto pode ter a restauração guiada. Exceção inesperada é classificada como
   * os erros do banco (nunca vira "danificado" sem ser).
   */
  async function abrirEPreparar(idProjeto: string): Promise<RespostaAbrirProjeto> {
    await fecharProjetoAtual(); // um projeto aberto por vez: o banco anterior fecha antes
    let r: ProjetoAberto | ErroAbertura;
    try {
      // nada mais grava no banco enquanto a migração espera o backup: `atual` só aponta o projeto depois dela
      r = await abrirComMigracao(o.raiz, idProjeto, { backup: { pastaCopias: pastaCopiasAtual() } });
    } catch (e) {
      registrar('projeto.abrir', e);
      const tipo = classificarErroAbertura(e);
      r = tipo === 'banco-danificado' ? { erro: tipo, backups: backupsDe(idProjeto) } : { erro: tipo };
    }
    if ('erro' in r) {
      console.error(`[projeto.abrir] ${r.erro}${r.detalhe ? `: ${r.detalhe}` : ''}`);
      ultimaFalhaAbertura = { idProjeto, erro: r.erro };
      if (r.erro === 'banco-danificado' || r.erro === 'banco-ausente') {
        restauraveis.add(idProjeto);
        return { erro: r.erro, backups: r.backups };
      }
      restauraveis.delete(idProjeto);
      return { erro: r.erro };
    }
    if (r.backups) restauraveis.add(idProjeto);
    else restauraveis.delete(idProjeto);
    r.pilha.zerar();
    // contrato 1.8 (v1.8): depois da migração, o lote da sugestão de atores e o esquema proposto; uma falha vai para
    // diario/erros.log e o projeto continua aberto para escrita. O backup de abertura vem depois (iniciarBackups).
    if (!r.somenteLeitura) gravarNaAbertura(r.banco, r.pasta, r.idProjeto, { sugestao, proposto: ESQUEMA_PROPOSTO, versao: app.getVersion() });
    atual = r;
    try {
      // as preferências ficam fora da pasta do projeto: a data de abertura vale também em só leitura
      const prefs = lerPreferencias(o.arquivoPreferencias);
      gravarPreferencias(o.arquivoPreferencias, { ...prefs, ultimoProjeto: idProjeto, abertoEm: { ...prefs.abertoEm, [idProjeto]: new Date().toISOString() } });
    } catch (e) {
      registrar('projeto.abrir', e); // a data de abertura não impede abrir
    }
    iniciarBackups(r);
    if (r.migracao?.avisoEspelho) avisar(r.migracao.avisoEspelho); // depois de iniciarBackups, que zera os avisos dados
    iniciarTrava(r);
    acompanharVideos(r);
    return {
      somenteLeitura: r.somenteLeitura,
      ...(r.motivo ? { motivo: r.motivo } : {}),
      videoDisponivel: { ...r.videoDisponivel },
      ...(r.backups ? { backups: r.backups } : {}),
    };
  }

  /**
   * Restaura com a trava da pasta (o projeto está fechado): ninguém abre a pasta no meio. Recusa com o motivo da trava
   * se outro processo ou computador está com ela.
   */
  async function comTrava<T>(pasta: string, fn: () => Promise<T>): Promise<T | { recusa: string }> {
    let trava: ReturnType<typeof adquirirTrava>;
    try {
      trava = adquirirTrava(pasta);
    } catch (e) {
      registrar('trava', e);
      return { recusa: MENSAGENS_BACKUP.semAcesso };
    }
    if (!trava.ok) return { recusa: trava.motivo };
    try {
      return await fn();
    } finally {
      trava.soltar();
    }
  }

  /** Recusa com a pilha do projeto aberto (ou a vazia, sem projeto). */
  const recusaAgora = (motivo: string): Recusa => (atual ? recusaDoProjeto(motivo, atual, true) : { recusado: true, motivo, pilha: PILHA_VAZIA });

  /**
   * As regras da tabela de permissões (contrato 4.2), antes da entrada e de qualquer diálogo: canal `admin` com o modo
   * administrador desligado → `Recusa`; canal que grava com o projeto aberto só para leitura → `Recusa`. "Sem projeto"
   * fica com cada canal, entre as duas (as duas recusas nunca valem juntas com ele: só leitura pede projeto aberto).
   */
  function recusaCentral(nome: string, permissao: Permissao): Recusa | null {
    if (permissao.acesso === 'admin') {
      let ligado: boolean;
      try {
        ligado = lerPreferencias(o.arquivoPreferencias).modoAdministrador;
      } catch (e) {
        registrar(nome, e); // arquivo de preferências preso: recusa sem trocar as preferências pelo padrão
        return recusaAgora(MENSAGEM_GENERICA);
      }
      if (!ligado) return recusaAgora(MENSAGEM_ADMIN_CANAL[nome] ?? MENSAGEM_GENERICA);
    }
    if (permissao.grava && atual?.somenteLeitura) return recusaAgora(mensagemSoLeitura(atual));
    return null;
  }

  function canal<E>(nome: string, esquema: z.ZodType<E>, fn: (entrada: E) => unknown): void {
    const permissao = exigirPermissao(nome); // canal sem entrada em PERMISSOES: erro na partida
    ipcMain.handle(nome, async (e, entrada: unknown) => {
      contar(nome);
      if (!remetenteValido(e, o.janela(), o.origemDev)) throw new Error('remetente recusado');
      const recusa = recusaCentral(nome, permissao);
      if (recusa) return recusa;
      const lida = esquema.safeParse(entrada);
      if (!lida.success) {
        registrarEntradaInvalida(nome, lida.error);
        throw new Error('Pedido inválido.');
      }
      try {
        return await fn(lida.data);
      } catch (err) {
        if (err instanceof ErroOperacao) throw new Error(curto(err.message));
        registrar(nome, err);
        throw new Error(MENSAGEM_GENERICA);
      }
    });
  }

  /** Canal de leitura que exige projeto aberto. */
  function dados<E>(nome: string, esquema: z.ZodType<E>, fn: (p: ProjetoAberto, entrada: E) => unknown): void {
    canal(nome, esquema, (entrada) => (atual ? fn(atual, entrada) : SEM_PROJETO));
  }

  type SaidaGravacao = ResultadoLote | ResultadoDesfazer | Recusa | { id: number } | PedidoConfirmacao;
  /**
   * Canal que grava: projeto aberto (o só leitura já foi recusado em `canal()`), com nome; toda falha vira `Recusa`,
   * com a pilha.
   */
  function gravacao(nome: string, fn: (p: ProjetoAberto, ctx: Contexto, entrada: unknown) => SaidaGravacao | Promise<SaidaGravacao>): void {
    canal(nome, z.unknown(), async (entrada): Promise<SaidaGravacao | SemProjeto> => {
      const p = atual;
      if (!p) return SEM_PROJETO;
      // a pilha só se o projeto ainda é o aberto: um canal que esperou (backup) pode terminar com ele fechado
      const recusa = (motivo: string): Recusa => recusaDoProjeto(motivo, p, atual === p);
      let prefs: Preferencias;
      try {
        prefs = lerPreferencias(o.arquivoPreferencias);
      } catch (e) {
        registrar(nome, e); // arquivo de preferências preso: recusa sem trocar as preferências pelo padrão
        return recusa(MENSAGEM_GENERICA);
      }
      const autor = prefs.nome.trim();
      if (!autor) return recusa(MENSAGEM_SEM_NOME);
      const ctx: Contexto = { autor, agora: () => new Date().toISOString(), admin: prefs.modoAdministrador };
      try {
        return await fn(p, ctx, entrada);
      } catch (e) {
        if (e instanceof ErroPermissao) return recusa(e.message);
        if (e instanceof ErroOperacao) return recusa(curto(`Não foi possível aplicar: ${e.message}`));
        registrar(nome, e);
        if (erroDoMotor(e)) return recusa('Não foi possível aplicar: os dados do projeto não conferem com a ação.');
        return recusa(MENSAGEM_GENERICA);
      }
    });
  }

  canal('app.versao', Nada, () => app.getVersion());
  canal('prova.banco', Nada, () => provaBanco());

  canal('preferencias.obter', Nada, () => lerPreferencias(o.arquivoPreferencias));
  canal('preferencias.mudar', PreferenciaZ, ({ chave, valor }) => {
    try {
      const novas = mudarPreferencia(o.arquivoPreferencias, chave, valor);
      // (v1.9) o intervalo do backup periódico reprograma a agenda do projeto aberto na hora (contrato 2.4)
      if (chave === 'intervaloBackup') agenda?.reprogramar(novas.intervaloBackup * 60_000);
    } catch (e) {
      // valor fora do esquema: a mensagem só tem o nome da preferência; erro de disco vira a mensagem genérica
      if (e instanceof ErroPreferencia) throw new ErroOperacao(e.message);
      throw e;
    }
  });

  canal('projeto.abrirPacote', Nada, async () => {
    let zip = o.pacoteDeTeste;
    if (!zip) {
      const r = await dialogos.abrir({ title: 'Abrir pacote do projeto', filters: [{ name: 'Pacote do Sistemica', extensions: ['zip'] }], properties: ['openFile'] });
      if (r.canceled || !r.filePaths[0]) return { erro: 'cancelado' };
      zip = r.filePaths[0];
    }
    try {
      // (v1.9) pacote com o trabalho: a conferência e a montagem do banco trazido rodam na thread dos trabalhos, com progresso
      return await instalarPacote(zip, o.raiz, {
        ...(o.criarBanco ? { criarBanco: o.criarBanco } : {}),
        montarTrazido: (e) => montarTrazidoNaThread(e, { aoProgresso: enviarProgresso }),
      });
    } catch (e) {
      // a conferência do banco trazido cancelada (tarefa.cancelar, saída): nada foi instalado (revisão dos Steps 4 a 6, Opus M4)
      if (e instanceof ErroCancelado) return { erro: 'cancelado', detalhe: MENSAGEM_PACOTE_CANCELADO };
      registrar('projeto.abrirPacote', e);
      return { erro: 'falha', detalhe: 'Não foi possível instalar o pacote. Confira o espaço livre no disco e tente de novo.' };
    }
  });
  // sem entrada: o estado agora; `{ esperar: true }`: o estado quando a instalação da partida terminar
  canal('projeto.embutido', EmbutidoZ, (entrada) =>
    !o.embutido ? { estado: 'nenhum' } : entrada?.esperar ? o.embutido.esperar() : o.embutido.estado(),
  );
  canal('projeto.listar', Nada, () => listarProjetos(o.raiz, lerPreferencias(o.arquivoPreferencias)));
  canal('projeto.abrir', IdProjetoZ, ({ idProjeto }) => emSerie(() => abrirEPreparar(idProjeto)));
  canal('projeto.restaurarGuiado', RestaurarGuiadoZ, ({ idProjeto, idBackup }) => emSerie(() => restaurarGuiado(idProjeto, idBackup)));

  /**
   * Restauração guiada (contrato 4, v1.6): sem modo administrador, só para o projeto cuja última abertura nesta sessão
   * deu banco danificado, ausente ou cadeia quebrada. Recusa antes de fechar o que já se sabe que não vai dar (backup
   * desconhecido, danificado ou com SHA-256 diferente; pasta em nuvem); fecha o projeto aberto (em leitura), restaura
   * com a trava da pasta e reabre pela sequência de checagens.
   */
  async function restaurarGuiado(idProjeto: string, idBackup: string): Promise<RespostaAbrirProjeto | { erro: 'recusado'; detalhe: string }> {
    const recusado = (detalhe: string) => ({ erro: 'recusado' as const, detalhe });
    if (!restauraveis.has(idProjeto)) return recusado(MENSAGEM_GUIADA_RECUSADA);
    const pasta = resolve(o.raiz, idProjeto);
    if (pastaEmNuvem(pasta)) return recusado(MENSAGEM_GUIADA_NUVEM);
    try {
      await conferirBackup(pasta, idBackup);
    } catch (e) {
      if (e instanceof ErroBackup) return recusado(e.message);
      registrar('projeto.restaurarGuiado', e);
      return recusado(MENSAGEM_GENERICA);
    }
    let autor = '';
    try {
      autor = lerPreferencias(o.arquivoPreferencias).nome.trim(); // sem nome, a linha do registro fica com o campo vazio
    } catch (e) {
      registrar('projeto.restaurarGuiado', e);
    }
    await fecharProjetoAtual();
    await filaBackup;
    let r: { antes: BackupInfo | null } | { recusa: string };
    try {
      r = await comTrava(pasta, () => restaurarBackup(pasta, idBackup, autor));
    } catch (e) {
      if (e instanceof ErroBackup) return recusado(e.message);
      registrar('projeto.restaurarGuiado', e);
      return recusado(MENSAGEM_GENERICA);
    }
    if ('recusa' in r) return recusado(r.recusa);
    return abrirEPreparar(idProjeto);
  }
  dados('projeto.mostrarPasta', Nada, async (p) => {
    const falha = await shell.openPath(p.pasta);
    if (falha) console.error('[projeto.mostrarPasta] o sistema não abriu a pasta');
  });

  dados('tabela.obter', Nada, (p) => linhasTabela(p.banco));
  dados('tabela.linhas', LinhasZ, (p, { alvos }) => linhasTabela(p.banco, alvos));
  dados('comentario.obter', AlvoZ, (p, alvo) => ficha(p.banco, alvo));
  dados('transcricao.obter', TranscricaoZ, (p, { video }) => JSON.parse(readFileSync(join(p.pasta, 'origem', `transcricao-${video}.json`), 'utf8')) as Segmento[]);
  dados('livro.obter', Nada, (p) => codigosComContagem(p.banco));
  dados('pilha.obter', Nada, (p) => p.pilha.estado(p.banco));
  dados('historico.consultar', HistoricoZ, (p, { alvo, pagina }) => historicoDoAlvo(p.banco, alvo, pagina));
  // Histórico completo e livro de códigos (contrato 4, v1.9): leituras do banco aberto (também em só leitura)
  dados('historico.buscar', BuscarHistoricoZ, (p, { filtro, cursor }) => buscarHistorico(p.banco, filtro, cursor));
  dados('historico.eventos', EventosDoLoteZ, (p, { lote, depois }) => eventosDoLote(p.banco, lote, depois));
  dados('historico.autores', Nada, (p) => autoresDoHistorico(p.banco));
  dados('livro.regras', Nada, (p) => regrasDoLivro(p.pasta));
  dados('livro.exemplos', ExemplosZ, (p, { codigo }) => exemplosDoCodigo(p.banco, codigo));
  // O registro (contrato 4, v1.9): o trabalho de leitura roda na thread sobre a cópia instantânea feita na conexão do
  // projeto (também em só leitura), e o principal grava os bytes pelo `.parcial`; a gravação inteira (o trabalho e o
  // rename) é uma operação longa: a saída a espera e, no prazo, cancela o trabalho.
  dados('historico.exportar', EntradaRegistroZ, async (p, entrada): Promise<ResultadoExportar> => {
    const nome = sanearNome(nomeSugeridoRegistro(new Date(), ultimoEvento(p.banco)), entrada.formato);
    const passo: { fase: 'diálogo' | 'trabalho' | 'gravação' } = { fase: 'diálogo' };
    let id: string | null = null;
    try {
      const destino = await escolherDestino(nome, entrada.formato);
      if (!destino) return { erro: 'cancelado' };
      await gravarComParcial(
        destino,
        async (parcial) => {
          passo.fase = 'trabalho';
          const t = rodarTrabalho<Uint8Array>(TRABALHO_REGISTRO, entrada, {
            rotulo: ROTULO_REGISTRO,
            leitura: true,
            aoProgresso: enviarProgresso,
            preparar: (pasta) => {
              // o projeto fechou enquanto o trabalho esperava na fila
              if (atual !== p) throw new ErroCancelado();
              copiaInstantanea(p.banco, join(pasta, NOME_COPIA_REGISTRO));
            },
          });
          id = t.id;
          const bytes = await t.resultado;
          passo.fase = 'gravação';
          await writeFile(parcial, bytes);
        },
        { cancelar: () => void (id && cancelarTrabalho(id)) },
      );
      return { ok: true };
    } catch (e) {
      if (passo.fase === 'trabalho') return falhaDoTrabalho('historico.exportar', e);
      registrar('historico.exportar', e);
      return { erro: MENSAGEM_EXPORTAR };
    }
  });
  // Reconstruir (contrato 4, v1.9): conferir é trabalho de leitura fora da janela, também em só leitura; as diferenças
  // podem citar trechos de comentário e só voltam à interface, nunca vão para o registro
  dados('reconstruir.conferir', Nada, (p) => conferirComOrigem(p));
  canal('reconstruir.substituir', SubstituirZ, ({ idConferencia }) => emSerie(() => substituirPelaReconstrucao(idConferencia)));

  /**
   * Entrada fora do formato num canal que grava (uma regra só para todos): uma linha no registro com os caminhos dos
   * campos (nunca os valores) e a recusa com a pilha.
   */
  const entradaInvalida = (nome: string, p: ProjetoAberto, erro?: z.ZodError): Recusa => {
    registrarEntradaInvalida(nome, erro);
    return { recusado: true, motivo: MENSAGEM_ENTRADA_INVALIDA, pilha: p.pilha.estado(p.banco) };
  };
  gravacao('lote.aplicar', (p, ctx, entrada) => {
    const lida = EntradaLoteZ.safeParse(entrada);
    if (!lida.success) return entradaInvalida('lote.aplicar', p, lida.error);
    const r = aplicarLote(p.banco, lida.data, ctx);
    p.pilha.registrar(r.lote, lida.data.descricao, p.banco);
    return { ...r, pilha: p.pilha.estado(p.banco) };
  });
  for (const nome of ['desfazer', 'refazer'] as const) {
    gravacao(nome, (p, ctx, entrada) => {
      if (entrada !== undefined) return entradaInvalida(nome, p);
      const r = nome === 'desfazer' ? p.pilha.desfazer(p.banco, ctx) : p.pilha.refazer(p.banco, ctx);
      const pilha = p.pilha.estado(p.banco);
      return 'recusado' in r ? { ...r, pilha } : { lote: r.lote, resumo: r.resumo, avisos: [], alvos: r.alvos, pilha, mudou: r.mudou };
    });
  }

  // Verificar e Revisão (contrato 1.3, 3.2 e 4, v1.6)
  const conferidasDe = (p: ProjetoAberto): ReadonlyMap<string, string> =>
    o.conferidas === 'todos' ? todasConferidas(p.banco) : (o.conferidas ?? RESPOSTAS_CONFERIDAS);
  dados('verificar.grupos', Nada, (p) => resumoGrupos(p.banco, conferidasDe(p)));
  dados('verificar.membros', GrupoZ, (p, { grupo }) => membrosDoGrupo(p.banco, grupo));
  gravacao('verificar.responder', (p, ctx, entrada) => {
    const lida = ResponderZ.safeParse(entrada);
    if (!lida.success) return entradaInvalida('verificar.responder', p, lida.error);
    let r: ReturnType<typeof responderGrupo>;
    try {
      r = responderGrupo(p.banco, lida.data.grupo, lida.data.resposta, ctx, conferidasDe(p), lida.data.confirmar);
    } catch (e) {
      // grupo não conferido, sem respostas, resposta inválida ou comentário inexistente: a mensagem do motor já é a frase
      // para a interface (conflito não recusa: volta PedidoConfirmacao, abaixo)
      if (e instanceof ErroOperacao) return { recusado: true, motivo: curto(e.message), pilha: p.pilha.estado(p.banco) };
      throw e;
    }
    // (v1.9) conflito sem confirmação válida: nada gravado; a interface pergunta e reenvia com `confirmar`
    if ('confirmar' in r) return r;
    if (r.lote > 0) {
      const d = p.banco.prepare('SELECT descricao FROM lote WHERE n = ?').get(r.lote) as { descricao: string };
      p.pilha.registrar(r.lote, d.descricao, p.banco);
    }
    return { ...r, pilha: p.pilha.estado(p.banco) };
  });
  dados('revisao.revisadosHoje', Nada, (p) => revisadosHoje(p.banco, new Date()));

  // Pontos de salvamento (contrato 3.4 e 4, v1.6). Criar é comum (lote só de registro, fora da pilha); restaurar exige
  // o modo administrador, grava um lote fora da pilha e zera a pilha da sessão. A descarga das edições pendentes antes
  // de restaurar é da interface.
  gravacao('ponto.criar', (p, ctx, entrada) => {
    const lida = CriarPontoZ.safeParse(entrada);
    if (!lida.success) return entradaInvalida('ponto.criar', p, lida.error);
    try {
      return { id: criarPonto(p.banco, lida.data.nome, ctx).id };
    } catch (e) {
      // nome vazio ou longo demais: a mensagem do motor já é a frase para a interface
      if (e instanceof ErroOperacao) return { recusado: true, motivo: curto(e.message), pilha: p.pilha.estado(p.banco) };
      throw e;
    }
  });
  dados('ponto.listar', Nada, (p) => listarPontos(p.banco));
  // o modo administrador já foi conferido em `canal()` (e restaurarPonto confere de novo)
  gravacao('ponto.restaurar', (p, ctx, entrada) => {
    const lida = RestaurarPontoZ.safeParse(entrada);
    if (!lida.success) return entradaInvalida('ponto.restaurar', p, lida.error);
    let r: ReturnType<typeof restaurarPonto>;
    try {
      r = restaurarPonto(p.banco, lida.data.id, ctx);
    } catch (e) {
      // ponto inexistente ou conflito ("... Use Reconstruir."): nada foi gravado e a pilha fica como estava
      if (e instanceof ErroOperacao) return { recusado: true, motivo: curto(e.message), pilha: p.pilha.estado(p.banco) };
      throw e;
    }
    p.pilha.zerar(); // contrato 3.3: a pilha zera depois de restaurar ponto
    return { lote: r.lote, avisos: [], alvos: r.alvos, pilha: p.pilha.estado(p.banco), mudou: r.mudou };
  });

  // Esquemas (contrato 2.5 e 4, v1.8). Salvar e apagar ficam fora do registro: só exigem o projeto aberto para escrita
  // (não gravam lote, então não pedem o nome). Ativar é evento (modo administrador) com o backup antes-esquema antes.
  /**
   * Canal que muda uma tabela fora do registro: projeto aberto (o só leitura já foi recusado em `canal()`); recusa do
   * motor vira `Recusa`.
   */
  function edicao<E, S>(nome: string, esquema: z.ZodType<E>, fn: (p: ProjetoAberto, entrada: E) => S): void {
    canal(nome, z.unknown(), (entrada): S | Recusa | SemProjeto => {
      const p = atual;
      if (!p) return SEM_PROJETO;
      const recusa = (motivo: string): Recusa => ({ recusado: true, motivo, pilha: p.pilha.estado(p.banco) });
      const lida = esquema.safeParse(entrada);
      if (!lida.success) return entradaInvalida(nome, p, lida.error);
      try {
        return fn(p, lida.data);
      } catch (e) {
        if (e instanceof ErroOperacao) return recusa(curto(e.message));
        throw e;
      }
    });
  }
  dados('esquema.listar', Nada, (p) => listarEsquemas(p.banco));
  dados('esquema.ativo', Nada, (p) => esquemaAtivo(p.banco));
  edicao('esquema.salvar', SalvarEsquemaZ, (p, e) => salvarEsquema(p.banco, { id: e.id, conteudo: e.conteudo }, new Date().toISOString()));
  edicao('esquema.apagar', ApagarEsquemaZ, (p, { id }) => {
    apagarEsquema(p.banco, id);
    return { ok: true as const };
  });
  gravacao('esquema.ativar', async (p, ctx, entrada) => {
    const lida = AtivarEsquemaZ.safeParse(entrada);
    if (!lida.success) return entradaInvalida('esquema.ativar', p, lida.error);
    // o backup espera na fila: se o projeto fechou no meio, a recusa vai sem ler a conexão fechada
    const recusa = (motivo: string): Recusa => recusaDoProjeto(motivo, p, atual === p);
    let r: Awaited<ReturnType<typeof ativarEsquema>>;
    try {
      // o backup antes-esquema entra na fila dos backups (nunca cruza com outro); projeto fechado no meio recusa
      r = await ativarEsquema(p.banco, lida.data.id, ctx, async () => {
        try {
          if (!(await naFila(() => backupDoProjeto(p, 'antes-esquema')))) throw new Error('o projeto foi fechado durante o backup');
        } catch (e) {
          if (e instanceof ErroBackup && e.codigo === 'espaco') avisar(e.message);
          throw e;
        }
      });
    } catch (e) {
      if (e instanceof ErroBackupEsquema) {
        if (!(e.causa instanceof ErroBackup)) registrar('esquema.ativar', e.causa); // criarBackup já registrou os seus
        return recusa(e.message);
      }
      if (e instanceof ErroOperacao) return recusa(curto(e.message)); // esquema inexistente ou que não confere com o livro
      throw e;
    }
    p.pilha.registrar(r.lote, r.descricao, p.banco);
    return { lote: r.lote, avisos: r.avisos, alvos: [], pilha: p.pilha.estado(p.banco), mudou: r.mudou };
  });

  // Atores (contrato 2.7 e 4, v1.8): classificar é evento, um passo de desfazer, no modo comum
  dados('atores.listar', Nada, (p) => listarAtores(p.banco, sugestao));
  gravacao('atores.classificar', (p, ctx, entrada) => {
    let r: ReturnType<typeof classificarAtor>;
    try {
      r = classificarAtor(p.banco, entrada, ctx, sugestao);
    } catch (e) {
      // "Ator desconhecido." ou entrada fora dos limites: a mensagem do motor já é a frase para a interface
      if (e instanceof ErroOperacao) return { recusado: true, motivo: curto(e.message), pilha: p.pilha.estado(p.banco) };
      throw e;
    }
    p.pilha.registrar(r.lote, r.descricao, p.banco);
    return { lote: r.lote, avisos: r.avisos, alvos: [], pilha: p.pilha.estado(p.banco), mudou: r.mudou };
  });

  // Backups (contrato 3.5 e 4, v1.6). Nenhum caminho vem da interface: os diálogos são do principal.
  // só leitura: `Recusa` em `canal()` (v1.9, contrato 4.2)
  canal('backup.criar', Nada, async (): Promise<{ ok: true; id: string } | { erro: string }> => {
    const p = atual;
    if (!p) return SEM_PROJETO;
    try {
      const info = await naFila(() => backupDoProjeto(p, 'manual'));
      return info ? { ok: true, id: info.id } : SEM_PROJETO;
    } catch (e) {
      if (e instanceof ErroBackup) {
        if (e.codigo === 'espaco') avisar(e.message);
        return { erro: e.message };
      }
      registrar('backup.criar', e);
      return { erro: MENSAGEM_GENERICA };
    }
  });
  dados('backup.listar', Nada, (p) => listarBackups(p.pasta));
  canal('backup.restaurar', IdBackupZ, ({ id }) => emSerie(() => restaurarDoProjeto(id)));
  async function restaurarDoProjeto(id: string): Promise<RespostaAbrirProjeto | Recusa | RecusaReaberta | SemProjeto> {
    const p = atual;
    if (!p) return SEM_PROJETO;
    const recusa = (motivo: string, q: ProjetoAberto = p): Recusa => ({ recusado: true, motivo, pilha: q.pilha.estado(q.banco) });
    let prefs: Preferencias;
    try {
      prefs = lerPreferencias(o.arquivoPreferencias);
    } catch (e) {
      registrar('backup.restaurar', e);
      return recusa(MENSAGEM_GENERICA);
    }
    // o modo administrador e o só leitura foram conferidos em `canal()`; os dois de novo porque a série pode ter
    // esperado uma abertura ou restauração anterior, e o modo pode ter sido desligado nesse meio tempo
    if (!prefs.modoAdministrador) return recusa(MENSAGEM_ADMIN_RESTAURAR);
    const autor = prefs.nome.trim();
    if (!autor) return recusa(MENSAGEM_SEM_NOME);
    if (p.somenteLeitura) return recusa(mensagemSoLeitura(p));
    // recusa antes de fechar o projeto o que já se sabe que não vai dar (id desconhecido, danificado, SHA-256 diferente)
    try {
      await conferirBackup(p.pasta, id);
    } catch (e) {
      if (e instanceof ErroBackup) return recusa(e.message);
      registrar('backup.restaurar', e);
      return recusa(MENSAGEM_GENERICA);
    }
    // para a agenda e espera o backup em andamento sem prazo (a restauração nunca cruza com um backup), fecha o
    // projeto, restaura e reabre (pilha zerada)
    await fecharProjetoAtual();
    await filaBackup;
    let falha: string | null = null;
    try {
      const r = await comTrava(p.pasta, () => restaurarBackup(p.pasta, id, autor));
      if ('recusa' in r) falha = r.recusa;
    } catch (e) {
      if (e instanceof ErroBackup) falha = e.message;
      else {
        registrar('backup.restaurar', e);
        falha = MENSAGEM_GENERICA;
      }
    }
    // o programa está saindo: o projeto não é reaberto (revisão da Tarefa 5, Fable M6)
    if (saida) return SEM_PROJETO;
    // reabre pela sequência de checagens (contrato 3.5, passo 5), com a pilha zerada
    const aberto = await abrirEPreparar(p.idProjeto);
    if (falha === null || 'erro' in aberto || !atual) return aberto;
    // a recusa leva o que a reabertura disse (só leitura, motivo, vídeos): a interface segue o projeto reaberto
    return { ...recusa(falha, atual), reaberto: aberto };
  }
  /** O último evento do banco aberto: número e hash (0 e '' sem eventos). */
  const ultimoComHash = (p: ProjetoAberto) => {
    const l = p.banco.prepare('SELECT n, hash FROM evento ORDER BY n DESC LIMIT 1').get() as { n: number; hash: string } | undefined;
    return { evento: l ? Number(l.n) : 0, hash: l?.hash ?? '' };
  };
  /**
   * `total_changes()` da conexão do projeto: conta toda linha mudada por ela, com ou sem evento (revisão da Tarefa 5,
   * Fable C1). O `VACUUM INTO` dos backups não o move; uma escrita desfeita (um lote recusado) o move, o que só faz a
   * substituição pedir uma conferência nova.
   */
  const mudancasDe = (p: ProjetoAberto) => Number((p.banco.prepare('SELECT total_changes() AS n').get() as { n: number }).n);

  /**
   * `reconstruir.conferir` (contrato 4, v1.9): a conferência nova apaga o banco montado guardado; o trabalho de leitura
   * monta o banco pela origem e pelos eventos da cópia instantânea (feita na conexão do projeto, na pasta do trabalho)
   * numa pasta da conferência, que o principal cria e apaga. Só um resultado substituível (diferença, todos os eventos
   * aplicados, cadeia e `integrity_check` em ordem [C1]) com o projeto ainda aberto guarda o banco montado, com o último
   * evento e o SHA-256 dele, e devolve `idConferencia`.
   */
  async function conferirComOrigem(
    p: ProjetoAberto,
  ): Promise<{ igual: boolean; diferencas: string[]; truncado?: true; idConferencia?: string } | { erro: string }> {
    const geracao = await conferencias.comecar();
    let pasta: string | null = null;
    try {
      pasta = await pastaDaConferencia();
      const destino = join(pasta, NOME_RECONSTRUIDO);
      const entrada: EntradaReconstruir = { pastaProjeto: p.pasta, destino };
      // as mudanças da conexão logo depois da cópia (na mesma volta do laço): o que mudar depois, com ou sem evento,
      // invalida a conferência (revisão da Tarefa 5, Fable C1)
      let mudancas = -1;
      const t = rodarTrabalho<ResultadoConferencia>(TRABALHO_RECONSTRUIR, entrada, {
        rotulo: ROTULO_RECONSTRUIR,
        leitura: true,
        aoProgresso: enviarProgresso,
        preparar: (pastaTrabalho) => {
          // o projeto fechou enquanto o trabalho esperava na fila
          if (atual !== p) throw new ErroCancelado();
          copiaInstantanea(p.banco, join(pastaTrabalho, NOME_COPIA_RECONSTRUIR));
          mudancas = mudancasDe(p);
        },
      });
      const r = await t.resultado;
      // mais de 50 diferenças: a lista vem cortada, com a marca para a interface (revisão, Fable M2 / Opus M-1)
      const resposta = { igual: r.igual, diferencas: r.diferencas, ...(r.truncado ? { truncado: true as const } : {}) };
      if (r.substituivel && r.sha256 !== null && mudancas >= 0 && atual === p) {
        const dados = { projeto: p, pasta, arquivo: destino, evento: r.evento, hash: r.hash, sha256: r.sha256, mudancas };
        pasta = null; // agora é da conferência guardada (ou já foi apagada, se ela ficou velha)
        const id = await conferencias.guardar(geracao, dados);
        if (id) return { ...resposta, idConferencia: id };
      }
      return resposta;
    } catch (e) {
      return falhaDoTrabalho('reconstruir.conferir', e);
    } finally {
      if (pasta) await apagarPastaDaConferencia(pasta);
    }
  }

  /**
   * `reconstruir.substituir` (contrato 4 e 3.5, v1.9; admin): recusa, sem mexer em nada, com a conferência vencida ou de
   * outra, com o último evento mudado desde ela ou com o banco montado diferente do SHA-256 anotado (os dois últimos casos
   * apagam o banco guardado, que não vale mais). Passando, guarda o banco montado como backup `reconstrucao` (protegido,
   * na fila dos backups), confere de novo o último evento e, na mesma volta do laço, fecha o projeto; então restaura o
   * backup pela restauração da seção 3.5 (`antes-restauracao`, linha em `diario/restauracoes.log`) e reabre pelas
   * checagens, com a pilha zerada.
   */
  async function substituirPelaReconstrucao(idConferencia: string): Promise<RespostaAbrirProjeto | Recusa | RecusaReaberta | SemProjeto> {
    const p = atual;
    if (!p) return SEM_PROJETO;
    const recusa = (motivo: string, q: ProjetoAberto = p): Recusa => recusaDoProjeto(motivo, q, atual === q);
    let prefs: Preferencias;
    try {
      prefs = lerPreferencias(o.arquivoPreferencias);
    } catch (e) {
      registrar('reconstruir.substituir', e);
      return recusa(MENSAGEM_GENERICA);
    }
    // o modo administrador e o só leitura foram conferidos em `canal()`; de novo porque a série pode ter esperado
    if (!prefs.modoAdministrador) return recusa(MENSAGEM_ADMIN_CANAL['reconstruir.substituir'] ?? MENSAGEM_GENERICA);
    const autor = prefs.nome.trim();
    if (!autor) return recusa(MENSAGEM_SEM_NOME);
    if (p.somenteLeitura) return recusa(mensagemSoLeitura(p));
    const c = conferencias.conferir(idConferencia, p);
    if ('recusa' in c) return recusa(c.recusa);
    const g = c.guardada;
    // o último evento e também o que muda sem evento (esquemas salvos e apagados; revisão da Tarefa 5, Fable C1)
    const mudou = () => {
      const u = ultimoComHash(p);
      return u.evento !== g.evento || u.hash !== g.hash || mudancasDe(p) !== g.mudancas;
    };
    if (mudou()) {
      await conferencias.descartar();
      return recusa(MENSAGENS_RECONSTRUCAO.projetoMudou);
    }
    // o banco montado não mudou desde a conferência (SHA-256, integridade e último evento), conferido numa thread à parte
    let confere = false;
    try {
      const cc = await conferirCopia(g.arquivo);
      confere = cc.integro && cc.sha256 === g.sha256 && cc.evento === g.evento;
    } catch (e) {
      registrar('reconstruir.substituir', e);
    }
    if (!confere) {
      await conferencias.descartar();
      return recusa(MENSAGENS_RECONSTRUCAO.montadoMudou);
    }
    if (atual !== p) return recusa(MENSAGENS_RECONSTRUCAO.vencida);
    let info: BackupInfo;
    try {
      info = await naFila(() => guardarComoBackup(p.pasta, g.arquivo, 'reconstrucao', g.evento, { sha256: g.sha256 }));
    } catch (e) {
      if (e instanceof ErroBackup) {
        if (e.codigo === 'espaco') avisar(e.message);
        return recusa(e.message);
      }
      registrar('reconstruir.substituir', e);
      return recusa(MENSAGEM_GENERICA);
    }
    // durante as esperas o projeto pode ter fechado, recebido um lote ou mudado sem evento, ou a conferência pode ter
    // saído (uma conferência nova, o prazo; revisão, Fable M1 / Opus M-5): o backup recém-gravado sai e nada muda. As
    // conferências e o fechamento a seguir ficam na mesma volta do laço, sem espera no meio
    const ainda = atual === p ? conferencias.conferir(idConferencia, p) : null;
    if (atual !== p || !ainda || 'recusa' in ainda || mudou()) {
      const motivo = atual !== p ? MENSAGENS_RECONSTRUCAO.vencida : ainda && 'recusa' in ainda ? ainda.recusa : MENSAGENS_RECONSTRUCAO.projetoMudou;
      for (const ext of ['sqlite', 'json'])
        try {
          await removerAssinc(join(p.pasta, 'backups', `${info.id}.${ext}`));
        } catch (e) {
          registrar('reconstruir.substituir', e);
        }
      if (motivo === MENSAGENS_RECONSTRUCAO.projetoMudou) await conferencias.descartar();
      return recusa(motivo);
    }
    // conferido tudo, o projeto fecha nesta mesma volta do laço (`atual` fica vazio antes de qualquer espera): nenhum lote
    // nem esquema entra entre a conferência e a troca. Fechar apaga o banco guardado, que já está em backups/
    await fecharProjetoAtual();
    await filaBackup;
    let falha: string | null = null;
    try {
      const r = await comTrava(p.pasta, () => restaurarBackup(p.pasta, info.id, autor));
      if ('recusa' in r) falha = r.recusa;
    } catch (e) {
      if (e instanceof ErroBackup) falha = e.message;
      else {
        registrar('reconstruir.substituir', e);
        falha = MENSAGEM_GENERICA;
      }
    }
    // o programa está saindo: o projeto não é reaberto (revisão, Fable M6)
    if (saida) return SEM_PROJETO;
    // reabre pela sequência de checagens (contrato 3.5, passo 5), com a pilha zerada
    const aberto = await abrirEPreparar(p.idProjeto);
    if (falha === null || 'erro' in aberto || !atual) return aberto;
    // a recusa leva o que a reabertura disse (só leitura, motivo, vídeos): a interface segue o projeto reaberto
    return { ...recusa(falha, atual), reaberto: aberto };
  }

  dados('backup.exportar', IdBackupZ, async (p, { id }): Promise<{ ok: true } | { erro: string }> => {
    const info = listarBackups(p.pasta).find((b) => b.id === id);
    if (!info) return { erro: 'Backup não encontrado.' };
    // a cópia danificado só vale com o diário ao lado: não se exporta (recusa antes de abrir o diálogo)
    if (info.motivo === 'danificado') return { erro: MENSAGENS_BACKUP.exportarDanificado };
    // o destino segue a regra dos arquivos exportados (contrato 4 e 4.1, v1.9): o gancho de teste ou o diálogo, com o
    // `.sqlite` forçado e a pergunta "Substituir?" quando a extensão forçada leva a um arquivo que já existe
    const destino = await escolherDestino(sanearNome(info.id, 'sqlite'), 'sqlite');
    if (!destino) return { erro: 'cancelado' };
    try {
      // a cópia vai pelo `.parcial`, assíncrona: um arquivo anterior com o mesmo nome fica intacto numa falha
      await exportarBackup(p.pasta, info.id, destino);
      return { ok: true };
    } catch (e) {
      registrar('backup.exportar', e);
      return { erro: e instanceof ErroBackup ? e.message : MENSAGEM_GENERICA };
    }
  });
  canal('backup.escolherPasta', Nada, async (): Promise<{ pasta: string } | { erro: 'cancelado' }> => {
    const r = await dialogos.abrir({ title: 'Pasta de cópias de segurança', properties: ['openDirectory', 'createDirectory'] });
    const pasta = r.filePaths[0];
    if (r.canceled || !pasta) return { erro: 'cancelado' };
    gravarPastaCopias(o.arquivoPreferencias, pasta);
    return { pasta };
  });

  /**
   * Pasta inicial dos diálogos das exportações (contrato 2.4, v1.9): `pastaExportacao`, ou Documentos/Sistemica (criada
   * aqui, para o diálogo poder começar nela). Preferências ilegíveis no disco: sem pasta inicial (só o nome).
   */
  async function pastaDasExportacoes(): Promise<string | null> {
    try {
      const prefs = lerPreferencias(o.arquivoPreferencias);
      const pasta = pastaInicialDoDialogo(prefs, app.getPath('documents'));
      if (prefs.pastaExportacao === null) await mkdir(pasta, { recursive: true });
      return pasta;
    } catch (e) {
      registrar('exportar.pastaInicial', e);
      return null;
    }
  }

  /**
   * Destino de um arquivo exportado: a pasta do gancho de teste (sem pergunta) ou o diálogo de salvar, que começa na pasta
   * das exportações (com a extensão forçada e, se ela levar a um arquivo que já existe, a pergunta de substituir).
   */
  const escolherDestino: EscolherDestino = async (nomeArquivo, formato, filtro) => {
    if (o.exportarPara) return destinoNaPasta(o.exportarPara)(nomeArquivo, formato);
    const inicial = await pastaDasExportacoes();
    const r = await dialogos.salvar({ title: 'Exportar', defaultPath: inicial ? join(inicial, nomeArquivo) : nomeArquivo, filters: [filtro ?? FILTROS[formato]] });
    if (r.canceled || !r.filePath) return null;
    // a extensão forçada pode apontar para um arquivo que o diálogo não perguntou se substitui
    return destinoDoDialogo(r.filePath, formato, async () => {
      const pergunta = {
        type: 'question' as const,
        message: 'Já existe um arquivo com este nome. Substituir?',
        buttons: ['Substituir', 'Cancelar'],
        defaultId: 1,
        cancelId: 1,
      };
      const q = await dialogos.mensagem(pergunta);
      return q.response === 0;
    });
  };
  /** Falha ao gravar vira `{ erro }` (o registro leva só a classe, o código e a mensagem do erro). */
  const exportando = async (nome: string, fn: () => Promise<ResultadoExportar>): Promise<ResultadoExportar> => {
    try {
      return await fn();
    } catch (e) {
      registrar(nome, e);
      return { erro: MENSAGEM_EXPORTAR };
    }
  };
  canal('exportar.tabela', ExportarTabelaZ, (t) => exportando('exportar.tabela', () => exportarTabela(t, escolherDestino)));
  canal('exportar.grafico', ExportarGraficoZ, (g) =>
    exportando('exportar.grafico', () => exportarGrafico(g, escolherDestino, (bytes) => nativeImage.createFromBuffer(bytes))),
  );
  // O diagnóstico (contrato 4, v1.10; E4): com e sem projeto aberto, também em só leitura (o canal é comum e não
  // grava no projeto). O zip é montado antes do diálogo, com as leituras do banco feitas numa volta só (o projeto não
  // fecha no meio); sem projeto aberto, leva a última abertura que falhou nesta sessão e o diário daquele projeto; o
  // destino vem do diálogo de salvar ou do gancho `SISTEMICA_EXPORTAR_PARA`; a gravação é pelo `.parcial`.
  canal('diagnostico.exportar', Nada, async (): Promise<ResultadoExportar> => {
    const agora = new Date();
    let bytes: Uint8Array;
    try {
      // `idProjeto` já passou pela regex de `projeto.abrir`: a pasta fica dentro da raiz
      const falha = ultimaFalhaAbertura && { ...ultimaFalhaAbertura, pasta: resolve(o.raiz, ultimaFalhaAbertura.idProjeto) };
      bytes = await montarDiagnostico({ projeto: atual, agora, ultimaFalhaAbertura: falha });
    } catch (e) {
      registrar('diagnostico.exportar', e);
      return { erro: MENSAGEM_DIAGNOSTICO };
    }
    return exportando('diagnostico.exportar', async () => {
      const destino = await escolherDestino(sanearNome(nomeSugeridoDiagnostico(agora), 'zip'), 'zip', FILTRO_DIAGNOSTICO);
      if (!destino) return { erro: 'cancelado' };
      await gravarBytes(destino, bytes);
      return { ok: true };
    });
  });

  /** Os rótulos (`Laje C0001`) dos alvos que não são linha da tabela mestre (não existem, ou são excluídos). */
  const alvosInexistentes = (p: ProjetoAberto, alvos: { video: VideoId; id: string }[]): string[] => {
    const existem = new Set((p.banco.prepare('SELECT video, id FROM comentario_estado').all() as { video: string; id: string }[]).map((r) => `${r.video}:${r.id}`));
    return alvos.filter((a) => !existem.has(`${a.video}:${a.id}`)).map((a) => `${ROTULO_VIDEO[a.video]} ${a.id}`);
  };

  // A tabela mestre (contrato 2.8 e 4, v1.9): alvo da vista que não existe recusa antes do diálogo (e de novo no
  // trabalho, sobre a cópia); o trabalho de leitura roda na thread sobre a cópia instantânea feita na conexão do projeto
  // (também em só leitura), e o principal grava os bytes pelo `.parcial`. A gravação inteira (o trabalho e o rename) é
  // uma operação longa: a saída a espera e, no prazo, cancela o trabalho.
  dados('exportar.planilha', EntradaPlanilhaZ, async (p, entrada): Promise<ResultadoExportar> => {
    if (entrada.vista) {
      const faltam = alvosInexistentes(p, entrada.vista.alvos);
      if (faltam.length > 0) return { erro: mensagemVistaInexistente(faltam) };
    }
    const nome = sanearNome(nomeSugeridoPlanilha(new Date(), ultimoEvento(p.banco), !!entrada.vista), entrada.formato);
    // em que passo a falha aconteceu: no trabalho (resposta da thread) ou ao gravar o arquivo
    const passo: { fase: 'diálogo' | 'trabalho' | 'gravação' } = { fase: 'diálogo' };
    let id: string | null = null;
    let recusa: string | null = null;
    try {
      const destino = await escolherDestino(nome, entrada.formato, entrada.formato === 'csv' && entrada.separador === ',' ? FILTRO_CSV_VIRGULA : undefined);
      if (!destino) return { erro: 'cancelado' };
      await gravarComParcial(
        destino,
        async (parcial) => {
          passo.fase = 'trabalho';
          const t = rodarTrabalho<Uint8Array | { recusa: string }>(TRABALHO_PLANILHA, entrada, {
            rotulo: ROTULO_PLANILHA,
            leitura: true,
            aoProgresso: enviarProgresso,
            preparar: (pasta) => {
              // o projeto fechou enquanto o trabalho esperava na fila
              if (atual !== p) throw new ErroCancelado();
              copiaInstantanea(p.banco, join(pasta, NOME_COPIA));
            },
          });
          id = t.id;
          const r = await t.resultado;
          if (!(r instanceof Uint8Array)) {
            recusa = r.recusa;
            throw new Error('recusa do trabalho');
          }
          passo.fase = 'gravação';
          await writeFile(parcial, r);
        },
        { cancelar: () => void (id && cancelarTrabalho(id)) },
      );
      return { ok: true };
    } catch (e) {
      if (recusa !== null) return { erro: recusa };
      if (passo.fase === 'trabalho') return falhaDoTrabalho('exportar.planilha', e);
      registrar('exportar.planilha', e);
      return { erro: MENSAGEM_EXPORTAR };
    }
  });

  // O QDPX para o ATLAS.ti (contrato 2.10 e 4, v1.9), como a tabela mestre: o trabalho de leitura roda na thread sobre a
  // cópia instantânea feita na conexão do projeto (também em só leitura) e o principal grava os bytes pelo `.parcial`. A
  // gravação inteira (o trabalho e o rename) é uma operação longa. O canal não recebe nada. Uma recusa da exportação
  // (id de código reservado, dois códigos com o mesmo nome, GUID repetido) volta da thread como dado e vira `{ erro }`.
  dados('exportar.qdpx', Nada, async (p): Promise<ResultadoExportar> => {
    const nome = sanearNome(nomeSugeridoQdpx(new Date(), ultimoEvento(p.banco)), 'qdpx');
    // em que passo a falha aconteceu: no trabalho (resposta da thread) ou ao gravar o arquivo
    const passo: { fase: 'diálogo' | 'trabalho' | 'gravação' } = { fase: 'diálogo' };
    let id: string | null = null;
    let recusa: string | null = null;
    try {
      const destino = await escolherDestino(nome, 'qdpx');
      if (!destino) return { erro: 'cancelado' };
      await gravarComParcial(
        destino,
        async (parcial) => {
          passo.fase = 'trabalho';
          const t = rodarTrabalho<Uint8Array | { recusa: string }>(TRABALHO_QDPX, { exportadoEm: new Date().toISOString() }, {
            rotulo: ROTULO_QDPX,
            leitura: true,
            aoProgresso: enviarProgresso,
            preparar: (pasta) => {
              // o projeto fechou enquanto o trabalho esperava na fila
              if (atual !== p) throw new ErroCancelado();
              copiaInstantanea(p.banco, join(pasta, NOME_COPIA_QDPX));
            },
          });
          id = t.id;
          const r = await t.resultado;
          if (!(r instanceof Uint8Array)) {
            recusa = r.recusa;
            throw new Error('recusa do trabalho');
          }
          passo.fase = 'gravação';
          await writeFile(parcial, r);
        },
        { cancelar: () => void (id && cancelarTrabalho(id)) },
      );
      return { ok: true };
    } catch (e) {
      if (recusa !== null) return { erro: recusa };
      if (passo.fase === 'trabalho') return falhaDoTrabalho('exportar.qdpx', e);
      registrar('exportar.qdpx', e);
      return { erro: MENSAGEM_EXPORTAR };
    }
  });

  /** Códigos de sistema de um `.parcial` que não se cria ou não se grava na pasta escolhida (sem permissão, pasta que sumiu). */
  const ERROS_DE_ARQUIVO = new Set(['EPERM', 'EACCES', 'EROFS', 'ENOENT', 'ENOTDIR', 'EISDIR', 'EEXIST', 'EBUSY', 'ENAMETOOLONG', 'EIO']);

  /**
   * Falha do trabalho do pacote: registrada como as dos outros trabalhos (`falhaDoTrabalho`); disco cheio (na cópia
   * instantânea, no principal, ou no zip, na thread, que só manda o código) e erro de sistema ao gravar ganham as
   * mensagens próprias, sem texto de comentário.
   */
  function falhaDoPacote(e: unknown): { erro: string } {
    const r = falhaDoTrabalho('projeto.exportarPacote', e);
    if (e instanceof ErroCancelado || e instanceof ErroPrazo) return r;
    const x = e as { code?: unknown; errcode?: unknown } | null;
    if (x?.code === 'ENOSPC' || (typeof x?.errcode === 'number' && (x.errcode & 0xff) === 13)) return { erro: MENSAGEM_PACOTE_ESPACO };
    // um arquivo do projeto que não se lê não é culpa da pasta escolhida (revisão dos Steps 1 a 3, M3)
    if (x?.code === 'ELEITURA') return { erro: MENSAGEM_PACOTE_LEITURA };
    if (typeof x?.code === 'string' && ERROS_DE_ARQUIVO.has(x.code)) return { erro: MENSAGEM_EXPORTAR };
    return r;
  }

  // O pacote do projeto (contrato 1.5 e 4, v1.9; D4 = A): com os vídeos, os dois têm de estar disponíveis (conferido
  // antes do diálogo); o trabalho de leitura roda na thread sobre a cópia instantânea feita na conexão do projeto (também
  // em só leitura) e grava o zip em fluxo no `.parcial` que o principal passa; o principal dá o nome final. A gravação
  // inteira (o trabalho e o rename) é uma operação longa: a saída a espera e, no prazo, cancela o trabalho.
  dados('projeto.exportarPacote', ExportarPacoteZ, async (p, { comVideos }): Promise<ResultadoExportar> => {
    if (comVideos) {
      const falta = (['L', 'E'] as const).find((v) => !p.videoDisponivel[v]);
      if (falta) return { erro: mensagemVideoIndisponivel(falta) };
    }
    const agora = new Date();
    const nome = sanearNome(nomeSugeridoPacote(agora, ultimoEvento(p.banco), comVideos), 'zip');
    // em que passo a falha aconteceu: no trabalho (a thread e a cópia) ou ao dar o nome final
    const passo: { fase: 'diálogo' | 'trabalho' | 'gravação' } = { fase: 'diálogo' };
    let id: string | null = null;
    let recusa: string | null = null;
    try {
      const destino = await escolherDestino(nome, 'zip');
      if (!destino) return { erro: 'cancelado' };
      await gravarComParcial(
        destino,
        async (parcial) => {
          passo.fase = 'trabalho';
          const entrada: EntradaTrabalhoPacote = { pastaProjeto: p.pasta, destinoParcial: parcial, comVideos, versao: app.getVersion(), exportadoEm: agora.toISOString() };
          const t = rodarTrabalho<ResultadoPacote>(TRABALHO_PACOTE, entrada, {
            rotulo: ROTULO_PACOTE,
            leitura: true,
            aoProgresso: enviarProgresso,
            preparar: (pasta) => {
              // o projeto fechou enquanto o trabalho esperava na fila
              if (atual !== p) throw new ErroCancelado();
              copiaInstantanea(p.banco, join(pasta, NOME_COPIA_PACOTE));
            },
          });
          id = t.id;
          const r = await t.resultado;
          if ('recusa' in r) {
            recusa = r.recusa;
            throw new Error('recusa do trabalho');
          }
          passo.fase = 'gravação';
        },
        { cancelar: () => void (id && cancelarTrabalho(id)) },
      );
      return { ok: true };
    } catch (e) {
      if (recusa !== null) return { erro: recusa };
      if (passo.fase === 'trabalho') return falhaDoPacote(e);
      registrar('projeto.exportarPacote', e);
      return { erro: MENSAGEM_EXPORTAR };
    }
  });
  dados('projeto.tamanhoPacote', Nada, (p) => tamanhoDoPacote(p.pasta, p.videoDisponivel));

  // A pasta inicial dos diálogos das exportações (contrato 2.4, v1.9): o diálogo de pasta do principal, ou `{ padrao:
  // true }` para voltar a Documentos/Sistemica, sem diálogo.
  canal('exportar.escolherPasta', EscolherPastaExportacaoZ, async (e): Promise<{ pasta: string | null } | { erro: 'cancelado' }> => {
    if (e?.padrao) {
      gravarPastaExportacao(o.arquivoPreferencias, null);
      return { pasta: null };
    }
    const inicial = await pastaDasExportacoes();
    const r = await dialogos.abrir({ title: 'Pasta das exportações', properties: ['openDirectory', 'createDirectory'], ...(inicial ? { defaultPath: inicial } : {}) });
    const pasta = r.filePaths[0];
    if (r.canceled || !pasta) return { erro: 'cancelado' };
    gravarPastaExportacao(o.arquivoPreferencias, pasta);
    return { pasta };
  });

  // Importar a planilha (contrato 2.9 e 4, v1.9). `importar.analisar` (admin; recusado em só leitura em `canal()`): o
  // diálogo do principal (ou o gancho) dá o caminho. No preparo do trabalho, a cópia instantânea e então um processo
  // isolado lê o arquivo [I7] e grava as células na pasta do trabalho (o principal não as lê); a thread compara. Recusa da
  // análise (marca, tetos, zip ou XML hostil) e falha (o processo isolado que cai, sem memória ou abortado; a thread;
  // prazo; arquivo que não se lê) voltam como `Recusa`, sem texto de comentário; a falha vai para `diario/erros.log` só
  // com a classe e o código [I14]. A análise nova substitui a anterior.
  // (Tarefa 9) O QDPX devolvido pelo ATLAS.ti segue o mesmo caminho, com a leitura isolada do QDPX (contrato 2.10).
  dados('importar.analisar', EntradaImportarAnalisarZ, async (p, { formato }): Promise<AnaliseImportacao | Recusa | { erro: 'cancelado' } | SemProjeto> => {
    const recusa = (motivo: string): Recusa => recusaDoProjeto(motivo, p, atual === p);
    const qdpx = formato === 'qdpx';
    let caminho = o.importarDe;
    if (!caminho) {
      const r = await dialogos.abrir(
        qdpx
          ? { title: 'Importar o QDPX', filters: [{ name: 'Projeto do ATLAS.ti (QDPX)', extensions: ['qdpx'] }], properties: ['openFile'] }
          : { title: 'Importar a planilha', filters: [{ name: 'Planilha do Excel', extensions: ['xlsx'] }], properties: ['openFile'] },
      );
      if (r.canceled || !r.filePaths[0]) return { erro: 'cancelado' };
      caminho = r.filePaths[0];
    }
    if (atual !== p) return SEM_PROJETO; // o projeto fechou com o diálogo aberto
    const geracao = sessaoImportacao.comecar();
    try {
      const arquivo = caminho;
      const entrada: EntradaTrabalhoAnalisar = { formato, nomeArquivo: basename(arquivo), pastaProjeto: p.pasta };
      const t = rodarTrabalho<AnaliseGuardada | { recusa: string }>(TRABALHO_ANALISAR, entrada, {
        rotulo: qdpx ? ROTULO_ANALISAR_QDPX : ROTULO_ANALISAR,
        leitura: true,
        aoProgresso: enviarProgresso,
        preparar: async (pasta, ctx) => {
          // o projeto fechou enquanto o trabalho esperava na fila
          if (atual !== p) throw new ErroCancelado();
          copiaInstantanea(p.banco, join(pasta, NOME_COPIA_IMPORTAR));
          // o arquivo é lido num processo à parte; o progresso dele (com total) já vem depois da cópia
          await rodarIsolado(qdpx ? TAREFA_LER_QDPX : TAREFA_LER_XLSX, { caminhoArquivo: arquivo, destino: join(pasta, NOME_LIDA_IMPORTAR), idProjeto: p.idProjeto }, {
            progresso: ctx.progresso,
            aoCancelar: ctx.aoCancelar,
          });
        },
      });
      const r = await t.resultado;
      if ('recusa' in r) return recusa(r.recusa);
      return sessaoImportacao.guardar(geracao, p, r) ?? recusa(MENSAGENS_IMPORTAR.outraAnalise);
    } catch (e) {
      if (e instanceof ErroCancelado) return { erro: 'cancelado' };
      // registra só a classe e o código (no console e em diario/erros.log)
      const falha = falhaDoTrabalho('importar.analisar', e);
      const code = (e as { code?: unknown } | null)?.code;
      if (typeof code === 'string' && CODIGOS_INSEGURO.has(code)) return recusa(MENSAGENS_IMPORTAR.inseguro);
      if (typeof code === 'string' && CODIGOS_ILEGIVEL.has(code)) return recusa(qdpx ? MENSAGENS_IMPORTAR.ilegivelQdpx : MENSAGENS_IMPORTAR.ilegivel);
      if (typeof code === 'string' && CODIGOS_ARQUIVO.has(code)) return recusa(MENSAGENS_IMPORTAR.arquivo);
      return recusa(falha.erro);
    }
  });
  // `importar.aplicar` (admin): a análise guardada deste projeto, conferida de novo e aplicada num lote só, um passo de
  // desfazer (`aplicarImportacao`), com o backup `antes-importacao` na fila dos backups; depois de gravar (também com
  // `lote: 0`), a análise é apagada.
  gravacao('importar.aplicar', async (p, ctx, entrada) => {
    const lida = EntradaAplicarZ.safeParse(entrada);
    if (!lida.success) return entradaInvalida('importar.aplicar', p, lida.error);
    const recusa = (motivo: string): Recusa => recusaDoProjeto(motivo, p, atual === p);
    const analise = sessaoImportacao.obter(p, lida.data.idAnalise);
    if (!analise) return recusa(MENSAGENS_IMPORTAR.analiseDesconhecida);
    const r = await aplicarImportacao(p.banco, analise, new Set(lida.data.escolhidos), ctx, {
      criarBackup: async () => {
        try {
          if (!(await naFila(() => backupDoProjeto(p, 'antes-importacao')))) throw new Error('o projeto foi fechado durante o backup');
        } catch (e) {
          if (e instanceof ErroBackup) {
            if (e.codigo === 'espaco') avisar(e.message);
          } else registrar('importar.aplicar', e);
          throw e;
        }
      },
      projetoAberto: () => atual === p,
    });
    if ('recusa' in r) return recusa(r.recusa);
    sessaoImportacao.descartar(lida.data.idAnalise);
    p.pilha.registrar(r.lote, r.descricao, p.banco);
    return { lote: r.lote, avisos: r.avisos, alvos: r.alvos, pilha: p.pilha.estado(p.banco), mudou: r.mudou };
  });
  // `importar.descartar`: apaga a análise guardada (id desconhecido também dá `ok`)
  canal('importar.descartar', EntradaDescartarZ, ({ idAnalise }) => {
    sessaoImportacao.descartar(idAnalise);
    return { ok: true as const };
  });

  // Trabalhos fora da janela (contrato 4, v1.9): o `id` vem no primeiro `tarefa.progresso`
  canal('tarefa.cancelar', CancelarTarefaZ, ({ id }) => ({ ok: cancelarTrabalho(id) }));

  // Canal de teste (contrato 4.1, v1.9): um trabalho que só espera, com progresso e cancelamento cooperativo, sobre uma
  // cópia instantânea do projeto aberto (se houver) na pasta do trabalho; com o gancho `SISTEMICA_EXPORTAR_PARA`, grava
  // devagar no `.parcial` de `teste-lento.txt` dessa pasta, como uma exportação em fluxo. Trabalho de leitura: fechar o
  // projeto o cancela.
  if (o.trabalhoLento) {
    canal('teste.trabalhoLento', TrabalhoLentoZ, async ({ ms }): Promise<{ ok: true } | { erro: string }> => {
      const p = atual;
      let id: string | null = null;
      const rodar = (parcial: string | null) => {
        const t = rodarTrabalho<{ ms: number }>('teste-lento', { ms, parcial }, {
          rotulo: 'Trabalho de teste',
          leitura: true,
          aoProgresso: enviarProgresso,
          preparar: (pasta) => {
            if (p && atual === p) copiaInstantanea(p.banco, join(pasta, 'copia.sqlite'));
          },
        });
        id = t.id;
        return t.resultado;
      };
      try {
        // a gravação inteira (o trabalho e o rename) é uma operação longa: a saída a espera, e no prazo cancela o trabalho
        if (o.exportarPara)
          await gravarComParcial(join(o.exportarPara, 'teste-lento.txt'), async (parcial) => void (await rodar(parcial)), {
            cancelar: () => void (id && cancelarTrabalho(id)),
          });
        else await rodar(null);
        return { ok: true };
      } catch (e) {
        return falhaDoTrabalho('teste.trabalhoLento', e);
      }
    });
  }

  canal('app.prontoParaFechar', Nada, () => {
    aoFicarPronto?.();
  });

  return {
    fecharProjetoAtual,
    encerrar,
    renovarTrava,
    descarregar(janela) {
      return new Promise<void>((pronto) => {
        const fim = () => {
          clearTimeout(relogio);
          if (aoFicarPronto === fim) aoFicarPronto = null;
          pronto();
        };
        const relogio = setTimeout(fim, PRAZO_DESCARGA_MS);
        aoFicarPronto = fim;
        try {
          if (janela.isDestroyed() || janela.webContents.isCrashed()) fim();
          else janela.webContents.send('app.antesDeFechar');
        } catch {
          fim();
        }
      });
    },
  };
}
