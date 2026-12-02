import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { entrarNoProjeto, lancar, pacoteFicticio } from './ajuda';

// Ficha do comentário com o preload real e o pacote fictício (48 comentários elegíveis).

const AVISO_ADMIN = 'Ligue o modo administrador em Configurações para editar códigos.';

async function abrir(dadosApp?: string): Promise<{ app: ElectronApplication; page: Page; dadosApp: string }> {
  return lancar({ pacote: await pacoteFicticio(), ...(dadosApp ? { dadosApp } : {}) });
}

async function entrarNaTabela(page: Page) {
  await entrarNoProjeto(page, 'Teste');
  await expect(page.getByTestId('grade')).toBeVisible();
}

async function limparFiltros(page: Page) {
  const etiquetas = page.getByTestId('etiqueta-filtro');
  while ((await etiquetas.count()) > 0) {
    await etiquetas.first().getByRole('button', { name: /Remover condição/ }).click();
  }
}

async function filtrar(page: Page, texto: string) {
  await page.getByTestId('menu-condicao').click();
  await page.getByLabel('Texto da condição').fill(texto);
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('etiqueta-filtro')).toHaveCount(1);
}

/** Pela Tabela mestre: filtra pelo texto e abre a ficha da primeira linha que sobra. */
async function abrirFicha(page: Page, texto: string) {
  await page.getByRole('tab', { name: 'Tabela mestre' }).click();
  await expect(page.getByTestId('grade')).toBeVisible();
  await limparFiltros(page);
  await filtrar(page, texto);
  await page.getByRole('button', { name: /^Abrir a ficha de/ }).first().click();
  await expect(page.getByTestId('ficha')).toBeVisible();
}

const faixa = (page: Page) => page.getByTestId('faixa-categorias');

test('Ficha: citações destacadas, resposta com o pai, texto não confiável como texto', async () => {
  const { app, page } = await abrir();
  await entrarNaTabela(page);

  await abrirFicha(page, 'Muy clara la explicación');
  await expect(page.getByTestId('ficha-id')).toHaveText('Laje · C0001');
  await expect(page.getByTestId('ficha-autoria')).toContainText('ficticio_01 · 01/03/2026 · 0 curtidas');
  const marca = page.getByTestId('comentario-texto').getByTestId('destaque');
  await expect(marca).toHaveText('Muy clara la explicación');
  await expect(marca).toHaveAttribute('title', /\S/);
  // os dois quadros do vídeo e da transcrição existem, reservados
  await expect(page.getByTestId('quadro-video')).toBeVisible();
  await expect(page.getByTestId('quadro-transcricao')).toBeVisible();

  // resposta: mostra o comentário-pai
  await abrirFicha(page, 'no estoy de acuerdo con el plazo');
  await expect(page.getByTestId('ficha-id')).toHaveText('Laje · C0005.R01');
  await expect(page.getByTestId('comentario-pai')).toContainText('el informe del costo es la clave para votar bien');
  await expect(page.getByTestId('ficha')).toContainText('resposta');

  // texto com HTML aparece como texto
  await abrirFicha(page, 'onerror');
  await expect(page.getByTestId('comentario-texto')).toContainText('<img src=x onerror=alert(1)>');
  expect(await page.locator('[data-testid=ficha] img').count()).toBe(0);

  await app.close();
});

test('Ficha: estado pela faixa grava, Desfazer da faixa volta, histórico da ficha lista os eventos', async () => {
  const { app, page } = await abrir();
  await entrarNaTabela(page);
  await abrirFicha(page, 'Muy clara la explicación');

  const confiavel = faixa(page).getByRole('button', { name: 'Confiável', exact: true });
  await expect(confiavel).toHaveAttribute('aria-pressed', 'false');
  await confiavel.click();
  await expect(confiavel).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('quadro-anotacoes')).toContainText('Confiável');

  await faixa(page).getByRole('button', { name: 'Histórico da ficha' }).click();
  const eventos = page.getByTestId('evento-ficha');
  await expect(eventos.first()).toContainText('Estado');
  await expect(eventos.first()).toContainText('Confiável');
  const antes = await eventos.count();
  expect(antes).toBe(1); // a importação não grava evento por comentário: só a mudança

  await faixa(page).getByRole('button', { name: 'Desfazer', exact: true }).click();
  await expect(confiavel).toHaveAttribute('aria-pressed', 'false');
  await expect(eventos).toHaveCount(antes + 1); // o desfazer também fica no histórico, nada se apaga

  await faixa(page).getByRole('button', { name: 'Refazer', exact: true }).click();
  await expect(confiavel).toHaveAttribute('aria-pressed', 'true');

  // posição e ironia: um lote por mudança
  await faixa(page).getByLabel('Posição').selectOption('C');
  await expect(faixa(page).getByLabel('Posição')).toHaveValue('C');
  await faixa(page).getByLabel('Ironia').selectOption('contra');
  await expect(faixa(page).getByLabel('Ironia')).toHaveValue('contra');

  await app.close();
});

