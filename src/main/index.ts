import { app, BrowserWindow, Menu, powerMonitor, protocol, session, utilityProcess } from 'electron';
import { join, resolve } from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { usarTrabalhadorBackup } from './backup/backups';
import trabalhadorBackup from './backup/trabalhador-backup?modulePath';
import { MapaSugestaoZ, type MapaSugestao } from './db/atores';
import { lerGanchoConferidas } from './db/conferidas';
import { criarBancoDaOrigem } from './db/criar';
import { criadorEmTrabalhador } from './db/criar-em-trabalhador';
import trabalhadorCriarBanco from './db/criar-trabalhador?modulePath';
import { executarFumaca, ID_VIDEO_FUMACA, lerOpcoesFumaca, prepararFumaca } from './fumaca';
import { chamadas, PRAZO_BACKUP_MS, registrarCanais, remetenteValido, type Canais } from './ipc';
import { modeloDoMenu } from './menu';
import { fluxosAbertos, registrarMidia } from './midia-registro';
import { prepararEmbutido } from './projeto/embutido';
import { montarTrazidoNaThread } from './projeto/bancoTrazido-na-thread';
import { instalarPacote, varrerInstalacoes } from './projeto/pacote';
import { dadosAppDeTeste, raizProjetos } from './projeto/raiz';
import { faixasServidas, ligarRegistroDeFaixas, tratarPedido } from './protocolo';
import { aplicarSeguranca, bloquearNavegacao, canceladas, opcoesJanela } from './seguranca';
import { configurarTrabalhos, esperarThreadsPresas } from './trabalho/fila';
import { configurarIsolado, type IniciarIsolado } from './trabalho/isolado';
import leitorIsolado from './trabalho/isolado-filho?modulePath';
import { varrerTemporarios } from './trabalho/temporarios';
import trabalhadorTrabalhos from './trabalho/trabalhador?modulePath';
import trabalhadorDeTeste from './trabalho/trabalhador-teste?modulePath';

// ganchos de teste só fora do instalador (revisão, achado 7)
const TESTE = !app.isPackaged && process.env.SISTEMICA_TESTE === '1';
// SISTEMICA_DADOS_APP (contrato 4.1) troca userData e a raiz dos projetos; antes do ready e da trava de instância única
const DADOS_TESTE = dadosAppDeTeste(process.env, app.isPackaged);
if (DADOS_TESTE) app.setPath('userData', DADOS_TESTE);
// servidor do electron-vite: só na build de desenvolvimento
const ORIGEM_DEV = !app.isPackaged && process.env.ELECTRON_RENDERER_URL ? process.env.ELECTRON_RENDERER_URL : undefined;

// no instalador, nada de porta de depuração remota (nenhum fusível cobre isso; revisão, achado 9)
if (app.isPackaged && (app.commandLine.hasSwitch('remote-debugging-port') || app.commandLine.hasSwitch('remote-debugging-pipe'))) {
  app.exit(1);
}

// reforço: nenhum nome de host resolve (o app não usa rede)
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
app.enableSandbox();

protocol.registerSchemesAsPrivileged([
  { scheme: 'sistemica', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } },
]);

let janela: BrowserWindow | null = null;

/** Resolução da medida do atraso do laço (gancho `__sistemicaAtrasoLaco`). */
const RESOLUCAO_LACO_MS = 10;

if (TESTE) {
  // atraso máximo do laço de eventos do principal desde a última leitura (contrato 4.1, v1.9): o histograma mede o
  // intervalo entre as batidas de um relógio de 10 ms, então o atraso é o maior intervalo menos a resolução; ler zera
  const laco = monitorEventLoopDelay({ resolution: RESOLUCAO_LACO_MS });
  laco.enable();
  Object.defineProperty(globalThis, '__sistemicaAtrasoLaco', {
    configurable: true,
    get() {
      const ms = laco.count > 0 ? Math.max(0, laco.max / 1e6 - RESOLUCAO_LACO_MS) : 0;
      laco.reset();
      return Math.round(ms * 10) / 10;
    },
  });
  // ganchos só para os testes de ponta a ponta (lidos por app.evaluate)
  Object.assign(globalThis, {
    __sistemicaCanceladas: canceladas,
    __sistemicaFaixas: faixasServidas,
    __sistemicaFluxos: fluxosAbertos,
    __sistemicaChamadas: chamadas,
    // o teste do subquadro monta o evento com os quadros reais da janela
    __sistemicaRemetenteValido: (e: Parameters<typeof remetenteValido>[0]) => remetenteValido(e, janela, ORIGEM_DEV),
  });
  ligarRegistroDeFaixas();
  // SISTEMICA_MIDIA="T=C:\caminho\a.mp4;E=..." registra vídeos de prova
  for (const par of (process.env.SISTEMICA_MIDIA ?? '').split(';').filter(Boolean)) {
    const i = par.indexOf('=');
    try {
      registrarMidia(par.slice(0, i), par.slice(i + 1));
    } catch (e) {
      console.error('SISTEMICA_MIDIA inválido:', String(e));
    }
  }
}
const FUMACA = lerOpcoesFumaca(process.argv);
if (FUMACA) prepararFumaca(FUMACA);
const VIDEO_PROVA = FUMACA ? ID_VIDEO_FUMACA : TESTE && /^[A-Za-z0-9_-]{1,32}$/.test(process.env.SISTEMICA_VIDEO ?? '') ? process.env.SISTEMICA_VIDEO : undefined;

