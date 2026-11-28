import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { Alvo, GrupoResumo, LinhaTabela } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar, pacoteFicticio } from './ajuda';

// Revisão com o preload real e o pacote fictício: só comentários de grupos de Verificar, chips, respostas em bloco
// (um lote, um Ctrl+Z) e a mudança de estado em bloco, que respeita a regra E2 e usa as mesmas linhas da Tabela mestre.

const chamadas = (app: ElectronApplication) => app.evaluate(() => ({ ...(globalThis as { __sistemicaChamadas?: Record<string, number> }).__sistemicaChamadas }));
const n = async (app: ElectronApplication, canal: string) => (await chamadas(app))[canal] ?? 0;

async function abrir(conferidas?: string): Promise<{ app: ElectronApplication; page: Page }> {
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), ...(conferidas ? { conferidas } : {}) });
  await entrarNoProjeto(page, 'Pesquisador Teste');
  await expect(page.getByTestId('grade')).toBeVisible();
  await page.getByRole('tab', { name: 'Revisão', exact: true }).click();
  await expect(page.getByTestId('revisao-lista')).toBeVisible();
  return { app, page };
}

/** Linhas da lista (a lista é virtualizada: o total vem do `aria-rowcount`, que conta o cabeçalho). */
const total = async (page: Page) => Number(await page.getByTestId('revisao-lista').getAttribute('aria-rowcount')) - 1;
const so = (page: Page) => page.getByLabel('Só pendentes');
const linhasDe = (page: Page, alvos: Alvo[]) => page.evaluate((a) => window.sistemica.tabela.linhas({ alvos: a }), alvos) as Promise<LinhaTabela[]>;
const grupos = (page: Page) => page.evaluate(() => window.sistemica.verificar.grupos()) as Promise<GrupoResumo[]>;

