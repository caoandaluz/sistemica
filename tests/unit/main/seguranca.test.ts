import { expect, test } from 'vitest';
import { CSP, opcoesJanela, requisicaoPermitida } from '../../../src/main/seguranca';

test('CSP fixa', () =>
  expect(CSP).toBe(
    "default-src 'self' sistemica:; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' sistemica: data:; media-src sistemica:; connect-src 'none'; object-src 'none'; frame-src 'none'",
  ));

test('esquemas permitidos', () => {
  expect(requisicaoPermitida('sistemica://app/index.html')).toBe(true);
  expect(requisicaoPermitida('sistemica://midia/video/L')).toBe(true);
  expect(requisicaoPermitida('https://fonts.googleapis.com/x')).toBe(false);
  expect(requisicaoPermitida('file:///C:/Windows/win.ini')).toBe(false);
  expect(requisicaoPermitida('http://localhost:5173/')).toBe(false);
  expect(requisicaoPermitida('não é url')).toBe(false);
});

test('servidor de desenvolvimento só quando informado', () => {
  expect(requisicaoPermitida('http://localhost:5173/src/main.tsx', 'http://localhost:5173')).toBe(true);
  expect(requisicaoPermitida('ws://localhost:5173/', 'http://localhost:5173')).toBe(true);
  expect(requisicaoPermitida('http://localhost:5174/', 'http://localhost:5173')).toBe(false);
  expect(requisicaoPermitida('https://example.com/', 'http://localhost:5173')).toBe(false);
});

test('DevTools: desligado na versão empacotada (desenho S5; revisão final do Fable, I1); ligado na build de teste', () => {
  expect(opcoesJanela('/x/preload.js', { empacotado: true }).webPreferences?.devTools).toBe(false);
  expect(opcoesJanela('/x/preload.js', { empacotado: false }).webPreferences?.devTools).toBe(true);
});

test('opções da janela', () =>
  expect(opcoesJanela('/x/preload.js', { empacotado: true }).webPreferences).toMatchObject({
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    spellcheck: false,
    webviewTag: false,
  }));