/**
 * Gancho de teste `SISTEMICA_CONFERIDAS` (contrato 4.1, v1.6): `grupo=sha256,grupo=sha256` ou `*`; só com
 * `SISTEMICA_TESTE=1` e fora do instalador (no instalador vale sempre `RESPOSTAS_CONFERIDAS`).
 */
function conferidasDeTeste(): ReturnType<typeof lerGanchoConferidas> | undefined {
  const valor = TESTE ? process.env.SISTEMICA_CONFERIDAS : undefined;
  if (!valor) return undefined;
  try {
    return lerGanchoConferidas(valor);
  } catch (e) {
    console.error(e instanceof Error ? e.message : 'SISTEMICA_CONFERIDAS inválido');
    return undefined;
  }
}

/**
 * Gancho de teste `SISTEMICA_SUGESTAO_ATORES` (contrato 4.1, v1.8): um JSON `{ "<ator>": { "pais", "tipo" } }` que
 * substitui `SUGESTAO_ATORES`, para os testes de ponta a ponta usarem atores fictícios; só com `SISTEMICA_TESTE=1` e
 * fora do instalador. Valor que não confere é ignorado (vale a lista embutida).
 */
function sugestaoDeTeste(): MapaSugestao | undefined {
  const valor = TESTE ? process.env.SISTEMICA_SUGESTAO_ATORES : undefined;
  if (!valor) return undefined;
  try {
    return MapaSugestaoZ.parse(JSON.parse(valor));
  } catch {
    console.error('SISTEMICA_SUGESTAO_ATORES inválido; vale a sugestão embutida');
    return undefined;
  }
}

/**
 * Gancho de teste `SISTEMICA_ISOLADO_HEAP_MB` (revisão da Tarefa 7; só com `SISTEMICA_TESTE=1`, fora do instalador): o
 * limite de memória do processo isolado da leitura de arquivos, em MiB (de 32 a 4.096); sem ele, 1.024.
 */
function heapIsoladoDeTeste(): number | undefined {
  const valor = TESTE ? process.env.SISTEMICA_ISOLADO_HEAP_MB : undefined;
  const n = valor ? Number(valor) : NaN;
  return Number.isInteger(n) && n >= 32 && n <= 4096 ? n : undefined;
}

/**
 * O processo isolado da leitura de arquivos não confiáveis (revisão da Tarefa 7, Critical): um `utilityProcess` do
 * Electron por leitura, sem a saída do processo (nada do arquivo vai para o console). O `utilityProcess` não aceita
 * `--max-old-space-size` (o limite fica em ~4 GiB): ele roda a tarefa numa thread com `resourceLimits`
 * (`servirIsolado`). Uma falta de memória fatal ou uma queda ali só encerram esse processo.
 */
const iniciarUtilitario: IniciarIsolado = () => {
  const filho = utilityProcess.fork(leitorIsolado, [], { serviceName: 'Sistemica - leitura de arquivo', stdio: 'ignore' });
  // a mensagem vai quando o processo existe
  let pronto = false;
  const pendentes: unknown[] = [];
  filho.once('spawn', () => {
    pronto = true;
    for (const m of pendentes.splice(0)) filho.postMessage(m);
  });
  const saidas: (() => void)[] = [];
  let saiu = false;
  filho.once('exit', () => {
    saiu = true;
    for (const fn of saidas) fn();
  });
  return {
    script: leitorIsolado,
    enviar: (m) => {
      if (pronto) filho.postMessage(m);
      else pendentes.push(m);
    },
    aoMensagem: (fn) => void filho.on('message', fn),
    aoSair: (fn) => void (saiu ? fn() : saidas.push(fn)),
    matar: () => void filho.kill(),
  };
};

/**
 * Pasta do pacote embutido: `<resources>/projeto` no instalador; fora dele, só o gancho de teste
 * `SISTEMICA_PROJETO_EMBUTIDO` (contrato 4.1). A fumaça nunca instala projeto.
 */
