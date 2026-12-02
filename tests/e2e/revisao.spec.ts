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

test('troca com um comentário mexido à mão (D1): o diálogo lista o rótulo, Cancelar não grava, Confirmar vale para o grupo inteiro e Ctrl+Z devolve a correção', async () => {
  const { app, page } = await abrir('*');
  try {
    // "sim" em r10-h4 leva os membros a Confiável; depois, um membro é mexido à mão (o estado não pede o modo
    // administrador) e a troca para "não" pede confirmação, com o rótulo dele
    await page.getByTestId('chip-r10-h4').click();
    await page.getByRole('button', { name: 'Aprovar todos (sim)' }).click();
    await expect(page.getByTestId('resposta-atual')).toHaveText('sim');
    const alvo = { video: 'L' as const, id: 'C0018' };
    const r = await page.evaluate((a) => window.sistemica.lote.aplicar({ descricao: 'à mão', operacoes: [{ tipo: 'estado.mudar', alvo: a, valor: 'analisar' }] }), alvo);
    expect(r).toMatchObject({ lote: expect.any(Number) });
    const estadoDe = async () => (await linhasDe(page, [alvo]))[0]!.estado;
    const ultimoLote = async () => (await page.evaluate(() => window.sistemica.historico.consultar({ pagina: 0 })) as { lote: number }[])[0]!.lote;
    const loteAntes = await ultimoLote();

    await page.getByRole('button', { name: 'Recusar todos (não)' }).click();
    await page.getByRole('button', { name: 'Confirmar recusa' }).click();
    const dialogo = page.getByTestId('confirmar-pedido');
    await expect(dialogo).toBeVisible();
    await expect(page.getByTestId('texto-pedido')).toHaveText(
      'Estes comentários foram mexidos à mão, ou por outra resposta ou importação: Laje C0018. Trocar a resposta vale para o grupo inteiro e substitui essas mudanças. Ctrl+Z desfaz.',
    );
    // o foco começa em Cancelar
    await expect(dialogo.getByRole('button', { name: 'Cancelar' })).toBeFocused();
    // Ctrl+Z com o diálogo aberto não faz nada, nem com o foco fora dele
    const pilhaAntes = await page.evaluate(() => window.sistemica.pilha.obter());
    await page.keyboard.press('ControlOrMeta+z');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('ControlOrMeta+z');
    await expect(dialogo).toBeVisible();
    expect(await page.evaluate(() => window.sistemica.pilha.obter())).toEqual(pilhaAntes);
    expect(await ultimoLote()).toBe(loteAntes);
    expect(await estadoDe()).toBe('analisar');
    await dialogo.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialogo).toHaveCount(0);
    await expect(page.getByTestId('resposta-atual')).toHaveText('sim');
    expect(await ultimoLote()).toBe(loteAntes);
    expect(await estadoDe()).toBe('analisar');
    // o foco volta ao botão que abriu o pedido
    await expect(page.getByRole('button', { name: 'Recusar todos (não)' })).toBeFocused();

    // Esc fecha como Cancelar, sem gravar
    await page.getByRole('button', { name: 'Recusar todos (não)' }).click();
    await page.getByRole('button', { name: 'Confirmar recusa' }).click();
    await expect(dialogo).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialogo).toHaveCount(0);
    expect(await ultimoLote()).toBe(loteAntes);

    // de novo, e Confirmar: o grupo inteiro fica como o "não" pede, inclusive o membro mexido à mão
    await page.getByRole('button', { name: 'Recusar todos (não)' }).click();
    await page.getByRole('button', { name: 'Confirmar recusa' }).click();
    await dialogo.getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByTestId('resposta-atual')).toHaveText('não');
    await expect(page.getByTestId('resposta-avisos')).toContainText('Mudanças substituídas em: Laje C0018');
    expect(await estadoDe()).toBe('nao_revisado');

    // um Ctrl+Z devolve a resposta e exatamente a correção manual
    await page.getByRole('heading', { name: 'Revisão', exact: true }).click();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByTestId('resposta-atual')).toHaveText('sim');
    expect(await estadoDe()).toBe('analisar');
    // o resultado da resposta desfeita sai da tela (revisão da Etapa 2): os avisos falavam de uma resposta que não vale mais
    await expect(page.getByTestId('resposta-avisos')).toHaveCount(0);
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
    // e a linha na grade (a grade é virtualizada: filtra pelo ID antes, e então a linha está na tela)
    await page.getByTestId('menu-condicao').click();
    await page.getByLabel('Coluna da condição').selectOption({ label: 'ID' });
    await page.getByLabel('Texto da condição').fill(alvos[0]!.id);
    await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await page.keyboard.press('Escape');
    const visivel = page.locator(`[data-testid=linha][data-id="${alvos[0]!.id}"][data-video="${alvos[0]!.video}"] [data-coluna=estado]`);
    await expect(visivel).toHaveText('Confiável');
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