test('Ficha: Próximo da fila segue a ordem da Tabela mestre filtrada', async () => {
  const { app, page } = await abrir();
  await entrarNaTabela(page);

  await filtrar(page, 'obra');
  const linhas = page.getByTestId('linha');
  const total = await linhas.count();
  expect(total).toBeGreaterThanOrEqual(2);
  const rotulo = async (i: number) => `${(await linhas.nth(i).locator('.grade-cel.cel-video').innerText()).trim()} · ${(await linhas.nth(i).locator('.cel-id').innerText()).trim()}`;
  const fila = [await rotulo(0), await rotulo(1)];

  await linhas.nth(0).getByRole('button', { name: /^Abrir a ficha de/ }).click();
  await expect(page.getByTestId('ficha-id')).toHaveText(fila[0] as string);
  await expect(page.getByRole('button', { name: /Anterior/ })).toBeDisabled();
  await page.getByRole('button', { name: /Próximo da fila/ }).click();
  await expect(page.getByTestId('ficha-id')).toHaveText(fila[1] as string);
  await page.getByRole('button', { name: /Anterior/ }).click();
  await expect(page.getByTestId('ficha-id')).toHaveText(fila[0] as string);

  await app.close();
});

test('Ficha: anotação digitada e janela fechada logo em seguida: ao reabrir, a anotação está lá', async () => {
  let { app, page, dadosApp } = await abrir();
  await entrarNaTabela(page);
  await abrirFicha(page, 'Muy clara la explicación');

  await page.getByLabel('Nova anotação').fill('Anotação feita pouco antes de fechar');
  await app.close(); // sem sair do campo: a descarga ao fechar grava

  ({ app, page } = await abrir(dadosApp));
  await entrarNaTabela(page);
  await abrirFicha(page, 'Muy clara la explicación');
  await expect(page.getByTestId('anotacao')).toHaveCount(1);
  await expect(page.getByTestId('anotacao')).toContainText('Anotação feita pouco antes de fechar');

  // editar e remover pela lista
  await page.getByTestId('anotacao').getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Editar anotação').fill('Anotação editada');
  await page.getByRole('button', { name: 'Pronto' }).click();
  await expect(page.getByTestId('anotacao')).toContainText('Anotação editada');
  await page.getByTestId('anotacao').getByRole('button', { name: 'Remover' }).click();
  await expect(page.getByTestId('anotacao')).toHaveCount(0);

  await app.close();
});