test('a aba mostra só comentários com grupo; o chip de um grupo filtra', async () => {
  const { app, page } = await abrir();
  try {
    const todas = (await page.evaluate(() => window.sistemica.tabela.obter())) as LinhaTabela[];
    const comGrupo = todas.filter((l) => l.grupos.length > 0);
    expect(comGrupo.length).toBeGreaterThan(0);
    expect(comGrupo.length).toBeLessThan(todas.length);

    // cartões e chips
    await expect(page.getByTestId('cartao-para-revisar')).toContainText(`de ${comGrupo.length}`);
    await expect(page.getByTestId('cartao-perguntas')).toContainText('aguardam conferência');
    await expect(page.getByTestId('cartao-ampliacoes')).toContainText('R13-H3: 1 · sem resposta');
    await expect(page.getByTestId('cartao-hoje')).toContainText('0');
    await expect(page.getByTestId('chip-todos')).toContainText(String(comGrupo.length));

    // Todos, sem "Só pendentes": exatamente os comentários que têm grupo
    await expect(so(page)).toBeChecked();
    await so(page).uncheck();
    expect(await total(page)).toBe(comGrupo.length);

    // o chip de um grupo filtra; "Todos" volta
    const lista = await grupos(page);
    const r10 = lista.find((g) => g.id === 'r10-h4')!;
    await page.getByTestId('chip-r10-h4').click();
    await expect(page.getByTestId('chip-r10-h4')).toHaveAttribute('aria-pressed', 'true');
    expect(await total(page)).toBe(r10.membros);
    const idsMostrados = await page.getByTestId('linha-revisao').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-video')}:${e.getAttribute('data-id')}`));
    const doGrupo = new Set(todas.filter((l) => l.grupos.includes('r10-h4')).map((l) => `${l.video}:${l.id}`));
    expect(idsMostrados.length).toBe(r10.membros);
    expect(idsMostrados.every((k) => doGrupo.has(k))).toBe(true);
    await page.getByTestId('chip-todos').click();
    expect(await total(page)).toBe(comGrupo.length);

    // a busca olha texto e ID; sem acento nem caixa
    await page.getByLabel('Buscar no texto ou no ID').fill(comGrupo[0]!.id.toLowerCase());
    expect(await total(page)).toBeGreaterThan(0);
    await page.getByLabel('Buscar no texto ou no ID').fill('zzzz-nao-existe');
    expect(await total(page)).toBe(0);
    await expect(page.getByTestId('revisao-vazia')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('sem a conferência do pesquisador os botões de resposta ficam desligados', async () => {
  const { app, page } = await abrir();
  try {
    await page.getByTestId('chip-r13-h3').click();
    await expect(page.getByTestId('painel-verificar')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aprovar todos (sim)' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Recusar todos (não)' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Limpar resposta' })).toBeDisabled();
    await expect(page.getByTestId('aguardando-conferencia')).toContainText('Aguardando conferência do pesquisador');
    expect(await n(app, 'verificar.responder')).toBe(0);
  } finally {
    await app.close();
  }
});

test('Recusar todos em r13-h3 pede confirmação, tira os códigos e um Ctrl+Z desfaz tudo', async () => {
  const { app, page } = await abrir('*');
  try {
    const grupo = (await grupos(page)).find((g) => g.id === 'r13-h3')!;
    expect(grupo.conferido).toBe(true);
    const membros = (await page.evaluate(() => window.sistemica.verificar.membros({ grupo: 'r13-h3' }))) as Alvo[];
    const antes = await linhasDe(page, membros);
    const pilhaAntes = await page.evaluate(() => window.sistemica.pilha.obter());

    await page.getByTestId('chip-r13-h3').click();
    await page.getByRole('button', { name: 'Recusar todos (não)' }).click();
    const confirmar = page.getByTestId('confirmar-recusa');
    await expect(confirmar).toContainText(/\d+ códigos? ou ato(r|res) (vai|vão) sair/);
    // cancelar não grava nada
    await confirmar.getByRole('button', { name: 'Cancelar' }).click();
    await expect(confirmar).toHaveCount(0);
    expect(await n(app, 'verificar.responder')).toBe(0);

    await page.getByRole('button', { name: 'Recusar todos (não)' }).click();
    await page.getByRole('button', { name: 'Confirmar recusa' }).click();
    await expect(page.getByTestId('resposta-atual')).toHaveText('não');
    expect(await n(app, 'verificar.responder')).toBe(1);
    const depois = await linhasDe(page, membros);
    const conta = (ls: LinhaTabela[]) => ls.reduce((s, l) => s + l.codigos.length + l.atores.length, 0);
    expect(conta(depois)).toBeLessThan(conta(antes));
    await expect(page.getByTestId('cartao-ampliacoes')).toContainText('R13-H3: 1 · não');

    // um Ctrl+Z desfaz a resposta inteira
    await page.getByRole('heading', { name: 'Revisão', exact: true }).click();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByTestId('resposta-atual')).toHaveText('sem resposta');
    expect(await n(app, 'desfazer')).toBe(1);
    expect(await linhasDe(page, membros)).toEqual(antes);
    // a pilha voltou ao que era, e a resposta desfeita espera no refazer: um passo só
    expect(await page.evaluate(() => window.sistemica.pilha.obter())).toMatchObject({ desfazer: (pilhaAntes as { desfazer: string | null }).desfazer, refazer: 'Recusar todos (não): Fraude eleitoral (R13-H3)' });
  } finally {
    await app.close();
  }
});

test('a recusa do principal aparece com o motivo, sem ser engolida', async () => {
  const { app, page } = await abrir('*');
  try {
    // "sim" em r10-h4 marca os membros como Confiável; depois, um membro é mexido à mão (modo administrador não é
    // preciso para o estado) e a troca da resposta é recusada com o motivo do principal
    await page.getByTestId('chip-r10-h4').click();
    await page.getByRole('button', { name: 'Aprovar todos (sim)' }).click();
    await expect(page.getByTestId('resposta-atual')).toHaveText('sim');
    const membros = (await page.evaluate(() => window.sistemica.verificar.membros({ grupo: 'r10-h4' }))) as Alvo[];
    const alvo = membros[0]!;
    const r = await page.evaluate((a) => window.sistemica.lote.aplicar({ descricao: 'à mão', operacoes: [{ tipo: 'estado.mudar', alvo: a, valor: 'analisar' }] }), alvo);
    expect(r).toMatchObject({ lote: expect.any(Number) });

    await page.getByRole('button', { name: 'Recusar todos (não)' }).click();
    await page.getByRole('button', { name: 'Confirmar recusa' }).click();
    const recusa = page.getByTestId('resposta-recusa');
    await expect(recusa).toContainText('Não foi possível responder');
    await expect(recusa).toContainText(/mudou depois da resposta atual/);
    // o aviso da janela também mostra o motivo
    await expect(page.getByRole('status')).toContainText(/mudou depois da resposta atual/);
    await expect(page.getByTestId('resposta-atual')).toHaveText('sim');
  } finally {
    await app.close();
  }
});

test('mudar o estado de dois selecionados: a linha fica até Atualizar (E2) e a Tabela mestre já mostra o estado novo', async () => {
  const { app, page } = await abrir();
  try {
    const carregadas = await n(app, 'tabela.obter');
    const antes = await total(page);
    expect(antes).toBeGreaterThan(2);
    const linhas = page.getByTestId('linha-revisao');
    const alvos: Alvo[] = [];
    for (const i of [0, 1]) {
      const l = linhas.nth(i);
      alvos.push({ video: (await l.getAttribute('data-video')) as 'L' | 'E', id: (await l.getAttribute('data-id'))! });
      await l.getByRole('checkbox').click();
    }
    await expect(page.getByTestId('contador-selecao-revisao')).toHaveText('2 selecionados');

    await page.getByTestId('menu-mudar-estado').click();
    await page.getByLabel('Novo estado').selectOption({ label: 'Confiável' });
    await page.getByRole('button', { name: 'Mudar estado de 2 comentários' }).click();
    await expect.poll(() => n(app, 'lote.aplicar')).toBe(1); // um lote só

    // as duas continuam na lista, agora com a marca "revisado"
    await expect(linhas.nth(0).getByTestId('marca-revisado')).toBeVisible();
    await expect(linhas.nth(1).getByTestId('marca-revisado')).toBeVisible();
    expect(await total(page)).toBe(antes);

    // a Tabela mestre mostra o estado novo sem recarregar
    await page.getByRole('tab', { name: 'Tabela mestre', exact: true }).click();
    await expect(page.getByTestId('grade')).toBeVisible();
    expect((await linhasDe(page, alvos)).map((l) => l.estado)).toEqual(['confiavel', 'confiavel']);
    const visivel = page.locator(`[data-testid=linha][data-id="${alvos[0]!.id}"][data-video="${alvos[0]!.video}"] [data-coluna=estado]`);
    if (await visivel.count()) await expect(visivel).toHaveText('Confiável');
    expect(await n(app, 'tabela.obter')).toBe(carregadas);

    // de volta à Revisão, a vista continua como estava; "Atualizar" tira as duas
    await page.getByRole('tab', { name: 'Revisão', exact: true }).click();
    expect(await total(page)).toBe(antes);
    await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
    await expect.poll(() => total(page)).toBe(antes - 2);
    expect(await n(app, 'tabela.obter')).toBe(carregadas + 1);
    await expect(page.getByTestId('cartao-hoje')).toContainText('2');
  } finally {
    await app.close();
  }
});

test('captura da tela de Revisão (para o relatório)', async () => {
  const { app, page } = await abrir('*');
  try {
    await so(page).uncheck();
    await page.getByTestId('chip-r10-h4').click();
    await page.getByRole('button', { name: 'Aprovar todos (sim)' }).click();
    await expect(page.getByTestId('resposta-atual')).toHaveText('sim');
    const destino = process.env.SISTEMICA_CAPTURA_REVISAO;
    if (destino) {
      mkdirSync(dirname(destino), { recursive: true });
      await page.screenshot({ path: destino });
    }
  } finally {
    await app.close();
  }
});
