// Ajuda dos testes de ponta a ponta: o pacote do projeto fictício (feito uma vez por execução, pela mesma função dos
// testes de unidade) e o lançamento do app com os ganchos de teste (contrato 4.1), sempre numa pasta de dados nova.
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test';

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

/**
 * Lança o app com `SISTEMICA_TESTE=1` e `SISTEMICA_DADOS_APP` (uma pasta nova, ou `dadosApp` para reabrir os mesmos
 * dados); com `pacote`, `SISTEMICA_PACOTE` substitui o diálogo de "Abrir pacote".
 */
export async function lancar(opcoes: { pacote?: string; dadosApp?: string } = {}): Promise<{ app: ElectronApplication; page: Page; dadosApp: string }> {
  const dadosApp = opcoes.dadosApp ?? pastaTemporaria('sistemica-e2e-dados-');
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !k.startsWith('SISTEMICA_')) env[k] = v;
  Object.assign(env, { SISTEMICA_TESTE: '1', SISTEMICA_DADOS_APP: dadosApp }, opcoes.pacote ? { SISTEMICA_PACOTE: opcoes.pacote } : {});
  const app = await electron.launch({ args: ['.'], env });
  const page = await app.firstWindow();
  return { app, page, dadosApp };
}

/** Pela interface: informa o nome (se pedido) e instala e abre o pacote pelo botão "Abrir pacote", ou abre o já instalado. */
export async function entrarNoProjeto(page: Page, nome = 'Pesquisador Teste'): Promise<void> {
  const campo = page.getByLabel('Seu nome');
  const instalado = page.getByRole('button', { name: /Laje e Eduardo/ });
  const abrirPacote = page.getByRole('button', { name: 'Abrir pacote' });
  await expect(campo.or(abrirPacote)).toBeVisible();
  if (await campo.isVisible()) {
    await campo.fill(nome);
    await page.getByRole('button', { name: 'Continuar' }).click();
  }
  // espera a lista de projetos carregar antes de decidir
  await expect(instalado.first().or(page.getByText('Nenhum projeto instalado ainda'))).toBeVisible();
  if (await instalado.count()) await instalado.first().click();
  else await abrirPacote.click();
}
