import { app, BrowserWindow, powerMonitor, protocol, session } from 'electron';
import { join, resolve } from 'node:path';
import { usarTrabalhadorBackup } from './backup/backups';
import trabalhadorBackup from './backup/trabalhador-backup?modulePath';
import { MapaSugestaoZ, type MapaSugestao } from './db/atores';
import { lerGanchoConferidas } from './db/conferidas';
import { criarBancoDaOrigem } from './db/criar';
import { criadorEmTrabalhador } from './db/criar-em-trabalhador';
import trabalhadorCriarBanco from './db/criar-trabalhador?modulePath';
import { limparSobrasDeReconstrucao } from './db/reconstruir';
import { executarFumaca, ID_VIDEO_FUMACA, lerOpcoesFumaca, prepararFumaca } from './fumaca';
import { chamadas, PRAZO_BACKUP_MS, registrarCanais, remetenteValido, type Canais } from './ipc';
import { fluxosAbertos, registrarMidia } from './midia-registro';
import { prepararEmbutido } from './projeto/embutido';
import { instalarPacote } from './projeto/pacote';
import { dadosAppDeTeste, raizProjetos } from './projeto/raiz';
import { faixasServidas, ligarRegistroDeFaixas, tratarPedido } from './protocolo';
import { aplicarSeguranca, bloquearNavegacao, canceladas, opcoesJanela } from './seguranca';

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

if (TESTE) {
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
 * edição (`app.antesDeFechar`, até 3 s), o projeto fecha e só então a janela fecha de verdade.
 */
function descarregarAoFechar(w: BrowserWindow, canais: Canais): void {
  let liberada = false;
  let descarregando = false;
  w.on('close', (e) => {
    if (liberada) return;
    e.preventDefault();
    if (descarregando) return;
    descarregando = true;
    // fechar a janela é o começo da saída: espera o backup em andamento por no máximo 10 s, como o will-quit
    void canais
      .descarregar(w)
      .then(() => canais.fecharProjetoAtual(PRAZO_BACKUP_MS))
      .finally(() => {
        liberada = true;
        if (!w.isDestroyed()) w.close();
      });
  });
}

function criarJanela(canais: Canais): BrowserWindow {
  const w = new BrowserWindow(opcoesJanela(join(__dirname, '../preload/index.js')));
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
    aplicarSeguranca(session.defaultSession, ORIGEM_DEV, TESTE);
    session.defaultSession.protocol.handle('sistemica', tratarPedido);
    // uma queda no meio de "reconstruir" deixa uma cópia do corpus na pasta temporária
    limparSobrasDeReconstrucao();
    const raiz = raizProjetos({ dadosAppTeste: DADOS_TESTE, appData: app.getPath('appData') });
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
        instalar: (zip, r) => instalarPacote(zip, r, { criarBanco }),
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
      // SISTEMICA_EXPORTAR_PARA (contrato 4.1, v1.8): uma pasta que substitui o diálogo de exportar.tabela e exportar.grafico
      exportarPara: TESTE && process.env.SISTEMICA_EXPORTAR_PARA ? resolve(process.env.SISTEMICA_EXPORTAR_PARA) : undefined,
    });
    // a trava da pasta (contrato 1.7) é renovada também ao voltar de suspensão: o relógio de 30 s parou junto
    powerMonitor.on('resume', () => canais.renovarTrava());
    // sair espera o backup em andamento terminar (fecharProjetoAtual espera no máximo 10 s) e só então deixa sair
    let saidaLiberada = false;
    let saindo = false;
    app.on('will-quit', (e) => {
      if (saidaLiberada) return;
      e.preventDefault();
      if (saindo) return;
      saindo = true;
      void canais.fecharProjetoAtual(PRAZO_BACKUP_MS).finally(() => {
        saidaLiberada = true;
        app.quit();
      });
    });
    janela = criarJanela(canais);
    janela.once('show', () => setTimeout(janelaVisivel, 300)); // um instante para a primeira tela ser desenhada
    janela.on('closed', () => (janela = null));
    if (FUMACA) void executarFumaca(janela, FUMACA);
  });

  app.on('window-all-closed', () => app.quit());
}