function pastaDoEmbutido(): string | undefined {
  if (FUMACA) return undefined;
  if (app.isPackaged) return join(process.resourcesPath, 'projeto');
  return TESTE && process.env.SISTEMICA_PROJETO_EMBUTIDO ? resolve(process.env.SISTEMICA_PROJETO_EMBUTIDO) : undefined;
}

/**
 * Descarga ao fechar (contrato 4): a primeira tentativa de fechar é adiada; a interface grava o que estiver em
 * edição (`app.antesDeFechar`, até 3 s), as operações longas em andamento (backups, abertura e restauração, trabalhos
 * fora da janela, gravações de arquivo) têm até o fim dos 10 s contados desde o começo do fechamento e então são
 * canceladas, com até 3 s mais para o que ainda estiver em andamento (contrato 4, v1.9), o projeto fecha e só então a
 * janela fecha de verdade. Pior caso, do clique em fechar até o processo sair: 10 s + 3 s + o fechamento do Electron.
 */
function descarregarAoFechar(w: BrowserWindow, canais: Canais): void {
  let liberada = false;
  let descarregando = false;
  w.on('close', (e) => {
    if (liberada) return;
    e.preventDefault();
    if (descarregando) return;
    descarregando = true;
    // fechar a janela é o começo da saída: os 10 s contam daqui, com a descarga da interface dentro deles; o will-quit
    // depois espera esta mesma saída
    const inicio = Date.now();
    void canais
      .descarregar(w)
      .then(() => canais.encerrar(PRAZO_BACKUP_MS, inicio))
      .finally(() => {
        liberada = true;
        if (!w.isDestroyed()) w.close();
      });
  });
}

/** Quanto a saída espera as threads com o fim pedido saírem antes de sair à força (a que não está presa sai logo). */
const ESPERA_THREADS_SAIDA_MS = 300;

/**
 * O fim da saída, depois de esperar e cancelar as operações longas, fechar o projeto e varrer as temporárias. Uma
 * thread dos trabalhos presa numa chamada nativa (revisão final do Fable, I2: um pacote com um banco feito para travar
 * a leitura do esquema) segura o processo: nem `app.quit()`, nem `app.exit()`, nem `process.exit()` terminam (conferido
 * no Electron 45.5), e o processo vivo segura a instância única. Sobrando thread presa, o processo sai à força (o que
 * havia para gravar já foi gravado).
 */
async function sairDeVez(): Promise<void> {
  if ((await esperarThreadsPresas(ESPERA_THREADS_SAIDA_MS)) > 0) {
    console.error('[saida] thread presa numa chamada nativa: saída à força');
    process.kill(process.pid, 'SIGKILL');
    return;
  }
  app.quit();
}

