import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import type { LinhaTabela } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar, pacoteFicticio } from './ajuda';

// Edição na Tabela mestre com o preload real e o pacote fictício (48 comentários): cada ação do usuário é um lote só.

const chamadas = (app: ElectronApplication) => app.evaluate(() => ({ ...(globalThis as { __sistemicaChamadas?: Record<string, number> }).__sistemicaChamadas }));
const n = async (app: ElectronApplication, canal: string) => (await chamadas(app))[canal] ?? 0;

async function abrir(): Promise<{ app: ElectronApplication; page: Page }> {
  const { app, page } = await lancar({ pacote: await pacoteFicticio() });
  await entrarNoProjeto(page, 'Pesquisador Teste');
  await expect(page.getByTestId('grade')).toBeVisible();
  await expect(page.getByTestId('contador')).toContainText('48 de 48');
  return { app, page };
}

const linha = (page: Page, i: number): Locator => page.locator('[data-testid=linha]').nth(i);
const celula = (page: Page, i: number, coluna: string): Locator => linha(page, i).locator(`[data-coluna=${coluna}]`);

async function alvoDaLinha(page: Page, i: number) {
  const l = linha(page, i);
  return { video: (await l.getAttribute('data-video')) as 'L' | 'E', id: (await l.getAttribute('data-id'))! };
}

async function ligarModoAdministrador(page: Page) {
  await page.getByRole('button', { name: 'Configurações', exact: true }).click();
  await page.getByLabel('Modo administrador').check();
  await page.getByRole('tab', { name: 'Tabela mestre' }).click();
  await expect(page.getByTestId('grade')).toBeVisible();
}

test('editar estado com filtro ativo: a linha continua visível até Atualizar', async () => {
  const { app, page } = await abrir();
  try {
    // filtro: Estado contém "revisado" (todas as 48 linhas passam)
    await page.getByTestId('menu-condicao').click();
    await page.getByLabel('Coluna da condição').selectOption({ label: 'Estado' });
    await page.getByLabel('Texto da condição').fill('não revisado');
    await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('etiqueta-filtro')).toHaveCount(1);
    await expect(page.getByTestId('contador')).toContainText('48 de 48');

    const alvo = await alvoDaLinha(page, 0);
    await celula(page, 0, 'estado').click();
    const lista = page.getByRole('dialog', { name: 'Editar Estado' });
    await expect(lista).toBeVisible();
    await lista.getByRole('button', { name: 'Confiável', exact: true }).click();

    // a linha fica onde está, com o valor novo, mesmo fora do filtro (E2)
    await expect(celula(page, 0, 'estado')).toHaveText('Confiável');
    await expect(linha(page, 0)).toHaveAttribute('data-id', alvo.id);
    await expect(page.getByTestId('contador')).toContainText('48 de 48');
    expect(await n(app, 'lote.aplicar')).toBe(1);
    expect(await n(app, 'tabela.linhas')).toBe(1);
    await expect(page.getByRole('button', { name: 'Desfazer', exact: true })).toBeEnabled();

    // "Atualizar" refaz o filtro: a linha sai
    await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
    await expect(page.getByTestId('contador')).toContainText('47 de 48');
  } finally {
    await app.close();
  }
});

test('Enter confirma e Esc cancela no comentário rápido', async () => {
  const { app, page } = await abrir();
  try {
    await celula(page, 0, 'comentarioRapido').click();
    const campo = page.getByTestId('editor-texto');
    await expect(campo).toBeFocused();
    await campo.fill('falta Europa');
    await campo.press('Enter');
    await expect(campo).toHaveCount(0);
    await expect(celula(page, 0, 'comentarioRapido')).toHaveText('falta Europa');
    expect(await n(app, 'lote.aplicar')).toBe(1);
    // o foco volta à grade
    await expect(page.getByTestId('grade')).toBeFocused();

    await celula(page, 0, 'comentarioRapido').click();
    await page.getByTestId('editor-texto').fill('outro texto');
    await page.getByTestId('editor-texto').press('Escape');
    await expect(page.getByTestId('editor-texto')).toHaveCount(0);
    await expect(celula(page, 0, 'comentarioRapido')).toHaveText('falta Europa');
    expect(await n(app, 'lote.aplicar')).toBe(1);

    // Enter sem mudar nada não grava lote
    await celula(page, 0, 'comentarioRapido').click();
    await page.getByTestId('editor-texto').press('Enter');
    expect(await n(app, 'lote.aplicar')).toBe(1);

    // pelo teclado: seta até a célula e Enter abre o campo
    await page.getByTestId('grade').focus();
    await celula(page, 1, 'comentarioRapido').click();
    await page.getByTestId('editor-texto').press('Escape');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('editor-texto')).toBeFocused();
    await page.keyboard.press('Escape');
  } finally {
    await app.close();
  }
});

