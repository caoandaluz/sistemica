// Ajuda dos testes de ponta a ponta: o pacote do projeto fictício (feito uma vez por execução, pela mesma função dos
// testes de unidade) e o lançamento do app com os ganchos de teste (contrato 4.1), sempre numa pasta de dados nova.
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';

const pastas: string[] = [];
process.once('exit', () => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
});

/** Pasta temporária apagada no fim da execução. */
export function pastaTemporaria(prefixo = 'sistemica-e2e-'): string {
  const p = mkdtempSync(join(tmpdir(), prefixo));
  pastas.push(p);
  return p;
}

let pacote: Promise<string> | null = null;

/**
 * Zip do projeto fictício numa pasta temporária, feito uma vez por execução, pela mesma função dos testes de unidade
 * (`tests/unit/main/ajuda-pacote.ts`), rodada pelo tsx em `fazer-pacote.ts`.
 */
export function pacoteFicticio(): Promise<string> {
  pacote ??= (async () => {
    const zip = join(pastaTemporaria('sistemica-e2e-pacote-'), 'pacote-ficticio.zip');
    await promisify(execFile)(process.execPath, [require.resolve('tsx/cli'), join(__dirname, 'fazer-pacote.ts'), zip], { timeout: 60_000 });
    return zip;
  })();
  return pacote;
}

let pacoteGrande_: Promise<string> | null = null;

/**
 * Zip do projeto sintético grande (4.335 comentários fictícios, Tarefa 3b), feito uma vez por execução por
 * `fazer-pacote-grande.ts` (rodado pelo tsx, pelo mesmo motivo de `fazer-pacote.ts`).
 */
export function pacoteGrande(): Promise<string> {
  pacoteGrande_ ??= (async () => {
    const zip = join(pastaTemporaria('sistemica-e2e-pacote-grande-'), 'pacote-grande.zip');
    await promisify(execFile)(process.execPath, [require.resolve('tsx/cli'), join(__dirname, 'fazer-pacote-grande.ts'), zip], { timeout: 240_000 });
    return zip;
  })();
  return pacoteGrande_;
}

/**
 * Lança o app com `SISTEMICA_TESTE=1` e `SISTEMICA_DADOS_APP` (uma pasta nova, ou `dadosApp` para reabrir os mesmos
 * dados); com `pacote`, `SISTEMICA_PACOTE` substitui o diálogo de "Abrir pacote"; com `embutido`,
 * `SISTEMICA_PROJETO_EMBUTIDO` faz essa pasta valer como a `resources/projeto` do instalador "com projeto"; com
 * `conferidas` (`grupo=sha256,...` ou `*`), `SISTEMICA_CONFERIDAS` substitui `RESPOSTAS_CONFERIDAS`; com
 * `sugestaoAtores` (um JSON de ator → `{ pais, tipo }`, com atores fictícios), `SISTEMICA_SUGESTAO_ATORES` substitui
 * `SUGESTAO_ATORES`; com `exportarPara` (uma pasta), `SISTEMICA_EXPORTAR_PARA` substitui o diálogo de `exportar.tabela` e
 * `exportar.grafico`; com `importarDe` (um arquivo), `SISTEMICA_IMPORTAR_DE` substitui o diálogo de `importar.analisar`; com
 * `isoladoHeapMb`, `SISTEMICA_ISOLADO_HEAP_MB` é o limite de memória do processo isolado da leitura de arquivos.
 */
