import { readdirSync, readFileSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { BackupInfo, LinhaTabela, PontoInfo } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar, pacoteFicticio, pastaTemporaria } from './ajuda';

// Pontos de salvamento, backups, pasta de cópias, faixa de só leitura e restauração guiada pela interface, com o preload
// real e o pacote fictício.

const chamadas = (app: ElectronApplication) => app.evaluate(() => ({ ...(globalThis as { __sistemicaChamadas?: Record<string, number> }).__sistemicaChamadas }));
const n = async (app: ElectronApplication, canal: string) => (await chamadas(app))[canal] ?? 0;

/** Capturas de tela só quando pedidas (SISTEMICA_CAPTURAS = pasta de destino). */
async function capturar(page: Page, nome: string): Promise<void> {
  const pasta = process.env.SISTEMICA_CAPTURAS;
  if (pasta) await page.screenshot({ path: join(pasta, nome) });
}

async function abrir(opcoes: { exportarPara?: string } = {}): Promise<{ app: ElectronApplication; page: Page; dadosApp: string }> {
  const r = await lancar({ pacote: await pacoteFicticio(), ...opcoes });
  await entrarNoProjeto(r.page, 'Pesquisador Teste');
  await expect(r.page.getByTestId('grade')).toBeVisible();
  return r;
}

async function limparFiltros(page: Page) {
  const etiquetas = page.getByTestId('etiqueta-filtro');
  while ((await etiquetas.count()) > 0) await etiquetas.first().getByRole('button', { name: /Remover condição/ }).click();
}

/** Pela Tabela mestre: filtra pelo texto e abre a ficha da primeira linha que sobra. */
async function abrirFicha(page: Page, texto: string) {
  await page.getByRole('tab', { name: 'Tabela mestre' }).click();
  await expect(page.getByTestId('grade')).toBeVisible();
  await limparFiltros(page);
  await page.getByTestId('menu-condicao').click();
  await page.getByLabel('Texto da condição').fill(texto);
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('etiqueta-filtro')).toHaveCount(1);
  await page.getByRole('button', { name: /^Abrir a ficha de/ }).first().click();
  await expect(page.getByTestId('ficha')).toBeVisible();
}

const estadoDe = async (page: Page, video: 'L' | 'E', id: string) =>
  ((await page.evaluate((a) => window.sistemica.tabela.linhas({ alvos: [a] }), { video, id })) as LinhaTabela[])[0]!.estado;

async function modoAdministrador(page: Page, ligado: boolean) {
  await page.getByRole('button', { name: 'Configurações', exact: true }).click();
  const caixa = page.getByLabel('Modo administrador');
  if (ligado) await caixa.check();
  else await caixa.uncheck();
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
}

const historico = (page: Page) => page.getByRole('tab', { name: 'Histórico', exact: true });
const linhasBackup = (page: Page) => page.getByTestId('backup');