// ---- Revisão rápida e fila da Ficha (Tarefa 7) ----

const NOME_VIDEO = { L: 'Laje', E: 'Eduardo' } as const;
const janela = (page: Page) => page.getByTestId('revisao-rapida');
const tituloDe = (a: Alvo) => `Revisão rápida · ${NOME_VIDEO[a.video]} ${a.id}`;
const AVISO_ADMIN = 'Ligue o modo administrador em Configurações para editar códigos.';

/** Alvos das primeiras `k` linhas da lista, na ordem mostrada (a lista é virtualizada, mas as primeiras estão na tela). */
async function primeirasLinhas(page: Page, k: number): Promise<Alvo[]> {
  const els = page.getByTestId('linha-revisao');
  await expect.poll(() => els.count()).toBeGreaterThanOrEqual(k);
  const alvos: Alvo[] = [];
  for (let i = 0; i < k; i++) alvos.push({ video: (await els.nth(i).getAttribute('data-video')) as 'L' | 'E', id: (await els.nth(i).getAttribute('data-id'))! });
  return alvos;
}
const linhaDaLista = (page: Page, a: Alvo) => page.locator(`[data-testid=linha-revisao][data-id="${a.id}"][data-video="${a.video}"]`);
type FichaLida = { linha: LinhaTabela; anotacoes: { texto: string }[]; aplicacoes: { codigo: string; camada: string }[] };
const fichaDe = (page: Page, a: Alvo) => page.evaluate((x) => window.sistemica.comentario.obter(x), a) as Promise<FichaLida>;
const pilhaDe = (page: Page) => page.evaluate(() => window.sistemica.pilha.obter()) as Promise<{ desfazer: string | null; refazer: string | null }>;
const codigosLiterais = (f: FichaLida) => f.aplicacoes.filter((x) => x.camada === 'literal' && x.codigo !== 'SEM').map((x) => x.codigo).sort();
const todasAsLinhas = (page: Page) => page.evaluate(() => window.sistemica.tabela.obter()) as Promise<LinhaTabela[]>;
const comCodigoEditavel = (ls: LinhaTabela[]) => ls.find((l) => l.grupos.length > 0 && l.codigos.some((c) => c.camada === 'literal' && c.codigo !== 'SEM'))!;

