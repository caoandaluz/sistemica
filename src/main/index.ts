import { app, BrowserWindow, ipcMain, protocol, session, type IpcMainInvokeEvent } from 'electron';
import { join } from 'node:path';
import { tratarApp } from './rota-app';
import { aplicarSeguranca, bloquearNavegacao, canceladas, opcoesJanela } from './seguranca';

const TESTE = process.env.SISTEMICA_TESTE === '1';
// servidor do electron-vite: só na build de desenvolvimento
const ORIGEM_DEV = !app.isPackaged && process.env.ELECTRON_RENDERER_URL ? process.env.ELECTRON_RENDERER_URL : undefined;

// reforço: nenhum nome de host resolve (o app não usa rede)
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
app.enableSandbox();

protocol.registerSchemesAsPrivileged([
  { scheme: 'sistemica', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } },
]);

if (TESTE) (globalThis as { __sistemicaCanceladas?: string[] }).__sistemicaCanceladas = canceladas;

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
  w.once('ready-to-show', () => w.show());
  if (ORIGEM_DEV) void w.loadURL(ORIGEM_DEV);
  else void w.loadURL('sistemica://app/index.html');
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
    session.defaultSession.protocol.handle('sistemica', (req) => tratarApp(req));
    canal('app.versao', () => app.getVersion());
    janela = criarJanela();
    janela.on('closed', () => (janela = null));
  });

  app.on('window-all-closed', () => app.quit());
}