test('ponto pela barra do topo: criar, mudar dois estados, restaurar (modo administrador) e tudo volta, com o ponto automático na lista', async () => {
  const { app, page } = await abrir();
  try {
    // diálogo: nome obrigatório (o botão só liga com nome), Esc fecha, Enter cria
    const barra = page.getByRole('button', { name: 'Criar ponto de salvamento', exact: true });
    await barra.click();
    const dialogo = page.getByTestId('dialogo-ponto');
    await expect(dialogo).toBeVisible();
    await expect(dialogo.getByLabel('Nome do ponto')).toBeFocused();
    await expect(dialogo.getByRole('button', { name: 'Criar ponto', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialogo).toHaveCount(0);
    await barra.click();
    await dialogo.getByLabel('Nome do ponto').fill('x'.repeat(121));
    await expect(page.getByTestId('ponto-contador')).toHaveText('121/120');
    await expect(dialogo.getByRole('button', { name: 'Criar ponto', exact: true })).toBeDisabled();
    await dialogo.getByLabel('Nome do ponto').fill('Antes das mudanças');
    await dialogo.getByLabel('Nome do ponto').press('Enter');
    await expect(dialogo).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: 'Ponto de salvamento criado: Antes das mudanças' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.sistemica.ponto.listar())).toMatchObject([{ nome: 'Antes das mudanças', automatico: false }]);

    // dois estados mudados pela Ficha (dois lotes)
    await abrirFicha(page, 'Muy clara la explicación');
    const alvo1 = (await page.getByTestId('ficha-id').textContent())!; // "Laje · C0001"
    expect(alvo1).toBe('Laje · C0001');
    const faixa = page.getByTestId('faixa-categorias');
    await faixa.getByRole('button', { name: 'Confiável', exact: true }).click();
    await expect(faixa.getByRole('button', { name: 'Confiável', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await abrirFicha(page, 'no estoy de acuerdo con el plazo');
    await expect(page.getByTestId('ficha-id')).toHaveText('Laje · C0005.R01');
    await faixa.getByRole('button', { name: 'Não confiável', exact: true }).click();
    await expect(faixa.getByRole('button', { name: 'Não confiável', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(await estadoDe(page, 'L', 'C0001')).toBe('confiavel');
    expect(await estadoDe(page, 'L', 'C0005.R01')).toBe('nao_confiavel');

    // Ctrl+Z e Ctrl+Y não agem por trás do diálogo de criar ponto (o foco num botão dele, fora do campo de texto); na
    // Ficha há dois botões "Criar ponto de salvamento" (barra do topo e faixa), e os dois abrem o mesmo diálogo
    await page.getByRole('button', { name: 'Criar ponto de salvamento', exact: true }).first().click();
    await dialogo.getByRole('button', { name: 'Cancelar' }).focus();
    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.press('ControlOrMeta+y');
    await expect(dialogo).toBeVisible();
    expect([await n(app, 'desfazer'), await n(app, 'refazer')]).toEqual([0, 0]);
    await page.keyboard.press('Escape');
    await expect(dialogo).toHaveCount(0);

    // Histórico → Salvamentos; sem o modo administrador, Restaurar fica desligado, com o motivo
    await historico(page).click();
    await expect(page.getByTestId('salvamentos')).toBeVisible();
    await expect(page.getByTestId('linha-do-tempo')).toBeVisible();
    const ponto = page.getByTestId('ponto').filter({ hasText: 'Antes das mudanças' });
    await expect(ponto).toHaveCount(1);
    await expect(ponto).toContainText('Pesquisador Teste');
    await expect(ponto.getByTestId('ponto-automatico')).toHaveCount(0);
    await expect(ponto.getByRole('button', { name: 'Restaurar' })).toBeDisabled();
    await expect(page.getByTestId('salvamentos-aviso-restaurar')).toContainText('modo administrador');

    // modo administrador ligado em Configurações; Voltar traz o Histórico de volta
    await modoAdministrador(page, true);
    await expect(page.getByTestId('salvamentos')).toBeVisible();
    await expect(ponto.getByRole('button', { name: 'Restaurar' })).toBeEnabled();
    await capturar(page, 'salvamentos.png');

    // a confirmação diz o que vai acontecer; Cancelar não restaura
    const tabelaAntes = await n(app, 'tabela.obter');
    await ponto.getByRole('button', { name: 'Restaurar' }).click();
    const confirmar = page.getByRole('alertdialog');
    await expect(confirmar).toContainText("As mudanças feitas depois deste ponto serão revertidas. Antes, o programa cria o ponto 'antes de restaurar Antes das mudanças'.");
    // com a confirmação aberta (foco em Cancelar), Ctrl+Z e Ctrl+Y não desfazem nada por trás dela
    await expect(confirmar.getByRole('button', { name: 'Cancelar' })).toBeFocused();
    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.press('ControlOrMeta+y');
    await expect(confirmar).toBeVisible();
    expect([await n(app, 'desfazer'), await n(app, 'refazer')]).toEqual([0, 0]);
    expect(await estadoDe(page, 'L', 'C0005.R01')).toBe('nao_confiavel');
    await confirmar.getByRole('button', { name: 'Cancelar' }).click();
    await expect(confirmar).toHaveCount(0);
    expect(await estadoDe(page, 'L', 'C0001')).toBe('confiavel');
    expect(await n(app, 'ponto.restaurar')).toBe(0);

    await ponto.getByRole('button', { name: 'Restaurar' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Restaurar' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Ponto restaurado: Antes das mudanças' })).toBeVisible();

    // os estados voltaram e o ponto automático entrou na lista, marcado
    expect(await estadoDe(page, 'L', 'C0001')).toBe('nao_revisado');
    expect(await estadoDe(page, 'L', 'C0005.R01')).toBe('nao_revisado');
    const automatico = page.getByTestId('ponto').filter({ hasText: 'antes de restaurar Antes das mudanças' });
    await expect(automatico).toHaveCount(1);
    await expect(automatico.getByTestId('ponto-automatico')).toHaveText('automático');
    expect(((await page.evaluate(() => window.sistemica.ponto.listar())) as PontoInfo[]).filter((p) => p.automatico)).toHaveLength(1);
    // a pilha zerou
    await expect(page.getByRole('button', { name: 'Desfazer', exact: true })).toBeDisabled();

    // tudo foi recarregado: a Ficha que estava aberta mostra o estado de volta e a Tabela releu as linhas
    await page.getByRole('button', { name: 'Voltar', exact: true }).click(); // Histórico → Ficha
    await expect(page.getByTestId('ficha-id')).toHaveText('Laje · C0005.R01');
    await expect(faixa.getByRole('button', { name: 'Não confiável', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('tab', { name: 'Tabela mestre' }).click();
    await expect(page.getByTestId('grade')).toBeVisible();
    await expect.poll(() => n(app, 'tabela.obter')).toBeGreaterThan(tabelaAntes);
  } finally {
    await app.close();
  }
});

test('backups: lista com motivo em português, Fazer backup agora acrescenta uma linha, Exportar grava o arquivo, Restaurar volta o estado', async () => {
  const exportarPara = pastaTemporaria('sistemica-e2e-exportar-');
  const { app, page } = await abrir({ exportarPara });
  try {
    await historico(page).click();
    await expect(page.getByTestId('salvamentos')).toBeVisible();
    await expect(page.getByTestId('pontos-vazio')).toBeVisible();
    // o backup de abertura sai logo depois de abrir para escrita
    await expect.poll(() => page.evaluate(() => window.sistemica.backup.listar()).then((l) => (Array.isArray(l) ? l.length : 0))).toBe(1);
    await page.getByRole('button', { name: 'Atualizar', exact: true }).click(); // a aba relê a lista a cada Atualizar
    await expect(linhasBackup(page)).toHaveCount(1);
    await expect(linhasBackup(page).first()).toContainText('Abertura do projeto');
    await expect(linhasBackup(page).first()).toContainText('Não'); // não protegido

    // Fazer backup agora acrescenta uma linha (manual)
    await page.getByRole('button', { name: 'Fazer backup agora' }).click();
    await expect(linhasBackup(page)).toHaveCount(2);
    const manual = page.locator('[data-testid=backup][data-motivo=manual]');
    await expect(manual).toHaveCount(1);
    await expect(manual).toContainText('Sim'); // o manual é protegido: nunca sai na rotação
    await expect(manual).toContainText('Manual');
    await expect(manual).toContainText(/\d+(,\d)? (KB|MB)/);
    const idManual = (await manual.getAttribute('data-backup-id'))!;

    // Exportar…: com o gancho SISTEMICA_EXPORTAR_PARA não há diálogo (contrato 4.1, v1.9); se um diálogo aparecer, ele
    // cancela. O arquivo é `<id>.sqlite` (o nome sugerido, com a extensão forçada), gravado pelo `.parcial`: uma
    // exportação anterior com o mesmo nome é substituída e não sobra `.parcial`
    await app.evaluate(({ dialog }) => {
      dialog.showSaveDialog = (async () => ({ canceled: true, filePath: '' })) as never;
    });
    const destino = join(exportarPara, `${idManual}.sqlite`);
    writeFileSync(destino, 'exportação anterior');
    await manual.getByRole('button', { name: 'Exportar…' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Backup exportado.' })).toBeVisible();
    expect(readdirSync(exportarPara)).toEqual([`${idManual}.sqlite`]);
    expect(readFileSync(destino).subarray(0, 16).toString('latin1')).toBe('SQLite format 3\u0000');
    const exportado = new DatabaseSync(destino, { readOnly: true });
    try {
      expect((exportado.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check).toBe('ok');
    } finally {
      exportado.close();
    }

    // um estado mudado depois do backup manual; Restaurar o backup exige o modo administrador
    await page.evaluate(() => window.sistemica.lote.aplicar({ descricao: 'Mudar estado', operacoes: [{ tipo: 'estado.mudar', alvo: { video: 'L', id: 'C0001' }, valor: 'analisar' }] }));
    expect(await estadoDe(page, 'L', 'C0001')).toBe('analisar');
    await expect(manual.getByRole('button', { name: 'Restaurar' })).toBeDisabled();
    await modoAdministrador(page, true);
    await expect(manual.getByRole('button', { name: 'Restaurar' })).toBeEnabled();
    await manual.getByRole('button', { name: 'Restaurar' }).click();
    await expect(page.getByRole('alertdialog')).toContainText('mudanças feitas depois dele serão perdidas');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Restaurar' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Backup restaurado.' })).toBeVisible();
    expect(await estadoDe(page, 'L', 'C0001')).toBe('nao_revisado');

    // o `antes de restaurar` está na lista, protegido; o projeto reabriu para escrita
    const antes = page.locator('[data-testid=backup][data-motivo=antes-restauracao]');
    await expect(antes).toHaveCount(1);
    await expect(antes).toContainText('Antes de restaurar');
    await expect(antes).toContainText('Sim');
    await expect(page.getByTestId('faixa-so-leitura')).toHaveCount(0);
    expect(((await page.evaluate(() => window.sistemica.backup.listar())) as BackupInfo[]).some((b) => b.id === idManual)).toBe(true);
    await expect(page.getByRole('button', { name: 'Desfazer', exact: true })).toBeDisabled();
  } finally {
    await app.close();
  }
});

test('pasta de cópias: o convite da primeira abertura, "Agora não" só nesta sessão, "Escolher pasta" e o caminho em Configurações', async () => {
  const { app, page, dadosApp } = await abrir();
  const pasta = pastaTemporaria('sistemica-e2e-copias-');
  try {
    const convite = page.getByTestId('convite-copias');
    await expect(convite).toContainText('Escolha uma pasta para guardar cópias de segurança (pode ser no Google Drive ou no OneDrive)');
    await convite.getByRole('button', { name: 'Agora não' }).click();
    await expect(convite).toHaveCount(0);
    // "Agora não" vale para a sessão: voltar ao Início e reabrir não pergunta de novo
    await page.getByRole('button', { name: 'Voltar ao início' }).click();
    await page.getByRole('button', { name: /Laje e Eduardo/ }).first().click();
    await expect(page.getByTestId('grade')).toBeVisible();
    await expect(page.getByTestId('convite-copias')).toHaveCount(0);

    // Configurações: nenhuma pasta; Escolher… usa o diálogo do principal (aqui trocado) e grava a preferência
    await page.getByRole('button', { name: 'Configurações', exact: true }).click();
    await expect(page.getByTestId('cfg-pasta-caminho')).toHaveText('Nenhuma pasta escolhida');
    await app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [f] })) as never;
    }, pasta);
    await page.getByRole('button', { name: 'Escolher…' }).click();
    await expect(page.getByTestId('cfg-pasta-caminho')).toHaveText(pasta);
    expect((await page.evaluate(() => window.sistemica.preferencias.obter())).pastaCopias).toBe(pasta);

    // o backup seguinte também sai para a pasta escolhida (espelho em <pasta>/<idProjeto>/)
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await page.getByRole('tab', { name: 'Histórico', exact: true }).click();
    await page.getByRole('button', { name: 'Fazer backup agora' }).click();
    await expect.poll(() => readdirSync(pasta).length, { timeout: 20_000 }).toBeGreaterThan(0);
  } finally {
    await app.close();
  }
  // outra sessão com a pasta já escolhida: sem convite
  const outra = await lancar({ dadosApp });
  try {
    await entrarNoProjeto(outra.page, 'Pesquisador Teste');
    await expect(outra.page.getByTestId('grade')).toBeVisible();
    await expect(outra.page.getByTestId('convite-copias')).toHaveCount(0);
  } finally {
    await outra.app.close();
  }
});

test('só leitura (cadeia quebrada): faixa amarela com o motivo, botões de gravação desligados e o Início oferece restaurar', async () => {
  const primeira = await lancar({ pacote: await pacoteFicticio() });
  const { dadosApp } = primeira;
  let idProjeto = '';
  try {
    await entrarNoProjeto(primeira.page, 'Pesquisador Teste');
    await expect(primeira.page.getByTestId('grade')).toBeVisible();
    await expect.poll(() => primeira.page.evaluate(() => window.sistemica.backup.listar()).then((l) => (Array.isArray(l) ? l.length : 0))).toBe(1);
    idProjeto = readdirSync(join(dadosApp, 'projetos'))[0]!;
  } finally {
    await primeira.app.close();
  }
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(join(dadosApp, 'projetos', idProjeto, 'projeto.sqlite'));
  db.exec(`UPDATE evento SET hash = '${'a'.repeat(64)}' WHERE n = 1`);
  db.close();

  const segunda = await lancar({ dadosApp, conferidas: '*' });
  const { page } = segunda;
  try {
    await expect(page.getByRole('button', { name: /Laje e Eduardo/ }).first()).toBeVisible();
    await page.getByRole('button', { name: /Laje e Eduardo/ }).first().click();
    // não entra de imediato: o Início explica e lista os backups
    await expect(page.getByTestId('inicio-erro')).toContainText('O registro de mudanças não confere.');
    await expect(page.getByTestId('inicio-backup')).toHaveCount(1);
    await page.getByRole('button', { name: 'Abrir só para leitura' }).click();
    await expect(page.getByTestId('grade')).toBeVisible();
    await expect(page.getByTestId('faixa-so-leitura')).toHaveText(/Aberto só para leitura: O registro de mudanças não confere\./);
    // o "i" da faixa, com a cadeia quebrada, diz que reabrir oferece restaurar
    await page.getByTestId('faixa-so-leitura').getByRole('button', { name: 'Explicação' }).click();
    await expect(page.getByTestId('faixa-so-leitura').getByRole('tooltip')).toContainText('Ao abrir de novo, o Início oferece restaurar uma cópia de segurança.');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Criar ponto de salvamento', exact: true })).toBeDisabled();
    await historico(page).click();
    await expect(page.getByRole('button', { name: 'Fazer backup agora' })).toBeDisabled();
    await expect(page.getByTestId('salvamentos-aviso-restaurar')).toContainText('só para leitura');
    // Revisão: com o grupo conferido (gancho), as respostas em bloco e "Mudar estado dos selecionados" ficam desligados,
    // com o mesmo motivo das outras telas
    await page.getByRole('tab', { name: 'Revisão', exact: true }).click();
    await page.getByTestId('chip-r10-h4').click();
    await expect(page.getByTestId('painel-verificar')).toBeVisible();
    for (const nome of ['Aprovar todos (sim)', 'Recusar todos (não)', 'Limpar resposta']) {
      const b = page.getByRole('button', { name: nome });
      await expect(b).toBeDisabled();
      await expect(b).toHaveAttribute('title', 'O projeto está aberto só para leitura.');
    }
    await expect(page.getByTestId('menu-mudar-estado')).toBeDisabled();
    await expect(page.getByTestId('menu-mudar-estado')).toHaveAttribute('title', 'O projeto está aberto só para leitura.');
  } finally {
    await segunda.app.close();
  }
});

test('banco danificado: o Início oferece o backup e, depois de restaurar (sem modo administrador), o projeto abre', async () => {
  const primeira = await lancar({ pacote: await pacoteFicticio() });
  const { dadosApp } = primeira;
  let idProjeto = '';
  try {
    await entrarNoProjeto(primeira.page, 'Pesquisador Teste');
    await expect(primeira.page.getByTestId('grade')).toBeVisible();
    // um estado mudado e um backup manual depois dele: a cópia que a restauração oferece traz essa mudança
    await primeira.page.evaluate(() => window.sistemica.lote.aplicar({ descricao: 'Mudar estado', operacoes: [{ tipo: 'estado.mudar', alvo: { video: 'L', id: 'C0001' }, valor: 'analisar' }] }));
    await primeira.page.evaluate(() => window.sistemica.backup.criar());
    await expect.poll(() => primeira.page.evaluate(() => window.sistemica.backup.listar()).then((l) => (Array.isArray(l) ? l.length : 0))).toBe(2);
    idProjeto = readdirSync(join(dadosApp, 'projetos'))[0]!;
  } finally {
    await primeira.app.close();
  }
  const arquivo = join(dadosApp, 'projetos', idProjeto, 'projeto.sqlite');
  truncateSync(arquivo, Math.floor(statSync(arquivo).size / 2));

  const segunda = await lancar({ dadosApp });
  const { page } = segunda;
  try {
    await expect(page.getByRole('button', { name: /Laje e Eduardo/ }).first()).toBeVisible();
    await page.getByRole('button', { name: /Laje e Eduardo/ }).first().click();
    await expect(page.getByTestId('inicio-erro')).toContainText('O banco deste projeto está danificado.');
    const oferta = page.getByTestId('inicio-restaurar');
    await expect(oferta).toBeVisible();
    await expect(oferta.getByTestId('inicio-backup')).toHaveCount(2);
    await expect(oferta).toContainText('Abertura do projeto');
    await expect(oferta).toContainText('Manual');
    await capturar(page, 'inicio-restaurar.png');
    // o primeiro da lista é o mais recente (o manual, com o estado mudado); "Restaurar este" pergunta antes, com o foco
    // em "Cancelar": Cancelar não restaura nada
    const restaurarEste = oferta.getByTestId('inicio-backup').first().getByRole('button', { name: 'Restaurar este' });
    const dialogo = page.getByTestId('dialogo-confirmar');
    await restaurarEste.click();
    await expect(dialogo).toBeVisible();
    await expect(dialogo).toContainText(/^Trocar o banco atual por esta cópia de .+\?/);
    await expect(dialogo).toContainText('O banco atual é guardado como cópia protegida antes.');
    await expect(dialogo.getByRole('button', { name: 'Cancelar' })).toBeFocused();
    await dialogo.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialogo).toHaveCount(0);
    await expect(oferta).toBeVisible();
    expect(await segunda.app.evaluate(() => (globalThis as { __sistemicaChamadas?: Record<string, number> }).__sistemicaChamadas?.['projeto.restaurarGuiado'] ?? 0)).toBe(0);
    await restaurarEste.click();
    await dialogo.getByRole('button', { name: 'Restaurar', exact: true }).click();
    await expect(page.getByTestId('grade')).toBeVisible();
    await expect(page.getByTestId('faixa-so-leitura')).toHaveCount(0);
    expect(await estadoDe(page, 'L', 'C0001')).toBe('analisar');
    // a cópia do banco danificado está na lista de backups, sem Exportar nem Restaurar
    await historico(page).click();
    const danificado = page.locator('[data-testid=backup][data-motivo=danificado]');
    await expect(danificado).toHaveCount(1);
    await expect(danificado).toContainText('Banco danificado');
    await expect(danificado.getByRole('button')).toHaveCount(0);
  } finally {
    await segunda.app.close();
  }
});
