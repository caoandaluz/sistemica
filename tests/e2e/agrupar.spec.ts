import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import type { CodigoInfo, LinhaTabela } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar, pacoteFicticio, pacoteGrande, pastaTemporaria } from './ajuda';
import { conferirTempo } from './tempo';

// Janela Agrupar (Tarefa 9a) com o preload real: a edição do rascunho de um esquema pelo teclado (barra de seleção, menus,
// setas, espaço, Enter, Esc) e pelo arraste (simulado por eventos de arrastar com um DataTransfer de verdade); os números
// de cada grupo conferidos contra uma conta feita aqui, só com as linhas e o livro (união, Laje e Eduardo sobre os
// elegíveis do próprio vídeo, "sem dados" na base 0, quem tem mais de uma); o rascunho depois de desfazer e refazer a
// aplicação de um esquema (`mudou`); e os tempos com o projeto sintético grande (janela ≤ 1 s, recorte ≤ 300 ms).
// Tarefa 9b: impacto, sugestões, seletor de esquema (com o proposto), desfazer no rascunho, salvar, simular (o Painel
// muda; a exportação diz "simulação"), Aplicar desligado sem modo administrador, aplicar, Ctrl+Z (Review Focus 3), a
// Tabela nos códigos originais e comparar; e, com o projeto grande, os tempos do impacto, da comparação e da simulação.

type Dados = { linhas: LinhaTabela[]; livro: CodigoInfo[] };

const f = (x: number) => x.toLocaleString('pt-BR');
const plural = (n: number) => `${f(n)} ${n === 1 ? 'comentário' : 'comentários'}`;
const pctTexto = (n: number, base: number) => {
  if (base === 0) return 'sem dados';
  const p = (n / base) * 100;
  return `${p.toLocaleString('pt-BR', { maximumFractionDigits: p > 0 && p < 1 ? 1 : 0 })}%`;
};

async function lerDados(page: Page): Promise<Dados> {
  return page.evaluate(async () => ({
    linhas: (await window.sistemica.tabela.obter()) as LinhaTabela[],
    livro: (await window.sistemica.livro.obter()) as CodigoInfo[],
  }));
}

/** As categorias da lista (código ativo que não é SEM), na ordem do livro. */
const categorias = (d: Dados) => d.livro.filter((c) => c.ativo && c.id !== 'SEM').sort((a, b) => a.ordem - b.ordem || (a.id < b.id ? -1 : 1));

/** A conta de um conjunto de códigos, feita direto das linhas: união, por vídeo, quem tem mais de uma. */
function conta(d: Dados, codigos: readonly string[], r: { video?: 'ambos' | 'L' | 'E'; comR17?: boolean } = {}) {
  const video = r.video ?? 'ambos';
  const comR17 = r.comR17 ?? true;
  const alvo = new Set(codigos);
  const base = { L: d.linhas.filter((l) => l.video === 'L').length, E: d.linhas.filter((l) => l.video === 'E').length };
  let uniao = 0;
  let mais = 0;
  const v = { L: 0, E: 0 };
  for (const l of d.linhas) {
    if (video !== 'ambos' && l.video !== video) continue;
    const k = new Set(l.codigos.filter((a) => alvo.has(a.codigo) && (comR17 || a.camada !== 'r17')).map((a) => a.codigo)).size;
    if (k === 0) continue;
    uniao++;
    v[l.video]++;
    if (k > 1) mais++;
  }
  const bL = video === 'E' ? 0 : base.L;
  const bE = video === 'L' ? 0 : base.E;
  return { uniao, mais, L: pctTexto(v.L, bL), E: pctTexto(v.E, bE) };
}

const rotuloCategoria = (d: Dados, c: CodigoInfo, grupo?: string, r: { video?: 'ambos' | 'L' | 'E'; comR17?: boolean } = {}) =>
  `${c.nome}, ${plural(conta(d, [c.id], r).uniao)}${grupo ? `, no grupo ${grupo}` : ''}`;

const rail = (page: Page, nome: string): Locator => page.getByRole('navigation', { name: 'Painéis laterais' }).getByRole('button', { name: nome, exact: true });

async function abrir(pacote: string): Promise<{ app: ElectronApplication; page: Page }> {
  const { app, page } = await lancar({ pacote });
  await entrarNoProjeto(page, 'Pesquisador Teste');
  await expect(page.getByTestId('grade')).toBeVisible();
  const agoraNao = page.getByRole('button', { name: 'Agora não' });
  if (await agoraNao.isVisible()) await agoraNao.click();
  return { app, page };
}

async function abrirAgrupar(page: Page): Promise<Locator> {
  await rail(page, 'Agrupar').click();
  const j = page.getByTestId('janela-agrupar');
  await expect(j.getByTestId('agrupar-listbox')).toBeVisible();
  return j;
}

/** Arraste simulado: os eventos do navegador, com o mesmo DataTransfer do começo ao fim. */
async function arrastar(page: Page, origem: Locator, destino: Locator): Promise<void> {
  const dt = await page.evaluateHandle(() => new DataTransfer());
  await origem.dispatchEvent('dragstart', { dataTransfer: dt });
  await destino.dispatchEvent('dragenter', { dataTransfer: dt });
  await destino.dispatchEvent('dragover', { dataTransfer: dt });
  await destino.dispatchEvent('drop', { dataTransfer: dt });
  await dt.dispose();
}

/** Tab até o foco chegar num botão com esse nome (o caminho de teclado existe), no máximo `n` vezes. */
async function tabAte(page: Page, nome: string, n = 60): Promise<void> {
  for (let i = 0; i < n; i++) {
    await page.keyboard.press('Tab');
    const atual = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return el ? (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim() : '';
    });
    if (atual === nome || atual.replace(/^[+×] /, '').replace(/ ▾$/, '') === nome) return;
  }
  throw new Error(`o Tab não chegou em "${nome}"`);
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

