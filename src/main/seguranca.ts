import type { BrowserWindowConstructorOptions, Session, WebContents } from 'electron';

export const CSP =
  "default-src 'self' sistemica:; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' sistemica: data:; media-src sistemica:; connect-src 'none'; object-src 'none'; frame-src 'none'";

/** Pedidos cancelados (registrados só com SISTEMICA_TESTE, para o teste de ponta a ponta). */
export const canceladas: string[] = [];

/**
 * Só o esquema próprio passa. `origemDev` (servidor do electron-vite) é aceito apenas
 * na build de desenvolvimento, quando o principal recebe ELECTRON_RENDERER_URL.
 */
export function requisicaoPermitida(url: string, origemDev?: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol === 'sistemica:') return true;
  if (u.protocol === 'devtools:' && origemDev) return true;
  if (origemDev) {
    const d = new URL(origemDev);
    const mesmoHost = u.hostname === d.hostname && u.port === d.port;
    if (mesmoHost && (u.protocol === 'http:' || u.protocol === 'ws:')) return true;
  }
  return false;
}

/**
 * Opções da janela. `empacotado` (`app.isPackaged`): sem DevTools na versão final (desenho S5; revisão final do Fable,
 * I1); na build de teste ele fica, como sempre esteve.
 */
export function opcoesJanela(preload: string, o: { empacotado: boolean }): BrowserWindowConstructorOptions {
  return {
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    title: 'Sistemica',
    backgroundColor: '#f6f5f1',
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
      webviewTag: false,
      navigateOnDragDrop: false,
      safeDialogs: true,
      devTools: !o.empacotado,
    },
  };
}

export function aplicarSeguranca(sessao: Session, origemDev?: string, registrar = false): void {
  sessao.webRequest.onBeforeRequest((det, cb) => {
    const ok = requisicaoPermitida(det.url, origemDev);
    if (!ok && registrar) canceladas.push(det.url);
    cb({ cancel: !ok });
  });
  sessao.webRequest.onHeadersReceived((det, cb) => {
    const h = { ...det.responseHeaders };
    if (!origemDev) h['Content-Security-Policy'] = [CSP];
    cb({ responseHeaders: h });
  });
  sessao.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  sessao.setPermissionCheckHandler(() => false);
  sessao.setDevicePermissionHandler(() => false);
  sessao.setDisplayMediaRequestHandler((_req, cb) => cb({}));
  sessao.on('will-download', (e) => e.preventDefault());
}

export function bloquearNavegacao(contents: WebContents): void {
  contents.on('will-navigate', (e) => e.preventDefault());
  contents.on('will-redirect', (e) => e.preventDefault());
  contents.on('will-attach-webview', (e) => e.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
}
