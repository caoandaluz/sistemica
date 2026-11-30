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
import { app, dialog, ipcMain, nativeImage, shell, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { AlvoZ, EntradaLoteZ } from '../compartilhado/operacoes';
import { ROTULO_VIDEO } from '../compartilhado/rotulos';
import type {
  BackupInfo, MotivoBackup, Preferencias, Recusa, RespostaAbrirProjeto, ResultadoDesfazer, ResultadoExportar, ResultadoLote, Segmento, SemProjeto,
  VideoId,
} from '../compartilhado/tipos';
import { SUGESTAO_ATORES } from '../origem/atores-sugestao';
import { ESQUEMA_PROPOSTO } from '../origem/esquema-proposta';
import { AgendaBackup } from './backup/agenda';
import {
  conferirBackup, criarBackup, ErroBackup, exportarBackup, ID_BACKUP, limparSobras, listarBackups, MENSAGENS_BACKUP, restaurarBackup, ultimoEvento,
} from './backup/backups';
import { gravarNaAbertura } from './db/abertura';
import { classificarAtor, listarAtores, type MapaSugestao } from './db/atores';
import { RESPOSTAS_CONFERIDAS } from './db/conferidas';
import { codigosComContagem, ficha, historicoDoAlvo, linhasTabela, revisadosHoje } from './db/consultas';
import { apagarEsquema, ativarEsquema, ErroBackupEsquema, esquemaAtivo, listarEsquemas, salvarEsquema } from './db/esquemas';
import { aplicarLote, ErroOperacao, ErroPermissao, type Contexto } from './db/motor';
import { criarPonto, listarPontos, MENSAGEM_ADMIN_PONTO, restaurarPonto } from './db/pontos';
import { conferirReconstrucao } from './db/reconstruir';
import { membrosDoGrupo, responderGrupo, resumoGrupos, todasConferidas } from './db/verificar';
import {
  destinoDoDialogo, destinoNaPasta, exportarGrafico, ExportarGraficoZ, exportarTabela, ExportarTabelaZ, FILTROS, type EscolherDestino,
} from './exportar/canais';
import { ErroPreferencia, gravarPastaCopias, gravarPreferencias, lerPreferencias, mudarPreferencia, PreferenciasZ } from './preferencias';
import type { PreparoEmbutido } from './projeto/embutido';
import { instalarPacote } from './projeto/pacote';
import { classificarErroAbertura } from './projeto/checagens';
import { pastaEmNuvem } from './projeto/nuvem';
import { abrirComMigracao, fecharProjeto, listarProjetos, type ErroAbertura, type ProjetoAberto } from './projeto/projetos';
import { adquirirTrava, RENOVAR_TRAVA_MS } from './projeto/trava';
import { provaBanco } from './prova';
import { recusaDoProjeto } from './recusa';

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
   * pasta que substitui o diálogo de `exportar.tabela` e `exportar.grafico`.
   */
  exportarPara?: string | undefined;
};