test('Ctrl+Z no campo desfaz o texto; fora do campo desfaz o lote', async () => {
  const { app, page } = await abrir();
  try {
    await celula(page, 0, 'comentarioRapido').click();
    await page.keyboard.type('abc');
    await page.keyboard.press('Enter');
    await expect(celula(page, 0, 'comentarioRapido')).toHaveText('abc');
    expect(await n(app, 'lote.aplicar')).toBe(1);

    // dentro do campo: o Ctrl+Z é do próprio campo e não chama o desfazer do programa
    await celula(page, 1, 'comentarioRapido').click();
    await page.keyboard.type('xyz');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByTestId('editor-texto')).toHaveValue('');
    expect(await n(app, 'desfazer')).toBe(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('editor-texto')).toHaveCount(0);

    // fora do campo (foco na grade): desfaz o lote e a linha volta
    await page.keyboard.press('ControlOrMeta+z');
    await expect(celula(page, 0, 'comentarioRapido')).toHaveText('');
    expect(await n(app, 'desfazer')).toBe(1);
  } finally {
    await app.close();
  }
});

test('Ctrl+Y refaz', async () => {
  const { app, page } = await abrir();
  try {
    await celula(page, 0, 'comentarioRapido').click();
    await page.keyboard.type('abc');
    await page.keyboard.press('Enter');
    await expect(celula(page, 0, 'comentarioRapido')).toHaveText('abc');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(celula(page, 0, 'comentarioRapido')).toHaveText('');
    await page.keyboard.press('ControlOrMeta+y');
    await expect(celula(page, 0, 'comentarioRapido')).toHaveText('abc');
    expect(await n(app, 'refazer')).toBe(1);
  } finally {
    await app.close();
  }
});