test('Revisar abre a janela; Salvar e próximo grava as três mudanças num lote, abre o seguinte, e um Ctrl+Z desfaz tudo', async () => {
  const { app, page } = await abrir();
  try {
    const [a, b] = await primeirasLinhas(page, 2);
    const antes = await fichaDe(page, a!);
    const pilhaAntes = await pilhaDe(page);

    await linhaDaLista(page, a!).getByRole('button', { name: /^Revisar/ }).click();
    await expect(janela(page)).toBeVisible();
    await expect(page.getByTestId('rapida-titulo')).toHaveText(tituloDe(a!));
    await expect(page.getByTestId('rapida-texto')).toContainText(antes.linha.texto.slice(0, 12));
    await expect(page.getByTestId('rapida-grupos')).not.toBeEmpty();
    await expect(page.getByTestId('rapida-contagem')).toHaveText(/^1 de \d+/);

    const novaPosicao = antes.linha.posicao === 'C' ? 'alinhado' : 'contrário';
    const novoEstado = antes.linha.estado === 'confiavel' ? 'Analisado' : 'Confiável';
    await janela(page).getByRole('radio', { name: novaPosicao, exact: true }).check();
    await janela(page).getByRole('radio', { name: novoEstado, exact: true }).check();
    await janela(page).getByLabel('Comentário da revisão (opcional)').fill('Conferido na revisão rápida');
    expect(await n(app, 'lote.aplicar')).toBe(0); // nada grava antes do Salvar

    await janela(page).getByRole('button', { name: 'Salvar e próximo' }).click();
    await expect(page.getByTestId('rapida-titulo')).toHaveText(tituloDe(b!));
    expect(await n(app, 'lote.aplicar')).toBe(1); // um lote só
    // o seguinte abre limpo
    await expect(janela(page).getByLabel('Comentário da revisão (opcional)')).toHaveValue('');
    await expect(page.getByTestId('rapida-contagem')).toHaveText(/^2 de \d+/);

    const depois = await fichaDe(page, a!);
    expect(depois.linha.posicao).toBe(novaPosicao === 'alinhado' ? 'A' : 'C');
    expect(depois.linha.estado).toBe(novoEstado === 'Analisado' ? 'analisado' : 'confiavel');
    expect(depois.anotacoes.map((x) => x.texto)).toContain('Conferido na revisão rápida');
    expect((await pilhaDe(page)).desfazer).toBe(`Revisão rápida de ${a!.video} ${a!.id}`);

    // um Ctrl+Z desfaz posição, estado e anotação juntos
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => (await pilhaDe(page)).desfazer).toBe(pilhaAntes.desfazer);
    expect(await n(app, 'desfazer')).toBe(1);
    const volta = await fichaDe(page, a!);
    expect(volta.linha).toEqual(antes.linha);
    expect(volta.anotacoes).toEqual(antes.anotacoes);
    expect((await pilhaDe(page)).refazer).toBe(`Revisão rápida de ${a!.video} ${a!.id}`);
  } finally {
    await app.close();
  }
});