export async function lancar(
  opcoes: { pacote?: string; dadosApp?: string; embutido?: string; conferidas?: string; sugestaoAtores?: string; exportarPara?: string; importarDe?: string; isoladoHeapMb?: number } = {},
): Promise<{ app: ElectronApplication; page: Page; dadosApp: string }> {
  const dadosApp = opcoes.dadosApp ?? pastaTemporaria('sistemica-e2e-dados-');
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !k.startsWith('SISTEMICA_')) env[k] = v;
  Object.assign(
    env,
    { SISTEMICA_TESTE: '1', SISTEMICA_DADOS_APP: dadosApp },
    opcoes.pacote ? { SISTEMICA_PACOTE: opcoes.pacote } : {},
    opcoes.embutido ? { SISTEMICA_PROJETO_EMBUTIDO: opcoes.embutido } : {},
    opcoes.conferidas ? { SISTEMICA_CONFERIDAS: opcoes.conferidas } : {},
    opcoes.sugestaoAtores ? { SISTEMICA_SUGESTAO_ATORES: opcoes.sugestaoAtores } : {},
    opcoes.exportarPara ? { SISTEMICA_EXPORTAR_PARA: opcoes.exportarPara } : {},
    opcoes.importarDe ? { SISTEMICA_IMPORTAR_DE: opcoes.importarDe } : {},
    opcoes.isoladoHeapMb ? { SISTEMICA_ISOLADO_HEAP_MB: String(opcoes.isoladoHeapMb) } : {},
  );
  const app = await electron.launch({ args: ['.'], env });
  repassarRegistro(app);
  const page = await app.firstWindow();
  await esperarPronto(page);
  return { app, page, dadosApp };
}

/**
 * Repassa ao console do teste as linhas do registro do principal (`[canal] Classe (código): mensagem`, sem conteúdo
 * do corpus), e não o ruído do Chromium: numa falha no CI, o motivo do lado do app aparece no log do job.
 */
function repassarRegistro(app: ElectronApplication): void {
  let resto = '';
  app.process().stderr?.on('data', (d: Buffer) => {
    const linhas = (resto + String(d)).split(/\r?\n/);
    resto = linhas.pop() ?? '';
    for (const l of linhas) if (/^\[[a-zA-Z.]+\] /.test(l)) console.log(`[app] ${l}`);
  });
}

/** Partida lenta (máquina carregada): até 60 s para a primeira tela ser desenhada, antes das esperas curtas dos testes. */
export const PARTIDA_MS = 60_000;

/** Espera o app pronto: a página carregada e a interface (React) desenhada na raiz. */
export async function esperarPronto(page: Page): Promise<void> {
  await page.waitForLoadState('domcontentloaded', { timeout: PARTIDA_MS });
  await page.waitForFunction(() => (document.getElementById('raiz')?.childElementCount ?? 0) > 0, null, { timeout: PARTIDA_MS });
}

/** Pela interface: informa o nome (se pedido) e instala e abre o pacote pelo botão "Abrir pacote", ou abre o já instalado. */
export async function entrarNoProjeto(page: Page, nome = 'Pesquisador Teste'): Promise<void> {
  const campo = page.getByLabel('Seu nome');
  const instalado = page.getByRole('button', { name: /Laje e Eduardo/ });
  const abrirPacote = page.getByRole('button', { name: 'Abrir pacote' });
  await expect(campo.or(abrirPacote)).toBeVisible({ timeout: PARTIDA_MS });
  if (await campo.isVisible()) {
    await campo.fill(nome);
    await page.getByRole('button', { name: 'Continuar' }).click();
  }
  // espera a lista de projetos carregar antes de decidir
  await expect(instalado.first().or(page.getByText('Nenhum projeto instalado ainda'))).toBeVisible({ timeout: PARTIDA_MS });
  if (await instalado.count()) await instalado.first().click();
  else await abrirPacote.click();
  // instalar e abrir o projeto também pode demorar (o pacote real leva uns 12 s para instalar; mais, sob carga)
  try {
    await expect(page.getByRole('tablist', { name: 'Telas' })).toBeVisible({ timeout: 2 * PARTIDA_MS });
  } catch (e) {
    // a tela em que parou (o Início, com o aviso que houver) fica em test-results/, que o CI guarda na falha
    await page.screenshot({ path: test.info().outputPath('inicio-ao-falhar.png') }).catch(() => undefined);
    throw e;
  }
}