test('sem modo administrador, códigos ficam só para leitura com o aviso', async () => {
  const { app, page } = await abrir();
  try {
    await celula(page, 0, 'codigos').click();
    const editor = page.getByRole('dialog', { name: 'Editar Códigos' });
    await expect(editor).toBeVisible();
    await expect(editor.getByText('Ligue o modo administrador em Configurações para editar códigos.')).toBeVisible();
    const caixas = editor.locator('input[type=checkbox]');
    expect(await caixas.count()).toBeGreaterThan(0);
    for (let i = 0; i < (await caixas.count()); i++) await expect(caixas.nth(i)).toBeDisabled();
    await expect(editor.getByRole('button', { name: 'Aplicar' })).toHaveCount(0);
    await expect(editor.getByRole('button', { name: 'Abrir na ficha' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(editor).toHaveCount(0);
    expect(await n(app, 'lote.aplicar')).toBe(0);
  } finally {
    await app.close();
  }
});

test('com o modo, marcar um código cria a etiqueta e reconstruir.conferir continua igual', async () => {
  const { app, page } = await abrir();
  try {
    await ligarModoAdministrador(page);
    const alvo = await alvoDaLinha(page, 0);
    const literais = async () => {
      const [l] = (await page.evaluate((a) => window.sistemica.tabela.linhas({ alvos: [a] }), alvo)) as LinhaTabela[];
      return l!.codigos.filter((c) => c.camada === 'literal' && c.codigo !== 'SEM').map((c) => c.codigo);
    };
    const antes = await literais();

    await celula(page, 0, 'codigos').click();
    const editor = page.getByRole('dialog', { name: 'Editar Códigos' });
    await expect(editor).toBeVisible();
    await expect(editor.getByRole('button', { name: 'Aplicar' })).toBeDisabled();
    const livre = editor.locator('input[type=checkbox]:not(:checked)').first();
    const nome = (await livre.locator('xpath=..').innerText()).trim();
    await livre.check();
    await editor.getByRole('button', { name: 'Aplicar' }).click();
    await expect(editor).toHaveCount(0);

    await expect(celula(page, 0, 'codigos')).toContainText(nome);
    const depois = await literais();
    expect(depois).toHaveLength(antes.length + 1);
    expect(await n(app, 'lote.aplicar')).toBe(1);
    expect(await page.evaluate(() => window.sistemica.reconstruir.conferir())).toEqual({ igual: true, diferencas: [] });

    // um passo de desfazer volta ao que era
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(literais).toEqual(antes);
    expect(await page.evaluate(() => window.sistemica.reconstruir.conferir())).toEqual({ igual: true, diferencas: [] });
  } finally {
    await app.close();
  }
});

test('seleção de 3 linhas, mudar estado: um lote, um passo de desfazer', async () => {
  const { app, page } = await abrir();
  try {
    await linha(page, 0).getByRole('checkbox').click();
    await linha(page, 2).getByRole('checkbox').click({ modifiers: ['Shift'] });
    await expect(page.getByTestId('contador-selecao')).toHaveText('3 selecionados');
    await expect(linha(page, 1)).toHaveAttribute('aria-selected', 'true');

    await page.getByTestId('menu-acoes').click();
    const painel = page.getByRole('dialog', { name: 'Ações nos selecionados' });
    await painel.getByLabel('Novo estado').selectOption({ label: 'Analisar' });
    await painel.getByRole('button', { name: 'Mudar estado de 3 comentários' }).click();

    for (let i = 0; i < 3; i++) await expect(celula(page, i, 'estado')).toHaveText('Analisar');
    await expect(celula(page, 3, 'estado')).toHaveText('Não revisado');
    expect(await n(app, 'lote.aplicar')).toBe(1);
    expect(await n(app, 'tabela.linhas')).toBe(1);
    expect(await page.evaluate(() => window.sistemica.pilha.obter())).toMatchObject({ desfazer: 'Estado de 3 comentários: analisar' });

    // um Ctrl+Z desfaz as três
    await page.getByTestId('grade').focus();
    await page.keyboard.press('ControlOrMeta+z');
    for (let i = 0; i < 3; i++) await expect(celula(page, i, 'estado')).toHaveText('Não revisado');
    expect(await n(app, 'desfazer')).toBe(1);

    // sem modo administrador, o painel avisa e não deixa mexer em códigos
    await page.getByTestId('menu-acoes').click();
    await expect(page.getByRole('dialog', { name: 'Ações nos selecionados' }).getByText('Ligue o modo administrador em Configurações para editar códigos.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Adicionar código' })).toBeDisabled();
  } finally {
    await app.close();
  }
});

test('contador mostra os selecionados escondidos por filtro, e as ações só alcançam os visíveis', async () => {
  const { app, page } = await abrir();
  try {
    await linha(page, 0).getByRole('checkbox').click();
    await linha(page, 1).getByRole('checkbox').click({ modifiers: ['ControlOrMeta'] });
    const id0 = (await alvoDaLinha(page, 0)).id;
    // filtro que deixa só a primeira linha marcada: texto do ID
    await page.getByTestId('menu-condicao').click();
    await page.getByLabel('Coluna da condição').selectOption({ label: 'ID' });
    await page.getByLabel('Texto da condição').fill(id0);
    await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('contador-selecao')).toHaveText('2 selecionados (1 visível)');
    await page.getByTestId('menu-acoes').click();
    await page.getByRole('dialog', { name: 'Ações nos selecionados' }).getByRole('button', { name: /Mudar estado de 1 comentário$/ }).click();
    expect(await n(app, 'lote.aplicar')).toBe(1);
  } finally {
    await app.close();
  }
});

test('localizar e substituir em comentário rápido: um lote; desfazer volta tudo', async () => {
  const { app, page } = await abrir();
  try {
    // prepara dois comentários com "Europa" (um com duas vezes), por lote direto
    const a0 = await alvoDaLinha(page, 0);
    const a1 = await alvoDaLinha(page, 1);
    await page.evaluate(
      (alvos) =>
        window.sistemica.lote.aplicar({
          descricao: 'Preparar',
          operacoes: [
            { tipo: 'comentario_rapido.mudar', alvo: alvos[0]!, valor: 'falta Europa e Europa' },
            { tipo: 'comentario_rapido.mudar', alvo: alvos[1]!, valor: 'Europa' },
          ],
        }),
      [a0, a1],
    );
    await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
    await expect(celula(page, 0, 'comentarioRapido')).toHaveText('falta Europa e Europa');

    await page.getByTestId('menu-substituir').click();
    const painel = page.getByRole('dialog', { name: 'Localizar e substituir' });
    await painel.getByLabel('Texto a localizar').fill('Europa');
    await painel.getByLabel('Substituir por').fill('Brasil');
    await expect(page.getByTestId('contagem-substituir')).toHaveText('3 ocorrências em 2 comentários');
    await painel.getByRole('button', { name: 'Substituir…' }).click();
    // antes de confirmar nada mudou
    await expect(page.getByTestId('confirmacao-substituir')).toContainText('3 ocorrências em 2 comentários');
    expect(await n(app, 'lote.aplicar')).toBe(1);
    await painel.getByRole('button', { name: 'Voltar' }).click();
    await expect(page.getByTestId('contagem-substituir')).toBeVisible();
    await painel.getByRole('button', { name: 'Substituir…' }).click();
    await painel.getByRole('button', { name: 'Confirmar' }).click();

    await expect(celula(page, 0, 'comentarioRapido')).toHaveText('falta Brasil e Brasil');
    await expect(celula(page, 1, 'comentarioRapido')).toHaveText('Brasil');
    expect(await n(app, 'lote.aplicar')).toBe(2);
    expect(await page.evaluate(() => window.sistemica.pilha.obter())).toMatchObject({ desfazer: 'Substituir "Europa" por "Brasil" (3 ocorrências)' });

    // um desfazer volta os dois comentários
    await page.getByTestId('grade').focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(celula(page, 0, 'comentarioRapido')).toHaveText('falta Europa e Europa');
    await expect(celula(page, 1, 'comentarioRapido')).toHaveText('Europa');
    expect(await n(app, 'desfazer')).toBe(1);
  } finally {
    await app.close();
  }
});