export const MENSAGEM_GENERICA = 'Não foi possível concluir a ação.';
export const MENSAGEM_EXPORTAR = 'Não foi possível gravar o arquivo exportado. Confira a pasta escolhida e tente de novo.';
export const MENSAGEM_SEM_NOME = 'Informe seu nome em Configurações.';
export const MENSAGEM_ADMIN_RESTAURAR = 'Ligue o modo administrador em Configurações para restaurar um backup.';
const MENSAGEM_SO_LEITURA_BACKUP = 'Este projeto está aberto só para leitura: nada é gravado na pasta dele.';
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
const ResponderZ = z.object({ grupo: IdGrupo, resposta: z.union([z.literal('sim'), z.literal('nao'), z.null()]) }).strict();
// o nome do ponto (1 a 120 caracteres depois do trim) é conferido em criarPonto; aqui só um teto para a entrada
const CriarPontoZ = z.object({ nome: z.string().max(10_000) }).strict();
const RestaurarPontoZ = z.object({ id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).strict();
const IdEsquema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
// o conteúdo (zod estrito e conferido com o livro) é validado em salvarEsquema
const SalvarEsquemaZ = z.object({ id: IdEsquema.optional(), conteudo: z.unknown() }).strict();
const ApagarEsquemaZ = z.object({ id: IdEsquema }).strict();
const AtivarEsquemaZ = z.object({ id: z.union([IdEsquema, z.null()]) }).strict();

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
   * Fecha o projeto aberto: para a agenda de backups, espera o backup em andamento e fecha o banco. Sem `prazoMs`, a
   * espera não tem limite (abrir outro projeto, restaurar); ao sair, o principal passa `PRAZO_BACKUP_MS`.
   */
  fecharProjetoAtual(prazoMs?: number): Promise<void>;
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
  let relogioTrava: ReturnType<typeof setInterval> | null = null;
  const sugestao: MapaSugestao = o.sugestaoAtores ?? SUGESTAO_ATORES;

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

  function naFila<T>(fn: () => Promise<T>): Promise<T> {
    const r = filaBackup.then(fn, fn);
    filaBackup = r.then(
      () => undefined,
      () => undefined,
    );
    return r;
  }

  // abrir e restaurar não se cruzam: no meio de uma restauração o projeto está fechado, e uma abertura pegaria o
  // banco que a restauração vai substituir
  let serieAbertura: Promise<unknown> = Promise.resolve();
  function emSerie<T>(fn: () => Promise<T>): Promise<T> {
    const r = serieAbertura.then(fn, fn);
    serieAbertura = r.then(
      () => undefined,
      () => undefined,
    );
    return r;
  }

  /** Backup do projeto `p` se ele ainda for o aberto para escrita (pode ter fechado enquanto esperava na fila). */
  async function backupDoProjeto(p: ProjetoAberto, motivo: MotivoBackup): Promise<BackupInfo | null> {
    if (atual !== p || p.somenteLeitura) return null;
    const r = await criarBackup(p.banco, p.pasta, motivo, { pastaCopias: pastaCopiasAtual(), idProjeto: p.idProjeto });
    if (atual === p) eventoDoUltimoBackup = Math.max(eventoDoUltimoBackup, r.info.evento);
    if (r.avisoEspelho) avisar(r.avisoEspelho);
    return r.info;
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

  /** Renova a trava do projeto aberto; falha (disco) ou trava tomada por outro só vão para o registro. */
  function renovarTrava(): void {
    const p = atual;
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
  }

  function iniciarTrava(p: ProjetoAberto): void {
    pararTrava();
    if (!p.trava) return;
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
    pararTrava();
    const ag = agenda;
    agenda = null;
    if (!p) return;
    // o backup em andamento termina antes de o banco fechar; só a saída do programa tem prazo (10 s), depois do qual
    // fecha do mesmo jeito
    const espera = Promise.all([ag ? ag.parar() : undefined, filaBackup]);
    if (prazoMs === undefined) await espera;
    else await comPrazo(espera, prazoMs);
    try {
      fecharProjeto(p);
    } catch (e) {
      registrar('projeto.fechar', e);
    }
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

  function canal<E>(nome: string, esquema: z.ZodType<E>, fn: (entrada: E) => unknown): void {
    ipcMain.handle(nome, async (e, entrada: unknown) => {
      if (o.contarChamadas) chamadas[nome] = (chamadas[nome] ?? 0) + 1;
      if (!remetenteValido(e, o.janela(), o.origemDev)) throw new Error('remetente recusado');
      const lida = esquema.safeParse(entrada);
      if (!lida.success) {
        console.error(`[${nome}] entrada inválida em ${lida.error.issues.map((i) => i.path.join('.') || '(raiz)').join(', ')}`);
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

  type SaidaGravacao = ResultadoLote | ResultadoDesfazer | Recusa | { id: number };
  /** Canal que grava: projeto aberto, não só leitura, com nome; toda falha vira `Recusa`, com a pilha. */
  function gravacao(nome: string, fn: (p: ProjetoAberto, ctx: Contexto, entrada: unknown) => SaidaGravacao | Promise<SaidaGravacao>): void {
    canal(nome, z.unknown(), async (entrada): Promise<SaidaGravacao | SemProjeto> => {
      const p = atual;
      if (!p) return SEM_PROJETO;
      // a pilha só se o projeto ainda é o aberto: um canal que esperou (backup) pode terminar com ele fechado
      const recusa = (motivo: string): Recusa => recusaDoProjeto(motivo, p, atual === p);
      if (p.somenteLeitura) return recusa(p.motivo ? `Este projeto está aberto só para leitura: ${p.motivo}` : 'Este projeto está aberto só para leitura.');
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
      mudarPreferencia(o.arquivoPreferencias, chave, valor);
    } catch (e) {
      // valor fora do esquema: a mensagem só tem o nome da preferência; erro de disco vira a mensagem genérica
      if (e instanceof ErroPreferencia) throw new ErroOperacao(e.message);
      throw e;
    }
  });

  canal('projeto.abrirPacote', Nada, async () => {
    let zip = o.pacoteDeTeste;
    if (!zip) {
      const j = o.janela();
      const opcoes = { title: 'Abrir pacote do projeto', filters: [{ name: 'Pacote do Sistemica', extensions: ['zip'] }], properties: ['openFile' as const] };
      const r = j ? await dialog.showOpenDialog(j, opcoes) : await dialog.showOpenDialog(opcoes);
      if (r.canceled || !r.filePaths[0]) return { erro: 'cancelado' };
      zip = r.filePaths[0];
    }
    try {
      return await instalarPacote(zip, o.raiz, o.criarBanco ? { criarBanco: o.criarBanco } : {});
    } catch (e) {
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
  // as diferenças podem citar trechos de comentário: só voltam à interface, nunca vão para o registro
  dados('reconstruir.conferir', Nada, (p) => conferirReconstrucao(p.pasta, p.banco));

  gravacao('lote.aplicar', (p, ctx, entrada) => {
    const lida = EntradaLoteZ.safeParse(entrada);
    if (!lida.success) {
      console.error(`[lote.aplicar] entrada inválida em ${lida.error.issues.map((i) => i.path.join('.') || '(raiz)').join(', ')}`);
      return { recusado: true, motivo: 'A ação pedida não está num formato válido.', pilha: p.pilha.estado(p.banco) };
    }
    const r = aplicarLote(p.banco, lida.data, ctx);
    p.pilha.registrar(r.lote, lida.data.descricao, p.banco);
    return { ...r, pilha: p.pilha.estado(p.banco) };
  });
  for (const nome of ['desfazer', 'refazer'] as const) {
    gravacao(nome, (p, ctx, entrada) => {
      if (entrada !== undefined) return { recusado: true, motivo: 'A ação pedida não está num formato válido.', pilha: p.pilha.estado(p.banco) };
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
    if (!lida.success) {
      console.error(`[verificar.responder] entrada inválida em ${lida.error.issues.map((i) => i.path.join('.') || '(raiz)').join(', ')}`);
      return { recusado: true, motivo: 'A ação pedida não está num formato válido.', pilha: p.pilha.estado(p.banco) };
    }
    let r: ReturnType<typeof responderGrupo>;
    try {
      r = responderGrupo(p.banco, lida.data.grupo, lida.data.resposta, ctx, conferidasDe(p));
    } catch (e) {
      // grupo não conferido, sem respostas ou conflito nos inversos: a mensagem do motor já é a frase para a interface
      if (e instanceof ErroOperacao) return { recusado: true, motivo: curto(e.message), pilha: p.pilha.estado(p.banco) };
      throw e;
    }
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
  const entradaInvalida = (nome: string, p: ProjetoAberto, erro: z.ZodError): Recusa => {
    console.error(`[${nome}] entrada inválida em ${erro.issues.map((i) => i.path.join('.') || '(raiz)').join(', ')}`);
    return { recusado: true, motivo: 'A ação pedida não está num formato válido.', pilha: p.pilha.estado(p.banco) };
  };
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
  gravacao('ponto.restaurar', (p, ctx, entrada) => {
    const lida = RestaurarPontoZ.safeParse(entrada);
    if (!lida.success) return entradaInvalida('ponto.restaurar', p, lida.error);
    if (!ctx.admin) return { recusado: true, motivo: MENSAGEM_ADMIN_PONTO, pilha: p.pilha.estado(p.banco) };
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
  /** Canal que muda uma tabela fora do registro: projeto aberto, não só leitura; recusa do motor vira `Recusa`. */
  function edicao<E, S>(nome: string, esquema: z.ZodType<E>, fn: (p: ProjetoAberto, entrada: E) => S): void {
    canal(nome, z.unknown(), (entrada): S | Recusa | SemProjeto => {
      const p = atual;
      if (!p) return SEM_PROJETO;
      const recusa = (motivo: string): Recusa => ({ recusado: true, motivo, pilha: p.pilha.estado(p.banco) });
      if (p.somenteLeitura) return recusa(p.motivo ? `Este projeto está aberto só para leitura: ${p.motivo}` : 'Este projeto está aberto só para leitura.');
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
  canal('backup.criar', Nada, async (): Promise<{ ok: true; id: string } | { erro: string }> => {
    const p = atual;
    if (!p) return SEM_PROJETO;
    if (p.somenteLeitura) return { erro: MENSAGEM_SO_LEITURA_BACKUP };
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
  async function restaurarDoProjeto(id: string): Promise<RespostaAbrirProjeto | Recusa | SemProjeto> {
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
    if (!prefs.modoAdministrador) return recusa(MENSAGEM_ADMIN_RESTAURAR);
    const autor = prefs.nome.trim();
    if (!autor) return recusa(MENSAGEM_SEM_NOME);
    if (p.somenteLeitura) return recusa(MENSAGEM_SO_LEITURA_BACKUP);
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
    // reabre pela sequência de checagens (contrato 3.5, passo 5), com a pilha zerada
    const aberto = await abrirEPreparar(p.idProjeto);
    if (falha === null || 'erro' in aberto || !atual) return aberto;
    return recusa(falha, atual);
  }
  dados('backup.exportar', IdBackupZ, async (p, { id }): Promise<{ ok: true } | { erro: string }> => {
    const info = listarBackups(p.pasta).find((b) => b.id === id);
    if (!info) return { erro: 'Backup não encontrado.' };
    // a cópia danificado só vale com o diário ao lado: não se exporta (recusa antes de abrir o diálogo)
    if (info.motivo === 'danificado') return { erro: MENSAGENS_BACKUP.exportarDanificado };
    const j = o.janela();
    const opcoes = { title: 'Exportar backup', defaultPath: `${info.id}.sqlite`, filters: [{ name: 'Banco do Sistemica', extensions: ['sqlite'] }] };
    const r = j ? await dialog.showSaveDialog(j, opcoes) : await dialog.showSaveDialog(opcoes);
    if (r.canceled || !r.filePath) return { erro: 'cancelado' };
    try {
      exportarBackup(p.pasta, info.id, r.filePath);
      return { ok: true };
    } catch (e) {
      registrar('backup.exportar', e);
      return { erro: e instanceof ErroBackup ? e.message : MENSAGEM_GENERICA };
    }
  });
  canal('backup.escolherPasta', Nada, async (): Promise<{ pasta: string } | { erro: 'cancelado' }> => {
    const j = o.janela();
    const opcoes = { title: 'Pasta de cópias de segurança', properties: ['openDirectory' as const, 'createDirectory' as const] };
    const r = j ? await dialog.showOpenDialog(j, opcoes) : await dialog.showOpenDialog(opcoes);
    const pasta = r.filePaths[0];
    if (r.canceled || !pasta) return { erro: 'cancelado' };
    gravarPastaCopias(o.arquivoPreferencias, pasta);
    return { pasta };
  });

  /**
   * Destino de um arquivo exportado: a pasta do gancho de teste (sem pergunta) ou o diálogo de salvar (com a extensão
   * forçada e, se ela levar a um arquivo que já existe, a pergunta de substituir).
   */
  const escolherDestino: EscolherDestino = async (nomeArquivo, formato) => {
    if (o.exportarPara) return destinoNaPasta(o.exportarPara)(nomeArquivo, formato);
    const j = o.janela();
    const opcoes = { title: 'Exportar', defaultPath: nomeArquivo, filters: [FILTROS[formato]] };
    const r = j ? await dialog.showSaveDialog(j, opcoes) : await dialog.showSaveDialog(opcoes);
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
      const q = j ? await dialog.showMessageBox(j, pergunta) : await dialog.showMessageBox(pergunta);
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

  canal('app.prontoParaFechar', Nada, () => {
    aoFicarPronto?.();
  });

  return {
    fecharProjetoAtual,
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
