import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { CodigoInfo, ExemploCodigo, LinhaTabela } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar, pacoteFicticio, pacoteGrande } from './ajuda';
import { conferirTempo } from './tempo';

// Livro de códigos (Etapa 4, Tarefa 13) com o preload real e o pacote fictício: definições por supercategoria, regras de
// aplicação (R1 a R3 da fixture), as nove decisões de harmonização, contagens e exemplos por código, a lista "N
// comentários" com a fila da Ficha, Renomear (modo administrador; recusa de nome repetido no diálogo; Ctrl+Z não age por
// trás do diálogo; o nome novo na Tabela, na Ficha e no Painel; Ctrl+Z e Ctrl+Y), "Ver no livro de códigos" da Ficha e o
// tempo de abertura (≤ 1 s).

const INFO_EXEMPLOS = 'São citações de aplicações deste código, as primeiras pela ordem do programa; não são exemplos escolhidos pelo livro.';
const INFO_HARMONIZACAO = 'Texto reescrito a partir das decisões de harmonização v1.4, sem trechos de comentários.';

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const comentariosDe = (n: number) => `${n.toLocaleString('pt-BR')} ${n === 1 ? 'comentário' : 'comentários'}`;

const lerLivro = (page: Page) => page.evaluate(() => window.sistemica.livro.obter()) as Promise<CodigoInfo[]>;
const lerLinhas = (page: Page) => page.evaluate(() => window.sistemica.tabela.obter()) as Promise<LinhaTabela[]>;
const pilha = (page: Page) => page.evaluate(() => window.sistemica.pilha.obter());
const cartao = (page: Page, id: string) => page.locator(`[data-testid=livro-codigo][data-codigo="${id}"]`);
const abaLivro = (page: Page) => page.getByRole('tab', { name: 'Livro de códigos', exact: true });

async function abrirLivro(page: Page): Promise<void> {
  await abaLivro(page).click();
  await expect(page.getByTestId('livro')).toBeVisible();
  await expect(page.getByTestId('livro-codigo').first()).toBeVisible();
}

async function modoAdministrador(page: Page, ligado: boolean): Promise<void> {
  await page.getByRole('button', { name: 'Configurações', exact: true }).click();
  const caixa = page.getByLabel('Modo administrador');
  if (ligado) await caixa.check();
  else await caixa.uncheck();
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
}

/** O código ativo (fora o SEM) com mais comentários: aparece nas telas de análise. */
const maisUsado = (livro: CodigoInfo[]) => livro.filter((c) => c.ativo && c.id !== 'SEM').sort((a, b) => b.comentarios - a.comentarios || (a.id < b.id ? -1 : 1))[0]!;