test('teclado: Enter salva e avança, Enter no campo de comentário quebra a linha, Esc fecha sem gravar, Pular avança', async () => {
  const { app, page } = await abrir();
  try {
    await so(page).uncheck();
    const [a, b, c] = await primeirasLinhas(page, 3);
    await linhaDaLista(page, a!).getByRole('button', { name: /^Revisar/ }).click();
    await expect(page.getByTestId('rapida-titulo')).toHaveText(tituloDe(a!));

    // Enter no campo de comentário é quebra de linha: não grava nem avança
    const campo = janela(page).getByLabel('Comentário da revisão (opcional)');
    await campo.fill('linha 1');
    await campo.press('Enter');
    await campo.pressSequentially('linha 2');
    await expect(campo).toHaveValue('linha 1\nlinha 2');
    await expect(page.getByTestId('rapida-titulo')).toHaveText(tituloDe(a!));
    expect(await n(app, 'lote.aplicar')).toBe(0);

    // Esc com o comentário escrito pergunta antes; "Continuar revisando" (o padrão, com o foco) mantém o texto
    await page.keyboard.press('Escape');
    const pergunta = page.getByTestId('rapida-descartar');
    await expect(pergunta).toContainText('Descartar o que você mudou neste comentário?');
    await expect(pergunta.getByRole('button', { name: 'Continuar revisando' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(pergunta).toHaveCount(0);
    await expect(janela(page)).toBeVisible();
    await expect(campo).toHaveValue('linha 1\nlinha 2');
    // Esc de novo e, agora, "Descartar": fecha sem gravar nada
    await page.keyboard.press('Escape');
    await expect(pergunta).toBeVisible();
    await page.keyboard.press('Escape'); // Esc na pergunta = continuar revisando
    await expect(pergunta).toHaveCount(0);
    await expect(janela(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await pergunta.getByRole('button', { name: 'Descartar', exact: true }).click();
    await expect(janela(page)).toHaveCount(0);
    expect(await n(app, 'lote.aplicar')).toBe(0);
    expect((await fichaDe(page, a!)).anotacoes).toEqual([]);

    // reabre: Enter (com o foco numa opção) grava e avança
    await linhaDaLista(page, a!).getByRole('button', { name: /^Revisar/ }).click();
    await expect(campo).toHaveValue('');
    await janela(page).getByRole('radio', { name: 'Analisar', exact: true }).check();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('rapida-titulo')).toHaveText(tituloDe(b!));
    expect(await n(app, 'lote.aplicar')).toBe(1);
    expect((await fichaDe(page, a!)).linha.estado).toBe('analisar');

    // Ctrl+Enter no campo de comentário também salva e avança
    await campo.fill('ok');
    await campo.press('ControlOrMeta+Enter');
    await expect(page.getByTestId('rapida-titulo')).toHaveText(tituloDe(c!));
    expect((await fichaDe(page, b!)).anotacoes.map((x) => x.texto)).toEqual(['ok']);

    // Salvar e próximo sem mudança só avança, e Pular também: nenhum lote novo
    const lotes = await n(app, 'lote.aplicar');
    await janela(page).getByRole('button', { name: 'Salvar e próximo' }).click();
    await expect(page.getByTestId('rapida-contagem')).toHaveText(/^4 de /);
    await janela(page).getByRole('button', { name: 'Pular' }).click();
    await expect(page.getByTestId('rapida-contagem')).toHaveText(/^5 de /);
    expect(await n(app, 'lote.aplicar')).toBe(lotes);
  } finally {
    await app.close();
  }
});

test('no fim da lista, Pular e Salvar e próximo fecham a janela com o aviso "Fim da lista"', async () => {
  const { app, page } = await abrir();
  try {
    await page.getByTestId('chip-r13-h3').click();
    await expect.poll(() => total(page)).toBe(1);
    const [a] = await primeirasLinhas(page, 1);
    await linhaDaLista(page, a!).getByRole('button', { name: /^Revisar/ }).click();
    await expect(page.getByTestId('rapida-contagem')).toHaveText('1 de 1');
    await janela(page).getByRole('button', { name: 'Pular' }).click();
    await expect(janela(page)).toHaveCount(0);
    await expect(page.getByRole('status')).toContainText('Fim da lista');

    await linhaDaLista(page, a!).getByRole('button', { name: /^Revisar/ }).click();
    await janela(page).getByRole('radio', { name: 'Confiável', exact: true }).check();
    await janela(page).getByRole('button', { name: 'Salvar e próximo' }).click();
    await expect(janela(page)).toHaveCount(0);
    await expect(page.getByRole('status')).toContainText('Fim da lista');
    expect((await fichaDe(page, a!)).linha.estado).toBe('confiavel');
  } finally {
    await app.close();
  }
});

test('sem o modo administrador: etiquetas sem "x", sem "+ código" e o aviso no lugar; posição, estado e comentário ainda gravam', async () => {
  const { app, page } = await abrir();
  try {
    const l = comCodigoEditavel(await todasAsLinhas(page));
    expect(l).toBeDefined();
    const alvo: Alvo = { video: l.video, id: l.id };
    const antes = await fichaDe(page, alvo);
    await so(page).uncheck();

    await linhaDaLista(page, alvo).getByRole('button', { name: /^Revisar/ }).scrollIntoViewIfNeeded();
    await linhaDaLista(page, alvo).getByRole('button', { name: /^Revisar/ }).click();
    await expect(page.getByTestId('rapida-titulo')).toHaveText(tituloDe(alvo));
    await expect(page.getByTestId('rapida-tag').first()).toBeVisible();
    await expect(janela(page).getByRole('button', { name: /Remover código/ })).toHaveCount(0);
    await expect(janela(page).getByRole('button', { name: '+ código' })).toHaveCount(0);
    await expect(page.getByTestId('rapida-aviso-admin')).toHaveText(AVISO_ADMIN);

    await janela(page).getByRole('radio', { name: antes.linha.estado === 'analisado' ? 'Confiável' : 'Analisado', exact: true }).check();
    await janela(page).getByLabel('Comentário da revisão (opcional)').fill('só estado e comentário');
    await janela(page).getByRole('button', { name: 'Salvar e próximo' }).click();
    await expect.poll(() => n(app, 'lote.aplicar')).toBe(1);
    const depois = await fichaDe(page, alvo);
    expect(depois.aplicacoes).toEqual(antes.aplicacoes); // códigos intocados
    expect(depois.anotacoes.map((x) => x.texto)).toContain('só estado e comentário');
  } finally {
    await app.close();
  }
});

test('com o modo administrador: tirar e acrescentar código na janela é parte do mesmo lote, e um Ctrl+Z volta tudo', async () => {
  const { app, page } = await abrir();
  try {
    const l = comCodigoEditavel(await todasAsLinhas(page));
    const alvo: Alvo = { video: l.video, id: l.id };
    const antes = await fichaDe(page, alvo);

    await page.getByRole('button', { name: 'Configurações' }).click();
    await page.getByLabel('Modo administrador').check();
    await page.getByRole('tab', { name: 'Revisão', exact: true }).click();
    await so(page).uncheck();
    await linhaDaLista(page, alvo).getByRole('button', { name: /^Revisar/ }).click();
    await expect(page.getByTestId('rapida-titulo')).toHaveText(tituloDe(alvo));
    await expect(page.getByTestId('rapida-aviso-admin')).toHaveCount(0);

    const tags = page.getByTestId('rapida-tag');
    await expect(tags.first()).toBeVisible(); // a ficha da janela já chegou
    const nTags = await tags.count();
    await tags.first().getByRole('button', { name: /Remover código/ }).click();
    await expect(tags).toHaveCount(nTags - 1);
    // acrescenta um código que a ficha não tem, pelo editor
    await janela(page).getByRole('button', { name: '+ código' }).click();
    const editor = page.getByTestId('rapida-editor');
    await editor.locator('label.editor-item:not(:has(input:checked)) input').first().check();
    await editor.getByRole('button', { name: 'Aplicar' }).click();
    await expect(editor).toHaveCount(0);
    await expect(tags).toHaveCount(nTags);
    expect(await n(app, 'lote.aplicar')).toBe(0);

    await janela(page).getByRole('button', { name: 'Salvar e próximo' }).click();
    await expect.poll(() => n(app, 'lote.aplicar')).toBe(1);
    expect(codigosLiterais(await fichaDe(page, alvo))).not.toEqual(codigosLiterais(antes));

    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => n(app, 'desfazer')).toBe(1);
    await expect.poll(async () => codigosLiterais(await fichaDe(page, alvo))).toEqual(codigosLiterais(antes));
  } finally {
    await app.close();
  }
});

test('a Ficha aberta pela Revisão (pela lista ou pela janela) anda na ordem da Revisão, não na da Tabela mestre', async () => {
  const { app, page } = await abrir();
  try {
    const todas = await todasAsLinhas(page);
    const chave = (a: Alvo) => `${a.video}:${a.id}`;
    const ordemTabela = todas.map((l) => chave(l));
    const linhas = await primeirasLinhas(page, 6);
    // um par vizinho na Revisão que não é vizinho na Tabela mestre: o "Próximo" só acerta se seguir a Revisão
    const k = linhas.findIndex((l, i) => i + 1 < linhas.length && ordemTabela[ordemTabela.indexOf(chave(l)) + 1] !== chave(linhas[i + 1]!));
    expect(k).toBeGreaterThanOrEqual(0);
    const [de, para] = [linhas[k]!, linhas[k + 1]!];
    const rotulo = (a: Alvo) => `${NOME_VIDEO[a.video]} · ${a.id}`;

    // pela lista: "Ficha completa"
    await linhaDaLista(page, de).getByRole('button', { name: /^Abrir a ficha completa/ }).click();
    await expect(page.getByTestId('ficha-id')).toHaveText(rotulo(de));
    await page.getByRole('button', { name: /Próximo da fila/ }).click();
    await expect(page.getByTestId('ficha-id')).toHaveText(rotulo(para));
    await page.getByRole('button', { name: /Anterior/ }).click();
    await expect(page.getByTestId('ficha-id')).toHaveText(rotulo(de));

    // pela janela da revisão rápida: "Abrir ficha completa"
    await page.getByRole('tab', { name: 'Revisão', exact: true }).click();
    await linhaDaLista(page, de).getByRole('button', { name: /^Revisar/ }).click();
    await janela(page).getByRole('button', { name: 'Abrir ficha completa' }).click();
    await expect(janela(page)).toHaveCount(0);
    await expect(page.getByTestId('ficha-id')).toHaveText(rotulo(de));
    await page.getByRole('button', { name: /Próximo da fila/ }).click();
    await expect(page.getByTestId('ficha-id')).toHaveText(rotulo(para));

    // pela Tabela mestre a fila volta a ser a da Tabela
    await page.getByRole('tab', { name: 'Tabela mestre', exact: true }).click();
    await expect(page.getByTestId('grade')).toBeVisible();
    await page.getByRole('button', { name: /^Abrir a ficha de/ }).first().click();
    await expect(page.getByTestId('ficha')).toHaveAttribute('data-alvo', ordemTabela[0]!);
    await page.getByRole('button', { name: /Próximo da fila/ }).click();
    await expect(page.getByTestId('ficha')).toHaveAttribute('data-alvo', ordemTabela[1]!);
  } finally {
    await app.close();
  }
});

test('com mudanças não gravadas, o "x" e o Pular perguntam antes; "Abrir ficha completa" grava um lote e a anotação aparece na Ficha', async () => {
  const { app, page } = await abrir();
  try {
    const [a, b] = await primeirasLinhas(page, 2);
    const pergunta = page.getByTestId('rapida-descartar');
    await linhaDaLista(page, a!).getByRole('button', { name: /^Revisar/ }).click();
    const campo = janela(page).getByLabel('Comentário da revisão (opcional)');
    await expect(page.getByTestId('rapida-titulo')).toHaveText(tituloDe(a!));

    // sem mudança nenhuma, o "x" fecha direto
    await janela(page).getByRole('button', { name: 'Fechar sem salvar' }).click();
    await expect(janela(page)).toHaveCount(0);
    await expect(pergunta).toHaveCount(0);

    // com mudança: o "x" e o Pular perguntam; "Continuar revisando" mantém tudo
    await linhaDaLista(page, a!).getByRole('button', { name: /^Revisar/ }).click();
    await janela(page).getByRole('radio', { name: 'Analisar', exact: true }).check();
    await campo.fill('texto que não pode se perder');
    await janela(page).getByRole('button', { name: 'Fechar sem salvar' }).click();
    await expect(pergunta).toBeVisible();
    await pergunta.getByRole('button', { name: 'Continuar revisando' }).click();
    await expect(campo).toHaveValue('texto que não pode se perder');
    await janela(page).getByRole('button', { name: 'Pular' }).click();
    await expect(pergunta).toBeVisible();
    await pergunta.getByRole('button', { name: 'Continuar revisando' }).click();
    await expect(page.getByTestId('rapida-titulo')).toHaveText(tituloDe(a!));
    // "Descartar" no Pular avança sem gravar
    await janela(page).getByRole('button', { name: 'Pular' }).click();
    await pergunta.getByRole('button', { name: 'Descartar', exact: true }).click();
    await expect(page.getByTestId('rapida-titulo')).toHaveText(tituloDe(b!));
    // o botão Descartar saiu da tela: o foco fica na janela, não no corpo da página (revisão da Etapa 2)
    await expect(janela(page)).toBeFocused();
    expect(await n(app, 'lote.aplicar')).toBe(0);
    expect((await fichaDe(page, a!)).anotacoes).toEqual([]);

    // "Abrir ficha completa" com rascunho sujo: grava um lote e a Ficha já mostra a anotação
    await janela(page).getByRole('radio', { name: 'Confiável', exact: true }).check();
    await campo.fill('anotação feita na revisão rápida');
    await janela(page).getByRole('button', { name: 'Abrir ficha completa' }).click();
    await expect(janela(page)).toHaveCount(0);
    await expect(page.getByTestId('ficha-id')).toHaveText(`${NOME_VIDEO[b!.video]} · ${b!.id}`);
    await expect(page.getByTestId('ficha')).toContainText('anotação feita na revisão rápida');
    expect(await n(app, 'lote.aplicar')).toBe(1);
    expect((await fichaDe(page, b!)).linha.estado).toBe('confiavel');
    expect((await pilhaDe(page)).desfazer).toBe(`Revisão rápida de ${b!.video} ${b!.id}`);
  } finally {
    await app.close();
  }
});

test('fechar o programa com a janela da revisão rápida suja: o rascunho (estado e comentário) grava como um lote e está lá ao reabrir', async () => {
  let { app, page, dadosApp } = await lancar({ pacote: await pacoteFicticio() });
  let alvo: Alvo;
  let estadoAntes: string;
  try {
    await entrarNoProjeto(page, 'Pesquisador Teste');
    await page.getByRole('tab', { name: 'Revisão', exact: true }).click();
    await expect(page.getByTestId('revisao-lista')).toBeVisible();
    [alvo] = (await primeirasLinhas(page, 1)) as [Alvo];
    estadoAntes = (await fichaDe(page, alvo)).linha.estado;
    await linhaDaLista(page, alvo).getByRole('button', { name: /^Revisar/ }).click();
    await expect(page.getByTestId('rapida-titulo')).toHaveText(tituloDe(alvo));
    await janela(page).getByRole('radio', { name: estadoAntes === 'confiavel' ? 'Analisado' : 'Confiável', exact: true }).check();
    await janela(page).getByLabel('Comentário da revisão (opcional)').fill('rascunho que o fechar não pode perder');
    expect(await n(app, 'lote.aplicar')).toBe(0); // nada gravou ainda
  } finally {
    await app.close(); // o caminho de fechar do programa: app.antesDeFechar, a descarga e só então fecha
  }

  ({ app, page } = await lancar({ dadosApp }));
  try {
    await entrarNoProjeto(page);
    const depois = await fichaDe(page, alvo!);
    expect(depois.linha.estado).toBe(estadoAntes! === 'confiavel' ? 'analisado' : 'confiavel');
    expect(depois.anotacoes.map((x) => x.texto)).toEqual(['rascunho que o fechar não pode perder']);
    const eventos = (await page.evaluate(() => window.sistemica.historico.consultar({ pagina: 0 }))) as { descricaoLote: string; lote: number }[];
    const doRascunho = eventos.filter((e) => e.descricaoLote === `Revisão rápida de ${alvo!.video} ${alvo!.id}`);
    expect(doRascunho.length).toBeGreaterThan(0);
    expect(new Set(doRascunho.map((e) => e.lote)).size).toBe(1); // um lote só
  } finally {
    await app.close();
  }
});

test('Ctrl+Z com a janela aberta: o estado que ninguém tocou acompanha a ficha, e Salvar e próximo não regrava o estado velho', async () => {
  const { app, page } = await abrir();
  try {
    const l = (await todasAsLinhas(page)).find((x) => x.grupos.length > 0 && x.estado === 'nao_revisado')!;
    expect(l).toBeDefined();
    const alvo: Alvo = { video: l.video, id: l.id };
    // outra tela muda o estado para Analisar antes de a janela abrir
    await page.evaluate((a) => window.sistemica.lote.aplicar({ descricao: 'Estado pela Tabela', operacoes: [{ tipo: 'estado.mudar', alvo: a, valor: 'analisar' }] }), alvo);
    await so(page).uncheck();
    await page.getByLabel('Buscar no texto ou no ID').fill(alvo.id);
    await linhaDaLista(page, alvo).getByRole('button', { name: /^Revisar/ }).click();
    await expect(page.getByTestId('rapida-titulo')).toHaveText(tituloDe(alvo));
    const estado = janela(page).getByRole('radiogroup', { name: 'Estado' });
    await expect(estado.getByRole('radio', { name: 'Analisar', exact: true })).toBeChecked();

    // Ctrl+Z (foco fora de campo de texto) desfaz a mudança feita por fora: as pílulas voltam a "não revisado"
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => n(app, 'desfazer')).toBe(1);
    await expect(estado.getByRole('radio', { checked: true })).toHaveCount(0);
    expect((await fichaDe(page, alvo)).linha.estado).toBe('nao_revisado');

    // Salvar e próximo não grava estado nenhum: o rascunho não tocou no estado
    const lotes = await n(app, 'lote.aplicar');
    await janela(page).getByRole('button', { name: 'Salvar e próximo' }).click();
    await expect(page.getByTestId('rapida-titulo')).not.toHaveText(tituloDe(alvo));
    expect(await n(app, 'lote.aplicar')).toBe(lotes);
    expect((await fichaDe(page, alvo)).linha.estado).toBe('nao_revisado');
  } finally {
    await app.close();
  }
});

test('com um grupo aberto, a lista ainda mostra pelo menos 8 linhas', async () => {
  const { app, page } = await abrir('*');
  try {
    await so(page).uncheck();
    const altura = () => page.evaluate(() => window.innerHeight);
    const borda = async () => {
      const caixa = (await page.getByTestId('revisao-lista').boundingBox())!;
      return { caixa, dentro: caixa.y + caixa.height <= (await altura()) + 1 };
    };
    // o painel mais alto (R10-H4, com a resposta em bloco): a lista tem altura para 8 linhas e o fundo dela está na janela
    await page.getByTestId('chip-r10-h4').click();
    await expect(page.getByTestId('painel-verificar')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aprovar todos (sim)' })).toBeVisible(); // dá para responder ao grupo
    // sem altura para tudo, a tela inteira rola: a lista inteira fica à vista depois de rolar até ela
    await page.getByTestId('revisao-lista').scrollIntoViewIfNeeded();
    const r10 = await borda();
    expect(Math.floor((r10.caixa.height - 32) / 48)).toBeGreaterThanOrEqual(8);
    expect(r10.dentro).toBe(true);

    // um grupo com muitas linhas: conta as linhas desenhadas que estão de fato à vista (dentro da lista e da janela)
    const grande = (await grupos(page)).filter((g) => g.membros >= 8).sort((x, y) => y.membros - x.membros)[0]!;
    await page.getByTestId(`chip-${grande.id}`).click();
    await expect(page.getByTestId('painel-verificar')).toBeVisible();
    await expect.poll(() => total(page)).toBe(grande.membros);
    await page.getByTestId('revisao-lista').scrollIntoViewIfNeeded();
    const aVista = await page.evaluate(() => {
      const lista = document.querySelector('[data-testid=revisao-lista]')!.getBoundingClientRect();
      const topo = lista.top + 32; // o cabeçalho da lista
      const fundo = Math.min(lista.bottom, window.innerHeight);
      return [...document.querySelectorAll('[data-testid=linha-revisao]')].filter((e) => {
        const r = e.getBoundingClientRect();
        return r.top >= topo - 1 && r.bottom <= fundo + 1;
      }).length;
    });
    expect(aVista).toBeGreaterThanOrEqual(8);
    expect((await borda()).dentro).toBe(true);
  } finally {
    await app.close();
  }
});

test('janela baixa: o bloco de cima nunca é cortado; no mínimo do programa (1100 x 700) os grupos e as respostas ficam ao alcance e a lista mantém 8 linhas', async () => {
  const { app, page } = await abrir('*');
  try {
    await so(page).uncheck();
    // na janela padrão, com o convite da pasta de cópias aberto, os botões de grupo estão à vista sem rolar nada
    await expect(page.getByRole('button', { name: 'Agora não' })).toBeVisible();
    const naPadrao = await page.getByTestId('chip-r10-h4').evaluate((chip) => {
      const r = chip.getBoundingClientRect();
      const tela = document.querySelector('.tela-revisao')!;
      const noCentro = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { rolou: tela.scrollTop, dentro: r.bottom <= window.innerHeight, coberto: !chip.contains(noCentro) };
    });
    expect(naPadrao).toEqual({ rolou: 0, dentro: true, coberto: false });
    const topoCortado = () => page.evaluate(() => {
      const t = document.querySelector('.revisao-topo')!;
      return t.scrollHeight - t.clientHeight;
    });
    expect(await topoCortado()).toBeLessThanOrEqual(1);

    // o tamanho mínimo da janela (seguranca.ts): o chip e a resposta em bloco se clicam, e a lista tem 8 linhas
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1100, 700));
    await expect.poll(() => page.evaluate(() => window.innerHeight)).toBeLessThan(700);
    await page.getByTestId('chip-r10-h4').click();
    await expect(page.getByTestId('chip-r10-h4')).toHaveAttribute('aria-pressed', 'true');
    expect(await topoCortado()).toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: 'Aprovar todos (sim)' }).click();
    await expect(page.getByTestId('resposta-atual')).toHaveText('sim');
    await page.getByTestId('revisao-lista').scrollIntoViewIfNeeded();
    const caixa = (await page.getByTestId('revisao-lista').boundingBox())!;
    expect(Math.floor((caixa.height - 32) / 48)).toBeGreaterThanOrEqual(8);
    expect(caixa.y + caixa.height).toBeLessThanOrEqual((await page.evaluate(() => window.innerHeight)) + 1);
  } finally {
    await app.close();
  }
});
