import { app, Menu, type BrowserWindow } from 'electron';
import { existsSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { provaIsolado } from './importar/prova-isolado';
import { papeisDoMenu, problemasDoMenu } from './menu';
import { registrarMidia } from './midia-registro';
import { provaBanco } from './prova';

export type OpcoesFumaca = { arquivoResultado: string; video: string };

/** Lê `--fumaca <arquivo-resultado>` e `--fumaca-video <caminho>` da linha de comando. */
export function lerOpcoesFumaca(argv: string[]): OpcoesFumaca | null {
  const i = argv.indexOf('--fumaca');
  if (i < 0) return null;
  const arquivoResultado = argv[i + 1];
  if (!arquivoResultado || arquivoResultado.startsWith('--')) return null;
  const j = argv.indexOf('--fumaca-video');
  const padrao = app.isPackaged ? join(process.resourcesPath, 'fumaca', 'teste-20s.mp4') : resolve('tests/fixtures/midia/teste-20s.mp4');
  // no instalador, só o vídeo de fumaça empacotado (revisão, achado 8)
  const video = !app.isPackaged && j >= 0 && argv[j + 1] ? argv[j + 1]! : padrao;
  return { arquivoResultado: isAbsolute(arquivoResultado) ? arquivoResultado : resolve(arquivoResultado), video: resolve(video) };
}

export const ID_VIDEO_FUMACA = 'F';

export function prepararFumaca(op: OpcoesFumaca): void {
  if (existsSync(op.video)) registrarMidia(ID_VIDEO_FUMACA, op.video);
}

// Roda na página (sem Node): versão visível, vídeo sem som carrega, busca 12 s e toca.
const ROTEIRO_PAGINA = `(async () => {
  const esperar = (cond, ms) => new Promise((res, rej) => {
    const t0 = Date.now();
    const f = () => { const v = cond(); if (v) return res(v); if (Date.now() - t0 > ms) return rej(new Error('tempo esgotado')); setTimeout(f, 50); };
    f();
  });
  const versao = await esperar(() => document.querySelector('[data-testid="versao"]')?.textContent, 10000);
  const v = await esperar(() => document.querySelector('video'), 10000);
  v.muted = true;
  if (v.readyState < 1) await new Promise((res, rej) => { v.addEventListener('loadedmetadata', res, { once: true }); v.addEventListener('error', () => rej(new Error('erro no vídeo')), { once: true }); });
  const buscou = await new Promise((res) => { v.addEventListener('seeked', () => res(Math.abs(v.currentTime - 12) < 0.5), { once: true }); v.currentTime = 12; });
  if (!buscou) throw new Error('busca não chegou a 12 s');
  await v.play();
  await new Promise((r) => setTimeout(r, 400));
  v.pause();
  if (!(v.currentTime > 12)) throw new Error('vídeo não tocou');
  return { versao, duracao: Math.round(v.duration) };
})()`;

// Roda na página: o canal de teste `teste.trabalhoLento` (contrato 4.1, v1.9) não pode existir no instalador; o
// preload o expõe sempre, e sem o canal no principal a chamada rejeita com "No handler registered".
export const ROTEIRO_CANAL_TESTE = `window.sistemica.teste.trabalhoLento({ ms: 0 }).then(() => 'existe', (e) => String(e && e.message))`;
export const SEM_CANAL = /No handler registered for 'teste\.trabalhoLento'/;

/**
 * Pedir o DevTools não o abre (`webPreferences.devTools: false`): nem o evento `devtools-opened` nem
 * `isDevToolsOpened()` em 5 s, com o pedido repetido a cada meio segundo. A janela da fumaça fica escondida, e numa
 * janela escondida o DevTools não abre mesmo quando é permitido: ela aparece (sem foco) durante a prova. Com o DevTools
 * permitido, o primeiro pedido logo depois de a janela aparecer não abriu nada no Windows, e o seguinte abriu: por isso
 * a repetição (conferido com `devTools: true` na build empacotada, que esta prova recusa).
 */
async function devToolsFechado(janela: BrowserWindow): Promise<boolean> {
  const wc = janela.webContents;
  janela.showInactive();
  let abriu = false;
  const aoAbrir = () => (abriu = true);
  wc.on('devtools-opened', aoAbrir);
  for (let i = 0; i < 50 && !abriu && !wc.isDevToolsOpened(); i++) {
    if (i % 5 === 0) wc.openDevTools({ mode: 'detach' });
    await new Promise((r) => setTimeout(r, 100));
  }
  wc.off('devtools-opened', aoAbrir);
  const aberto = abriu || wc.isDevToolsOpened();
  if (aberto) wc.closeDevTools();
  janela.hide();
  return !aberto;
}

/**
 * Teste de fumaça dos binários: banco, página, vídeo, a ausência do canal de teste, o processo isolado da leitura (que
 * começa de dentro do app.asar, roda a leitura na thread com o limite de memória e responde), o menu sem recarregar nem
 * DevTools e, na versão empacotada, o DevTools que não abre. Grava o resultado e encerra
 * (0 = ok, 1 = falha).
 */
export async function executarFumaca(janela: BrowserWindow, op: OpcoesFumaca): Promise<void> {
  const fim = (linha: string, codigo: number) => {
    try {
      // 'wx': só cria arquivo novo, nunca sobrescreve um existente (revisão, achado 8)
      writeFileSync(op.arquivoResultado, `${linha}\n`, { encoding: 'utf8', flag: 'wx' });
    } catch (e) {
      console.error(`fumaça: não gravou o resultado (${String(e)}); resultado: ${linha}`);
      codigo = 1;
    }
    app.exit(codigo);
  };
  const relogio = setTimeout(() => fim('FALHA tempo esgotado (60 s)', 1), 60_000);
  try {
    const banco = provaBanco();
    if (!banco.ok) return fim(`FALHA banco ${banco.erro ?? JSON.stringify(banco.pragmas)}`, 1);
    if (!existsSync(op.video)) return fim(`FALHA vídeo de fumaça ausente: ${op.video}`, 1);
    const wc = janela.webContents;
    if (wc.isLoading()) await new Promise<void>((res) => wc.once('did-finish-load', () => res()));
    const r = (await wc.executeJavaScript(ROTEIRO_PAGINA, true)) as { versao: string; duracao: number };
    if (r.versao !== app.getVersion()) return fim(`FALHA versão na página ${r.versao}`, 1);
    const canalTeste = (await wc.executeJavaScript(ROTEIRO_CANAL_TESTE, true)) as string;
    if (!SEM_CANAL.test(canalTeste)) return fim('FALHA o canal de teste teste.trabalhoLento existe', 1);
    // o processo isolado da leitura (revisão da Tarefa 7): um arquivo que não é zip volta como o erro do leitor
    const isolado = await provaIsolado();
    if (isolado !== 'EZIP') return fim(`FALHA processo isolado da leitura (${isolado})`, 1);
    // o menu (revisão final do Fable, I1): nada de recarregar nem DevTools; no Mac, os papéis de Editar
    const menu = problemasDoMenu(papeisDoMenu(Menu.getApplicationMenu()), process.platform);
    if (menu.length > 0) return fim(`FALHA menu (${menu.join(', ')})`, 1);
    // sem DevTools na versão empacotada (desenho S5): pedir para abrir não abre nada
    if (app.isPackaged && !(await devToolsFechado(janela))) return fim('FALHA o DevTools abre na versão empacotada', 1);
    clearTimeout(relogio);
    fim(`OK ${app.getVersion()} ${banco.motor} sqlite-${banco.versaoSqlite} ${process.platform}-${process.arch} video-${r.duracao}s isolado menu`, 0);
  } catch (e) {
    clearTimeout(relogio);
    fim(`FALHA ${String(e)}`, 1);
  }
}
