import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { DESCRICAO_ADMIN } from '../../src/compartilhado/permissoes-texto';
import type { Preferencias } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar, pacoteFicticio, pastaTemporaria } from './ajuda';

// Configurações completas (desenho 7.10) com o preload real e o pacote fictício: as duas listas do modo administrador
// (geradas de `DESCRICAO_ADMIN`), a frequência do backup, a pasta de exportação (só pelo diálogo do principal), letra,
// tema, pasta de cópias e o "i" em cada parte.

async function abrirConfiguracoes(page: Page) {
  await entrarNoProjeto(page, 'Pesquisador Teste');
  await expect(page.getByTestId('grade')).toBeVisible();
  const agoraNao = page.getByRole('button', { name: 'Agora não' });
  if (await agoraNao.isVisible()) await agoraNao.click();
  await page.getByRole('button', { name: 'Configurações', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Configurações', level: 1 })).toBeVisible();
}

/** Contraste WCAG entre a cor do texto e o fundo efetivo de um elemento. */
async function contrasteDe(el: Locator): Promise<number> {
  return el.evaluate((e) => {
    const rgb = (s: string) => (s.match(/[\d.]+/g) ?? []).map(Number);
    const lum = ([r, g, b]: number[]) => {
      const c = [r!, g!, b!].map((x) => {
        const v = x / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    };
    let fundo: number[] | null = null;
    for (let n: Element | null = e; n && !fundo; n = n.parentElement) {
      const b = rgb(getComputedStyle(n).backgroundColor);
      if (b.length === 3 || (b.length === 4 && b[3]! > 0.9)) fundo = b.slice(0, 3);
    }
    const a = lum(rgb(getComputedStyle(e).color));
    const b = lum(fundo ?? [255, 255, 255]);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
}

const prefs = (page: Page) => page.evaluate(() => window.sistemica.preferencias.obter()) as Promise<Preferencias>;

test('Configurações: as listas do modo administrador vêm de DESCRICAO_ADMIN, um "i" em cada parte, Voltar e sem a frase das demais configurações', async () => {
  const { app, page } = await lancar({ pacote: await pacoteFicticio() });
  try {
    await abrirConfiguracoes(page);

    // as duas listas e a linha das restaurações, palavra por palavra como no código que decide o que o modo libera
    await expect(page.getByTestId('cfg-admin-sem').getByRole('listitem')).toHaveText(DESCRICAO_ADMIN.semAdmin);
    await expect(page.getByTestId('cfg-admin-com').getByRole('listitem')).toHaveText(DESCRICAO_ADMIN.comAdmin);
    await expect(page.getByTestId('cfg-admin-tambem')).toHaveText(DESCRICAO_ADMIN.tambemAdmin.join(''));
    // e as oito frases contra o texto do desenho 7.10 (copiado, não lido de DESCRICAO_ADMIN): 3 sem o modo, 4 com ele, 1 das restaurações
    await expect(page.getByTestId('cfg-admin-sem').getByRole('listitem')).toHaveText([
      /mudar estado, posição e ironia/i,
      /anotar.*comentário rápido/i,
      /aprovar ou recusar.*perguntas e ampliações/i,
    ]);
    await expect(page.getByTestId('cfg-admin-com').getByRole('listitem')).toHaveText([
      /adicionar e remover códigos/i,
      /renomear categorias/i,
      /aplicar esquemas de agrupamento/i,
      /importar/i,
    ]);
    await expect(page.getByTestId('cfg-admin-tambem').getByText(/^Restaurar pontos e backups e substituir pela reconstrução também pedem o modo administrador\.$/)).toHaveCount(1);
    await expect(page.getByTestId('cfg-admin-tambem')).toContainText('Restaurar pontos e backups e substituir pela reconstrução também pedem o modo administrador.');
    // o 7.10 à letra: sem o modo, estado/posição/ironia, anotar, comentário rápido e as perguntas de Verificar; com ele, os códigos, as categorias, os esquemas e a importação
    await expect(page.getByTestId('cfg-admin-sem')).toContainText('Mudar estado, posição e ironia.');
    await expect(page.getByTestId('cfg-admin-com')).toContainText('Adicionar e remover códigos.');
    await expect(page.getByTestId('cfg-admin-com')).toContainText('Renomear categorias.');
    await expect(page.getByTestId('cfg-admin-com')).toContainText('Aplicar esquemas de agrupamento.');
    // ligar o modo não muda as listas (elas dizem o que cada lado permite)
    await page.getByLabel('Modo administrador').check();
    await expect.poll(async () => (await prefs(page)).modoAdministrador).toBe(true);
    await expect(page.getByTestId('cfg-admin-com').getByRole('listitem')).toHaveText(DESCRICAO_ADMIN.comAdmin);

    // contraste de 4,5:1 nos dois temas (listas, linha das restaurações, caminho das pastas)
    for (const tema of ['Claro', 'Escuro']) {
      await page.getByTestId('cfg-tema').getByLabel(tema).check();
      await expect(page.locator('body')).toHaveClass(tema === 'Escuro' ? /tema-escuro/ : /^(?!.*tema-escuro)/);
      for (const el of [page.getByTestId('cfg-admin-sem').getByRole('listitem').first(), page.getByTestId('cfg-admin-tambem').locator('p'), page.getByTestId('cfg-exportacao-caminho'), page.getByTestId('cfg-admin-sem').locator('p').first()]) {
        expect(await contrasteDe(el)).toBeGreaterThanOrEqual(4.5);
      }
    }
    await page.getByTestId('cfg-tema').getByLabel('Claro').check();

    // a frase antiga saiu
    await expect(page.getByText('As demais configurações chegam numa próxima versão.')).toHaveCount(0);

    // um "i" em cada parte
    for (const parte of ['cfg-nome', 'cfg-admin', 'cfg-backup', 'cfg-pasta-exportacao', 'cfg-fonte', 'cfg-tema', 'cfg-pasta-copias']) {
      await expect(page.getByTestId(parte).getByRole('button', { name: 'Explicação' })).toBeVisible();
    }
    await page.getByTestId('cfg-backup').getByRole('button', { name: 'Explicação' }).click();
    await expect(page.getByRole('tooltip')).toContainText('A mudança vale na hora');
    await page.keyboard.press('Escape');

    // letra e tema continuam na tela (já existiam)
    await page.getByTestId('cfg-fonte').getByLabel('Grande').check();
    await expect.poll(async () => (await prefs(page)).tamanhoFonte).toBe('grande');
    await page.getByTestId('cfg-tema').getByLabel('Escuro').check();
    await expect.poll(async () => (await prefs(page)).tema).toBe('escuro');
    await page.getByTestId('cfg-fonte').getByLabel('Normal').check();
    await page.getByTestId('cfg-tema').getByLabel('Claro').check();
    await expect.poll(async () => (await prefs(page)).tema).toBe('claro');

    // Voltar
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Configurações', level: 1 })).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('Configurações: a frequência do backup (15, 30 ou 60) grava pelo teclado e continua ao reabrir', async () => {
  const { app, page, dadosApp } = await lancar({ pacote: await pacoteFicticio() });
  let reaberto: ElectronApplication | null = null;
  try {
    await abrirConfiguracoes(page);
    const grupo = page.getByTestId('cfg-backup');
    await expect(grupo.getByRole('radio')).toHaveCount(3);
    expect((await prefs(page)).intervaloBackup).toBe(30);
    await expect(grupo.getByRole('radio', { name: 'A cada 30 minutos' })).toBeChecked();

    // pelo teclado: foco no 30, seta para a esquerda escolhe o 15
    await grupo.getByRole('radio', { name: 'A cada 30 minutos' }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(grupo.getByRole('radio', { name: 'A cada 15 minutos' })).toBeChecked();
    await expect.poll(async () => (await prefs(page)).intervaloBackup).toBe(15);

    await grupo.getByRole('radio', { name: 'A cada 60 minutos' }).check();
    await expect.poll(async () => (await prefs(page)).intervaloBackup).toBe(60);
    await grupo.getByRole('radio', { name: 'A cada 15 minutos' }).check();
    await expect.poll(async () => (await prefs(page)).intervaloBackup).toBe(15);

    // outro valor nunca passa pelo canal (não há "desligado")
    await expect(page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'intervaloBackup', valor: 45 as never }))).rejects.toThrow();
    expect((await prefs(page)).intervaloBackup).toBe(15);

    await app.close();
    const outra = await lancar({ pacote: await pacoteFicticio(), dadosApp });
    reaberto = outra.app;
    await abrirConfiguracoes(outra.page);
    await expect(outra.page.getByTestId('cfg-backup').getByRole('radio', { name: 'A cada 15 minutos' })).toBeChecked();
  } finally {
    await reaberto?.close().catch(() => undefined);
    await app.close().catch(() => undefined);
  }
});

test('Configurações: a pasta de exportação só muda pelo diálogo ("Escolher…") ou volta à padrão ("Usar a padrão")', async () => {
  const { app, page } = await lancar({ pacote: await pacoteFicticio() });
  const pasta = pastaTemporaria('sistemica-e2e-exportacao-');
  const documentos = pastaTemporaria('sistemica-e2e-documentos-');
  try {
    // o "Documentos" do teste é uma pasta temporária: o diálogo cria Documentos/Sistemica para começar nela
    await app.evaluate(({ app: a }, d) => {
      const original = a.getPath.bind(a);
      a.getPath = ((nome: string) => (nome === 'documents' ? d : original(nome as never))) as never;
    }, documentos);
    await abrirConfiguracoes(page);

    const caminho = page.getByTestId('cfg-exportacao-caminho');
    const escolher = page.getByRole('button', { name: 'Escolher a pasta de exportação' });
    const padrao = page.getByRole('button', { name: 'Usar a padrão' });
    await expect(caminho).toContainText('Pasta padrão');
    await expect(padrao).toBeDisabled();
    expect((await prefs(page)).pastaExportacao).toBeNull();

    // "Escolher…" usa o diálogo do principal (aqui trocado); cancelar não muda nada
    await app.evaluate(({ dialog }) => {
      dialog.showOpenDialog = (async () => ({ canceled: true, filePaths: [] })) as never;
    });
    await escolher.click();
    await expect(caminho).toContainText('Pasta padrão');
    expect((await prefs(page)).pastaExportacao).toBeNull();

    await app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [f] })) as never;
    }, pasta);
    await escolher.click();
    await expect(caminho).toHaveText(pasta);
    expect((await prefs(page)).pastaExportacao).toBe(pasta);
    await expect(padrao).toBeEnabled();

    // "Usar a padrão" volta a null sem abrir diálogo
    await app.evaluate(({ dialog }) => {
      dialog.showOpenDialog = (async () => {
        throw new Error('o diálogo não devia abrir');
      }) as never;
    });
    await padrao.click();
    await expect(caminho).toContainText('Pasta padrão');
    expect((await prefs(page)).pastaExportacao).toBeNull();
    await expect(padrao).toBeDisabled();
    // o foco não cai no corpo da página quando o botão se desliga
    await expect(escolher).toBeFocused();

    // `preferencias.mudar` recusa a pasta de exportação (só o canal do diálogo grava)
    await expect(page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'pastaExportacao' as never, valor: 'C:\\outra' as never }))).rejects.toThrow();
    expect((await prefs(page)).pastaExportacao).toBeNull();
  } finally {
    await app.close();
  }
});