test('Agrupar com o projeto fictício: teclado, arraste, números pela união e recorte', async () => {
  test.setTimeout(240_000);
  const { app, page } = await abrir(await pacoteFicticio());
  try {
    const d = await lerDados(page);
    const cats = categorias(d);
    expect(cats.length).toBeGreaterThanOrEqual(8);
    const j = await abrirAgrupar(page);

    // ---- moldura: título, Voltar, fechar, recorte, "i" em cada parte ----
    await expect(j.getByRole('heading', { level: 1, name: 'Agrupar categorias' })).toBeVisible();
    await expect(j.getByRole('button', { name: 'Voltar' })).toBeVisible();
    await expect(j.getByRole('button', { name: 'Fechar janela' })).toBeVisible();
    await expect(j.getByTestId('barra-recorte')).toBeVisible();
    await expect(j.getByRole('heading', { level: 2, name: 'Categorias' })).toBeVisible();
    await expect(j.getByRole('heading', { level: 2, name: 'Grupos' })).toBeVisible();
    // janela, recorte, rascunho, categorias e grupos (a barra de seleção tem o dela)
    expect(await j.getByRole('button', { name: 'Explicação' }).count()).toBeGreaterThanOrEqual(5);
    await expect(j.getByTestId('nome-rascunho')).toHaveText('Novo esquema');
    await expect(j.getByTestId('origem-rascunho')).toHaveText('(começou vazio: não há esquema ativo)');
    await expect(j.getByText('nenhum grupo ainda')).toBeVisible();

    // ---- a lista: as categorias do livro, por supercategoria, com o número de comentários ----
    const lb = j.getByRole('listbox', { name: 'Categorias do livro' });
    const opcoes = lb.getByRole('option');
    await expect(opcoes).toHaveCount(cats.length);
    for (const c of cats) await expect(lb.getByRole('option', { name: rotuloCategoria(d, c), exact: true })).toBeVisible();
    for (const s of new Set(cats.map((c) => c.supercategoria))) await expect(lb.getByRole('group', { name: s, exact: true })).toBeVisible();
    const opcao = (c: CodigoInfo) => lb.locator(`[role=option][data-codigo="${c.id}"]`);

    // ---- teclado: espaço marca, Shift+seta estende; a barra mostra a união ----
    await opcao(cats[0]!).focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('Shift+ArrowDown');
    await expect(opcao(cats[0]!)).toHaveAttribute('aria-selected', 'true');
    await expect(opcao(cats[1]!)).toHaveAttribute('aria-selected', 'true');
    await expect(opcao(cats[1]!)).toBeFocused();
    // foco visível no teclado
    expect(await opcao(cats[1]!).evaluate((e) => getComputedStyle(e).outlineStyle)).toBe('solid');
    const barra = j.getByRole('group', { name: 'Categorias escolhidas' });
    await expect(barra.getByTestId('selecao-n')).toHaveText('2 categorias escolhidas');
    const c01 = conta(d, [cats[0]!.id, cats[1]!.id]);
    await expect(barra.getByTestId('selecao-uniao')).toHaveText(`${plural(c01.uniao)}, sem contar duas vezes`);

    // ---- Criar grupo, pelo Tab e Enter; o nome abre com o foco; Enter grava ----
    await tabAte(page, 'Criar grupo');
    await page.keyboard.press('Enter');
    const campo = j.getByRole('textbox', { name: 'Nome do grupo' });
    await expect(campo).toBeFocused();
    await expect(campo).toHaveValue('Novo grupo');
    await page.keyboard.type('Grupo teclado');
    await page.keyboard.press('Enter');
    let g1 = j.getByRole('region', { name: 'Grupo Grupo teclado', exact: true });
    await expect(g1).toBeFocused();
    await expect(barra).toHaveCount(0); // a seleção foi para o grupo
    await expect(g1.getByRole('heading', { level: 3 })).toHaveText('Grupo teclado');
    await expect(g1.getByTestId('grupo-total')).toHaveText(plural(c01.uniao));
    await expect(g1.getByTestId('grupo-pct-L')).toContainText(`Laje${c01.L}`);
    await expect(g1.getByTestId('grupo-pct-E')).toContainText(`Eduardo${c01.E}`);
    await expect(g1.getByTestId('grupo-mais-de-uma')).toHaveText(`${plural(c01.mais)} ${c01.mais === 1 ? 'tem' : 'têm'} mais de uma destas categorias`);
    await expect(g1.getByRole('radio', { name: 'Agrupar' })).toBeChecked();
    // as categorias usadas ficam apagadas na lista, com o nome do grupo no rótulo
    await expect(lb.getByRole('option', { name: rotuloCategoria(d, cats[0]!, 'Grupo teclado'), exact: true })).toHaveAttribute('data-usada', 'true');
    await expect(j.getByTestId('origem-rascunho')).toHaveText('(com mudanças ainda não salvas)');

    // ---- renomear: nome de supercategoria é recusado; Esc desiste ----
    const superNome = cats[0]!.supercategoria;
    await g1.getByRole('button', { name: 'Renomear o grupo Grupo teclado' }).focus();
    await page.keyboard.press('Enter');
    await expect(campo).toBeFocused();
    // selecionar tudo no campo: Cmd+A no Mac (Ctrl+A ali só vai ao começo da linha)
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type(superNome.toUpperCase());
    await page.keyboard.press('Enter');
    await expect(g1.getByRole('alert')).toHaveText(`"${superNome.toUpperCase()}" é o nome de uma supercategoria do livro. Escolha outro nome para o grupo.`);
    await page.keyboard.press('Escape');
    await expect(campo).toHaveCount(0);
    await expect(g1).toBeFocused();
    await expect(g1.getByRole('heading', { level: 3 })).toHaveText('Grupo teclado');

    // ---- "Adicionar a ▾" pelo teclado ----
    await opcao(cats[2]!).focus();
    await page.keyboard.press('Space');
    await tabAte(page, 'Adicionar a');
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu', { name: 'Adicionar as categorias escolhidas ao grupo' });
    await expect(menu.getByRole('menuitem', { name: 'Grupo teclado' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu).toHaveCount(0);
    await expect(g1).toBeFocused();
    await expect(g1.getByTestId('chip')).toHaveCount(3);
    const c012 = conta(d, cats.slice(0, 3).map((c) => c.id));
    await expect(g1.getByTestId('grupo-total')).toHaveText(plural(c012.uniao));
    await expect(j.getByTestId('agrupar-mensagem')).toHaveText('1 categoria no grupo "Grupo teclado".');

    // ---- modo do grupo pelas setas ----
    await g1.getByRole('radio', { name: 'Agrupar' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(g1.getByRole('radio', { name: 'Fundir' })).toBeChecked();
    await expect(j.getByTestId('agrupar-mensagem')).toHaveText('"Grupo teclado" agora no modo Fundir.');

    // ---- Fundir pela barra: grupo novo no modo Fundir; Esc fica com o nome sugerido ----
    await opcao(cats[3]!).focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');
    await expect(barra.getByTestId('selecao-n')).toHaveText('2 categorias escolhidas');
    await tabAte(page, 'Fundir');
    await page.keyboard.press('Enter');
    await expect(campo).toBeFocused();
    await page.keyboard.press('Escape');
    const g2 = j.getByRole('region', { name: 'Grupo Novo grupo', exact: true });
    await expect(g2).toBeFocused();
    await expect(g2.getByRole('radio', { name: 'Fundir' })).toBeChecked();
    await expect(g2.getByTestId('chip')).toHaveCount(2);

    // ---- "Juntar a ▾": o Novo grupo entra no Grupo teclado ----
    await g2.getByRole('button', { name: 'Juntar o grupo Novo grupo a outro grupo' }).focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem', { name: 'Grupo teclado' })).toBeFocused();
    await page.keyboard.press('Enter');
    // juntar perde o nome e o modo do grupo que entra: pede confirmação (o foco começa em Cancelar)
    const dialogo = page.getByTestId('dialogo-confirmar');
    await expect(dialogo).toContainText('Juntar o grupo Novo grupo a Grupo teclado?');
    await expect(dialogo.getByRole('button', { name: 'Cancelar' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialogo.getByRole('button', { name: 'Juntar' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(g2).toHaveCount(0);
    g1 = j.getByRole('region', { name: 'Grupo Grupo teclado', exact: true });
    await expect(g1).toBeFocused();
    await expect(g1.getByTestId('chip')).toHaveCount(5);
    const cinco = cats.slice(0, 5).map((c) => c.id);
    const c5 = conta(d, cinco);
    await expect(g1.getByTestId('grupo-total')).toHaveText(plural(c5.uniao));
    await expect(g1.getByTestId('grupo-mais-de-uma')).toHaveText(`${plural(c5.mais)} ${c5.mais === 1 ? 'tem' : 'têm'} mais de uma destas categorias`);
    expect(c5.uniao).toBeLessThanOrEqual(cats.slice(0, 5).reduce((s, c) => s + conta(d, [c.id]).uniao, 0));

    // ---- Ver comentários do grupo: a lista abaixo, com a união; Esc fecha ----
    await g1.getByRole('button', { name: 'Ver comentários do grupo Grupo teclado' }).focus();
    await page.keyboard.press('Enter');
    const lista = j.getByTestId('janela-lista');
    await expect(lista.getByRole('heading', { name: 'Comentários do grupo Grupo teclado' })).toBeVisible();
    await expect(lista.getByTestId('lista-comentarios-contagem')).toHaveText(plural(c5.uniao));
    await page.keyboard.press('Escape');
    await expect(lista).toHaveCount(0);

    // ---- tirar do grupo pelo botão × (teclado) ----
    await g1.getByRole('button', { name: `Tirar ${cats[4]!.nome} do grupo Grupo teclado` }).focus();
    await page.keyboard.press('Enter');
    await expect(g1.getByTestId('chip')).toHaveCount(4);
    await expect(j.getByTestId('agrupar-mensagem')).toHaveText(`"${cats[4]!.nome}" saiu do grupo "Grupo teclado".`);
    await expect(opcao(cats[4]!)).toHaveAttribute('data-usada', 'false');

    // ---- mouse: clique, Shift+clique (faixa), Ctrl+clique (alterna); Esc limpa ----
    await opcao(cats[4]!).click();
    await opcao(cats[6]!).click({ modifiers: ['Shift'] });
    await expect(barra.getByTestId('selecao-n')).toHaveText('3 categorias escolhidas');
    await opcao(cats[5]!).click({ modifiers: ['ControlOrMeta'] });
    await expect(barra.getByTestId('selecao-n')).toHaveText('2 categorias escolhidas');
    await expect(opcao(cats[5]!)).toHaveAttribute('aria-selected', 'false');
    // Ver comentários da seleção
    await barra.getByRole('button', { name: 'Ver comentários' }).click();
    await expect(lista.getByTestId('lista-comentarios-contagem')).toHaveText(plural(conta(d, [cats[4]!.id, cats[6]!.id]).uniao));
    await opcao(cats[5]!).focus();
    await page.keyboard.press('Escape'); // o primeiro Esc limpa a seleção; a lista fica
    await expect(barra).toHaveCount(0);
    await expect(lista).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(lista).toHaveCount(0);

    // ---- arraste: da lista para "Novo grupo"; de um grupo para outro; de um grupo de volta para a lista ----
    await arrastar(page, opcao(cats[6]!), j.getByTestId('novo-grupo'));
    await expect(campo).toBeFocused();
    await page.keyboard.press('Escape');
    const g3 = j.getByRole('region', { name: 'Grupo Novo grupo', exact: true });
    await expect(g3.getByTestId('chip')).toHaveCount(1);
    // arrastar uma categoria escolhida leva a seleção inteira
    await opcao(cats[4]!).click();
    await opcao(cats[5]!).click({ modifiers: ['ControlOrMeta'] });
    await arrastar(page, opcao(cats[5]!), g3);
    await expect(g3.getByTestId('chip')).toHaveCount(3);
    await expect(barra).toHaveCount(0);
    // de um grupo para outro
    await arrastar(page, g1.locator(`[data-testid=chip][data-codigo="${cats[0]!.id}"]`), g3);
    await expect(g1.getByTestId('chip')).toHaveCount(3);
    await expect(g3.getByTestId('chip')).toHaveCount(4);
    await expect(lb.getByRole('option', { name: rotuloCategoria(d, cats[0]!, 'Novo grupo'), exact: true })).toBeVisible();
    // de volta para a lista: sai do grupo
    await arrastar(page, g3.locator(`[data-testid=chip][data-codigo="${cats[0]!.id}"]`), j.getByTestId('agrupar-lista'));
    await expect(g3.getByTestId('chip')).toHaveCount(3);
    await expect(opcao(cats[0]!)).toHaveAttribute('data-usada', 'false');
    const c3 = conta(d, [cats[4]!.id, cats[5]!.id, cats[6]!.id]);
    await expect(g3.getByTestId('grupo-total')).toHaveText(plural(c3.uniao));

    // ---- recorte: só Laje, Eduardo vira "sem dados"; sem R17 muda os números ----
    await j.getByTestId('barra-recorte').locator('label', { hasText: 'Laje' }).click();
    const c3L = conta(d, [cats[4]!.id, cats[5]!.id, cats[6]!.id], { video: 'L' });
    await expect(g3.getByTestId('grupo-pct-E')).toContainText('sem dados');
    await expect(g3.getByTestId('grupo-pct-L')).toContainText(c3L.L);
    await expect(g3.getByTestId('grupo-total')).toHaveText(plural(c3L.uniao));
    await expect(lb.getByRole('option', { name: rotuloCategoria(d, cats[1]!, 'Grupo teclado', { video: 'L' }), exact: true })).toBeVisible();
    await j.getByTestId('barra-recorte').locator('label', { hasText: 'Os dois vídeos' }).click();
    await j.getByTestId('barra-recorte').getByLabel('Com R17').uncheck();
    const g1Cods = [cats[1]!.id, cats[2]!.id, cats[3]!.id];
    await expect(g1.getByTestId('grupo-total')).toHaveText(plural(conta(d, g1Cods, { comR17: false }).uniao));
    await j.getByTestId('barra-recorte').getByLabel('Com R17').check();
    await expect(g1.getByTestId('grupo-total')).toHaveText(plural(conta(d, g1Cods).uniao));

    // ---- busca: sem acento nem caixa ----
    const busca = j.getByRole('searchbox', { name: 'Procurar categoria' });
    await busca.fill(cats[2]!.nome.toUpperCase());
    await expect(opcoes.first()).toHaveAttribute('data-codigo', cats[2]!.id);
    await busca.fill('zzz nada disso');
    await expect(j.getByText('Nenhuma categoria com esse nome.')).toBeVisible();
    await busca.fill('');
    await expect(opcoes).toHaveCount(cats.length);

    // ---- contraste 4,5:1 nos três estados da categoria (normal, usada, escolhida) ----
    await opcao(cats[7]!).click();
    for (const c of [cats[0]!, cats[1]!, cats[7]!]) expect(await contrasteDe(opcao(c))).toBeGreaterThanOrEqual(4.5);
    expect(await contrasteDe(g1.getByTestId('grupo-pct-L'))).toBeGreaterThanOrEqual(4.5);
    await page.keyboard.press('Escape');

    // ---- apagar: confirmação; as categorias voltam para fora de grupo; o foco vai ao cartão seguinte ou a "Novo grupo" ----
    await g1.getByRole('button', { name: 'Apagar o grupo Grupo teclado' }).click();
    await expect(dialogo).toContainText('Apagar o grupo Grupo teclado?');
    await dialogo.getByRole('button', { name: 'Apagar grupo' }).click();
    await expect(g1).toHaveCount(0);
    await expect(g3).toBeFocused();
    await expect(opcao(cats[1]!)).toHaveAttribute('data-usada', 'false');
    await g3.getByRole('button', { name: 'Apagar o grupo Novo grupo' }).click();
    await expect(dialogo).toContainText('Apagar o grupo Novo grupo?');
    await dialogo.getByRole('button', { name: 'Apagar grupo' }).click();
    await expect(g3).toHaveCount(0);
    await expect(j.getByTestId('novo-grupo')).toBeFocused();
    await expect(opcao(cats[5]!)).toHaveAttribute('data-usada', 'false');
    await expect(j.getByRole('region', { name: /^Grupo / })).toHaveCount(0);

    // ---- a mesma mensagem de novo é anunciada de novo (um nó novo na região viva) ----
    await j.getByTestId('novo-grupo').click();
    const mensagem = j.getByTestId('agrupar-mensagem').locator('span');
    await expect(mensagem).toHaveText('Escolha categorias na lista (ou arraste-as para "Novo grupo") para criar um grupo.');
    const antes = await mensagem.elementHandle();
    await j.getByTestId('novo-grupo').click();
    await expect.poll(() => antes!.evaluate((e) => e.isConnected)).toBe(false);
    await expect(mensagem).toHaveText('Escolha categorias na lista (ou arraste-as para "Novo grupo") para criar um grupo.');

    // ---- de volta ao vazio de que partiu, o rascunho fica "sem mudanças" (Tarefa 9b); "Desfazer no rascunho" traz o
    // último grupo apagado de volta, e então "Recomeçar do esquema ativo" (aqui, sem ativo, vazio) pede confirmação ----
    await expect(j.getByTestId('origem-rascunho')).toHaveText('(começou vazio: não há esquema ativo)');
    await j.getByRole('button', { name: 'Desfazer no rascunho' }).click();
    await expect(j.getByRole('region', { name: 'Grupo Novo grupo', exact: true })).toBeVisible();
    await expect(j.getByTestId('origem-rascunho')).toHaveText('(com mudanças ainda não salvas)');
    await j.getByRole('button', { name: 'Recomeçar do esquema ativo' }).click();
    await dialogo.getByRole('button', { name: 'Recomeçar' }).click();
    await expect(j.getByText('nenhum grupo ainda')).toBeVisible();
    await expect(j.getByTestId('origem-rascunho')).toHaveText('(começou vazio: não há esquema ativo)');
    await expect(lb.locator('[role=option][tabindex="0"]')).toBeFocused();

    // ---- o último "Desfazer no rascunho" desliga o botão: o foco vai para o seletor de esquema, não para o corpo da
    // página (revisão da Etapa 3) ----
    // cada passo espera o foco a que chega (não só a visibilidade): o foco do cartão espera um quadro, e na janela fria do
    // primeiro teste do CI esse quadro podia cair depois do focus() ou do Enter abaixo
    await arrastar(page, opcao(cats[1]!), j.getByTestId('novo-grupo'));
    await expect(j.getByRole('textbox', { name: 'Nome do grupo' })).toBeFocused();
    await page.keyboard.press('Escape'); // fica com o nome sugerido
    await expect(j.getByRole('region', { name: 'Grupo Novo grupo', exact: true })).toBeFocused();
    const desfazerRascunho = j.getByRole('button', { name: 'Desfazer no rascunho' });
    await desfazerRascunho.focus();
    await page.keyboard.press('Enter');
    await expect(j.getByText('nenhum grupo ainda')).toBeVisible();
    await expect(desfazerRascunho).toBeDisabled();
    await expect(j.getByTestId('menu-esquemas').getByRole('button').first()).toBeFocused();

    expect(await j.innerText()).not.toMatch(/NaN|Infinity|undefined/);

    // ---- fechar e abrir de novo: o rascunho continua (é da sessão do projeto) ----
    await opcao(cats[0]!).click();
    await tabAte(page, 'Criar grupo');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await j.getByRole('button', { name: 'Fechar janela' }).click();
    await expect(j).toHaveCount(0);
    await abrirAgrupar(page);
    await expect(j.getByRole('region', { name: 'Grupo Novo grupo', exact: true })).toBeVisible();
  } finally {
    await app.close();
  }
});

test('Agrupar depois de desfazer e refazer a aplicação de um esquema: o rascunho sem mudanças acompanha; com mudanças, fica', async () => {
  test.setTimeout(240_000);
  const { app, page } = await abrir(await pacoteFicticio());
  try {
    const d = await lerDados(page);
    const cats = categorias(d);
    const obras = { formato: 1 as const, nome: 'Obras', grupos: [{ id: 'obra', nome: 'Obra', modo: 'agrupar' as const, codigos: [cats[0]!.id, cats[1]!.id] }] };
    // salvar e aplicar pelo canal (a interface de salvar e aplicar é da Tarefa 9b)
    const salvo = (await page.evaluate((c) => window.sistemica.esquema.salvar({ conteudo: c }), obras)) as { id: number };
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    expect(await page.evaluate((id) => window.sistemica.esquema.ativar({ id }), salvo.id)).toMatchObject({ mudou: ['esquema'] });

    const j = await abrirAgrupar(page);
    const obra = j.getByRole('region', { name: 'Grupo Obra', exact: true });
    await expect(j.getByTestId('nome-rascunho')).toHaveText('Obras');
    // com um esquema ativo, a barra do recorte diz que ele não se aplica aqui (as contas são dos códigos originais)
    await expect(j.getByTestId('esquema-nao-se-aplica')).toHaveText('Esquema: não se aplica aqui (códigos originais)');
    await expect(j.getByTestId('barra-recorte')).not.toContainText('Esquema ativo');
    await expect(j.getByTestId('origem-rascunho')).toHaveText('(igual ao esquema ativo)');
    await expect(obra.getByTestId('grupo-total')).toHaveText(plural(conta(d, [cats[0]!.id, cats[1]!.id]).uniao));

    // Ctrl+Z fora de campo de texto desfaz a aplicação (mudou: esquema): o rascunho sem mudanças acompanha
    await j.getByRole('heading', { level: 1 }).click();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(j.getByTestId('agrupar-mensagem')).toHaveText('O esquema ativo foi tirado; o rascunho recomeçou vazio.');
    await expect(obra).toHaveCount(0);
    await expect(j.getByTestId('origem-rascunho')).toHaveText('(começou vazio: não há esquema ativo)');
    await page.keyboard.press('ControlOrMeta+y');
    await expect(j.getByTestId('agrupar-mensagem')).toHaveText('O esquema ativo mudou; o rascunho agora parte de "Obras".');
    await expect(obra).toBeVisible();

    // com mudanças: desfazer a aplicação não apaga o rascunho
    await obra.getByRole('radio', { name: 'Fundir' }).check();
    await expect(j.getByTestId('origem-rascunho')).toHaveText('(com mudanças ainda não salvas)');
    await j.getByRole('heading', { level: 1 }).click();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(j.getByTestId('agrupar-mensagem')).toHaveText('O esquema ativo mudou. O seu rascunho continua como estava; use "Recomeçar do esquema ativo" para partir do novo.');
    await expect(obra.getByRole('radio', { name: 'Fundir' })).toBeChecked();
    expect(await page.evaluate(() => window.sistemica.esquema.ativo())).toBeNull();
    // e "Recomeçar" parte do ativo de agora (nenhum)
    await j.getByRole('button', { name: 'Recomeçar do esquema ativo' }).click();
    await page.getByTestId('dialogo-confirmar').getByRole('button', { name: 'Recomeçar' }).click();
    await expect(obra).toHaveCount(0);
    await expect(j.getByTestId('agrupar-mensagem')).toHaveText('O rascunho recomeçou vazio.');
  } finally {
    await app.close();
  }
});

/** Clica e espera o efeito pintado (dois quadros): `espera` é um seletor que passa a existir. Devolve os milissegundos. */
async function medir(page: Page, alvo: string, espera: string): Promise<number> {
  return page.evaluate(
    async ({ alvo: a, espera: e }) => {
      const botao = document.querySelector<HTMLElement>(a);
      if (!botao) throw new Error('alvo do clique não encontrado');
      const t0 = performance.now();
      botao.click();
      while (document.querySelector(e) === null) {
        if (performance.now() - t0 > 20_000) throw new Error(`não ficou pronto: ${e}`);
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      return performance.now() - t0;
    },
    { alvo, espera },
  );
}

const css = (s: string) => s.replace(/["\\]/g, '\\$&');

/**
 * Clica e espera o efeito pintado (dois quadros): o `seletor` com o `texto` (se dado) aparece, ou some (`ausente`).
 * Devolve os milissegundos.
 */
async function medirAte(page: Page, alvo: string, espera: { seletor: string; texto?: string; ausente?: boolean }): Promise<number> {
  return page.evaluate(
    async ({ alvo: a, espera: e }) => {
      const botao = document.querySelector<HTMLElement>(a);
      if (!botao) throw new Error('alvo do clique não encontrado');
      const pronto = () => {
        const el = document.querySelector(e.seletor);
        if (e.ausente) return el === null;
        return el !== null && (e.texto === undefined || (el.textContent ?? '').includes(e.texto));
      };
      const t0 = performance.now();
      botao.click();
      while (!pronto()) {
        if (performance.now() - t0 > 20_000) throw new Error(`não ficou pronto: ${e.seletor}`);
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      return performance.now() - t0;
    },
    { alvo, espera },
  );
}

test('Agrupar com o projeto sintético grande: janela em até 1 s, recorte em até 300 ms', async () => {
  test.setTimeout(600_000);
  const { app, page } = await abrir(await pacoteGrande());
  try {
    const d = await lerDados(page);
    expect(d.linhas.length).toBe(4335);
    const cats = categorias(d);
    const tempos: Record<string, number> = {};

    // abrir a janela pela coluna: inclui o índice do recorte e o rascunho
    tempos['abrir a janela'] = await medir(page, 'nav[aria-label="Painéis laterais"] button[aria-label="Agrupar"]', '[data-testid=janela-agrupar] [data-testid=agrupar-listbox] [role=option]');
    const j = page.getByTestId('janela-agrupar');
    const lb = j.getByRole('listbox', { name: 'Categorias do livro' });

    // quatro grupos de cinco categorias (as 20 primeiras da lista, na ordem da tela: por supercategoria), pelo mouse e pela barra
    const naTela = (await lb.locator('[role=option]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.codigo!))).map((id) => cats.find((c) => c.id === id)!);
    expect(naTela).toHaveLength(cats.length);
    for (let g = 0; g < 4; g++) {
      const fatia = naTela.slice(g * 5, g * 5 + 5);
      await lb.locator(`[role=option][data-codigo="${fatia[0]!.id}"]`).click();
      await lb.locator(`[role=option][data-codigo="${fatia[4]!.id}"]`).click({ modifiers: ['Shift'] });
      await expect(j.getByTestId('selecao-n')).toHaveText('5 categorias escolhidas');
      const t0 = Date.now();
      await j.getByRole('group', { name: 'Categorias escolhidas' }).getByRole('button', { name: 'Criar grupo' }).click();
      await page.keyboard.press('Enter');
      await expect(j.getByTestId('grupo')).toHaveCount(g + 1);
      tempos[`criar o grupo ${g + 1} (clique até o cartão)`] = Date.now() - t0;
    }
    const primeiros = naTela.slice(0, 5).map((c) => c.id);

    // trocar o recorte: espera o número do primeiro grupo (conta feita aqui) aparecer
    const total = (r: { video?: 'ambos' | 'L' | 'E'; comR17?: boolean }) => plural(conta(d, primeiros, r).uniao);
    const rotuloLista = (c: CodigoInfo, r: { video?: 'ambos' | 'L' | 'E'; comR17?: boolean }) => css(rotuloCategoria(d, c, undefined, r));
    const radio = (v: string) => `[data-testid=janela-agrupar] [data-testid=barra-recorte] input[type=radio][value="${v}"]`;
    const caixaR17 = '[data-testid=janela-agrupar] [data-testid=barra-recorte] input[type=checkbox]';
    const ultima = naTela[naTela.length - 1]!; // fora de grupo: rótulo sem grupo
    const esperaR = (r: { video?: 'ambos' | 'L' | 'E'; comR17?: boolean }) => `[role=option][aria-label="${rotuloLista(ultima, r)}"]`;
    tempos['recorte: Laje'] = await medir(page, radio('L'), esperaR({ video: 'L' }));
    await expect(j.getByTestId('grupo').first().getByTestId('grupo-total')).toHaveText(total({ video: 'L' }));
    await expect(j.getByTestId('grupo').first().getByTestId('grupo-pct-E')).toContainText('sem dados');
    tempos['recorte: Eduardo'] = await medir(page, radio('E'), esperaR({ video: 'E' }));
    await expect(j.getByTestId('grupo').first().getByTestId('grupo-total')).toHaveText(total({ video: 'E' }));
    tempos['recorte: os dois'] = await medir(page, radio('ambos'), esperaR({}));
    await expect(j.getByTestId('grupo').first().getByTestId('grupo-total')).toHaveText(total({}));
    tempos['recorte: sem R17'] = await medir(page, caixaR17, esperaR({ comR17: false }));
    await expect(j.getByTestId('grupo').first().getByTestId('grupo-total')).toHaveText(total({ comR17: false }));
    tempos['recorte: com R17 (de volta)'] = await medir(page, caixaR17, esperaR({}));

    // ver os comentários do maior grupo
    tempos['ver comentários do primeiro grupo'] = await medir(
      page,
      '[data-testid=janela-agrupar] [data-testid=grupo] button[aria-label^="Ver comentários do grupo"]',
      '[data-testid=janela-agrupar] [data-testid=janela-lista] [data-testid=linha-lista-comentarios]',
    );

    // ---- Tarefa 9b: impacto, comparar, simular e as telas com a simulação ----
    // o impacto de outro grupo (o foco estava no último criado)
    tempos['impacto de outro grupo (clique no cartão)'] = await medirAte(page, '[data-testid=janela-agrupar] [data-testid=grupo]', {
      seletor: '[data-testid=impacto] [data-testid=impacto-grupo][data-grupo="novo-grupo"]',
    });
    await expect(j.getByTestId('impacto-grupo').getByRole('heading', { level: 3 })).toHaveText('Novo grupo');
    tempos['abrir a comparação'] = await medirAte(page, '[data-testid=barra-esquema] button[aria-pressed]', { seletor: '[data-testid=comparar] [data-testid=comparar-resumo] tbody tr' });
    tempos['simular (até o aviso no topo)'] = await medirAte(page, '[data-testid=barra-esquema] [data-testid=botao-simular]', { seletor: '[data-testid=faixa-simulacao]' });
    // o Painel com a simulação: abrir, trocar o recorte, parar a simulação
    await j.getByRole('button', { name: 'Fechar janela' }).click();
    tempos['abrir o Painel com a simulação'] = await medirAte(page, '[role=tablist][aria-label="Telas"] [role=tab]:first-child', {
      seletor: '[data-testid=painel] [aria-label^="Novo grupo 4, Laje:"]',
    });
    await expect(page.getByTestId('painel').getByRole('region', { name: 'Supercategorias', exact: true }).getByRole('button', { name: /^Novo grupo 4, Laje: / })).toBeVisible();
    const radioPainel = (v: string) => `[data-testid=painel] [data-testid=barra-recorte] input[type=radio][value="${v}"]`;
    tempos['simulação, recorte no Painel: Laje'] = await medirAte(page, radioPainel('L'), { seletor: '[data-testid=cartao-painel-comentarios] [data-testid=legenda]', texto: 'Eduardo 0' });
    tempos['simulação, recorte no Painel: os dois'] = await medirAte(page, radioPainel('ambos'), { seletor: '[data-testid=cartao-painel-comentarios] [data-testid=legenda]', texto: `Eduardo ${f(d.linhas.filter((l) => l.video === 'E').length)}` });
    tempos['parar a simulação (Painel sem o esquema)'] = await medirAte(page, '[data-testid=faixa-simulacao] button.botao', { seletor: '[data-testid=painel] [aria-label^="Novo grupo 4, Laje:"]', ausente: true });
    await expect(page.getByTestId('painel').getByRole('region', { name: 'Supercategorias', exact: true }).getByRole('button', { name: /^Novo grupo 4, Laje: / })).toHaveCount(0);

    console.log('tempos da janela Agrupar (ms):', Object.entries(tempos).map(([k, v]) => `${k}: ${Math.round(v)}`).join('; '));
    conferirTempo('abrir a janela', tempos['abrir a janela']!, 1000);
    for (const k of Object.keys(tempos).filter((x) => x.startsWith('recorte') || x.startsWith('simulação, recorte') || x.startsWith('parar a simulação') || x.startsWith('simular'))) conferirTempo(k, tempos[k]!, 300);
    conferirTempo('ver comentários do primeiro grupo', tempos['ver comentários do primeiro grupo']!, 1000);
    conferirTempo('impacto de outro grupo (clique no cartão)', tempos['impacto de outro grupo (clique no cartão)']!, 1000);
    conferirTempo('abrir a comparação', tempos['abrir a comparação']!, 1000);
    conferirTempo('abrir o Painel com a simulação', tempos['abrir o Painel com a simulação']!, 1000);
  } finally {
    await app.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// Tarefa 9b: impacto, sugestões, esquemas (salvar, simular, aplicar, comparar) e desfazer no rascunho.

/** Os pares de categorias que mais aparecem juntas (com R17, os dois vídeos), na regra das sugestões: juntos, % do menor, livro. */
function paresEsperados(d: Dados) {
  const cats = categorias(d);
  const pos = new Map(cats.map((c, i) => [c.id, i]));
  const n = cats.map(() => 0);
  const juntos = new Map<string, number>();
  for (const l of d.linhas) {
    const cs = [...new Set(l.codigos.filter((a) => pos.has(a.codigo)).map((a) => a.codigo))].sort((x, y) => pos.get(x)! - pos.get(y)!);
    for (const c of cs) n[pos.get(c)!]!++;
    for (let i = 0; i < cs.length; i++) for (let k = i + 1; k < cs.length; k++) juntos.set(`${cs[i]}|${cs[k]}`, (juntos.get(`${cs[i]}|${cs[k]}`) ?? 0) + 1);
  }
  const pares: { a: string; b: string; juntos: number; pct: number; menor: string; menorN: number; ordem: number }[] = [];
  for (let i = 0; i < cats.length; i++)
    for (let k = i + 1; k < cats.length; k++) {
      const j = juntos.get(`${cats[i]!.id}|${cats[k]!.id}`) ?? 0;
      if (j === 0) continue;
      const na = n[i]!;
      const nb = n[k]!;
      pares.push({ a: cats[i]!.id, b: cats[k]!.id, juntos: j, pct: (j / Math.min(na, nb)) * 100, menor: nb < na ? cats[k]!.nome : cats[i]!.nome, menorN: Math.min(na, nb), ordem: pares.length });
    }
  return pares.sort((x, y) => y.juntos - x.juntos || y.pct - x.pct || x.ordem - y.ordem);
}

async function modoAdministrador(page: Page, ligado: boolean): Promise<void> {
  await page.getByRole('button', { name: 'Configurações', exact: true }).click();
  const caixa = page.getByLabel('Modo administrador');
  if (ligado) await caixa.check();
  else await caixa.uncheck();
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
}

const aba = (page: Page, nome: string) => page.getByRole('tab', { name: nome, exact: true });
const supercategorias = (page: Page) => page.getByTestId('painel').getByRole('region', { name: 'Supercategorias', exact: true });

test('Agrupar (9b): impacto, sugestões, salvar, simular (o Painel muda, a exportação diz "simulação"), aplicar, Ctrl+Z e a Tabela nos códigos originais', async () => {
  test.setTimeout(300_000);
  const pasta = pastaTemporaria('sistemica-e2e-agrupar-exportar-');
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), exportarPara: pasta });
  await entrarNoProjeto(page, 'Pesquisador Teste');
  await expect(page.getByTestId('grade')).toBeVisible();
  const agoraNao = page.getByRole('button', { name: 'Agora não' });
  if (await agoraNao.isVisible()) await agoraNao.click();
  try {
    const d = await lerDados(page);
    const cats = categorias(d);
    // o esquema proposto foi criado na abertura (contrato 2.7) e está entre os salvos
    const salvosAntes = (await page.evaluate(() => window.sistemica.esquema.listar())) as { id: number; nome: string }[];
    expect(salvosAntes.map((x) => x.nome)).toContain('Proposta do especialista');

    const j = await abrirAgrupar(page);
    const esquemaBar = j.getByTestId('barra-esquema');
    // um "i" em cada parte nova: barra do esquema, impacto, antes e depois, sugestões
    // (janela, recorte, barra do esquema, categorias, grupos, impacto, antes e depois, sugestões)
    expect(await j.getByRole('button', { name: 'Explicação' }).count()).toBeGreaterThanOrEqual(8);
    for (const parte of ['barra-esquema', 'impacto', 'antes-depois', 'sugestoes']) await expect(j.getByTestId(parte).getByRole('button', { name: 'Explicação' }).first()).toBeVisible();
    await expect(j.getByTestId('impacto-vazio')).toHaveText('O rascunho ainda não tem grupos.');

    // ---- o seletor lista um esquema novo e os salvos, com o proposto (pelo teclado: Enter abre, setas andam, Esc fecha) ----
    const botaoEsquemas = esquemaBar.getByRole('button', { name: /^Esquema: .*, abrir outro esquema no rascunho$/ });
    await botaoEsquemas.focus();
    await page.keyboard.press('Enter');
    const menuEsquemas = page.getByRole('menu', { name: 'Esquemas' });
    await expect(menuEsquemas.getByRole('menuitem', { name: 'Novo esquema (vazio)' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menuEsquemas.getByRole('menuitem', { name: 'Proposta do especialista' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menuEsquemas).toHaveCount(0);
    await expect(botaoEsquemas).toBeFocused();

    // ---- sem modo administrador, Aplicar fica desligado, com o motivo escrito ----
    const aplicar = esquemaBar.getByRole('button', { name: 'Aplicar', exact: true });
    await expect(aplicar).toBeDisabled();
    await expect(j.getByTestId('aplicar-motivo')).toHaveText('Aplicar pede o modo administrador (ligue em Configurações).');
    // rascunho sem grupos: Simular também fica desligado, com o motivo escrito
    await expect(esquemaBar.getByTestId('botao-simular')).toBeDisabled();
    await expect(j.getByTestId('simular-motivo')).toHaveText('O rascunho não tem grupos: não há o que simular.');

    // ---- um grupo pelo mouse e pela barra: o impacto mostra o grupo em foco ----
    const lb = j.getByRole('listbox', { name: 'Categorias do livro' });
    const opcao = (c: CodigoInfo) => lb.locator(`[role=option][data-codigo="${c.id}"]`);
    const doGrupo = [cats[0]!, cats[1]!, cats[2]!];
    await opcao(doGrupo[0]!).click();
    await opcao(doGrupo[2]!).click({ modifiers: ['Shift'] });
    await j.getByRole('group', { name: 'Categorias escolhidas' }).getByRole('button', { name: 'Criar grupo' }).click();
    await page.keyboard.type('Obras e fé');
    await page.keyboard.press('Enter');
    const grupo = j.getByRole('region', { name: 'Grupo Obras e fé', exact: true });
    await expect(grupo).toBeVisible();
    const c3 = conta(d, doGrupo.map((c) => c.id));
    const imp = j.getByTestId('impacto');
    await expect(imp.getByRole('heading', { level: 3, name: 'Obras e fé' })).toBeVisible();
    await expect(imp.getByTestId('impacto-total')).toHaveText(f(c3.uniao));
    const marcas = doGrupo.reduce((s, c) => s + conta(d, [c.id]).uniao, 0);
    await expect(imp.getByTestId('impacto-marcacoes')).toContainText(`${f(marcas)} ${marcas === 1 ? 'marcação' : 'marcações'}`);
    if (c3.mais > 0) await expect(imp.getByTestId('impacto-marcacoes')).toContainText(`por isso o grupo conta ${f(c3.uniao)}, não ${f(marcas)}`);
    // peso de cada categoria, da maior para a menor, com o % do grupo
    const pesos = doGrupo.map((c) => ({ c, n: conta(d, [c.id]).uniao })).sort((x, y) => y.n - x.n);
    const itens = imp.getByTestId('impacto-pesos').locator('li');
    await expect(itens).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      await expect(itens.nth(i)).toHaveAttribute('data-codigo', pesos[i]!.c.id);
      await expect(itens.nth(i)).toContainText(`${f(pesos[i]!.n)} (${pctTexto(pesos[i]!.n, c3.uniao)} do grupo)`);
    }
    // o aviso acima de 60% aparece só se a maior passa de 60% do grupo
    await expect(imp.getByTestId('impacto-dominante')).toHaveCount(pesos[0]!.n * 100 > 60 * c3.uniao ? 1 : 0);
    await expect(imp.getByTestId('impacto-pct-L')).toContainText(`Laje${c3.L}`);
    await expect(imp.getByTestId('impacto-pct-E')).toContainText(`Eduardo${c3.E}`);
    // antes e depois, no painel: as supercategorias das categorias que ficaram fora mais o grupo
    const supersLivro = new Set(cats.map((c) => c.supercategoria));
    const supersDepois = new Set(cats.filter((c) => !doGrupo.includes(c)).map((c) => c.supercategoria)).size + 1;
    await expect(j.getByTestId('antes-depois-supercategorias')).toHaveText(`Supercategorias${supersLivro.size}${supersDepois}`);
    await expect(j.getByTestId('antes-depois-categorias')).toHaveText(`Categorias${cats.length}${cats.length}`);
    expect(await contrasteDe(imp.getByTestId('impacto-total'))).toBeGreaterThanOrEqual(4.5);

    // ---- sugestões: o par mais frequente (fora do grupo), Ver abre a lista, Criar grupo faz o grupo; "Desfazer no rascunho" volta ----
    const noGrupo = new Set(doGrupo.map((c) => c.id));
    const esperado = paresEsperados(d).filter((p) => !(noGrupo.has(p.a) && noGrupo.has(p.b)));
    const sugestoes = j.getByTestId('sugestao');
    expect(esperado.length).toBeGreaterThan(0);
    await expect(sugestoes).toHaveCount(Math.min(5, esperado.length));
    const p0 = esperado[0]!;
    await expect(sugestoes.first()).toHaveAttribute('data-par', `${p0.a}|${p0.b}`);
    await expect(sugestoes.first().getByTestId('sugestao-texto')).toHaveText(`Aparecem juntas em ${plural(p0.juntos)} (${pctTexto(p0.juntos, p0.menorN)} de ${p0.menor}).`);
    const nomeA = cats.find((c) => c.id === p0.a)!.nome;
    const nomeB = cats.find((c) => c.id === p0.b)!.nome;
    await sugestoes.first().getByRole('button', { name: `Ver os comentários com ${nomeA} e ${nomeB}` }).click();
    const lista = j.getByTestId('janela-lista');
    await expect(lista.getByTestId('lista-comentarios-contagem')).toHaveText(plural(p0.juntos));
    await page.keyboard.press('Escape');
    const gruposAntes = await j.getByTestId('grupo').count();
    await sugestoes.first().getByRole('button', { name: `Criar grupo com ${nomeA} e ${nomeB}` }).click();
    await expect(j.getByTestId('grupo')).toHaveCount(gruposAntes + 1);
    await expect(j.getByRole('textbox', { name: 'Nome do grupo' })).toBeFocused();
    await page.keyboard.press('Escape'); // fica com o nome sugerido
    await expect(j.getByRole('textbox', { name: 'Nome do grupo' })).toHaveCount(0);
    await j.getByRole('button', { name: 'Desfazer no rascunho' }).click();
    await expect(j.getByTestId('grupo')).toHaveCount(gruposAntes);
    await expect(j.getByTestId('agrupar-mensagem')).toHaveText('Desfeito no rascunho: ele voltou a como estava antes da última mudança.');
    await expect(grupo.getByTestId('chip')).toHaveCount(3);

    // ---- salvar: nome, recusa com o motivo (nome repetido), e o rascunho fica "salvo, sem mudanças" ----
    await esquemaBar.getByRole('button', { name: 'Salvar', exact: true }).click();
    let dialogoSalvar = page.getByTestId('dialogo-salvar-esquema');
    const nomeEsquema = dialogoSalvar.getByRole('textbox', { name: 'Nome do esquema' });
    await expect(nomeEsquema).toBeFocused();
    await nomeEsquema.fill('Proposta do especialista');
    await dialogoSalvar.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(dialogoSalvar.getByTestId('salvar-erro')).toHaveText('Já existe um esquema salvo com esse nome.');
    await nomeEsquema.fill('Esquema teste');
    await dialogoSalvar.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(dialogoSalvar).toHaveCount(0);
    await expect(j.getByTestId('agrupar-mensagem')).toHaveText('Esquema "Esquema teste" salvo.');
    await expect(j.getByTestId('nome-rascunho')).toHaveText('Esquema teste');
    await expect(j.getByTestId('origem-rascunho')).toHaveText('(salvo, sem mudanças)');
    const salvos = (await page.evaluate(() => window.sistemica.esquema.listar())) as { id: number; nome: string; conteudo: { grupos: { nome: string; codigos: string[] }[] } }[];
    const salvo = salvos.find((x) => x.nome === 'Esquema teste')!;
    expect(salvo.conteudo.grupos).toEqual([expect.objectContaining({ nome: 'Obras e fé', codigos: doGrupo.map((c) => c.id) })]);
    // nada mudou no projeto: salvar não é evento e não muda o esquema ativo
    expect(await page.evaluate(() => window.sistemica.esquema.ativo())).toBeNull();
    // salvar de novo: "Substituir" é o padrão; mexer marca "com mudanças"
    await grupo.getByRole('radio', { name: 'Fundir' }).check();
    await expect(j.getByTestId('origem-rascunho')).toHaveText('(com mudanças ainda não salvas)');
    await j.getByRole('button', { name: 'Desfazer no rascunho' }).click();
    await expect(j.getByTestId('origem-rascunho')).toHaveText('(salvo, sem mudanças)');
    // ainda sem modo administrador: Aplicar desligado mesmo com o rascunho salvo
    await expect(aplicar).toBeDisabled();
    // substituir um esquema salvo sempre pede confirmação (o foco começa em Cancelar; não há Ctrl+Z para isso)
    await esquemaBar.getByRole('button', { name: 'Salvar', exact: true }).click();
    dialogoSalvar = page.getByTestId('dialogo-salvar-esquema');
    await expect(dialogoSalvar.getByRole('radio', { name: 'Substituir o esquema salvo "Esquema teste"' })).toBeChecked();
    await dialogoSalvar.getByRole('button', { name: 'Salvar', exact: true }).click();
    const substituir = dialogoSalvar.getByTestId('confirmar-substituir');
    await expect(substituir.getByRole('heading', { name: 'Substituir o esquema salvo "Esquema teste"?' })).toBeVisible();
    await expect(substituir).toContainText('não se desfaz com Ctrl+Z');
    await expect(substituir.getByRole('button', { name: 'Cancelar' })).toBeFocused();
    await page.keyboard.press('Enter'); // Cancelar: volta ao formulário, nada gravado
    await expect(substituir).toHaveCount(0);
    await expect(dialogoSalvar.getByRole('textbox', { name: 'Nome do esquema' })).toBeFocused();
    await dialogoSalvar.getByRole('button', { name: 'Salvar', exact: true }).click();
    await substituir.getByRole('button', { name: 'Substituir', exact: true }).click();
    await expect(dialogoSalvar).toHaveCount(0);
    await expect(j.getByTestId('agrupar-mensagem')).toHaveText('Esquema "Esquema teste" salvo.');
    expect(((await page.evaluate(() => window.sistemica.esquema.listar())) as { nome: string }[]).filter((x) => x.nome === 'Esquema teste')).toHaveLength(1);

    // ---- simular: aviso fixo no topo; no Agrupar, a barra do recorte só diz que a simulação está ligada nas outras
    // telas, e "Parar simulação" fica na faixa e na barra do esquema, com nomes distintos ----
    await esquemaBar.getByTestId('botao-simular').click();
    const faixa = page.getByTestId('faixa-simulacao');
    await expect(faixa).toContainText('Simulação do esquema Esquema teste');
    expect(await contrasteDe(faixa.locator('span[role=status]'))).toBeGreaterThanOrEqual(4.5);
    await expect(j.getByTestId('barra-recorte').getByTestId('marca-simulacao')).toHaveText('Simulação ligada nas outras telas');
    await expect(j.getByTestId('barra-recorte').getByRole('button', { name: /Parar simulação/ })).toHaveCount(0);
    await expect(faixa.getByRole('button', { name: 'Parar simulação em todas as telas', exact: true })).toBeVisible();
    await esquemaBar.getByRole('button', { name: 'Parar simulação do rascunho', exact: true }).click();
    await expect(faixa).toHaveCount(0);
    await esquemaBar.getByTestId('botao-simular').click();
    await expect(faixa).toBeVisible();

    // o Painel muda: o grupo aparece como supercategoria; a exportação leva "simulação" no título e no rodapé
    await j.getByRole('button', { name: 'Fechar janela' }).click();
    await aba(page, 'Painel').click();
    const barraGrupo = supercategorias(page).getByRole('button', { name: /^Obras e fé, Laje: / });
    await expect(barraGrupo).toBeVisible();
    await expect(page.getByTestId('painel').getByTestId('marca-simulacao')).toHaveText('Simulação: Esquema teste');
    await supercategorias(page).getByRole('button', { name: 'Exportar Supercategorias em csv' }).click();
    await expect(page.getByText('Exportado: Supercategorias (csv).')).toBeVisible();
    const csv = readdirSync(pasta).find((a) => a.endsWith('.csv'))!;
    const texto = readFileSync(join(pasta, csv), 'utf8');
    expect(texto).toMatch(/Supercategorias — os dois vídeos, com R17, simulação: Esquema teste, /);
    expect(texto).toMatch(/Recorte: os dois vídeos, com R17, simulação: Esquema teste, /);
    expect(texto).toContain('Obras e fé');
    // o PNG também sai durante a simulação. O texto da moldura vira pixels e o principal regrava a imagem com toPNG()
    // (sem blocos de texto), então o arquivo não deixa ler "simulação"; a moldura é a mesma `molduraDaExportacao` do
    // csv acima (o Quadro a calcula uma vez para os dois formatos), e o teste de unidade em useAnalise.test.ts confere
    // "simulação: <nome>" no título e no rodapé dela com uma simulação ligada
    await supercategorias(page).getByRole('button', { name: 'Exportar Supercategorias em PNG' }).click();
    await expect(page.getByText('Exportado: Supercategorias (PNG).')).toBeVisible();
    const png = readFileSync(join(pasta, readdirSync(pasta).find((a) => a.endsWith('.png'))!));
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    // parar pela faixa: o Painel volta aos códigos originais na hora
    await faixa.getByRole('button', { name: 'Parar simulação' }).click();
    await expect(faixa).toHaveCount(0);
    await expect(barraGrupo).toHaveCount(0);
    // simular não gravou nada
    expect(await page.evaluate(() => window.sistemica.esquema.ativo())).toBeNull();

    // ---- aplicar (modo administrador): confirmação, backup antes, o Painel muda; Ctrl+Z volta na hora ----
    const codigosAntes = (await lerDados(page)).linhas.map((l) => [l.video, l.id, l.codigos.map((a) => a.codigo).sort().join(',')].join(':'));
    await modoAdministrador(page, true);
    const j2 = await abrirAgrupar(page);
    await expect(j2.getByTestId('nome-rascunho')).toHaveText('Esquema teste');
    const aplicar2 = j2.getByTestId('barra-esquema').getByRole('button', { name: 'Aplicar', exact: true });
    await expect(aplicar2).toBeEnabled();
    await expect(j2.getByTestId('aplicar-motivo')).toHaveCount(0);
    await aplicar2.click();
    const confirmar = page.getByTestId('dialogo-confirmar');
    await expect(confirmar).toContainText('Aplicar o esquema "Esquema teste"?');
    await expect(confirmar).toContainText('Os códigos originais dos comentários ficam como estão');
    await confirmar.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await expect(j2.getByTestId('agrupar-mensagem')).toContainText('Esquema "Esquema teste" aplicado');
    await expect(j2.getByTestId('origem-rascunho')).toHaveText('(salvo; é o esquema ativo)');
    await expect(j2.getByTestId('aplicar-motivo')).toHaveText('Este esquema já é o ativo.');
    // o botão Aplicar ficou desligado: o foco não se perde no corpo da página
    await expect(j2.getByTestId('barra-esquema').getByRole('button', { name: /^Esquema: .*, abrir outro esquema no rascunho$/ })).toBeFocused();
    expect(await page.evaluate(() => window.sistemica.esquema.ativo())).toMatchObject({ nome: 'Esquema teste' });
    const backups = (await page.evaluate(() => window.sistemica.backup.listar())) as { motivo: string }[];
    expect(backups.some((b) => b.motivo === 'antes-esquema')).toBe(true);
    await j2.getByRole('button', { name: 'Fechar janela' }).click();
    await aba(page, 'Painel').click();
    await expect(barraGrupo).toBeVisible();
    await expect(page.getByTestId('painel').getByTestId('barra-recorte')).toContainText('Esquema ativo: Esquema teste');

    // a Tabela mestre segue nos códigos originais: as mesmas aplicações e os nomes das categorias, não o do grupo
    expect((await lerDados(page)).linhas.map((l) => [l.video, l.id, l.codigos.map((a) => a.codigo).sort().join(',')].join(':'))).toEqual(codigosAntes);
    await aba(page, 'Tabela mestre').click();
    await expect(page.getByTestId('grade')).toBeVisible();
    await expect(page.getByTestId('grade').getByText('Obras e fé')).toHaveCount(0);
    const comCodigo = d.linhas.find((l) => l.codigos.some((a) => a.codigo === doGrupo[0]!.id));
    if (comCodigo) await expect(page.getByTestId('grade').getByText(doGrupo[0]!.nome).first()).toBeVisible();

    // Ctrl+Z (Review Focus 3): o Painel volta sem esquema na hora, sem recarregar
    await aba(page, 'Painel').click();
    await expect(barraGrupo).toBeVisible();
    await page.getByTestId('painel').getByRole('heading', { level: 1 }).click();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(barraGrupo).toHaveCount(0);
    await expect(page.getByTestId('painel').getByTestId('barra-recorte')).toContainText('Sem esquema de agrupamento');
    expect(await page.evaluate(() => window.sistemica.esquema.ativo())).toBeNull();

    // ---- comparar: o rascunho (o esquema salvo) contra os códigos originais ----
    const j3 = await abrirAgrupar(page);
    await j3.getByRole('button', { name: 'Comparar esquemas' }).click();
    const cmp = j3.getByTestId('comparar');
    await expect(cmp.getByRole('heading', { level: 2, name: 'Comparar esquemas' })).toBeFocused();
    await expect(cmp.getByTestId('comparar-a')).toHaveValue('original');
    await expect(cmp.getByTestId('comparar-b')).toHaveValue('rascunho');
    await expect(cmp.getByTestId('comparar-supercategorias')).toHaveText(`Supercategorias${supersLivro.size}${supersDepois}`);
    await expect(cmp.getByTestId('comparar-mudam').locator('tbody tr')).toHaveCount(3);
    await expect(cmp.getByTestId('comparar-grupos-B')).toContainText(`Obras e fé (Agrupar): 3 categorias, ${plural(c3.uniao)}`);
    await cmp.getByTestId('comparar-a').selectOption({ label: 'Rascunho: Esquema teste' });
    await expect(cmp.getByTestId('comparar-mudam-vazio')).toBeVisible();
    await cmp.getByRole('button', { name: 'Fechar comparação' }).click();
    await expect(cmp).toHaveCount(0);
    await expect(j3.getByRole('button', { name: 'Comparar esquemas' })).toBeFocused();

    // ---- abrir o proposto no rascunho: com mudanças, pede confirmação ----
    await j3.getByTestId('grupo').first().getByRole('radio', { name: 'Fundir' }).check();
    await j3.getByTestId('barra-esquema').getByRole('button', { name: /^Esquema: .*, abrir outro esquema no rascunho$/ }).click();
    await page.getByRole('menu', { name: 'Esquemas' }).getByRole('menuitem', { name: 'Proposta do especialista' }).click();
    await expect(confirmar).toContainText('Abrir "Proposta do especialista" no rascunho?');
    await confirmar.getByRole('button', { name: 'Abrir', exact: true }).click();
    await expect(j3.getByTestId('nome-rascunho')).toHaveText('Proposta do especialista');
    await expect(j3.getByTestId('agrupar-mensagem')).toContainText('O esquema salvo "Proposta do especialista" foi aberto no rascunho.');
    // com o proposto ligado ao rascunho, Salvar vem como "esquema novo" (substituí-lo nunca é o padrão)
    await j3.getByTestId('barra-esquema').getByRole('button', { name: 'Salvar', exact: true }).click();
    const dialogoProposto = page.getByTestId('dialogo-salvar-esquema');
    await expect(dialogoProposto.getByRole('radio', { name: 'Salvar como um esquema novo' })).toBeChecked();
    await expect(dialogoProposto.getByRole('radio', { name: 'Substituir o esquema salvo "Proposta do especialista"' })).not.toBeChecked();
    await dialogoProposto.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialogoProposto).toHaveCount(0);
    expect(await j3.innerText()).not.toMatch(/NaN|Infinity|undefined/);
  } finally {
    await app.close();
  }
});

test('Agrupar depois de restaurar um backup pela interface (Salvamentos): o rascunho perde o vínculo com o esquema salvo que mudou; Esc na confirmação de substituir volta ao formulário', async () => {
  test.setTimeout(300_000);
  const { app, page } = await abrir(await pacoteFicticio());
  try {
    const cats = categorias(await lerDados(page));
    let j = await abrirAgrupar(page);
    const barra = () => j.getByTestId('barra-esquema');
    const dialogo = page.getByTestId('dialogo-salvar-esquema');
    const campoNome = dialogo.getByRole('textbox', { name: 'Nome do esquema' });

    // um esquema salvo com um grupo no modo Agrupar
    await j.getByRole('listbox', { name: 'Categorias do livro' }).locator(`[role=option][data-codigo="${cats[0]!.id}"]`).click();
    await j.getByRole('group', { name: 'Categorias escolhidas' }).getByRole('button', { name: 'Criar grupo' }).click();
    await page.keyboard.type('Grupo da restauração');
    await page.keyboard.press('Enter');
    await barra().getByRole('button', { name: 'Salvar', exact: true }).click();
    await campoNome.fill('Esquema restaurado');
    await dialogo.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(dialogo).toHaveCount(0);
    await expect(j.getByTestId('origem-rascunho')).toHaveText('(salvo, sem mudanças)');

    // um backup com esse conteúdo
    expect(await page.evaluate(() => window.sistemica.backup.criar())).toMatchObject({ ok: true });

    // muda o modo e substitui: Esc na confirmação volta ao formulário (não fecha o diálogo); depois substitui
    await j.getByTestId('grupo').first().getByRole('radio', { name: 'Fundir' }).check();
    await expect(j.getByTestId('origem-rascunho')).toHaveText('(com mudanças ainda não salvas)');
    await barra().getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(dialogo.getByRole('radio', { name: 'Substituir o esquema salvo "Esquema restaurado"' })).toBeChecked();
    await dialogo.getByRole('button', { name: 'Salvar', exact: true }).click();
    const substituir = dialogo.getByTestId('confirmar-substituir');
    await expect(substituir.getByRole('button', { name: 'Cancelar' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(substituir).toHaveCount(0);
    await expect(dialogo).toBeVisible();
    await expect(campoNome).toBeFocused();
    // "como novo" troca o nome por um que não se repete (e volta ao escolher Substituir de novo)
    await dialogo.getByRole('radio', { name: 'Salvar como um esquema novo' }).check();
    await expect(campoNome).toHaveValue('Esquema restaurado (cópia)');
    await dialogo.getByRole('radio', { name: 'Substituir o esquema salvo "Esquema restaurado"' }).check();
    await expect(campoNome).toHaveValue('Esquema restaurado');
    // a recusa de Substituir (nome de outro esquema salvo) é anunciada uma vez só: o alerta, e o campo (onde o foco
    // volta) não a repete na descrição (revisão da Etapa 3)
    await campoNome.fill('Proposta do especialista');
    await dialogo.getByRole('button', { name: 'Salvar', exact: true }).click();
    await substituir.getByRole('button', { name: 'Substituir', exact: true }).click();
    await expect(dialogo.getByRole('alert')).toHaveText('Já existe um esquema salvo com esse nome.');
    await expect(campoNome).toBeFocused();
    await expect(campoNome).toHaveAccessibleDescription('');
    await expect(campoNome).toHaveAttribute('aria-invalid', 'true');
    await campoNome.fill('Esquema restaurado');
    await dialogo.getByRole('button', { name: 'Salvar', exact: true }).click();
    await substituir.getByRole('button', { name: 'Substituir', exact: true }).click();
    await expect(dialogo).toHaveCount(0);
    await expect(j.getByTestId('origem-rascunho')).toHaveText('(salvo, sem mudanças)');
    const salvoAntes = ((await page.evaluate(() => window.sistemica.esquema.listar())) as { id: number; nome: string; conteudo: { grupos: { modo: string }[] } }[]).find((x) => x.nome === 'Esquema restaurado')!;
    expect(salvoAntes.conteudo.grupos[0]!.modo).toBe('fundir');
    await j.getByRole('button', { name: 'Fechar janela' }).click();

    // restaura o backup pela interface: Histórico → Salvamentos, modo administrador
    await modoAdministrador(page, true);
    await aba(page, 'Histórico').click();
    await expect(page.getByTestId('salvamentos')).toBeVisible();
    await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
    const manual = page.locator('[data-testid=backup][data-motivo=manual]');
    await expect(manual).toHaveCount(1);
    await manual.getByRole('button', { name: 'Restaurar' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Restaurar' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Backup restaurado.' })).toBeVisible();

    // o mesmo id guarda agora o conteúdo de antes (modo Agrupar): o rascunho (Fundir) deixa de estar ligado a ele
    const salvoDepois = ((await page.evaluate(() => window.sistemica.esquema.listar())) as { id: number; nome: string; conteudo: { grupos: { modo: string }[] } }[]).find((x) => x.nome === 'Esquema restaurado')!;
    expect(salvoDepois.id).toBe(salvoAntes.id);
    expect(salvoDepois.conteudo.grupos[0]!.modo).toBe('agrupar');
    await aba(page, 'Painel').click();
    j = await abrirAgrupar(page);
    await expect(j.getByTestId('agrupar-alerta')).toContainText('O esquema salvo "Esquema restaurado" mudou ou saiu');
    await expect(j.getByTestId('origem-rascunho')).toHaveText('(com mudanças ainda não salvas)');
    await expect(j.getByTestId('grupo').first().getByRole('radio', { name: 'Fundir' })).toBeChecked();
    // Aplicar fica desligado (o rascunho não está salvo) e Salvar só oferece um esquema novo, com um nome que não se repete
    await expect(barra().getByRole('button', { name: 'Aplicar', exact: true })).toBeDisabled();
    await expect(j.getByTestId('aplicar-motivo')).toHaveText('Salve o rascunho antes de aplicar: o programa aplica um esquema salvo.');
    await expect(barra().getByRole('button', { name: 'Apagar esquema salvo' })).toHaveCount(0);
    await barra().getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(dialogo.getByRole('radio')).toHaveCount(0);
    await expect(campoNome).toHaveValue('Esquema restaurado (cópia)');
    await dialogo.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialogo).toHaveCount(0);
    // nada foi aplicado nem substituído
    expect(await page.evaluate(() => window.sistemica.esquema.ativo())).toBeNull();
    expect(((await page.evaluate(() => window.sistemica.esquema.listar())) as { id: number; conteudo: { grupos: { modo: string }[] } }[]).find((x) => x.id === salvoAntes.id)!.conteudo.grupos[0]!.modo).toBe('agrupar');
  } finally {
    await app.close();
  }
});