test('Ficha: sem o modo administrador o código não se edita; com ele, remover, desfazer e adicionar', async () => {
  const { app, page } = await abrir();
  await entrarNaTabela(page);
  await abrirFicha(page, 'Muy clara la explicación');

  // sem o modo: X desligado e o editor mostra o aviso
  const cartoes = page.getByTestId('cartao-codigo');
  await expect(cartoes).toHaveCount(1);
  await expect(cartoes.first().getByRole('button', { name: /Remover código/ })).toBeDisabled();
  await faixa(page).getByRole('button', { name: '+ Adicionar código' }).click();
  await expect(page.getByTestId('editor-flutuante')).toContainText(AVISO_ADMIN);
  await expect(page.getByTestId('editor-flutuante').getByRole('button', { name: 'Aplicar' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // liga o modo administrador em Configurações
  await page.getByRole('button', { name: 'Configurações' }).click();
  await page.getByLabel('Modo administrador').check();
  await abrirFicha(page, 'Muy clara la explicación');

  // X remove (e o programa põe o SEM, sem X); Desfazer da faixa volta
  await cartoes.first().getByRole('button', { name: /Remover código/ }).click();
  await expect(page.getByTestId('cartao-codigo').first()).toContainText('Sem tema');
  await expect(page.getByTestId('cartao-codigo').first().getByRole('button', { name: /Remover código/ })).toHaveCount(0);
  await faixa(page).getByRole('button', { name: 'Desfazer', exact: true }).click();
  await expect(cartoes).toHaveCount(1);
  await expect(cartoes.first()).not.toContainText('SEM');

  // adicionar pelo editor: o cartão novo nasce "sem citação"; o SEM nunca é oferecido
  await faixa(page).getByRole('button', { name: '+ Adicionar código' }).click();
  const editor = page.getByTestId('editor-flutuante');
  await expect(editor).not.toContainText(AVISO_ADMIN);
  await expect(editor.getByLabel('SEM', { exact: true })).toHaveCount(0);
  await editor.getByRole('checkbox', { checked: false }).first().check();
  await editor.getByRole('button', { name: 'Aplicar' }).click();
  await expect(cartoes).toHaveCount(2);
  await expect(cartoes.nth(1)).toContainText('sem citação');
  await expect(cartoes.nth(1)).toContainText('fonte: especialista');

  await app.close();
});

test('Ficha: pausas na digitação não gravam; ao sair do campo a anotação vira um lote só (um passo de desfazer)', async () => {
  const { app, page } = await abrir();
  await entrarNaTabela(page);
  await abrirFicha(page, 'Muy clara la explicación');
  const pilha = () => page.evaluate(() => window.sistemica.pilha.obter());
  const antes = await pilha();

  const caixa = page.getByLabel('Nova anotação');
  await caixa.fill('primeira parte');
  await page.waitForTimeout(1500); // pausa maior que a antiga espera de 800 ms, que gravava um lote a cada pausa
  await caixa.press('End');
  await caixa.pressSequentially(' e segunda parte');
  await page.waitForTimeout(1500);
  expect(await pilha()).toEqual(antes); // nada gravado enquanto digita
  await expect(page.getByTestId('anotacao')).toHaveCount(0); // enquanto digita, a anotação fica na caixa
  await page.getByTestId('quadro-anotacoes').getByRole('heading', { name: 'Anotações' }).click(); // sai do campo
  await expect(caixa).toHaveValue('');
  await expect(page.getByTestId('anotacao')).toHaveCount(1);
  await expect(page.getByTestId('anotacao')).toContainText('primeira parte e segunda parte');
  await expect.poll(pilha).toMatchObject({ desfazer: 'Anotar' });

  // um Desfazer tira a anotação inteira: as pausas não viraram passos
  await faixa(page).getByRole('button', { name: 'Desfazer', exact: true }).click();
  await expect(page.getByTestId('anotacao')).toHaveCount(0);
  await expect.poll(pilha).toMatchObject({ desfazer: antes && 'desfazer' in antes ? antes.desfazer : null });

  await app.close();
});

test('Ficha: criar uma anotação e editá-la duas vezes logo depois é um passo só de desfazer', async () => {
  const { app, page } = await abrir();
  await entrarNaTabela(page);
  await abrirFicha(page, 'Muy clara la explicación');
  const pilha = () => page.evaluate(() => window.sistemica.pilha.obter());
  const antes = await pilha();

  await page.getByLabel('Nova anotação').fill('rascunho');
  await page.getByTestId('quadro-anotacoes').getByRole('heading', { name: 'Anotações' }).click(); // sai do campo: grava
  await expect(page.getByTestId('anotacao')).toContainText('rascunho');
  for (const texto of ['rascunho melhor', 'rascunho melhor ainda']) {
    await page.getByTestId('anotacao').getByRole('button', { name: 'Editar' }).click();
    await page.getByLabel('Editar anotação').fill(texto);
    await page.getByRole('button', { name: 'Pronto' }).click();
    await expect(page.getByTestId('anotacao')).toContainText(texto);
  }
  await expect.poll(pilha).toMatchObject({ desfazer: 'Anotar' }); // as duas gravações entraram no passo da criação

  await faixa(page).getByRole('button', { name: 'Desfazer', exact: true }).click();
  await expect(page.getByTestId('anotacao')).toHaveCount(0);
  await expect.poll(pilha).toMatchObject({ desfazer: antes && 'desfazer' in antes ? antes.desfazer : null, refazer: 'Anotar' });

  // um Refazer devolve o texto da última gravação
  await faixa(page).getByRole('button', { name: 'Refazer', exact: true }).click();
  await expect(page.getByTestId('anotacao')).toContainText('rascunho melhor ainda');

  await app.close();
});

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

const rail = (page: Page, nome: string) => page.getByRole('navigation', { name: 'Painéis laterais' }).getByRole('button', { name: nome, exact: true });

test('Ficha: com esquema ativo, cada código mostra o grupo (agrupar ou fundir); a simulação não muda; ControlOrMeta+z e some, ControlOrMeta+y volta', async () => {
  test.setTimeout(180_000);
  const { app, page } = await abrir();
  try {
    await entrarNaTabela(page);
    const agoraNao = page.getByRole('button', { name: 'Agora não' });
    if (await agoraNao.isVisible()) await agoraNao.click();

    // dois esquemas salvos (o salvar não grava no registro); nenhum ativo ainda
    const elogios = { formato: 1 as const, nome: 'Elogios', grupos: [{ id: 'elogios', nome: 'Elogios em geral', modo: 'agrupar' as const, codigos: ['ELOGIO-DEBATE', 'ELOGIO-VIDEO'] }] };
    const fundido = { formato: 1 as const, nome: 'Elogio único', grupos: [{ id: 'elogio-unico', nome: 'Elogio fundido', modo: 'fundir' as const, codigos: ['ELOGIO-DEBATE', 'ELOGIO-VIDEO'] }] };
    for (const e of [elogios, fundido]) expect(await page.evaluate((c) => window.sistemica.esquema.salvar({ conteudo: c }), e)).toEqual({ id: expect.any(Number) });

    // sem esquema ativo: a Ficha não mostra nada do esquema
    await abrirFicha(page, 'Muy clara la explicación');
    await expect(page.getByTestId('cartao-codigo')).toHaveCount(1);
    await expect(page.getByTestId('esquema-ativo-ficha')).toHaveCount(0);
    await expect(page.getByTestId('cartao-grupo')).toHaveCount(0);

    // modo administrador (Configurações), depois aplicar o esquema "Elogios" pela janela Agrupar
    await page.getByRole('button', { name: 'Configurações' }).click();
    await page.getByLabel('Modo administrador').check();
    await expect.poll(async () => (await page.evaluate(() => window.sistemica.preferencias.obter())).modoAdministrador).toBe(true);
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await expect(page.getByTestId('ficha')).toBeVisible();
    await rail(page, 'Agrupar').click();
    const j = page.getByTestId('janela-agrupar');
    await expect(j.getByTestId('agrupar-listbox')).toBeVisible();
    const barra = j.getByTestId('barra-esquema');
    await barra.getByRole('button', { name: /^Esquema: .*, abrir outro esquema no rascunho$/ }).click();
    await page.getByRole('menu', { name: 'Esquemas' }).getByRole('menuitem', { name: 'Elogios', exact: true }).click();
    await expect(j.getByTestId('nome-rascunho')).toHaveText('Elogios');
    await barra.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await page.getByTestId('dialogo-confirmar').getByRole('button', { name: 'Aplicar', exact: true }).click();
    await expect(j.getByTestId('agrupar-mensagem')).toContainText('Esquema "Elogios" aplicado');

    // a Ficha aberta por baixo já mostra o esquema e o grupo do código, sem recarregar
    await page.getByRole('button', { name: 'Fechar janela' }).click();
    await expect(page.getByTestId('esquema-ativo-ficha')).toHaveText('Esquema ativo: Elogios');
    const cartao = page.getByTestId('cartao-codigo');
    await expect(cartao).toHaveCount(1);
    await expect(cartao.getByTestId('cartao-grupo')).toHaveText('Grupo: Elogios em geral (agrupar)');
    expect(await contrasteDe(cartao.getByTestId('cartao-grupo'))).toBeGreaterThanOrEqual(4.5);
    expect(await contrasteDe(page.getByTestId('esquema-ativo-ficha'))).toBeGreaterThanOrEqual(4.5);
    // e no tema escuro
    await page.evaluate(() => document.body.classList.add('tema-escuro'));
    expect(await contrasteDe(cartao.getByTestId('cartao-grupo'))).toBeGreaterThanOrEqual(4.5);
    expect(await contrasteDe(page.getByTestId('esquema-ativo-ficha'))).toBeGreaterThanOrEqual(4.5);
    await page.evaluate(() => document.body.classList.remove('tema-escuro'));
    // os códigos do comentário continuam os originais
    await expect(cartao).toContainText('Elogio ao vídeo');
    // o "i" diz que a Ficha segue o esquema ativo, nunca a simulação
    const infoEsquema = faixa(page).getByTestId('esquema-ativo-ficha').locator('xpath=following-sibling::*[1]').getByRole('button', { name: 'Explicação' });
    await infoEsquema.click();
    await expect(page.getByRole('tooltip')).toContainText('uma simulação');
    await expect(page.getByRole('tooltip')).toContainText('sempre o esquema ativo');
    await page.keyboard.press('Escape');

    // a simulação de outro esquema não muda o que a Ficha mostra (A14)
    await rail(page, 'Agrupar').click();
    await expect(j.getByTestId('agrupar-listbox')).toBeVisible();
    await barra.getByRole('button', { name: /^Esquema: .*, abrir outro esquema no rascunho$/ }).click();
    await page.getByRole('menu', { name: 'Esquemas' }).getByRole('menuitem', { name: 'Elogio único', exact: true }).click();
    await expect(j.getByTestId('nome-rascunho')).toHaveText('Elogio único');
    await barra.getByTestId('botao-simular').click();
    await expect(page.getByTestId('faixa-simulacao')).toContainText('Simulação do esquema Elogio único');
    await page.getByRole('button', { name: 'Fechar janela' }).click();
    await expect(page.getByTestId('esquema-ativo-ficha')).toHaveText('Esquema ativo: Elogios');
    await expect(cartao.getByTestId('cartao-grupo')).toHaveText('Grupo: Elogios em geral (agrupar)');
    await page.getByTestId('faixa-simulacao').getByRole('button', { name: 'Parar simulação em todas as telas' }).click();
    await expect(page.getByTestId('faixa-simulacao')).toHaveCount(0);

    // outro esquema ativo, no modo fundir: o rótulo muda; e o grupo some com o ControlOrMeta+z
    await rail(page, 'Agrupar').click();
    await expect(j.getByTestId('agrupar-listbox')).toBeVisible();
    const confirmar = page.getByTestId('dialogo-confirmar');
    if ((await j.getByTestId('nome-rascunho').innerText()) !== 'Elogio único') {
      await barra.getByRole('button', { name: /^Esquema: .*, abrir outro esquema no rascunho$/ }).click();
      await page.getByRole('menu', { name: 'Esquemas' }).getByRole('menuitem', { name: 'Elogio único', exact: true }).click();
      if (await confirmar.isVisible()) await confirmar.getByRole('button', { name: 'Abrir', exact: true }).click();
    }
    await expect(j.getByTestId('nome-rascunho')).toHaveText('Elogio único');
    await barra.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await confirmar.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await expect(j.getByTestId('agrupar-mensagem')).toContainText('Esquema "Elogio único" aplicado');
    await page.getByRole('button', { name: 'Fechar janela' }).click();
    await expect(page.getByTestId('esquema-ativo-ficha')).toHaveText('Esquema ativo: Elogio único');
    await expect(cartao.getByTestId('cartao-grupo')).toHaveText('Grupo: Elogio fundido (fundir)');

    await page.getByTestId('ficha-id').click();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByTestId('esquema-ativo-ficha')).toHaveText('Esquema ativo: Elogios');
    await expect(cartao.getByTestId('cartao-grupo')).toHaveText('Grupo: Elogios em geral (agrupar)');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByTestId('esquema-ativo-ficha')).toHaveCount(0);
    await expect(page.getByTestId('cartao-grupo')).toHaveCount(0);
    expect(await page.evaluate(() => window.sistemica.esquema.ativo())).toBeNull();
    // refazer traz o grupo de volta
    await page.keyboard.press('ControlOrMeta+y');
    await expect(cartao.getByTestId('cartao-grupo')).toHaveText('Grupo: Elogios em geral (agrupar)');
  } finally {
    await app.close();
  }
});
