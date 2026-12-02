import { appendFileSync, mkdirSync, readdirSync, readFileSync, statSync, truncateSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Diagnostico } from '../../src/compartilhado/tipos';
import { lerZip } from '../apoio/ler-zip';
import { entrarNoProjeto, lancar, pacoteFicticio, pastaTemporaria } from './ajuda';

// "Exportar diagnóstico" (contrato 4, v1.10; E4) pelo preload real e o gancho `SISTEMICA_EXPORTAR_PARA`: o botão pequeno
// da tela de início (sem projeto aberto) e o de Configurações, seção "Ajuda" (com o projeto aberto), gravam o zip com
// `diagnostico.json` (`programa: '1.0.0'`), sem sobrar `.parcial` no destino.

const TEXTO_I = 'Gera um arquivo para mandar ao Alexandre quando algo der errado. Leva só números e o registro de erros, nunca o texto dos comentários.';

const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** O zip gravado em `pasta` (o único arquivo, sem `.parcial`) e o `diagnostico.json` dele. */
async function lerDiagnostico(pasta: string): Promise<{ nomes: string[]; json: Diagnostico; bytes: Buffer[] }> {
  await expect.poll(() => readdirSync(pasta)).toEqual([`Sistemica - diagnostico - ${hoje()}.zip`]);
  const arquivo = join(pasta, readdirSync(pasta)[0]!);
  const entradas = await lerZip(arquivo);
  const json = entradas.find((e) => e.nome === 'diagnostico.json');
  if (!json) throw new Error('sem diagnostico.json');
  return { nomes: entradas.map((e) => e.nome), json: JSON.parse(json.dados.toString('utf8')) as Diagnostico, bytes: [readFileSync(arquivo), ...entradas.map((e) => e.dados)] };
}

test('tela de início, sem projeto aberto: o botão pequeno ao lado do crédito grava o diagnóstico', async () => {
  const pasta = pastaTemporaria('sistemica-e2e-diagnostico-inicio-');
  const { app, page } = await lancar({ exportarPara: pasta });
  try {
    const rodape = page.locator('footer.rodape');
    await expect(rodape.getByText('Desenvolvido por Alexandre Prados')).toBeVisible();
    // antes de informar o nome: o projeto pode não abrir, e o botão serve justamente aí
    await rodape.getByRole('button', { name: 'Exportar diagnóstico', exact: true }).click();
    await expect(page.getByText('Diagnóstico exportado.')).toBeVisible();
    const { nomes, json } = await lerDiagnostico(pasta);
    expect(nomes).toEqual(['diagnostico.json']);
    expect(json).toMatchObject({ formato: 1, programa: '1.0.0', projeto: null, sistema: process.platform, arquitetura: process.arch });
    expect(json.electron).toMatch(/^\d+\.\d+\.\d+/);
  } finally {
    await app.close();
  }
});

test('Configurações, seção Ajuda, com o projeto aberto: o botão com o "i" grava o diagnóstico com os números do projeto', async () => {
  const pasta = pastaTemporaria('sistemica-e2e-diagnostico-config-');
  const { app, page, dadosApp } = await lancar({ pacote: await pacoteFicticio(), exportarPara: pasta });
  try {
    await entrarNoProjeto(page, 'Pesquisador Teste');
    await expect(page.getByTestId('grade')).toBeVisible();
    const agoraNao = page.getByRole('button', { name: 'Agora não' });
    if (await agoraNao.isVisible()) await agoraNao.click();
    await page.getByRole('button', { name: 'Configurações', exact: true }).click();
    const ajuda = page.getByTestId('cfg-ajuda');
    await expect(ajuda.getByRole('heading', { name: 'Ajuda' })).toBeVisible();
    await ajuda.getByRole('button', { name: 'Explicação' }).click();
    await expect(page.getByRole('tooltip')).toHaveText(TEXTO_I);
    await page.keyboard.press('Escape');

    await ajuda.getByRole('button', { name: 'Exportar diagnóstico', exact: true }).click();
    await expect(page.getByText('Diagnóstico exportado.')).toBeVisible();
    const { nomes, json, bytes } = await lerDiagnostico(pasta);
    expect(nomes[0]).toBe('diagnostico.json');
    const idProjeto = readdirSync(join(dadosApp, 'projetos'))[0]!;
    expect(json).toMatchObject({
      formato: 1, programa: '1.0.0',
      projeto: { idProjeto, somenteLeitura: false, motivoSomenteLeitura: null, cadeia: 'ok', quickCheck: 'ok', videos: { L: true, E: true } },
    });
    expect(json.projeto!.leitura).toBe('ok');
    expect(json.ultimaFalhaAbertura).toBeNull();
    expect(json.projeto!.comentarios).toBeGreaterThan(0);
    expect(json.projeto!.ultimoEvento).toBeGreaterThan(0);
    // nem o nome de quem usa nem caminhos, no zip e em cada entrada descompactada
    for (const s of ['Pesquisador Teste', dadosApp, homedir(), JSON.stringify(dadosApp).slice(1, -1)]) {
      for (const b of bytes) expect(b.includes(Buffer.from(s, 'utf8')), s).toBe(false);
    }
  } finally {
    await app.close();
  }
});

test('projeto que não abre (banco truncado): o botão da tela de início leva o código da falha e o diário daquele projeto', async () => {
  const primeira = await lancar({ pacote: await pacoteFicticio() });
  try {
    await entrarNoProjeto(primeira.page, 'Pesquisador Teste');
    await expect(primeira.page.getByTestId('grade')).toBeVisible();
  } finally {
    await primeira.app.close();
  }
  const { dadosApp } = primeira;
  const idProjeto = readdirSync(join(dadosApp, 'projetos'))[0]!;
  const pastaProjeto = join(dadosApp, 'projetos', idProjeto);
  const banco = join(pastaProjeto, 'projeto.sqlite');
  truncateSync(banco, Math.floor(statSync(banco).size / 2));
  // uma linha no diário do projeto, no formato de `registrarNoDiario` (só classe e código)
  mkdirSync(join(pastaProjeto, 'diario'), { recursive: true });
  appendFileSync(join(pastaProjeto, 'diario', 'erros.log'), '2026-12-01T12:00:00.000Z\tbackup\tError (EBUSY)\n');

  const pasta = pastaTemporaria('sistemica-e2e-diagnostico-falha-');
  const { app, page } = await lancar({ dadosApp, exportarPara: pasta });
  try {
    await page.getByRole('button', { name: /Laje e Eduardo/ }).first().click();
    await expect(page.getByTestId('inicio-erro')).toBeVisible();
    await page.locator('footer.rodape').getByRole('button', { name: 'Exportar diagnóstico', exact: true }).click();
    await expect(page.getByText('Diagnóstico exportado.')).toBeVisible();
    const { nomes, json, bytes } = await lerDiagnostico(pasta);
    expect(json.projeto).toBeNull();
    expect(json.ultimaFalhaAbertura).toEqual({ idProjeto, erro: 'banco-danificado' });
    expect(nomes).toEqual(['diagnostico.json', 'diario/erros.log']);
    for (const s of ['Pesquisador Teste', dadosApp, homedir(), JSON.stringify(dadosApp).slice(1, -1)]) {
      for (const b of bytes) expect(b.includes(Buffer.from(s, 'utf8')), s).toBe(false);
    }
  } finally {
    await app.close();
  }
});
