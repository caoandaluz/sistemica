import { app, BrowserWindow, ipcMain, protocol, session, type IpcMainInvokeEvent } from 'electron';
import { join } from 'node:path';
import { executarFumaca, ID_VIDEO_FUMACA, lerOpcoesFumaca, prepararFumaca } from './fumaca';
import { fluxosAbertos, registrarMidia } from './midia-registro';
import { provaBanco } from './prova';
import { faixasServidas, ligarRegistroDeFaixas, tratarPedido } from './protocolo';
import { aplicarSeguranca, bloquearNavegacao, canceladas, opcoesJanela } from './seguranca';

// ganchos de teste só fora do instalador (revisão, achado 7)
const TESTE = !app.isPackaged && process.env.SISTEMICA_TESTE === '1';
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

if (TESTE) {
  // ganchos só para os testes de ponta a ponta (lidos por app.evaluate)
  Object.assign(globalThis, { __sistemicaCanceladas: canceladas, __sistemicaFaixas: faixasServidas, __sistemicaFluxos: fluxosAbertos });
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

let janela: BrowserWindow | null = null;

/** Só a janela principal, com a página servida pelo esquema próprio (ou o servidor de desenvolvimento). */
export function remetenteValido(e: IpcMainInvokeEvent): boolean {
  const f = e.senderFrame;
  if (!f || !janela || e.sender !== janela.webContents || f !== janela.webContents.mainFrame) return false;
  try {
    const u = new URL(f.url);
    if (u.protocol === 'sistemica:' && u.hostname === 'app') return true;
    return !!ORIGEM_DEV && u.origin === new URL(ORIGEM_DEV).origin;
  } catch {
    return false;
  }
}

function canal<T>(nome: string, fn: (e: IpcMainInvokeEvent, entrada: unknown) => T | Promise<T>): void {
  ipcMain.handle(nome, (e, entrada) => {
    if (!remetenteValido(e)) throw new Error('remetente recusado');
    return fn(e, entrada);
  });
}

function criarJanela(): BrowserWindow {
  const w = new BrowserWindow(opcoesJanela(join(__dirname, '../preload/index.js')));
  if (!FUMACA) w.once('ready-to-show', () => w.show());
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
    canal('app.versao', () => app.getVersion());
    canal('prova.banco', () => provaBanco());
    janela = criarJanela();
    janela.on('closed', () => (janela = null));
    if (FUMACA) void executarFumaca(janela, FUMACA);
  });

  app.on('window-all-closed', () => app.quit());
}