function criarJanela(canais: Canais): BrowserWindow {
  const w = new BrowserWindow(opcoesJanela(join(__dirname, '../preload/index.js'), { empacotado: app.isPackaged }));
  if (!FUMACA) w.once('ready-to-show', () => w.show());
  descarregarAoFechar(w, canais);
  if (ORIGEM_DEV) void w.loadURL(ORIGEM_DEV);
  else void w.loadURL(VIDEO_PROVA ? `sistemica://app/index.html?video=${VIDEO_PROVA}` : 'sistemica://app/index.html');
  return w;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!janela) return;
    if (janela.isMinimized()) janela.restore();
    janela.focus();
  });

  app.on('web-contents-created', (_e, contents) => bloquearNavegacao(contents));

  void app.whenReady().then(() => {
    // o menu próprio (revisão final do Fable, I1): nenhum no Windows e no Linux; no Mac, em português, sem recarregar
    // nem DevTools (`menu.ts`). No ready, depois do menu padrão que o Electron põe
    const modelo = modeloDoMenu(process.platform);
    Menu.setApplicationMenu(modelo ? Menu.buildFromTemplate(modelo) : null);
    aplicarSeguranca(session.defaultSession, ORIGEM_DEV, TESTE);
    session.defaultSession.protocol.handle('sistemica', tratarPedido);
    // uma queda no meio de um trabalho fora da janela ou de "reconstruir" deixa uma cópia na pasta temporária
    varrerTemporarios();
    // os trabalhos fora da janela rodam numa thread à parte (contrato 4, v1.9); com o gancho de teste, a thread serve
    // também o trabalho do canal teste.trabalhoLento
    configurarTrabalhos({ script: TESTE ? trabalhadorDeTeste : trabalhadorTrabalhos });
    // a leitura de um arquivo não confiável (o xlsx importado) roda num processo isolado (revisão da Tarefa 7)
    configurarIsolado({ iniciar: iniciarUtilitario, heapMb: heapIsoladoDeTeste() ?? 1024 });
    const raiz = raizProjetos({ dadosAppTeste: DADOS_TESTE, appData: app.getPath('appData') });
    // pastas .instalando de uma instalação interrompida por uma queda (podem ter o banco trazido de um pacote, com o
    // texto dos comentários) saem na partida, antes de qualquer instalação começar (revisão dos Steps 4 a 6, Opus M5)
    varrerInstalacoes(raiz);
    // instalador "com projeto": o pacote embutido é instalado na partida, pelo mesmo caminho de "Abrir pacote", logo
    // depois que a janela aparece (com "Preparando o projeto da pesquisa…"); se ela não aparecer, em 10 s do mesmo jeito
    let janelaVisivel: () => void = () => undefined;
    const aposJanela = new Promise<void>((res) => {
      janelaVisivel = res;
      setTimeout(res, 10_000);
    });
    // instalar um pacote cria o banco numa thread à parte: com o projeto real, segurava o processo principal ~3 s
    const criarBanco = criadorEmTrabalhador(trabalhadorCriarBanco, criarBancoDaOrigem);
    // a conferência de cada backup (integrity_check e SHA-256) roda numa thread à parte (contrato 3.5)
    usarTrabalhadorBackup(trabalhadorBackup);
    const embutido = prepararEmbutido(
      {
        pasta: pastaDoEmbutido(),
        raiz,
        arquivoRegistro: join(app.getPath('userData'), 'projeto-embutido.json'),
        apagarDepois: app.isPackaged,
        // (v1.9) um pacote com o trabalho tem o banco trazido conferido e montado na thread dos trabalhos
        // a thread que cai ou para no meio é falha (não fica registrado como recusado; a próxima partida tenta de novo)
        instalar: (zip, r) => instalarPacote(zip, r, { criarBanco, montarTrazido: (e) => montarTrazidoNaThread(e, { interrupcaoComoFalha: true }) }),
      },
      aposJanela,
    );
    const canais = registrarCanais({
      janela: () => janela,
      origemDev: ORIGEM_DEV,
      raiz,
      criarBanco,
      embutido,
      arquivoPreferencias: join(app.getPath('userData'), 'preferencias.json'),
      pacoteDeTeste: TESTE && process.env.SISTEMICA_PACOTE ? resolve(process.env.SISTEMICA_PACOTE) : undefined,
      contarChamadas: TESTE,
      conferidas: conferidasDeTeste(),
      sugestaoAtores: sugestaoDeTeste(),
      // SISTEMICA_EXPORTAR_PARA (contrato 4.1, v1.8 e v1.9): uma pasta que substitui o diálogo de todos os canais de exportar
      exportarPara: TESTE && process.env.SISTEMICA_EXPORTAR_PARA ? resolve(process.env.SISTEMICA_EXPORTAR_PARA) : undefined,
      // canal de teste teste.trabalhoLento (contrato 4.1, v1.9): só com SISTEMICA_TESTE=1, fora do instalador
      trabalhoLento: TESTE,
      // SISTEMICA_IMPORTAR_DE (contrato 4.1, v1.9): um arquivo que substitui o diálogo de importar.analisar
      importarDe: TESTE && process.env.SISTEMICA_IMPORTAR_DE ? resolve(process.env.SISTEMICA_IMPORTAR_DE) : undefined,
    });
    // a trava da pasta (contrato 1.7) é renovada também ao voltar de suspensão: o relógio de 30 s parou junto
    powerMonitor.on('resume', () => canais.renovarTrava());
    // sair espera as operações longas em andamento (backups, abertura e restauração em série, trabalhos fora da janela)
    // por no máximo 10 s, cancela as que sobrarem, fecha o projeto e varre as pastas temporárias; só então deixa sair
    // (à força, se sobrou thread presa: `sairDeVez`)
    let saidaLiberada = false;
    let saindo = false;
    app.on('will-quit', (e) => {
      if (saidaLiberada) return;
      e.preventDefault();
      if (saindo) return;
      saindo = true;
      void canais
        .encerrar(PRAZO_BACKUP_MS)
        .then(() => void varrerTemporarios())
        .finally(() => {
          saidaLiberada = true;
          void sairDeVez();
        });
    });
    janela = criarJanela(canais);
    janela.once('show', () => setTimeout(janelaVisivel, 300)); // um instante para a primeira tela ser desenhada
    janela.on('closed', () => (janela = null));
    if (FUMACA) void executarFumaca(janela, FUMACA);
  });

  app.on('window-all-closed', () => app.quit());
}