test('Livro: definições, regras, harmonização, contagens, exemplos, busca, lista e fila', async () => {
  test.setTimeout(180_000);
  const { app, page } = await lancar({ pacote: await pacoteFicticio() });
  try {
    await entrarNoProjeto(page, 'Teste');
    const livro = await lerLivro(page);
    const ativos = livro.filter((c) => c.ativo);
    expect(ativos.length).toBeGreaterThan(20);

    // ---- abre em até 1 s: códigos, regras e as primeiras citações na tela ----
    const ms = await page.evaluate(async () => {
      const aba = [...document.querySelectorAll<HTMLElement>('[role=tab]')].find((b) => b.textContent === 'Livro de códigos')!;
      const t0 = performance.now();
      aba.click();
      const pronto = () =>
        document.querySelector('[data-testid=livro-codigo]') !== null &&
        document.querySelector('[data-testid=livro-regra]') !== null &&
        document.querySelector('[data-testid=livro-exemplo]') !== null;
      while (!pronto()) {
        if (performance.now() - t0 > 20_000) throw new Error('o livro não ficou pronto');
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      return performance.now() - t0;
    });
    conferirTempo('Livro de códigos (fictício): abrir até códigos, regras e exemplos', ms, 1000);
    await expect(page.getByRole('heading', { name: 'Livro de códigos', level: 1 })).toBeVisible();

    // ---- supercategorias e códigos, na ordem do livro; nomes, contagens e definições ----
    const supers = [...new Set(ativos.sort((a, b) => a.ordem - b.ordem).map((c) => c.supercategoria))];
    expect(await page.locator('.livro-super h3').allTextContents()).toEqual(supers);
    await expect(page.getByTestId('livro-codigo')).toHaveCount(ativos.length);
    expect((await page.getByTestId('livro-codigo-nome').allTextContents()).sort()).toEqual(ativos.map((c) => c.nome).sort());
    const textos = await page.evaluate(() =>
      Object.fromEntries([...document.querySelectorAll('[data-testid=livro-codigo]')].map((e) => [e.getAttribute('data-codigo'), e.querySelector('[data-testid=livro-n-comentarios]')?.textContent])),
    );
    for (const c of ativos) expect(textos[c.id], c.id).toBe(comentariosDe(c.comentarios));
    const comDefinicao = ativos.find((c) => c.definicao !== '' && c.inclui !== '' && c.naoInclui !== '')!;
    const defs = cartao(page, comDefinicao.id).locator('.livro-definicoes');
    await expect(defs.locator('dt')).toHaveText(['Definição', 'Inclui', 'Não inclui']);
    await expect(defs.locator('dd').nth(0)).toHaveText(comDefinicao.definicao);
    await expect(defs.locator('dd').nth(1)).toHaveText(comDefinicao.inclui);
    await expect(defs.locator('dd').nth(2)).toHaveText(comDefinicao.naoInclui);

    // ---- o SEM não tem Renomear ----
    await expect(cartao(page, 'SEM').getByTestId('livro-sem-renomear')).toBeVisible();
    await expect(cartao(page, 'SEM').getByRole('button', { name: /Renomear/ })).toHaveCount(0);

    // ---- regras de aplicação (R1 a R3 da fixture, com título) e decisões H1 a H9 ----
    const regras = page.locator('#livro-regras');
    await expect(regras.getByRole('heading', { name: 'Regras de aplicação' })).toBeVisible();
    await expect(regras.getByTestId('livro-regra')).toHaveCount(3);
    await expect(regras.getByTestId('livro-regra').first().locator('dt')).toHaveText('R1 — Literal primeiro');
    await expect(regras.getByTestId('livro-regra').first().locator('dd')).toContainText('Um código só entra quando o próprio comentário diz o tema');
    const harm = page.locator('#livro-harmonizacao');
    expect(await harm.locator('[data-regra]').evaluateAll((es) => es.map((e) => e.getAttribute('data-regra')))).toEqual(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8', 'H9']);
    await expect(harm.getByTestId('livro-criterio')).toContainText('As decisões H1 a H9');
    expect(await harm.innerText()).not.toContain('*');
    await harm.getByRole('button', { name: 'Explicação' }).click();
    await expect(page.getByRole('tooltip')).toHaveText(INFO_HARMONIZACAO);
    await page.keyboard.press('Escape');

    // ---- exemplos: até três citações, as do próprio código, na ordem do programa; o "i" diz o que são ----
    const codigoEx = ativos.find((c) => c.comentarios > 0)!;
    const exemplos = (await page.evaluate((codigo) => window.sistemica.livro.exemplos({ codigo }), codigoEx.id)) as ExemploCodigo[];
    expect(exemplos.length).toBeGreaterThan(0);
    expect(exemplos.length).toBeLessThanOrEqual(3);
    const lis = cartao(page, codigoEx.id).getByTestId('livro-exemplo');
    await expect(lis).toHaveCount(exemplos.length);
    expect(await lis.locator('q').allTextContents()).toEqual(exemplos.map((e) => e.citacao));
    await cartao(page, codigoEx.id).getByTestId('livro-exemplos').getByRole('button', { name: 'Explicação' }).click();
    await expect(page.getByRole('tooltip')).toContainText(INFO_EXEMPLOS);
    await page.keyboard.press('Escape');
    for (const c of ativos) expect(await cartao(page, c.id).getByTestId('livro-exemplo').count(), c.id).toBeLessThanOrEqual(3);

    // ---- busca: sem acento nem caixa, em id, nome, supercategoria e definições; também nas regras ----
    const busca = page.getByRole('searchbox', { name: 'Buscar no livro de códigos' });
    const termo = 'CRÍTICA';
    const esperados = ativos.filter((c) => norm([c.id, c.nome, c.supercategoria, c.definicao, c.inclui, c.naoInclui].join('\n')).includes(norm(termo)));
    expect(esperados.length).toBeGreaterThan(0);
    expect(esperados.length).toBeLessThan(ativos.length);
    await busca.fill(termo);
    await expect(page.getByTestId('livro-codigo')).toHaveCount(esperados.length);
    await expect(page.getByTestId('livro-contagem')).toHaveText(`${esperados.length} de ${ativos.length} códigos`);
    await busca.fill('contexto do pai');
    await expect(page.getByTestId('livro-codigo')).toHaveCount(0);
    await expect(regras.getByTestId('livro-regra')).toHaveCount(1);
    await busca.fill('');
    await expect(page.getByTestId('livro-codigo')).toHaveCount(ativos.length);

    // ---- "N comentários": a lista do código e a fila da Ficha (origem do livro) ----
    const maior = ativos.filter((c) => c.id !== 'SEM').sort((a, b) => b.comentarios - a.comentarios || (a.id < b.id ? -1 : 1))[0]!;
    expect(maior.comentarios).toBeGreaterThan(1);
    const linhas = await lerLinhas(page);
    const esperadosDaLista = linhas.filter((l) => l.codigos.some((x) => x.codigo === maior.id));
    expect(esperadosDaLista.length).toBe(maior.comentarios);
    const botaoLista = cartao(page, maior.id).getByTestId('livro-n-comentarios');
    // pelo teclado: Enter abre a lista; o foco vai para a caixa de busca dela (não fica no botão nem cai no corpo), e o botão aponta para ela
    await botaoLista.focus();
    await page.keyboard.press('Enter');
    const lista = page.getByTestId('livro-lista');
    await expect(botaoLista).toHaveAttribute('aria-expanded', 'true');
    await expect(botaoLista).toHaveAttribute('aria-controls', `livro-lista-${maior.id}`);
    await expect(lista).toHaveAttribute('id', `livro-lista-${maior.id}`);
    await expect(cartao(page, maior.id).locator(`#livro-lista-${maior.id}`)).toBeVisible(); // a lista está dentro do cartão
    await expect(lista.getByRole('searchbox', { name: 'Buscar nesta lista' })).toBeFocused();
    await expect(lista.getByTestId('lista-comentarios-contagem')).toHaveText(comentariosDe(maior.comentarios));
    await expect(lista.getByRole('heading', { name: `Comentários com ${maior.nome}` })).toBeVisible();
    const primeira = esperadosDaLista[0]!;
    const segunda = esperadosDaLista[1]!;
    const linhasLista = lista.getByTestId('linha-lista-comentarios');
    await expect(linhasLista.first()).toHaveAttribute('data-id', primeira.id);
    await expect(linhasLista.first()).toHaveAttribute('data-video', primeira.video);
    await lista.getByRole('button', { name: `Abrir a ficha de ${primeira.id}` }).first().click();
    await expect(page.getByTestId('ficha')).toBeVisible();
    await expect(page.getByTestId('ficha-id')).toContainText(primeira.id);
    // a fila é a do código: "Próximo da fila" vai ao segundo comentário da lista
    await page.getByRole('button', { name: 'Próximo da fila ›' }).click();
    await expect(page.getByTestId('ficha-id')).toContainText(segunda.id);
    await page.getByTestId('ficha').locator('header').first().getByRole('button', { name: 'Explicação' }).click();
    await expect(page.getByRole('tooltip')).toContainText('lista de comentários do código, aberta no Livro de códigos');
    await page.keyboard.press('Escape');

    // ---- voltar da Ficha reencontra o livro com a lista aberta ----
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await expect(page.getByTestId('livro')).toBeVisible();
    await expect(page.getByTestId('livro-lista')).toBeVisible();
    await page.getByRole('button', { name: 'Fechar lista' }).click();
    await expect(page.getByTestId('livro-lista')).toHaveCount(0);
    // ao fechar, o foco volta ao botão "N comentários" do código (não cai no corpo da página)
    await expect(botaoLista).toBeFocused();
    await expect(botaoLista).toHaveAttribute('aria-expanded', 'false');
    await expect(botaoLista).not.toHaveAttribute('aria-controls', /.+/);

    // ---- as partes do livro: o botão leva o foco à seção ----
    await page.getByRole('button', { name: 'Regras de aplicação', exact: true }).click();
    await expect(page.locator('#livro-regras')).toBeFocused();
    await page.getByRole('button', { name: 'Decisões de harmonização', exact: true }).click();
    await expect(page.locator('#livro-harmonizacao')).toBeFocused();
    await page.getByRole('button', { name: 'Códigos', exact: true }).click();
    await expect(page.locator('#livro-codigos')).toBeFocused();

    // ---- texto dos dados é só texto, e a tela tem "i" e Voltar ----
    await expect(page.locator('.tela-livro img, .tela-livro script')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Voltar', exact: true })).toBeVisible();
  } finally {
    await app.close();
  }
});

test('Livro: Renomear só no modo administrador, recusa de nome repetido, Ctrl+Z, o nome novo nas telas e Ctrl+Z/Y', async () => {
  test.setTimeout(240_000);
  const { app, page } = await lancar({ pacote: await pacoteFicticio() });
  try {
    await entrarNoProjeto(page, 'Teste');
    const livro = await lerLivro(page);
    const alvo = maisUsado(livro);
    const outro = livro.find((c) => c.ativo && c.id !== alvo.id && c.id !== 'SEM')!;
    const novo = 'Nome novo do código';
    await abrirLivro(page);

    // ---- sem o modo administrador: Renomear desligado, com o motivo escrito ----
    const botao = cartao(page, alvo.id).getByRole('button', { name: `Renomear a categoria ${alvo.nome}` });
    await expect(botao).toBeDisabled();
    await cartao(page, alvo.id).locator('.botao-desligado').getByRole('button', { name: 'Explicação' }).click();
    await expect(page.getByRole('tooltip')).toContainText('Renomear pede o modo administrador');
    await page.keyboard.press('Escape');

    // ---- com o modo: um passo de desfazer anterior (para provar que o Ctrl+Z não age por trás do diálogo) ----
    await modoAdministrador(page, true);
    await expect(page.getByTestId('livro')).toBeVisible();
    const linha = (await lerLinhas(page)).find((l) => l.estado === 'nao_revisado')!;
    const r = await page.evaluate((a) => window.sistemica.lote.aplicar({ descricao: 'Mudar estado', operacoes: [{ tipo: 'estado.mudar', alvo: a, valor: 'analisar' }] }), { video: linha.video, id: linha.id });
    expect(r).toMatchObject({ lote: expect.any(Number) });
    const antes = await pilha(page);
    expect(antes).toMatchObject({ desfazer: 'Mudar estado' });

    // pelo teclado: o foco vai ao botão, Enter abre o diálogo com o nome atual selecionado
    await expect(botao).toBeEnabled();
    await botao.focus();
    await page.keyboard.press('Enter');
    const dialogo = page.getByTestId('dialogo-renomear');
    await expect(dialogo).toBeVisible();
    const campo = dialogo.getByLabel('Nome novo');
    await expect(campo).toHaveValue(alvo.nome);
    await expect(campo).toBeFocused();
    await expect(dialogo.getByRole('button', { name: 'Renomear', exact: true })).toBeDisabled(); // ainda é o nome atual
    await expect(dialogo.getByTestId('renomear-contador')).toHaveText(`${[...alvo.nome].length}/80`);

    // nome repetido de outro código (com outra caixa e sem acento): recusado no diálogo, com o texto do principal
    await campo.fill(norm(outro.nome).toUpperCase());
    await page.keyboard.press('Enter');
    await expect(dialogo.getByTestId('renomear-erro')).toContainText(`Já existe outro código com esse nome (${outro.id})`);
    await expect(dialogo).toBeVisible();
    expect(await pilha(page)).toEqual(antes);
    // nome com mais de 80 caracteres: o botão fica desligado e o contador avisa
    await campo.fill('x'.repeat(81));
    await expect(dialogo.getByRole('button', { name: 'Renomear', exact: true })).toBeDisabled();
    await expect(dialogo.getByTestId('renomear-contador')).toHaveText('81/80');

    // Ctrl+Z com o foco no corpo da página (clique no título do diálogo) não desfaz nada por trás dele
    await campo.fill(novo);
    await dialogo.getByRole('heading', { name: 'Renomear categoria' }).click();
    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.press('ControlOrMeta+y');
    await page.waitForTimeout(300);
    expect(await pilha(page)).toEqual(antes);
    await expect(dialogo).toBeVisible();

    // Esc fecha sem mudar; abre de novo e renomeia com Enter
    await page.keyboard.press('Escape');
    await expect(dialogo).toHaveCount(0);
    await expect(cartao(page, alvo.id).getByTestId('livro-codigo-nome')).toHaveText(alvo.nome);
    await expect(botao).toBeFocused();
    await botao.click();
    await dialogo.getByLabel('Nome novo').fill(`  ${novo}  `);
    await page.keyboard.press('Enter');
    await expect(dialogo).toHaveCount(0);

    // ---- o livro mostra o nome novo na hora; um passo de desfazer, "Renomear categoria" ----
    const nomeNoLivro = cartao(page, alvo.id).getByTestId('livro-codigo-nome');
    await expect(nomeNoLivro).toHaveText(novo);
    expect(await pilha(page)).toMatchObject({ desfazer: 'Renomear categoria' });

    // ---- a Ficha (pela lista do livro), a Tabela e o Painel mostram o nome novo ----
    await cartao(page, alvo.id).getByTestId('livro-n-comentarios').click();
    await page.getByTestId('livro-lista').getByRole('button', { name: /^Abrir a ficha de/ }).first().click();
    await expect(page.getByTestId('cartoes-codigos')).toContainText(novo);
    await page.getByRole('tab', { name: 'Tabela mestre', exact: true }).click();
    await expect(page.getByTestId('grade')).toBeVisible();
    await page.getByRole('searchbox', { name: 'Localizar em toda a tabela' }).fill(novo);
    await expect(page.getByTestId('achados')).not.toHaveText('nada achado');
    await page.getByRole('tab', { name: 'Painel', exact: true }).click();
    await expect(page.getByTestId('painel')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Categorias com mais incidência', exact: true }).getByRole('button', { name: new RegExp(`^${novo}, Laje: `) })).toBeVisible();

    // ---- Ctrl+Z volta o nome em todas as telas; Ctrl+Y o refaz ----
    await abaLivro(page).click();
    await expect(nomeNoLivro).toHaveText(novo);
    await page.getByRole('heading', { name: 'Livro de códigos', level: 1 }).click(); // o foco sai de qualquer botão
    await page.keyboard.press('ControlOrMeta+z');
    await expect(nomeNoLivro).toHaveText(alvo.nome);
    expect(await pilha(page)).toMatchObject({ desfazer: 'Mudar estado', refazer: 'Renomear categoria' });
    await page.keyboard.press('ControlOrMeta+y');
    await expect(nomeNoLivro).toHaveText(novo);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(nomeNoLivro).toHaveText(alvo.nome);
    // a Ficha (pela lista do livro) volta ao nome antigo
    if (!(await page.getByTestId('livro-lista').isVisible())) await cartao(page, alvo.id).getByTestId('livro-n-comentarios').click();
    await page.getByTestId('livro-lista').getByRole('button', { name: /^Abrir a ficha de/ }).first().click();
    await expect(page.getByTestId('cartoes-codigos')).toContainText(alvo.nome);
    await expect(page.getByTestId('cartoes-codigos')).not.toContainText(novo);
    await page.getByRole('tab', { name: 'Painel', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Categorias com mais incidência', exact: true }).getByRole('button', { name: new RegExp(`^${alvo.nome}, Laje: `) })).toBeVisible();
    await page.getByRole('tab', { name: 'Tabela mestre', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Localizar em toda a tabela' }).fill(novo);
    await expect(page.getByTestId('achados')).toHaveText('nada achado');
  } finally {
    await app.close();
  }
});

test('Livro: sem o modo administrador o principal recusa o renomear, e "Ver no livro de códigos" da Ficha abre no código', async () => {
  test.setTimeout(180_000);
  const { app, page } = await lancar({ pacote: await pacoteFicticio() });
  try {
    await entrarNoProjeto(page, 'Teste');
    const livro = await lerLivro(page);
    const linhas = await lerLinhas(page);
    // um comentário de primeiro nível com um código literal que não seja o SEM
    const comentario = linhas.find((l) => l.codigos.some((c) => c.camada === 'literal' && c.codigo !== 'SEM'))!;
    const codigo = livro.find((c) => c.id === comentario.codigos.find((x) => x.camada === 'literal' && x.codigo !== 'SEM')!.codigo)!;
    expect(
      await page.evaluate((c) => window.sistemica.lote.aplicar({ descricao: 'Renomear', operacoes: [{ tipo: 'categoria.renomear', codigo: c, nome: 'Qualquer' }] }), codigo.id),
    ).toMatchObject({ recusado: true });

    await page.getByRole('tab', { name: 'Tabela mestre', exact: true }).click();
    await expect(page.getByTestId('grade')).toBeVisible();
    await page.getByRole('searchbox', { name: 'Localizar em toda a tabela' }).fill(comentario.id);
    await page.getByRole('button', { name: `Abrir a ficha de ${comentario.id}` }).first().click();
    await expect(page.getByTestId('ficha')).toBeVisible();

    await page.getByRole('button', { name: 'Ver no livro de códigos' }).click();
    await expect(abaLivro(page)).toHaveAttribute('aria-selected', 'true');
    const card = cartao(page, comentario.codigos.find((x) => x.camada === 'literal' && x.codigo !== 'SEM')!.codigo);
    await expect(card).toHaveClass(/livro-codigo-foco/);
    await expect(card).toBeInViewport();
    await expect(card).toBeFocused();

    // com o código em destaque: a busca e a lista aberta pelo usuário sobrevivem a ir à Ficha e Voltar (o foco da chegada vale uma vez)
    const busca = page.getByRole('searchbox', { name: 'Buscar no livro de códigos' });
    await busca.fill(codigo.nome);
    await expect(card).toBeVisible();
    await card.getByTestId('livro-n-comentarios').click();
    await expect(card.getByTestId('livro-lista')).toBeVisible();
    await card.getByTestId('livro-lista').getByRole('button', { name: /^Abrir a ficha de/ }).first().click();
    await expect(page.getByTestId('ficha')).toBeVisible();
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await expect(page.getByTestId('livro')).toBeVisible();
    await expect(busca).toHaveValue(codigo.nome);
    await expect(card.getByTestId('livro-lista')).toBeVisible();
    await expect(card).not.toHaveClass(/livro-codigo-foco/); // o destaque era só da chegada
    await expect(busca).not.toBeFocused();

    // Voltar leva à Ficha de onde veio
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await expect(page.getByTestId('ficha')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('Livro: com o projeto só para leitura, Renomear fica desligado mesmo com o modo administrador, e diz por quê', async () => {
  test.setTimeout(240_000);
  const primeira = await lancar({ pacote: await pacoteFicticio() });
  const { dadosApp } = primeira;
  let idProjeto = '';
  let nome = '';
  try {
    await entrarNoProjeto(primeira.page, 'Pesquisador Teste');
    await expect(primeira.page.getByTestId('grade')).toBeVisible();
    await expect.poll(() => primeira.page.evaluate(() => window.sistemica.backup.listar()).then((l) => (Array.isArray(l) ? l.length : 0))).toBe(1);
    await primeira.page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    nome = (await lerLivro(primeira.page)).find((c) => c.ativo && c.id !== 'SEM')!.nome;
    idProjeto = readdirSync(join(dadosApp, 'projetos'))[0]!;
  } finally {
    await primeira.app.close();
  }
  // cadeia quebrada por fora: o projeto abre só para leitura
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(join(dadosApp, 'projetos', idProjeto, 'projeto.sqlite'));
  db.exec(`UPDATE evento SET hash = '${'a'.repeat(64)}' WHERE n = 1`);
  db.close();

  const { app, page } = await lancar({ dadosApp, conferidas: '*' });
  try {
    await page.getByRole('button', { name: /Laje e Eduardo/ }).first().click();
    await page.getByRole('button', { name: 'Abrir só para leitura' }).click();
    await expect(page.getByTestId('faixa-so-leitura')).toBeVisible();
    await abrirLivro(page);
    const botao = page.getByRole('button', { name: `Renomear a categoria ${nome}` });
    await expect(botao).toBeDisabled();
    await botao.locator('xpath=..').getByRole('button', { name: 'Explicação' }).click();
    await expect(page.getByRole('tooltip')).toHaveText('O projeto está aberto só para leitura.');
    await page.keyboard.press('Escape');
    // a leitura continua: definições, regras e contagens
    await expect(page.getByTestId('livro-regra').first()).toBeVisible();
  } finally {
    await app.close();
  }
});

test('Livro com o projeto sintético grande: abre em até 1 s', async () => {
  test.setTimeout(600_000);
  const { app, page } = await lancar({ pacote: await pacoteGrande() });
  try {
    await entrarNoProjeto(page, 'Teste');
    expect((await lerLinhas(page)).length).toBe(4335);
    const ms = await page.evaluate(async () => {
      const aba = [...document.querySelectorAll<HTMLElement>('[role=tab]')].find((b) => b.textContent === 'Livro de códigos')!;
      const t0 = performance.now();
      aba.click();
      const pronto = () =>
        document.querySelector('[data-testid=livro-codigo]') !== null &&
        document.querySelector('[data-testid=livro-regra]') !== null &&
        document.querySelector('[data-testid=livro-exemplo]') !== null;
      while (!pronto()) {
        if (performance.now() - t0 > 20_000) throw new Error('o livro não ficou pronto');
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      return performance.now() - t0;
    });
    conferirTempo('Livro de códigos (projeto sintético grande): abrir até códigos, regras e exemplos', ms, 1000);
    // todas as citações chegam logo depois (34 chamadas pequenas)
    const livro = await lerLivro(page);
    const comComentarios = livro.filter((c) => c.ativo && c.comentarios > 0);
    await expect(page.getByTestId('livro-exemplos').filter({ hasText: 'Carregando…' })).toHaveCount(0, { timeout: 5000 });
    expect(comComentarios.length).toBeGreaterThan(20);
  } finally {
    await app.close();
  }
});
