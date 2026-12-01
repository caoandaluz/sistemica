import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import type { CodigoInfo, EventoResumo, LinhaTabela } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar, pacoteFicticio, pacoteGrande, pastaTemporaria } from './ajuda';
import { conferirTempo } from './tempo';

// Janelas da coluna lateral (Tarefa 7): Bolhas, L × E, Posição, Origem e Datas, com o preload real. Os números de cada
// janela são conferidos contra uma conta feita aqui, só com as linhas e o livro (sem usar o núcleo de análise); os cliques
// abrem a lista certa; a lista fecha quando o que foi clicado deixa o recorte; e, com o projeto sintético grande, cada
// janela fica pronta em até 1 s.

type Dados = { linhas: LinhaTabela[]; livro: CodigoInfo[] };
type Cat = { id: string; nome: string; super: string; ordem: number; L: LinhaTabela[]; E: LinhaTabela[]; todas: LinhaTabela[] };

const f = (x: number) => x.toLocaleString('pt-BR');
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const plural = (n: number) => `${f(n)} ${n === 1 ? 'comentário' : 'comentários'}`;
const pct1 = (n: number, base: number) => (base > 0 ? `${((n / base) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : 'sem dados');

async function lerDados(page: Page): Promise<Dados> {
  return page.evaluate(async () => ({
    linhas: (await window.sistemica.tabela.obter()) as LinhaTabela[],
    livro: (await window.sistemica.livro.obter()) as CodigoInfo[],
  }));
}

/** As categorias do livro (código ativo que não é SEM, sem esquema), na ordem do livro, com os comentários de cada vídeo. */
function categorias({ linhas, livro }: Dados, comR17 = true): Cat[] {
  const ativos = livro.filter((c) => c.ativo && c.id !== 'SEM').sort((a, b) => a.ordem - b.ordem || (a.id < b.id ? -1 : 1));
  const tem = (l: LinhaTabela, codigo: string) => l.codigos.some((a) => a.codigo === codigo && (comR17 || a.camada !== 'r17'));
  return ativos.map((c) => {
    const todas = linhas.filter((l) => tem(l, c.id));
    return { id: c.id, nome: c.nome, super: c.supercategoria, ordem: c.ordem, todas, L: todas.filter((l) => l.video === 'L'), E: todas.filter((l) => l.video === 'E') };
  });
}

const base = (d: Dados) => ({ L: d.linhas.filter((l) => l.video === 'L').length, E: d.linhas.filter((l) => l.video === 'E').length });

const rail = (page: Page, nome: string): Locator => page.getByRole('navigation', { name: 'Painéis laterais' }).getByRole('button', { name: nome, exact: true });
const recorte = (page: Page) => page.getByTestId('barra-recorte');
const mudarVideo = (page: Page, rotulo: 'Os dois vídeos' | 'Laje' | 'Eduardo') => recorte(page).locator('label', { hasText: rotulo }).click();
const janela = (page: Page, id: string) => page.getByTestId(`janela-${id}`);

async function abrir(opcoes: { pacote: string; sugestaoAtores?: string; exportarPara?: string }): Promise<{ app: ElectronApplication; page: Page }> {
  const { app, page } = await lancar(opcoes);
  await entrarNoProjeto(page, 'Pesquisador Teste');
  await expect(page.getByTestId('grade')).toBeVisible();
  return { app, page };
}

async function abrirJanela(page: Page, rotulo: string, id: string): Promise<Locator> {
  await rail(page, rotulo).click();
  const j = janela(page, id);
  await expect(j).toBeVisible();
  await expect(j.locator('svg.grafico-svg').first()).toBeVisible();
  return j;
}

const semLixo = async (j: Locator) => expect(await j.innerText()).not.toMatch(/NaN|Infinity|undefined/);

test('Janelas laterais com o projeto fictício: Agrupar na coluna, Bolhas, L × E, Posição, Origem e Datas', async () => {
  const pastaExportar = pastaTemporaria('sistemica-e2e-lateral-exportar-');
  const { app, page } = await abrir({ pacote: await pacoteFicticio(), exportarPara: pastaExportar });
  try {
    const dados = await lerDados(page);
    const cats = categorias(dados);
    const b = base(dados);

    // ---- a coluna: Agrupar depois de Bolhas (a janela Agrupar tem o seu próprio teste, agrupar.spec.ts) ----
    const rotulos = await page.locator('.rail-lista .rail-botao').allInnerTexts();
    expect(rotulos.slice(0, 3).map((t) => t.trim())).toEqual(['Bolhas', 'Agrupar', 'L × E']);
    await rail(page, 'Agrupar').click();
    await expect(janela(page, 'agrupar').getByRole('heading', { level: 1, name: 'Agrupar categorias' })).toBeVisible();

    // ---- Bolhas ----
    let j = await abrirJanela(page, 'Bolhas', 'bolhas');
    await expect(j.getByRole('heading', { level: 1, name: 'Categorias em bolhas' })).toBeVisible();
    await expect(j.getByRole('button', { name: 'Voltar' })).toBeVisible();
    await expect(j.getByRole('button', { name: 'Fechar janela' })).toBeVisible();
    await expect(j.getByTestId('barra-recorte')).toBeVisible();
    await expect(j.getByRole('button', { name: 'Explicação' }).first()).toBeVisible();
    await expect(j.getByRole('switch', { name: 'Mostrar supercategorias' })).toHaveAttribute('aria-checked', 'true');
    await expect(j.getByRole('group', { name: 'Recorte' }).getByLabel('Os dois vídeos')).toBeChecked();

    const lista = j.getByTestId('bolhas-lista');
    const ativas = cats.filter((c) => c.todas.length > 0);
    // a lista ao lado: nome inteiro e contagem de cada categoria
    for (const c of ativas) await expect(lista.getByRole('button', { name: `${c.nome}: ${plural(c.todas.length)}`, exact: true })).toBeVisible();

    // a supercategoria mostra a união, não a soma; entrar nela deixa só ela
    const supers = [...new Set(cats.map((c) => c.super))].map((nome) => {
      const filhas = cats.filter((c) => c.super === nome);
      const uniao = new Set(filhas.flatMap((c) => c.todas.map((l) => `${l.video}:${l.id}`))).size;
      return { nome, filhas, uniao, soma: filhas.reduce((s, c) => s + c.todas.length, 0) };
    });
    const comUniao = supers.filter((s) => s.uniao > 0);
    for (const s of comUniao) await expect(lista.getByRole('button', { name: `Entrar na supercategoria ${s.nome}: ${plural(s.uniao)}`, exact: true })).toBeVisible();
    const diferente = comUniao.find((s) => s.uniao !== s.soma);
    console.log('supercategorias com união diferente da soma:', comUniao.filter((s) => s.uniao !== s.soma).map((s) => `${s.nome} ${s.uniao} (soma ${s.soma})`).join('; ') || 'nenhuma');
    const alvoSuper = diferente ?? comUniao[0]!;
    await lista.getByRole('button', { name: `Entrar na supercategoria ${alvoSuper.nome}: ${plural(alvoSuper.uniao)}`, exact: true }).click();
    await expect(j.getByTestId('bolhas-trilha')).toContainText(alvoSuper.nome);
    await expect(j.getByRole('button', { name: 'Todas as supercategorias', exact: true })).toBeVisible();
    // dentro, a chave some, e a lista não oferece entrar em outra supercategoria
    await expect(j.getByRole('switch', { name: 'Mostrar supercategorias' })).toHaveCount(0);
    await expect(lista.getByRole('button', { name: /^Entrar na supercategoria/ })).toHaveCount(0);
    // dentro, só as categorias dela, na cor que a supercategoria tinha
    const dentro = alvoSuper.filhas.filter((c) => c.todas.length > 0);
    await expect(j.locator('svg.grafico-svg [role=button][aria-label^="Categoria "]')).toHaveCount(dentro.length);
    await expect(j.locator('svg.grafico-svg [role=button][aria-label^="Supercategoria "]')).toHaveCount(0);
    const corDe = (nome: string) => j.locator('svg.grafico-svg').getByRole('button', { name: new RegExp(`^Categoria ${esc(nome)}: `) }).locator('circle').first().getAttribute('fill');
    const corDentro = await corDe(dentro[0]!.nome);
    await expect(j.getByTestId('bolhas-trilha')).toBeFocused(); // o usuário entrou: o foco vai para a trilha
    // Voltar sai da supercategoria (um nível) e fica na janela
    await j.getByRole('button', { name: 'Voltar', exact: true }).click();
    await expect(j.locator('svg.grafico-svg [role=button][aria-label^="Supercategoria "]')).toHaveCount(comUniao.length);
    await expect(j.getByRole('button', { name: 'Todas as supercategorias', exact: true })).toHaveCount(0);
    await expect(j.getByRole('switch', { name: 'Mostrar supercategorias' })).toBeVisible();
    await expect(j).toBeVisible();
    await expect(j.getByTestId('bolhas-trilha')).toBeFocused();
    expect(await corDe(dentro[0]!.nome), 'a categoria tem a mesma cor dentro e fora da supercategoria').toBe(corDentro);
    // de novo: pelo botão "Todas as supercategorias" também
    await lista.getByRole('button', { name: `Entrar na supercategoria ${alvoSuper.nome}: ${plural(alvoSuper.uniao)}`, exact: true }).click();
    await j.getByRole('button', { name: 'Todas as supercategorias', exact: true }).click();
    await expect(j.getByRole('button', { name: 'Todas as supercategorias', exact: true })).toHaveCount(0);
    // sem a supercategoria no recorte, sair é forçado e o foco não se mexe (o passo não pode ser pulado: o projeto
    // fictício tem de ter uma supercategoria de um vídeo só)
    const soDeUm = comUniao
      .map((sc) => ({ sc, outro: sc.filhas.every((c) => c.L.length === 0) ? ('Laje' as const) : sc.filhas.every((c) => c.E.length === 0) ? ('Eduardo' as const) : null }))
      .find((x) => x.outro !== null);
    expect(soDeUm, 'uma supercategoria com comentários de um vídeo só, para a saída forçada').toBeTruthy();
    const { sc: semOutro, outro } = soDeUm!;
    const entrarSemOutro = () => lista.getByRole('button', { name: `Entrar na supercategoria ${semOutro.nome}: ${plural(semOutro.uniao)}`, exact: true }).click();
    await entrarSemOutro();
    await expect(j.getByTestId('bolhas-trilha')).toContainText(semOutro.nome);
    await mudarVideo(page, outro!);
    await expect(j.getByRole('button', { name: 'Todas as supercategorias', exact: true })).toHaveCount(0);
    await expect(j.getByTestId('bolhas-trilha')).not.toBeFocused();
    await mudarVideo(page, 'Os dois vídeos');
    // com o foco no que sai da tela (o botão "Todas as supercategorias" da trilha), a saída forçada leva o foco para a
    // trilha, e não para o corpo da página (onde Ctrl+Z agiria por trás): o recorte muda por um clique de programa, que
    // não move o foco
    await entrarSemOutro();
    const todas = j.getByRole('button', { name: 'Todas as supercategorias', exact: true });
    await todas.focus();
    await expect(todas).toBeFocused();
    await recorte(page).getByLabel(outro!).evaluate((el) => (el as HTMLInputElement).click());
    await expect(j.getByRole('button', { name: 'Todas as supercategorias', exact: true })).toHaveCount(0);
    await expect(j.getByTestId('bolhas-trilha')).toBeFocused();
    await mudarVideo(page, 'Os dois vídeos');

    // clicar numa bolha de supercategoria entra nela também
    const bolhaSuper = await j.locator('svg.grafico-svg').getByRole('button', { name: new RegExp(`^Supercategoria ${alvoSuper.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: `) }).boundingBox();
    // no alto do círculo: as categorias cobrem o meio dele
    await page.mouse.click(bolhaSuper!.x + bolhaSuper!.width / 2, bolhaSuper!.y + 4);
    await expect(j.getByTestId('bolhas-trilha')).toContainText(alvoSuper.nome);
    await j.getByRole('button', { name: 'Todas as supercategorias', exact: true }).click();

    // clicar numa categoria abre os comentários dela à direita, com Laje e Eduardo
    const ambos = ativas.find((c) => c.L.length > 0 && c.E.length > 0)!;
    expect(ambos, 'uma categoria com comentários nos dois vídeos').toBeTruthy();
    await j.locator('svg.grafico-svg').getByRole('button', { name: new RegExp(`^Categoria ${ambos.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: `) }).click();
    const painel = j.getByTestId('bolhas-painel');
    await expect(painel).toBeVisible();
    await expect(painel.getByTestId('bolhas-resumo')).toContainText(`Laje ${f(ambos.L.length)}`);
    await expect(painel.getByTestId('bolhas-resumo')).toContainText(`Eduardo ${f(ambos.E.length)}`);
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(ambos.todas.length));
    await expect(page.getByTestId('linha-lista-comentarios').first()).toHaveAttribute('data-id', ambos.todas[0]!.id);

    // o filtro de vídeo é o recorte: Eduardo
    await mudarVideo(page, 'Eduardo');
    await expect(painel.getByTestId('bolhas-resumo')).toContainText('Laje 0');
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(ambos.E.length));
    // uma categoria que só tem comentários em Laje some de Eduardo: a lista aberta dela fecha ao mudar o recorte
    await mudarVideo(page, 'Os dois vídeos');
    const soLaje = ativas.find((c) => c.E.length === 0 && c.L.length > 0);
    if (soLaje) {
      await lista.getByRole('button', { name: `${soLaje.nome}: ${plural(soLaje.todas.length)}`, exact: true }).click();
      await expect(painel).toBeVisible();
      await mudarVideo(page, 'Eduardo');
      await expect(painel).toHaveCount(0);
      await expect(lista.getByRole('button', { name: new RegExp(`^${soLaje.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: `) })).toHaveCount(0);
      await mudarVideo(page, 'Os dois vídeos');
    } else console.log('sem categoria só de Laje no projeto fictício');

    // pelo teclado: foco na categoria da lista e Enter abrem a mesma lista
    const outra = ativas.find((c) => c.id !== ambos.id)!;
    const botaoOutra = lista.getByRole('button', { name: `${outra.nome}: ${plural(outra.todas.length)}`, exact: true });
    await botaoOutra.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(outra.todas.length));
    await expect(botaoOutra).toHaveAttribute('aria-current', 'true');
    // Esc fecha a lista aberta; sem lista, a janela continua como está
    await page.keyboard.press('Escape');
    await expect(painel).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(j).toBeVisible();

    // a chave tira os círculos das supercategorias; as categorias ficam
    await j.getByRole('switch', { name: 'Mostrar supercategorias' }).click();
    await expect(j.getByRole('switch', { name: 'Mostrar supercategorias' })).toHaveAttribute('aria-checked', 'false');
    await expect(j.locator('svg.grafico-svg [role=button][aria-label^="Supercategoria "]')).toHaveCount(0);
    await expect(j.locator('svg.grafico-svg [role=button][aria-label^="Categoria "]')).toHaveCount(ativas.length);
    // sem as supercategorias à mostra, a lista não oferece entrar nelas (os nomes ficam como título)
    await expect(lista.getByRole('button', { name: /^Entrar na supercategoria/ })).toHaveCount(0);
    await expect(lista).toContainText(alvoSuper.nome);
    await j.getByRole('switch', { name: 'Mostrar supercategorias' }).click();
    await semLixo(j);

    // fechar a janela volta para a aba que ela cobria
    await j.getByRole('button', { name: 'Fechar janela' }).click();
    await expect(page.getByTestId('grade')).toBeVisible();

    // ---- L × E ----
    j = await abrirJanela(page, 'L × E', 'lxe');
    const dadosLxE = cats.map((c) => ({ ...c, pL: (c.L.length / b.L) * 100, pE: (c.E.length / b.E) * 100 }));
    const porTotal = [...dadosLxE].sort((x, y) => y.todas.length - x.todas.length || x.ordem - y.ordem).map((c) => c.nome);
    const porDif = [...dadosLxE].sort((x, y) => Math.abs(y.pL - y.pE) - Math.abs(x.pL - x.pE) || x.ordem - y.ordem).map((c) => c.nome);
    const nomesDasBarras = async () =>
      (await j.locator('svg.grafico-svg [role=button][aria-label*=", Laje: "]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!))).map((r) => r.split(', Laje: ')[0]!);
    expect(await nomesDasBarras()).toEqual(porTotal);
    await j.getByTestId('lxe-ordem').locator('label', { hasText: 'Diferença' }).click();
    expect(await nomesDasBarras()).toEqual(porDif);
    await j.getByTestId('lxe-ordem').locator('label', { hasText: 'Total' }).click();
    expect(await nomesDasBarras()).toEqual(porTotal);

    // a porcentagem de cada vídeo sobre os elegíveis dele, escrita ao lado da barra
    const maior = cats.find((c) => c.nome === porTotal[0])!;
    await expect(j.getByRole('button', { name: `${maior.nome}, Laje: ${pct1(maior.L.length, b.L)} (${plural(maior.L.length)})`, exact: true })).toBeVisible();
    await expect(j.getByRole('button', { name: `${maior.nome}, Eduardo: ${pct1(maior.E.length, b.E)} (${plural(maior.E.length)})`, exact: true })).toBeVisible();
    await expect(j.locator('svg.grafico-svg')).toContainText(`L ${pct1(maior.L.length, b.L)}`);
    await expect(j.locator('svg.grafico-svg')).toContainText(`E ${pct1(maior.E.length, b.E)}`);

    // clicar na barra de Eduardo abre a lista de Eduardo; o vídeo vale pelo clique
    await j.getByRole('button', { name: new RegExp(`^${maior.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, Eduardo: `) }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(maior.E.length));
    await expect(j.getByTestId('janela-lista').getByRole('heading', { name: `${maior.nome}: Eduardo` })).toBeVisible();
    await expect(page.getByTestId('linha-lista-comentarios').first()).toHaveAttribute('data-id', maior.E[0]!.id);
    // Esc dentro do campo de busca é do campo: a lista continua aberta
    await page.getByRole('searchbox', { name: 'Buscar nesta lista' }).focus();
    await page.keyboard.press('Escape');
    await expect(j.getByTestId('janela-lista')).toBeVisible();
    // o recorte passa a Eduardo: a lista de Eduardo continua (o vídeo foi guardado no clique)
    await mudarVideo(page, 'Eduardo');
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(maior.E.length));
    // Eduardo sai do recorte: a lista fecha
    await mudarVideo(page, 'Laje');
    await expect(j.getByTestId('janela-lista')).toHaveCount(0);
    // com um vídeo só, "Diferença" fica desligada, com o motivo escrito
    await expect(j.getByTestId('lxe-ordem').getByLabel('Diferença')).toBeDisabled();
    await expect(j.getByTestId('lxe-motivo')).toBeVisible();
    // com Laje só, Eduardo fica "sem dados"
    await expect(j.getByRole('button', { name: `${maior.nome}, Eduardo: sem dados (${plural(0)})`, exact: true })).toBeVisible();
    await semLixo(j);
    await mudarVideo(page, 'Os dois vídeos');

    // ---- Posição ----
    j = await abrirJanela(page, 'Posição', 'posicao');
    const porPos = (c: Cat, p: 'A' | 'C' | 'I') => c.todas.filter((l) => l.posicao === p);
    const comIronia = cats.find((c) => c.todas.some((l) => l.ironia !== ''))!;
    expect(comIronia, 'uma categoria com ironia').toBeTruthy();
    const aFavor = comIronia.todas.filter((l) => l.ironia === 'a favor').length;
    const contra = comIronia.todas.filter((l) => l.ironia === 'contra').length;
    const nota = `ironia ${aFavor + contra} (${[...(aFavor ? [`a favor ${aFavor}`] : []), ...(contra ? [`contra ${contra}`] : [])].join(', ')})`;
    await expect(j.locator('svg.grafico-svg')).toContainText(nota);
    await expect(j.locator('svg.grafico-svg')).toContainText('sem ironia');
    // alinhado, contrário e indeterminado de uma categoria, sobre os comentários dela
    const a = porPos(comIronia, 'A');
    if (a.length > 0) {
      const seg = j.getByRole('button', { name: `${comIronia.nome}, alinhado: ${pct1(a.length, comIronia.todas.length)} (${plural(a.length)})`, exact: true });
      await seg.click();
      await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(a.length));
      await expect(j.getByTestId('janela-lista').getByRole('heading', { name: `${comIronia.nome}: alinhado` })).toBeVisible();
      await expect(page.getByTestId('linha-lista-comentarios').first()).toHaveAttribute('data-id', a[0]!.id);
      await page.getByRole('button', { name: 'Fechar lista' }).click();
    }
    const c = porPos(comIronia, 'C');
    if (c.length > 0) await expect(j.getByRole('button', { name: `${comIronia.nome}, contrário: ${pct1(c.length, comIronia.todas.length)} (${plural(c.length)})`, exact: true })).toBeVisible();
    await semLixo(j);

    // ---- Origem ----
    j = await abrirJanela(page, 'Origem', 'origem');
    const semOrigem = (v: 'L' | 'E') => dados.linhas.filter((l) => l.video === v && l.origem.trim() === '').length;
    const tabela = j.getByTestId('origem-tabela');
    const linhaSem = tabela.locator('tr', { has: page.getByRole('rowheader', { name: 'Sem origem', exact: true }) });
    await expect(linhaSem.getByRole('button', { name: `Sem origem, Laje: ${plural(semOrigem('L'))}`, exact: true })).toBeVisible();
    await expect(linhaSem.getByRole('button', { name: `Sem origem, Eduardo: ${plural(semOrigem('E'))}`, exact: true })).toBeVisible();
    // "Outros (como escrito)" é outra linha, separada
    await expect(tabela.getByRole('rowheader', { name: 'Outros (como escrito)', exact: true })).toBeVisible();
    await expect(tabela.getByRole('rowheader', { name: 'Sem origem', exact: true })).toBeVisible();
    // países declarados na bandeira (AR e BR) viram o nome do país
    const argentina = dados.linhas.filter((l) => /^AR\b/.test(l.origem));
    const brasil = dados.linhas.filter((l) => /^BR\b/.test(l.origem));
    expect(argentina.length + brasil.length).toBeGreaterThan(0);
    for (const [nome, ls] of [['Argentina', argentina], ['Brasil', brasil]] as const) {
      if (ls.length === 0) continue;
      await expect(tabela.getByRole('rowheader', { name: nome, exact: true })).toBeVisible();
      const v = ls[0]!.video;
      const rotuloVideo = v === 'L' ? 'Laje' : 'Eduardo';
      const nVideo = ls.filter((l) => l.video === v).length;
      await expect(tabela.getByRole('button', { name: `${nome}, ${rotuloVideo}: ${plural(nVideo)}`, exact: true })).toBeVisible();
    }
    // clicar no número de um vídeo abre só os comentários dele; o vídeo sai do recorte e a lista fecha
    const alvo = brasil.length > 0 ? { nome: 'Brasil', ls: brasil } : { nome: 'Argentina', ls: argentina };
    const vAlvo = alvo.ls[0]!.video;
    const rotuloAlvo = vAlvo === 'L' ? 'Laje' : 'Eduardo';
    const nAlvo = alvo.ls.filter((l) => l.video === vAlvo).length;
    await tabela.getByRole('button', { name: `${alvo.nome}, ${rotuloAlvo}: ${plural(nAlvo)}`, exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(nAlvo));
    await expect(j.getByTestId('janela-lista').getByRole('heading', { name: `Origem: ${alvo.nome} — ${rotuloAlvo}` })).toBeVisible();
    await mudarVideo(page, vAlvo === 'L' ? 'Eduardo' : 'Laje');
    await expect(j.getByTestId('janela-lista')).toHaveCount(0);
    await mudarVideo(page, 'Os dois vídeos');
    // "Sem origem" abre os dois vídeos
    await linhaSem.getByRole('button', { name: `Sem origem, Os dois: ${plural(semOrigem('L') + semOrigem('E'))}`, exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(semOrigem('L') + semOrigem('E')));
    await semLixo(j);

    // ---- Datas ----
    j = await abrirJanela(page, 'Datas', 'datas');
    // a conta de dias no fuso do computador (o mesmo do app)
    const dias = await page.evaluate(() => {
      const mapa: Record<string, { L: number; E: number }> = {};
      let sem = 0;
      return (async () => {
        const linhas = (await window.sistemica.tabela.obter()) as { video: 'L' | 'E'; data: string }[];
        for (const l of linhas) {
          const d = new Date(l.data);
          if (Number.isNaN(d.getTime())) {
            sem++;
            continue;
          }
          const dois = (n: number) => String(n).padStart(2, '0');
          const k = `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`;
          (mapa[k] ??= { L: 0, E: 0 })[l.video]++;
        }
        const semanas: Record<string, { L: number; E: number }> = {};
        for (const l of linhas) {
          const d = new Date(l.data);
          if (Number.isNaN(d.getTime())) continue;
          const ini = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
          const dois = (n: number) => String(n).padStart(2, '0');
          const k = `${dois(ini.getDate())}/${dois(ini.getMonth() + 1)}/${ini.getFullYear()}`;
          (semanas[k] ??= { L: 0, E: 0 })[l.video]++;
        }
        return { dias: mapa, semanas, sem };
      })();
    });
    const maiorDia = Object.entries(dias.dias).sort((x, y) => y[1].L + y[1].E - (x[1].L + x[1].E))[0]!;
    const totalDia = maiorDia[1].L + maiorDia[1].E;
    const marcaDia = j.getByRole('button', { name: `${maiorDia[0]}: ${plural(totalDia)} (Laje ${f(maiorDia[1].L)}, Eduardo ${f(maiorDia[1].E)})`, exact: true });
    await expect(marcaDia).toBeVisible();
    await marcaDia.click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(totalDia));
    await expect(j.getByTestId('janela-lista').getByRole('heading', { name: `Postados em ${maiorDia[0]}` })).toBeVisible();
    if (dias.sem > 0) await expect(j.getByTestId('datas-sem-data')).toContainText(f(dias.sem));
    // a chave "Por semana": a lista do dia fecha e as barras passam a semanas
    const chave = j.getByRole('switch', { name: 'Por semana' });
    await expect(chave).toHaveAttribute('aria-checked', 'false');
    await chave.click();
    await expect(chave).toHaveAttribute('aria-checked', 'true');
    await expect(j.getByTestId('janela-lista')).toHaveCount(0);
    const maiorSemana = Object.entries(dias.semanas).sort((x, y) => y[1].L + y[1].E - (x[1].L + x[1].E))[0]!;
    const totalSemana = maiorSemana[1].L + maiorSemana[1].E;
    const marcaSemana = j.getByRole('button', { name: `${maiorSemana[0]}: ${plural(totalSemana)} (Laje ${f(maiorSemana[1].L)}, Eduardo ${f(maiorSemana[1].E)})`, exact: true });
    await marcaSemana.click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(totalSemana));
    await expect(j.getByTestId('janela-lista').getByRole('heading', { name: `Semana de ${maiorSemana[0]}` })).toBeVisible();
    // o recorte de um vídeo: a mesma semana, só com os comentários dele (a lista segue o recorte)
    await mudarVideo(page, 'Laje');
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(maiorSemana[1].L));
    // Esc fecha a lista (o foco está num botão de rádio do recorte, que não é campo de texto)
    await page.keyboard.press('Escape');
    await expect(j.getByTestId('janela-lista')).toHaveCount(0);
    await semLixo(j);
    // o rodapé do arquivo exportado diz o fuso deste computador, em que os dias e as semanas foram contados
    await j.getByRole('button', { name: 'Exportar Comentários por semana em csv' }).click();
    await expect(page.getByText('Exportado: Comentários por semana (csv).')).toBeVisible();
    const fuso = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
    const csvDatas = readFileSync(join(pastaExportar, readdirSync(pastaExportar).find((a) => a.endsWith('.csv'))!), 'utf8');
    expect(csvDatas).toMatch(/Recorte: Laje, com R17, /);
    expect(csvDatas).toContain(`Dias e semanas no fuso horário deste computador: ${fuso}`);

    // ---- Voltar leva ao que estava antes ----
    await j.getByRole('button', { name: 'Voltar' }).click();
    await expect(j).toHaveCount(0);
  } finally {
    await app.close();
  }
});

// ---- Vídeo, Juntos e Atores (Tarefa 8) ----

type Momento = { inicio: number; fim: number };

/** Os minutos que os momentos de um comentário tocam: do minuto do início até antes do fim (conta refeita aqui, sem o núcleo). */
function minutosTocados(l: LinhaTabela): number[] {
  const s = new Set<number>();
  for (const m of l.momentosSeg as Momento[]) {
    const a = Math.floor(Math.max(0, m.inicio) / 60);
    const b = Math.max(a, m.fim > m.inicio ? Math.ceil(m.fim / 60) - 1 : a);
    for (let k = a; k <= b; k++) s.add(k);
  }
  return [...s];
}

function comentariosPorMinuto(linhas: LinhaTabela[], v: 'L' | 'E'): Map<number, LinhaTabela[]> {
  const m = new Map<number, LinhaTabela[]>();
  for (const l of linhas.filter((x) => x.video === v)) for (const k of minutosTocados(l)) m.set(k, [...(m.get(k) ?? []), l]);
  return new Map([...m].sort((a, b) => a[0] - b[0]));
}

/** O vídeo do tocador pequeno: sem som (muted antes de qualquer coisa) e com os metadados lidos. */
async function tocadorPronto(v: Locator): Promise<void> {
  await v.evaluate((el: HTMLVideoElement) => {
    el.muted = true;
    return el.readyState >= 1 ? undefined : new Promise<void>((res) => el.addEventListener('loadedmetadata', () => res(), { once: true }));
  });
}

/** O vídeo está parado no instante esperado: o minuto, ou o fim do vídeo se o minuto passa da duração. */
async function esperaParadoNoMinuto(v: Locator, minuto: number): Promise<void> {
  await expect
    .poll(async () => {
      const [t, d, pausado] = await v.evaluate((el: HTMLVideoElement) => [el.currentTime, el.duration, el.paused] as const);
      return pausado && Math.abs(t - Math.min(minuto * 60, d)) < 0.75;
    })
    .toBe(true);
}

const idsDaLista = (page: Page) => page.getByTestId('linha-lista-comentarios').evaluateAll((els) => els.map((e) => e.getAttribute('data-id')!));
const chave = (l: LinhaTabela) => `${l.video}:${l.id}`;

/** Os comentários que têm as duas categorias (a conta é refeita aqui, sem o núcleo). */
const interseccao = (x: Cat, y: Cat) => x.todas.filter((l) => y.todas.some((m) => chave(m) === chave(l)));
const rotuloCelula = (x: Cat, y: Cat, n: number) => (x.id === y.id ? `${x.nome}: ${plural(n)}` : `${x.nome} e ${y.nome}: ${plural(n)} com as duas`);

/** Clica (no gráfico) na marca com este aria-label e espera `espera` aparecer e dois quadros pintados; devolve os milissegundos. */
async function medirMarca(page: Page, rotulo: string, espera: string): Promise<number> {
  return page.evaluate(
    async (a) => {
      const el = [...document.querySelectorAll<SVGGElement>('svg.grafico-svg g[role=button]')].find((e) => e.getAttribute('aria-label') === a.rotulo);
      if (!el) throw new Error(`marca não encontrada: ${a.rotulo}`);
      const t0 = performance.now();
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      while (document.querySelector(a.espera) === null) {
        if (performance.now() - t0 > 20_000) throw new Error(`não abriu: ${a.espera}`);
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      return performance.now() - t0;
    },
    { rotulo, espera },
  );
}

test('Vídeo e Juntos com o projeto fictício: o minuto abre a lista certa e o vídeo parado; a célula abre a interseção', async () => {
  const { app, page } = await abrir({ pacote: await pacoteFicticio() });
  try {
    const dados = await lerDados(page);
    const b = base(dados);

    // ---- Vídeo: uma linha do tempo por vídeo, com a conta refeita aqui ----
    let j = await abrirJanela(page, 'Vídeo', 'video');
    await expect(j.getByRole('heading', { level: 1, name: 'Comentários por minuto do vídeo' })).toBeVisible();
    await expect(j.getByRole('button', { name: 'Voltar' })).toBeVisible();
    await expect(j.getByRole('button', { name: 'Explicação' }).first()).toBeVisible();
    const porMinuto = { L: comentariosPorMinuto(dados.linhas, 'L'), E: comentariosPorMinuto(dados.linhas, 'E') };
    expect(porMinuto.L.size, 'Laje com momentos').toBeGreaterThan(0);
    expect(porMinuto.E.size, 'Eduardo com momentos').toBeGreaterThan(0);
    for (const v of ['L', 'E'] as const) {
      const quadro = j.getByTestId(`video-quadro-${v}`);
      const rotulo = v === 'L' ? 'Laje' : 'Eduardo';
      for (const [k, ls] of porMinuto[v]) await expect(quadro.getByRole('button', { name: `${k} min: ${plural(ls.length)}`, exact: true })).toBeVisible();
      await expect(quadro.locator('[role=button]')).toHaveCount(porMinuto[v].size);
      // o eixo vai ao menos até o último minuto com comentário
      const eixo = Math.max(...porMinuto[v].keys()) + 1;
      await expect(quadro.locator('svg.grafico-svg')).toHaveAttribute('aria-label', new RegExp(`: ${eixo} pontos? no tempo \\(${rotulo}\\)$`));
      // quantos comentários não citam momento: contados à parte
      const sem = dados.linhas.filter((l) => l.video === v && l.momentosSeg.length === 0).length;
      await expect(j.getByTestId(`video-sem-momento-${v}`)).toContainText(`${f(sem)} de ${f(v === 'L' ? b.L : b.E)} comentários de ${rotulo} não citam nenhum momento do vídeo`);
      // a duração vem do próprio vídeo (o clipe de teste tem 20 s)
      await expect(j.getByTestId(`video-sem-momento-${v}`)).toContainText('Duração do vídeo: 00:20.');
    }
    await expect(j.getByTestId('video-aberto')).toHaveCount(0);

    // clicar no minuto de Laje com mais comentários: a lista certa e o vídeo parado ali, sem som
    const quadroL = j.getByTestId('video-quadro-L');
    const [kL, lsL] = [...porMinuto.L].sort((x, y) => y[1].length - x[1].length || x[0] - y[0])[0]!;
    await quadroL.getByRole('button', { name: `${kL} min: ${plural(lsL.length)}`, exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(lsL.length));
    await expect(j.getByTestId('janela-lista').getByRole('heading', { name: `Laje: minuto ${kL}`, exact: true })).toBeVisible();
    expect((await idsDaLista(page)).sort()).toEqual(lsL.map((l) => l.id).sort());
    const tocador = page.getByTestId('video-minuto');
    await expect(tocador).toHaveAttribute('src', 'sistemica://midia/video/L');
    await expect(tocador).toHaveAttribute('preload', 'metadata');
    await tocadorPronto(tocador);
    expect(await tocador.evaluate((el: HTMLVideoElement) => el.autoplay)).toBe(false);
    await esperaParadoNoMinuto(tocador, kL);
    await expect(j.getByTestId('video-tocador')).toContainText(`Laje, minuto ${kL}`);
    await expect(j.getByTestId('video-tocador').getByRole('button', { name: 'Explicação' })).toBeVisible();

    // outro minuto de Laje (um além do clipe de 20 s fica no fim, parado): a lista e o vídeo seguem o clique
    const outroL = [...porMinuto.L].find(([k]) => k !== kL);
    if (outroL) {
      const [k2, ls2] = outroL;
      await quadroL.getByRole('button', { name: `${k2} min: ${plural(ls2.length)}`, exact: true }).click();
      await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(ls2.length));
      expect((await idsDaLista(page)).sort()).toEqual(ls2.map((l) => l.id).sort());
      await tocadorPronto(page.getByTestId('video-minuto'));
      await esperaParadoNoMinuto(page.getByTestId('video-minuto'), k2);
      // de volta ao primeiro: o vídeo volta ao início do minuto, parado
      await quadroL.getByRole('button', { name: `${kL} min: ${plural(lsL.length)}`, exact: true }).click();
      await esperaParadoNoMinuto(page.getByTestId('video-minuto'), kL);
    } else console.log('Laje tem um minuto só no projeto fictício');

    // Eduardo: o tocador passa a ser o vídeo de Eduardo
    const quadroE = j.getByTestId('video-quadro-E');
    const [kE, lsE] = [...porMinuto.E].sort((x, y) => y[1].length - x[1].length || x[0] - y[0])[0]!;
    await quadroE.getByRole('button', { name: `${kE} min: ${plural(lsE.length)}`, exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(lsE.length));
    await expect(j.getByTestId('janela-lista').getByRole('heading', { name: `Eduardo: minuto ${kE}`, exact: true })).toBeVisible();
    await expect(page.getByTestId('video-minuto')).toHaveAttribute('src', 'sistemica://midia/video/E');
    await tocadorPronto(page.getByTestId('video-minuto'));
    await esperaParadoNoMinuto(page.getByTestId('video-minuto'), kE);
    // Laje sai do recorte: o quadro dela some e a lista de Eduardo continua
    await mudarVideo(page, 'Eduardo');
    await expect(j.getByTestId('video-quadro-L')).toHaveCount(0);
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(lsE.length));
    // Eduardo sai do recorte: a lista e o tocador fecham
    await mudarVideo(page, 'Laje');
    await expect(j.getByTestId('video-quadro-E')).toHaveCount(0);
    await expect(j.getByTestId('video-aberto')).toHaveCount(0);
    await mudarVideo(page, 'Os dois vídeos');
    // Esc fecha a lista e o tocador
    await quadroL.getByRole('button', { name: `${kL} min: ${plural(lsL.length)}`, exact: true }).click();
    await expect(j.getByTestId('video-aberto')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(j.getByTestId('video-aberto')).toHaveCount(0);
    await semLixo(j);
    await j.getByRole('button', { name: 'Fechar janela' }).click();

    // ---- Juntos: a matriz de coocorrência, célula a célula ----
    j = await abrirJanela(page, 'Juntos', 'juntos');
    await expect(j.getByRole('heading', { level: 1, name: 'Categorias juntas' })).toBeVisible();
    const cats = categorias(dados);
    const esperados = cats.flatMap((x) => cats.map((y) => rotuloCelula(x, y, interseccao(x, y).length))).sort();
    const rotulos = (await j.locator('svg.grafico-svg [role=button]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!))).sort();
    expect(rotulos).toEqual(esperados);

    // o par com mais comentários juntos: os dois sentidos da matriz abrem a mesma lista (a interseção)
    let melhor: { x: Cat; y: Cat; ls: LinhaTabela[] } | null = null;
    for (let i = 0; i < cats.length; i++)
      for (let k = i + 1; k < cats.length; k++) {
        const ls = interseccao(cats[i]!, cats[k]!);
        if (ls.length > (melhor?.ls.length ?? 0)) melhor = { x: cats[i]!, y: cats[k]!, ls };
      }
    expect(melhor, 'um par de categorias juntas').not.toBeNull();
    const { x, y, ls } = melhor!;
    await j.getByRole('button', { name: rotuloCelula(x, y, ls.length), exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(ls.length));
    await expect(j.getByTestId('janela-lista').getByRole('heading', { name: `${x.nome} e ${y.nome}`, exact: true })).toBeVisible();
    if (ls.length <= 12) expect((await idsDaLista(page)).sort()).toEqual(ls.map((l) => l.id).sort());
    await expect(page.getByTestId('linha-lista-comentarios').first()).toHaveAttribute('data-id', ls[0]!.id);
    await j.getByRole('button', { name: rotuloCelula(y, x, ls.length), exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(ls.length));
    await expect(j.getByTestId('janela-lista').getByRole('heading', { name: `${y.nome} e ${x.nome}`, exact: true })).toBeVisible();
    // a diagonal é a categoria sozinha
    await j.getByRole('button', { name: rotuloCelula(x, x, x.todas.length), exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(x.todas.length));
    await expect(j.getByTestId('janela-lista').getByRole('heading', { name: x.nome, exact: true })).toBeVisible();
    // o recorte vale: com só Laje, a interseção é a de Laje, e a lista aberta segue o recorte
    await mudarVideo(page, 'Laje');
    const soLaje = ls.filter((l) => l.video === 'L');
    await j.getByRole('button', { name: rotuloCelula(x, y, soLaje.length), exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(soLaje.length));
    await expect(j.getByRole('button', { name: rotuloCelula(x, y, ls.length), exact: true })).toHaveCount(soLaje.length === ls.length ? 1 : 0);
    // pelo teclado: Enter numa célula abre a lista; Esc fecha
    await page.keyboard.press('Escape');
    await expect(j.getByTestId('janela-lista')).toHaveCount(0);
    await mudarVideo(page, 'Os dois vídeos');
    const celula = j.getByRole('button', { name: rotuloCelula(x, y, ls.length), exact: true });
    await celula.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(ls.length));
    await page.keyboard.press('Escape');
    await expect(j.getByTestId('janela-lista')).toHaveCount(0);
    await semLixo(j);
    await j.getByRole('button', { name: 'Voltar' }).click();
    await expect(j).toHaveCount(0);
  } finally {
    await app.close();
  }
});

// ---- Atores ----

type InfoAtor = { pais: string; marca: 'sugestão' | 'corrigido' | 'sem classificação' };
type EstruturaAtores = { pais: string; atores: { nome: string; marca: string }[] }[];

/** A estrutura da janela Atores refeita das linhas e da classificação de cada ator (a ordem é a do desenho: país do mais ao menos citado, "Sem país" por último). */
function estruturaEsperada(linhas: LinhaTabela[], info: Record<string, InfoAtor>): EstruturaAtores {
  const porAtor = new Map<string, Set<string>>();
  for (const l of linhas) for (const a of l.atores) porAtor.set(a, (porAtor.get(a) ?? new Set()).add(chave(l)));
  const paises = new Map<string, { pais: string; chaves: Set<string>; atores: { nome: string; marca: string; n: number }[] }>();
  for (const [nome, chaves] of porAtor) {
    const i = info[nome] ?? { pais: '', marca: 'sem classificação' };
    const p = i.pais.trim();
    let g = paises.get(p);
    if (!g) paises.set(p, (g = { pais: p === '' ? 'Sem país' : p, chaves: new Set(), atores: [] }));
    for (const k of chaves) g.chaves.add(k);
    g.atores.push({ nome, marca: i.marca, n: chaves.size });
  }
  return [...paises.values()]
    .sort((a, b) => Number(a.pais === 'Sem país') - Number(b.pais === 'Sem país') || b.chaves.size - a.chaves.size || a.pais.localeCompare(b.pais, 'pt-BR'))
    .map((g) => ({ pais: g.pais, atores: g.atores.sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, 'pt-BR')).map((a) => ({ nome: a.nome, marca: a.marca })) }));
}

const estruturaDaTela = (j: Locator): Promise<EstruturaAtores> =>
  j
    .getByTestId('atores-tabela')
    .locator('tbody tr[data-testid=atores-pais], tbody tr[data-testid=atores-ator]')
    .evaluateAll((trs) => {
      const r: { pais: string; atores: { nome: string; marca: string }[] }[] = [];
      for (const tr of trs) {
        if (tr.getAttribute('data-testid') === 'atores-pais') r.push({ pais: tr.getAttribute('data-pais')!, atores: [] });
        else r[r.length - 1]!.atores.push({ nome: tr.getAttribute('data-ator')!, marca: tr.getAttribute('data-marca')! });
      }
      return r;
    });

const botaoEditar = (j: Locator, ator: string) => j.getByRole('button', { name: `Editar país e tipo de ${ator}`, exact: true });
const formulario = (j: Locator) => j.getByTestId('atores-form');
const pilha = (page: Page) => page.evaluate(() => window.sistemica.pilha.obter()) as Promise<{ desfazer: string | null; refazer: string | null }>;

const SUGESTAO = { 'Ana Exemplo': { pais: 'Brasil', tipo: 'pessoa' }, 'Prefeito Fictício': { pais: 'Brasil', tipo: 'pessoa' }, 'Concejal Ejemplo': { pais: 'Argentina', tipo: 'pessoa' } };

test('Atores com o projeto fictício: corrigir o país muda a janela na hora, entra no histórico, Ctrl+Z desfaz; uma sugestão nunca vence uma correção', async () => {
  const sugestao1 = JSON.stringify(SUGESTAO);
  const primeira = await lancar({ pacote: await pacoteFicticio(), sugestaoAtores: sugestao1 });
  const { dadosApp } = primeira;
  let page = primeira.page;
  let app = primeira.app;
  try {
    await entrarNoProjeto(page, 'Pesquisador Teste');
    await expect(page.getByTestId('grade')).toBeVisible();
    const dados = await lerDados(page);
    // o que a tela deve mostrar: a sugestão de cada ator que o fictício cita (Vereadora Ficticia não tem sugestão)
    const info: Record<string, InfoAtor> = {
      'Ana Exemplo': { pais: 'Brasil', marca: 'sugestão' },
      'Prefeito Fictício': { pais: 'Brasil', marca: 'sugestão' },
      'Concejal Ejemplo': { pais: 'Argentina', marca: 'sugestão' },
    };
    const original = estruturaEsperada(dados.linhas, info);
    expect(original.map((g) => g.pais)).toEqual(['Brasil', 'Argentina', 'Sem país']);

    // a janela Atores não tem gráfico: espera a tabela
    await rail(page, 'Atores').click();
    const j = janela(page, 'atores');
    await expect(j.getByTestId('atores-tabela')).toBeVisible();
    await expect(j.getByRole('heading', { level: 1, name: 'Atores citados' })).toBeVisible();
    await expect(j.getByRole('button', { name: 'Voltar' })).toBeVisible();
    await expect(j.getByRole('button', { name: 'Explicação' }).first()).toBeVisible();
    expect(await estruturaDaTela(j)).toEqual(original);
    // os temas ligados e as contagens por vídeo de um ator vêm das linhas
    const prefeito = dados.linhas.filter((l) => l.atores.includes('Prefeito Fictício'));
    const linhaPrefeito = j.locator('tr[data-ator="Prefeito Fictício"]');
    await expect(linhaPrefeito.getByRole('button', { name: `Prefeito Fictício, Eduardo: ${plural(prefeito.filter((l) => l.video === 'E').length)}`, exact: true })).toBeVisible();
    await expect(linhaPrefeito).toContainText('Pessoa');
    await expect(linhaPrefeito.getByText('sugestão', { exact: true })).toBeVisible();
    await expect(j.locator('tr[data-ator="Vereadora Ficticia"]').getByText('sem classificação', { exact: true })).toBeVisible();

    // cliques: o país e o ator abrem a lista certa
    await j.getByRole('button', { name: 'Ver os comentários do país Brasil', exact: true }).click();
    const doBrasil = dados.linhas.filter((l) => l.atores.some((a) => info[a]?.pais === 'Brasil'));
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(doBrasil.length));
    await expect(j.getByTestId('janela-lista').getByRole('heading', { name: 'País: Brasil', exact: true })).toBeVisible();
    expect((await idsDaLista(page)).sort()).toEqual(doBrasil.map((l) => l.id).sort());
    await linhaPrefeito.getByRole('button', { name: `Prefeito Fictício, Eduardo: ${plural(prefeito.filter((l) => l.video === 'E').length)}`, exact: true }).click();
    await expect(j.getByTestId('janela-lista').getByRole('heading', { name: 'Ator: Prefeito Fictício — Eduardo', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(j.getByTestId('janela-lista')).toHaveCount(0);

    // ---- corrigir o país do Prefeito: a janela muda na hora ----
    await botaoEditar(j, 'Prefeito Fictício').click();
    const form = formulario(j);
    await expect(form).toBeVisible();
    await expect(form.getByLabel('País', { exact: true })).toBeFocused();
    await expect(form.getByLabel('País', { exact: true })).toHaveValue('Brasil');
    await expect(form.getByLabel('Tipo', { exact: true })).toHaveValue('pessoa');
    // sugestão do campo: os países já em uso; os tipos do desenho
    expect(await page.locator('datalist option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))).toEqual(['Argentina', 'Brasil']);
    expect(await form.getByLabel('Tipo', { exact: true }).locator('option').allInnerTexts()).toEqual(['Sem tipo', 'Pessoa', 'Partido', 'País ou governo', 'Instituição', 'Outro']);
    // sem mudança não grava; país longo demais é recusado na tela
    await expect(form.getByRole('button', { name: 'Salvar', exact: true })).toBeDisabled();
    await form.getByLabel('País', { exact: true }).fill('x'.repeat(81));
    await expect(form.getByRole('alert')).toHaveText('O país pode ter até 80 caracteres.');
    await expect(form.getByRole('button', { name: 'Salvar', exact: true })).toBeDisabled();
    // "Voltar à sugestão" só existe para o que foi corrigido
    await expect(form.getByRole('button', { name: 'Voltar à sugestão', exact: true })).toHaveCount(0);
    // Esc fecha só o formulário
    await page.keyboard.press('Escape');
    await expect(form).toHaveCount(0);
    await expect(botaoEditar(j, 'Prefeito Fictício')).toBeFocused();

    await botaoEditar(j, 'Prefeito Fictício').click();
    await form.getByLabel('País', { exact: true }).fill('Argentina');
    await form.getByRole('button', { name: 'Salvar', exact: true }).click();
    const corrigida = estruturaEsperada(dados.linhas, { ...info, 'Prefeito Fictício': { pais: 'Argentina', marca: 'corrigido' } });
    expect(corrigida.map((g) => g.pais)).toEqual(['Argentina', 'Brasil', 'Sem país']);
    await expect.poll(() => estruturaDaTela(j)).toEqual(corrigida);
    await expect(form).toHaveCount(0);
    await expect(botaoEditar(j, 'Prefeito Fictício')).toBeFocused();
    // o histórico recebeu o evento, e a pilha tem um passo
    const eventos = (await page.evaluate(() => window.sistemica.historico.consultar({ pagina: 0 }))) as EventoResumo[];
    expect(eventos[0]).toMatchObject({ tipo: 'ator.classificar', autor: 'Pesquisador Teste', alvo: expect.stringContaining('Prefeito Fictício') });
    expect(eventos[0]!.depois).toContain('Argentina');
    expect(eventos[0]!.antes).toContain('Brasil');
    expect((await pilha(page)).desfazer).toContain('Prefeito Fictício');
    expect(await page.evaluate(() => window.sistemica.atores.listar())).toContainEqual({ ator: 'Prefeito Fictício', pais: 'Argentina', tipo: 'pessoa', fonte: 'pesquisador', comSugestao: true });

    // Ctrl+Z restaura, como um passo só; Ctrl+Y refaz
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => estruturaDaTela(j)).toEqual(original);
    expect(await pilha(page)).toMatchObject({ desfazer: null, refazer: expect.stringContaining('Prefeito Fictício') });
    await page.keyboard.press('ControlOrMeta+y');
    await expect.poll(() => estruturaDaTela(j)).toEqual(corrigida);

    // ---- "Voltar à sugestão": um passo que Ctrl+Z desfaz ----
    await botaoEditar(j, 'Prefeito Fictício').click();
    await form.getByRole('button', { name: 'Voltar à sugestão', exact: true }).click();
    await expect.poll(() => estruturaDaTela(j)).toEqual(original);
    expect(await page.evaluate(() => window.sistemica.atores.listar())).toContainEqual({ ator: 'Prefeito Fictício', pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao', comSugestao: true });
    // o formulário fecha antes do Ctrl+Z: no Mac o clique não tira o foco do campo País, e Ctrl+Z num campo de texto é
    // o desfazer do próprio campo (o programa não age)
    await expect(form).toHaveCount(0);
    await expect(botaoEditar(j, 'Prefeito Fictício')).toBeFocused();
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => estruturaDaTela(j)).toEqual(corrigida);
    // a lista do país aberta segue a correção: o Prefeito (Eduardo) já está na Argentina
    await j.getByRole('button', { name: 'Ver os comentários do país Argentina', exact: true }).click();
    const daArgentina = dados.linhas.filter((l) => l.atores.some((a) => a === 'Concejal Ejemplo' || a === 'Prefeito Fictício'));
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(daArgentina.length));
    await page.keyboard.press('Escape');

    // o tipo também se corrige: o rótulo muda e a marca fica "corrigido"
    await botaoEditar(j, 'Concejal Ejemplo').click();
    await form.getByLabel('Tipo', { exact: true }).selectOption('governo');
    await form.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(j.locator('tr[data-ator="Concejal Ejemplo"]')).toContainText('País ou governo');
    await expect(j.locator('tr[data-ator="Concejal Ejemplo"]')).toHaveAttribute('data-marca', 'corrigido');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(j.locator('tr[data-ator="Concejal Ejemplo"]')).toHaveAttribute('data-marca', 'sugestão');

    // ---- confirmar a sugestão: os mesmos país e tipo, agora "corrigido" (Ana fica assim até o fim do teste) ----
    await botaoEditar(j, 'Ana Exemplo').click();
    await expect(form.getByRole('button', { name: 'Voltar à sugestão', exact: true })).toHaveCount(0); // ainda é a sugestão: nada a desfazer
    await expect(form.getByRole('button', { name: 'Limpar classificação', exact: true })).toHaveCount(0);
    await expect(form.getByRole('button', { name: 'Confirmar sugestão', exact: true })).toBeEnabled();
    await form.getByLabel('País', { exact: true }).fill('Chile'); // mexeu no campo: confirmar a sugestão "como está" fica desligado
    await expect(form.getByRole('button', { name: 'Confirmar sugestão', exact: true })).toBeDisabled();
    // desligado, diz por quê (escrito ao lado e ligado ao botão)
    await expect(form.getByRole('button', { name: 'Confirmar sugestão', exact: true })).toHaveAccessibleDescription('Salve as mudanças, ou desfaça-as, para confirmar a sugestão como ela está.');
    await expect(form.getByText('Salve as mudanças, ou desfaça-as, para confirmar a sugestão como ela está.')).toBeVisible();
    await form.getByLabel('País', { exact: true }).fill('Brasil');
    await expect(form.getByRole('button', { name: 'Confirmar sugestão', exact: true })).toBeEnabled();
    await form.getByRole('button', { name: 'Confirmar sugestão', exact: true }).click();
    const confirmada = estruturaEsperada(dados.linhas, {
      ...info,
      'Ana Exemplo': { pais: 'Brasil', marca: 'corrigido' },
      'Prefeito Fictício': { pais: 'Argentina', marca: 'corrigido' },
    });
    await expect.poll(() => estruturaDaTela(j)).toEqual(confirmada);
    expect(await page.evaluate(() => window.sistemica.atores.listar())).toContainEqual({ ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa', fonte: 'pesquisador', comSugestao: true });
    const eventosAna = (await page.evaluate(() => window.sistemica.historico.consultar({ pagina: 0 }))) as EventoResumo[];
    expect(eventosAna[0]).toMatchObject({ tipo: 'ator.classificar', alvo: expect.stringContaining('Ana Exemplo') });
    expect(eventosAna[0]!.antes).toContain('sugestao');
    expect(eventosAna[0]!.depois).toContain('pesquisador');
    // com a marca "corrigido", o desfazer da correção é "Voltar à sugestão" (a lista embutida conhece a Ana)
    await botaoEditar(j, 'Ana Exemplo').click();
    await expect(form.getByRole('button', { name: 'Confirmar sugestão', exact: true })).toHaveCount(0);
    await expect(form.getByRole('button', { name: 'Voltar à sugestão', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');

    // ---- ator que a lista embutida não conhece: corrigir e depois "Limpar classificação" (não "Voltar à sugestão") ----
    await botaoEditar(j, 'Vereadora Ficticia').click();
    await expect(form.getByRole('button', { name: 'Confirmar sugestão', exact: true })).toHaveCount(0); // sem classificação: nada a confirmar
    await form.getByLabel('País', { exact: true }).fill('Peru');
    await form.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(j.locator('tr[data-ator="Vereadora Ficticia"]')).toHaveAttribute('data-marca', 'corrigido');
    await botaoEditar(j, 'Vereadora Ficticia').click();
    await expect(form.getByRole('button', { name: 'Voltar à sugestão', exact: true })).toHaveCount(0);
    await form.getByRole('button', { name: 'Limpar classificação', exact: true }).click();
    await expect(j.locator('tr[data-ator="Vereadora Ficticia"]')).toHaveAttribute('data-marca', 'sem classificação');
    expect(await page.evaluate(() => window.sistemica.atores.listar())).toContainEqual({ ator: 'Vereadora Ficticia', pais: '', tipo: '', fonte: 'nenhuma', comSugestao: false });
    await expect.poll(() => estruturaDaTela(j)).toEqual(confirmada);
    await semLixo(j);

    // o backup de abertura sai logo depois de abrir; fechar espera por ele de qualquer jeito
    await expect.poll(() => page.evaluate(() => window.sistemica.backup.listar()).then((l) => (Array.isArray(l) ? l.length : 0))).toBeGreaterThanOrEqual(1);
  } finally {
    await app.close();
  }

  // ---- uma sugestão nunca passa por cima de uma correção: reabre o mesmo projeto com sugestões diferentes ----
  const sugestao2 = JSON.stringify({ ...SUGESTAO, 'Ana Exemplo': { pais: 'México', tipo: 'pessoa' }, 'Prefeito Fictício': { pais: 'Chile', tipo: 'partido' }, 'Concejal Ejemplo': { pais: 'Chile', tipo: 'governo' } });
  const segunda = await lancar({ dadosApp, sugestaoAtores: sugestao2 });
  app = segunda.app;
  page = segunda.page;
  try {
    await entrarNoProjeto(page, 'Pesquisador Teste');
    await expect(page.getByTestId('grade')).toBeVisible();
    const dados = await lerDados(page);
    // Prefeito (corrigido) e Ana (sugestão confirmada) seguem como o pesquisador deixou; Concejal, que ninguém mexeu, acompanha a nova sugestão (Chile)
    const novo = estruturaEsperada(dados.linhas, {
      'Ana Exemplo': { pais: 'Brasil', marca: 'corrigido' },
      'Prefeito Fictício': { pais: 'Argentina', marca: 'corrigido' },
      'Concejal Ejemplo': { pais: 'Chile', marca: 'sugestão' },
    });
    expect(await page.evaluate(() => window.sistemica.atores.listar())).toEqual(
      expect.arrayContaining([
        { ator: 'Prefeito Fictício', pais: 'Argentina', tipo: 'pessoa', fonte: 'pesquisador', comSugestao: true },
        { ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa', fonte: 'pesquisador', comSugestao: true },
        { ator: 'Concejal Ejemplo', pais: 'Chile', tipo: 'governo', fonte: 'sugestao', comSugestao: true },
      ]),
    );

    // o Painel abre a janela já no ator escolhido: destacado, com o foco, à vista
    await page.getByRole('tab', { name: 'Painel', exact: true }).click();
    await page.getByTestId('painel-atores').getByRole('button', { name: /^Prefeito Fictício/ }).click();
    const j = janela(page, 'atores');
    await expect(j.getByTestId('atores-tabela')).toBeVisible();
    expect(await estruturaDaTela(j)).toEqual(novo);
    const linha = j.locator('tr[data-ator="Prefeito Fictício"]');
    await expect(linha).toHaveAttribute('aria-current', 'true');
    await expect(linha).toBeFocused();
    await expect(linha).toBeInViewport();
    await expect(linha).toContainText('escolhido no Painel');
    await expect(j.locator('tr[aria-current=true]')).toHaveCount(1);
  } finally {
    await app.close();
  }
});

test('Vídeo indisponível e Atores só para leitura: aviso no lugar do tocador; edição desligada com o motivo', async () => {
  const primeira = await lancar({ pacote: await pacoteFicticio(), sugestaoAtores: JSON.stringify(SUGESTAO) });
  const { dadosApp } = primeira;
  let idProjeto = '';
  let dados!: Dados;
  try {
    await entrarNoProjeto(primeira.page, 'Pesquisador Teste');
    await expect(primeira.page.getByTestId('grade')).toBeVisible();
    dados = await lerDados(primeira.page);
    await expect.poll(() => primeira.page.evaluate(() => window.sistemica.backup.listar()).then((l) => (Array.isArray(l) ? l.length : 0))).toBe(1);
    idProjeto = readdirSync(join(dadosApp, 'projetos'))[0]!;
  } finally {
    await primeira.app.close();
  }
  // o vídeo de Laje some do projeto e a cadeia de eventos quebra (o projeto abre só para leitura)
  rmSync(join(dadosApp, 'projetos', idProjeto, 'midia', 'video-L.mp4'));
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(join(dadosApp, 'projetos', idProjeto, 'projeto.sqlite'));
  db.exec(`UPDATE evento SET hash = '${'a'.repeat(64)}' WHERE n = 1`);
  db.close();

  const segunda = await lancar({ dadosApp, conferidas: '*', sugestaoAtores: JSON.stringify(SUGESTAO) });
  const { page } = segunda;
  try {
    await page.getByRole('button', { name: /Laje e Eduardo/ }).first().click();
    await expect(page.getByTestId('inicio-erro')).toContainText('O registro de mudanças não confere.');
    await page.getByRole('button', { name: 'Abrir só para leitura' }).click();
    await expect(page.getByTestId('grade')).toBeVisible();
    await expect(page.getByTestId('faixa-so-leitura')).toBeVisible();

    // Vídeo: Laje sem o vídeo mostra o aviso (e a lista continua); Eduardo tem o tocador
    const j = await abrirJanela(page, 'Vídeo', 'video');
    const porMinuto = { L: comentariosPorMinuto(dados.linhas, 'L'), E: comentariosPorMinuto(dados.linhas, 'E') };
    const [kL, lsL] = [...porMinuto.L][0]!;
    // sem o vídeo, o eixo vai só até o último minuto com comentário e não há "Duração"
    await expect(j.getByTestId('video-sem-momento-L')).not.toContainText('Duração do vídeo');
    await j.getByTestId('video-quadro-L').getByRole('button', { name: `${kL} min: ${plural(lsL.length)}`, exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(lsL.length));
    await expect(j.getByTestId('video-minuto-indisponivel')).toHaveText('Vídeo não encontrado no projeto; a lista de comentários continua disponível.');
    await expect(page.getByTestId('video-minuto')).toHaveCount(0);
    const [kE, lsE] = [...porMinuto.E][0]!;
    await j.getByTestId('video-quadro-E').getByRole('button', { name: `${kE} min: ${plural(lsE.length)}`, exact: true }).click();
    await expect(page.getByTestId('video-minuto')).toHaveAttribute('src', 'sistemica://midia/video/E');
    await expect(j.getByTestId('video-minuto-indisponivel')).toHaveCount(0);
    await j.getByRole('button', { name: 'Fechar janela' }).click();

    // Atores: nada se edita, e o motivo está escrito
    await rail(page, 'Atores').click();
    const a = janela(page, 'atores');
    await expect(a.getByTestId('atores-tabela')).toBeVisible();
    await expect(a.getByTestId('atores-so-leitura')).toHaveText('Edição desligada: o projeto está aberto só para leitura: O registro de mudanças não confere.');
    const botoes = a.getByRole('button', { name: /^Editar país e tipo de / });
    expect(await botoes.count()).toBe(4);
    for (let i = 0; i < 4; i++) {
      await expect(botoes.nth(i)).toBeDisabled();
      await expect(botoes.nth(i)).toHaveAttribute('aria-describedby', /.+/);
      await expect(botoes.nth(i)).toHaveAttribute('title', /só para leitura: O registro de mudanças não confere\./);
    }
    await expect(a.getByTestId('atores-form')).toHaveCount(0);
    // ler continua: os números e a lista de um ator abrem
    await a.getByRole('button', { name: 'Ver os comentários do ator Concejal Ejemplo', exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(dados.linhas.filter((l) => l.atores.includes('Concejal Ejemplo')).length));
  } finally {
    await segunda.app.close();
  }
});

/** Clica e espera o efeito pintado (dois quadros), devolvendo os milissegundos. */
/**
 * Clica e espera o efeito pintado (dois quadros), devolvendo os milissegundos. `espera` é um seletor que passa a existir, ou
 * `{ rotulo }`: uma marca de gráfico com exatamente esse aria-label (que só existe depois da conta nova).
 */
async function medir(page: Page, alvo: { aria?: string; seletor?: string }, espera: string | { rotulo: string }): Promise<number> {
  return page.evaluate(
    async ({ alvo: a, espera }) => {
      const botao = a.aria ? document.querySelector<HTMLElement>(`nav[aria-label="Painéis laterais"] button[aria-label="${a.aria}"]`) : document.querySelector<HTMLElement>(a.seletor!);
      if (!botao) throw new Error('alvo do clique não encontrado');
      const t0 = performance.now();
      botao.click();
      const pronto = () =>
        typeof espera === 'string'
          ? document.querySelector(espera) !== null
          : [...document.querySelectorAll('svg.grafico-svg [role=button]')].some((e) => e.getAttribute('aria-label') === espera.rotulo);
      while (!pronto()) {
        if (performance.now() - t0 > 20_000) throw new Error(`não ficou pronto: ${typeof espera === 'string' ? espera : espera.rotulo}`);
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      return performance.now() - t0;
    },
    { alvo, espera },
  );
}

test('Janelas laterais com o projeto sintético grande: cada janela fica pronta em até 1 s', async () => {
  test.setTimeout(600_000);
  // os atores sintéticos ganham país e tipo de sugestão (cinco países), para a janela Atores agrupar de verdade
  const PAISES_GRANDE = ['Brasil', 'Argentina', 'Estados Unidos', 'Hungria', 'Itália'];
  const nomesGrande = [
    ...Array.from({ length: 150 }, (_, i) => ['Pessoa Fictícia ' + String(i + 1).padStart(3, '0'), 'pessoa'] as const),
    ...Array.from({ length: 26 }, (_, i) => ['Partido Fictício ' + String.fromCharCode(65 + i), 'partido'] as const),
    ...Array.from({ length: 24 }, (_, i) => ['Instituição Fictícia ' + String(i + 1).padStart(2, '0'), 'instituicao'] as const),
  ];
  const sugestaoGrande = JSON.stringify(Object.fromEntries(nomesGrande.map(([nome, tipo], i) => [nome, { pais: PAISES_GRANDE[i % PAISES_GRANDE.length]!, tipo }])));
  const { app, page } = await abrir({ pacote: await pacoteGrande(), sugestaoAtores: sugestaoGrande });
  try {
    const dados = await lerDados(page);
    expect(dados.linhas.length).toBe(4335);
    const cats = categorias(dados);
    expect(cats.length).toBe(33);
    const b = base(dados);
    const agoraNao = page.getByRole('button', { name: 'Agora não' });
    if (await agoraNao.isVisible()) await agoraNao.click();

    const tempos: Record<string, number> = {};
    const janelas: [string, string, string, string?][] = [
      ['Bolhas', 'bolhas', 'Bolhas'],
      ['L × E', 'lxe', 'L × E'],
      ['Posição', 'posicao', 'Posição'],
      ['Origem', 'origem', 'Origem'],
      ['Datas', 'datas', 'Datas'],
      ['Vídeo', 'video', 'Vídeo'],
      ['Juntos', 'juntos', 'Juntos'],
      // sem gráfico: pronta quando a tabela com os 200 atores está na tela
      ['Atores', 'atores', 'Atores', '[data-testid=janela-atores] [data-testid=atores-tabela]'],
    ];
    // a primeira (Bolhas) inclui a construção do índice do recorte
    for (const [aria, id, nome, espera] of janelas) {
      tempos[nome] = await medir(page, { aria }, espera ?? `[data-testid=janela-${id}] svg.grafico-svg`);
      await expect(janela(page, id)).toBeVisible();
    }

    // conferência de números: a maior categoria nas Bolhas e em L × E
    const maior = [...cats].sort((x, y) => y.todas.length - x.todas.length || x.ordem - y.ordem)[0]!;
    let j = await abrirJanela(page, 'Bolhas', 'bolhas');
    await expect(j.getByTestId('bolhas-lista').getByRole('button', { name: `${maior.nome}: ${plural(maior.todas.length)}`, exact: true })).toBeVisible();

    // abrir a lista de uma categoria (a maior), pela bolha
    tempos['abrir a lista da maior categoria (Bolhas)'] = await page.evaluate(async () => {
      const el = [...document.querySelectorAll<SVGGElement>('svg.grafico-svg g[role=button][aria-label^="Categoria "]')].sort((x, y) => {
        const n = (e: Element) => Number(/: ([\d.]+) comentários?/.exec(e.getAttribute('aria-label')!)![1]!.replace(/\./g, ''));
        return n(y) - n(x);
      })[0]!;
      const t0 = performance.now();
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      while (document.querySelector('[data-testid=bolhas-painel] [data-testid=linha-lista-comentarios]') === null) {
        if (performance.now() - t0 > 20_000) throw new Error('a lista não abriu');
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      return performance.now() - t0;
    });
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(maior.todas.length));
    await expect(j.getByTestId('bolhas-resumo')).toContainText(`Laje ${f(maior.L.length)}`);

    // captura para o relatório: Bolhas com a lista aberta, como em 5-bolhas.png
    const janelaApp = await app.browserWindow(page);
    await janelaApp.evaluate((w) => w.setContentSize(1440, 900));
    await page.waitForTimeout(500);
    mkdirSync(test.info().outputDir, { recursive: true });
    await page.screenshot({ path: test.info().outputPath('bolhas.png') });

    // L × E: a maior categoria confere
    j = await abrirJanela(page, 'L × E', 'lxe');
    await expect(j.getByRole('button', { name: `${maior.nome}, Laje: ${pct1(maior.L.length, b.L)} (${plural(maior.L.length)})`, exact: true })).toBeVisible();
    await expect(j.getByRole('button', { name: `${maior.nome}, Eduardo: ${pct1(maior.E.length, b.E)} (${plural(maior.E.length)})`, exact: true })).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: test.info().outputPath('lxe.png'), fullPage: false });

    // troca de recorte dentro de uma janela: cada troca espera uma marca que só existe depois da conta nova (o rótulo da
    // bolha da maior categoria, com Laje e Eduardo do recorte; em L × E, o "sem dados" do vídeo que saiu)
    await abrirJanela(page, 'Bolhas', 'bolhas');
    const radio = (v: string) => `[data-testid=barra-recorte] input[type=radio][value=${v}]`;
    const caixaR17 = '[data-testid=barra-recorte] input[type=checkbox]';
    const semR17 = categorias(dados, false);
    const variavel = cats.findIndex((c, k) => c.todas.length !== semR17[k]!.todas.length && c.L.length > 0 && c.E.length > 0);
    expect(variavel, 'uma categoria que muda sem R17').toBeGreaterThanOrEqual(0);
    const rotuloBolha = (c: Cat, v: 'L' | 'E' | 'ambos') => {
      const L = v === 'E' ? 0 : c.L.length;
      const E = v === 'L' ? 0 : c.E.length;
      return `Categoria ${c.nome}: ${plural(L + E)} (Laje ${f(L)}, Eduardo ${f(E)})`;
    };
    const c0 = cats[variavel]!;
    tempos['Bolhas: recorte Laje'] = await medir(page, { seletor: radio('L') }, { rotulo: rotuloBolha(c0, 'L') });
    tempos['Bolhas: recorte Eduardo'] = await medir(page, { seletor: radio('E') }, { rotulo: rotuloBolha(c0, 'E') });
    tempos['Bolhas: os dois'] = await medir(page, { seletor: radio('ambos') }, { rotulo: rotuloBolha(c0, 'ambos') });
    tempos['Bolhas: sem R17'] = await medir(page, { seletor: caixaR17 }, { rotulo: rotuloBolha(semR17[variavel]!, 'ambos') });
    tempos['Bolhas: com R17 (de volta)'] = await medir(page, { seletor: caixaR17 }, { rotulo: rotuloBolha(c0, 'ambos') });
    await expect(page.getByTestId('janela-bolhas').locator('svg.grafico-svg [role=button][aria-label^="Categoria "]')).toHaveCount(cats.filter((c) => c.todas.length > 0).length);

    // L × E: a troca de vídeo e de R17 também
    await abrirJanela(page, 'L × E', 'lxe');
    const nomeBarra = (c: Cat, v: 'L' | 'E', n: number, base: number, so: boolean) => `${c.nome}, ${v === 'L' ? 'Laje' : 'Eduardo'}: ${so ? 'sem dados' : pct1(n, base)} (${plural(n)})`;
    tempos['L × E: recorte Laje'] = await medir(page, { seletor: radio('L') }, { rotulo: nomeBarra(c0, 'E', 0, b.E, true) });
    tempos['L × E: os dois'] = await medir(page, { seletor: radio('ambos') }, { rotulo: nomeBarra(c0, 'E', c0.E.length, b.E, false) });
    tempos['L × E: sem R17'] = await medir(page, { seletor: caixaR17 }, { rotulo: nomeBarra(semR17[variavel]!, 'E', semR17[variavel]!.E.length, b.E, false) });
    await page.locator(caixaR17).check();

    // ---- Vídeo, Juntos e Atores com o projeto grande: os números conferem e cada clique abre em até 1 s ----
    // Vídeo: o minuto de Laje com mais comentários abre a lista certa e o tocador parado ali
    const minutosL = comentariosPorMinuto(dados.linhas, 'L');
    const [kMax, lsMax] = [...minutosL].sort((x, y) => y[1].length - x[1].length || x[0] - y[0])[0]!;
    j = await abrirJanela(page, 'Vídeo', 'video');
    const rotuloMinuto = `${kMax} min: ${plural(lsMax.length)}`;
    await expect(j.getByTestId('video-quadro-L').getByRole('button', { name: rotuloMinuto, exact: true })).toBeVisible();
    expect(await j.getByTestId('video-quadro-L').locator('[role=button]').count()).toBe(minutosL.size);
    tempos['Vídeo: abrir o minuto com mais comentários'] = await medirMarca(page, rotuloMinuto, '[data-testid=video-aberto] [data-testid=linha-lista-comentarios]');
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(lsMax.length));
    expect((await idsDaLista(page)).every((id) => lsMax.some((l) => l.id === id))).toBe(true);
    await tocadorPronto(page.getByTestId('video-minuto'));
    await esperaParadoNoMinuto(page.getByTestId('video-minuto'), kMax);
    // captura para o relatório: só Laje no recorte, com a lista e o tocador do minuto aberto
    await mudarVideo(page, 'Laje');
    await j.getByTestId('video-quadro-L').getByRole('button', { name: rotuloMinuto, exact: true }).click();
    await tocadorPronto(page.getByTestId('video-minuto'));
    await esperaParadoNoMinuto(page.getByTestId('video-minuto'), kMax);
    await page.waitForTimeout(400);
    await page.screenshot({ path: test.info().outputPath('video.png') });
    await mudarVideo(page, 'Os dois vídeos');
    await page.keyboard.press('Escape');

    // Juntos: o par de categorias com mais comentários juntos; a célula abre a interseção
    j = await abrirJanela(page, 'Juntos', 'juntos');
    let par: { x: Cat; y: Cat; ls: LinhaTabela[] } | null = null;
    for (let i = 0; i < cats.length; i++)
      for (let k = i + 1; k < cats.length; k++) {
        const ls = interseccao(cats[i]!, cats[k]!);
        if (ls.length > (par?.ls.length ?? 0)) par = { x: cats[i]!, y: cats[k]!, ls };
      }
    expect(par, 'um par de categorias juntas').not.toBeNull();
    const rotuloPar = rotuloCelula(par!.x, par!.y, par!.ls.length);
    await expect(j.getByRole('button', { name: rotuloPar, exact: true })).toBeVisible();
    tempos['Juntos: abrir a célula com mais comentários juntos'] = await medirMarca(page, rotuloPar, '[data-testid=janela-juntos] [data-testid=linha-lista-comentarios]');
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(par!.ls.length));
    await expect(j.getByTestId('janela-lista').getByRole('heading', { name: `${par!.x.nome} e ${par!.y.nome}`, exact: true })).toBeVisible();
    await expect(page.getByTestId('linha-lista-comentarios').first()).toHaveAttribute('data-id', par!.ls[0]!.id);
    await page.keyboard.press('Escape');

    // Atores: a estrutura da tela confere com a conta feita aqui (200 atores, cinco países); o Painel escolhe um ator
    const infoGrande: Record<string, InfoAtor> = Object.fromEntries(nomesGrande.map(([nome], i) => [nome, { pais: PAISES_GRANDE[i % PAISES_GRANDE.length]!, marca: 'sugestão' as const }]));
    const originalGrande = estruturaEsperada(dados.linhas, infoGrande);
    expect(originalGrande.length).toBeGreaterThanOrEqual(2);
    await page.getByRole('tab', { name: 'Painel', exact: true }).click();
    const chips = page.getByTestId('painel-atores').getByRole('button');
    await expect(chips.first()).toBeVisible();
    const alvoAtor = (await chips.last().getAttribute('title'))!;
    await chips.last().click();
    const ja = janela(page, 'atores');
    await expect(ja.getByTestId('atores-tabela')).toBeVisible();
    const linhaAtor = ja.locator(`tr[data-ator="${alvoAtor}"]`);
    await expect(linhaAtor).toHaveAttribute('aria-current', 'true');
    await expect(linhaAtor).toBeFocused();
    await expect(linhaAtor).toBeInViewport();
    expect(await estruturaDaTela(ja)).toEqual(originalGrande);

    // corrigir o país desse ator: a janela muda na hora (a captura leva o formulário aberto)
    const paisAtual = infoGrande[alvoAtor]!.pais;
    const paisNovo = paisAtual === 'Hungria' ? 'Itália' : 'Hungria';
    await botaoEditar(ja, alvoAtor).click();
    const formG = formulario(ja);
    await expect(formG.getByLabel('País', { exact: true })).toHaveValue(paisAtual);
    await formG.getByLabel('País', { exact: true }).fill(paisNovo);
    await page.waitForTimeout(300);
    await page.screenshot({ path: test.info().outputPath('atores.png') });
    tempos['Atores: corrigir o país de um ator (até a janela mudar)'] = await page.evaluate(
      async ({ ator, pais }) => {
        const salvar = document.querySelector<HTMLButtonElement>('[data-testid=atores-form] button[type=submit]')!;
        const pronto = () => {
          const tr = document.querySelector(`tr[data-ator="${ator}"]`);
          if (!tr || tr.getAttribute('data-marca') !== 'corrigido') return false;
          let p = tr.previousElementSibling;
          while (p && p.getAttribute('data-testid') !== 'atores-pais') p = p.previousElementSibling;
          return p?.getAttribute('data-pais') === pais;
        };
        const t0 = performance.now();
        salvar.click();
        while (!pronto()) {
          if (performance.now() - t0 > 20_000) throw new Error('a janela não mudou');
          await new Promise((r) => requestAnimationFrame(() => r(null)));
        }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
        return performance.now() - t0;
      },
      { ator: alvoAtor, pais: paisNovo },
    );
    const corrigidaGrande = estruturaEsperada(dados.linhas, { ...infoGrande, [alvoAtor]: { pais: paisNovo, marca: 'corrigido' } });
    expect(await estruturaDaTela(ja)).toEqual(corrigidaGrande);
    // Ctrl+Z: volta, como um passo só
    tempos['Atores: Ctrl+Z (até a janela voltar)'] = await page.evaluate(
      async ({ ator, pais }) => {
        const pronto = () => {
          const tr = document.querySelector(`tr[data-ator="${ator}"]`);
          if (!tr || tr.getAttribute('data-marca') !== 'sugestão') return false;
          let p = tr.previousElementSibling;
          while (p && p.getAttribute('data-testid') !== 'atores-pais') p = p.previousElementSibling;
          return p?.getAttribute('data-pais') === pais;
        };
        const t0 = performance.now();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
        while (!pronto()) {
          if (performance.now() - t0 > 20_000) throw new Error('a janela não voltou');
          await new Promise((r) => requestAnimationFrame(() => r(null)));
        }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
        return performance.now() - t0;
      },
      { ator: alvoAtor, pais: paisAtual },
    );
    expect(await estruturaDaTela(ja)).toEqual(originalGrande);
    // o país abre os comentários da união dos atores dele
    const primeiroPais = originalGrande[0]!.pais;
    const doPrimeiro = new Set(dados.linhas.filter((l) => l.atores.some((a) => infoGrande[a]?.pais === primeiroPais)).map(chave));
    await ja.getByRole('button', { name: `Ver os comentários do país ${primeiroPais}`, exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(plural(doPrimeiro.size));
    await page.keyboard.press('Escape');

    const resumo = Object.fromEntries(Object.entries(tempos).map(([k, v]) => [`${k} (ms)`, Math.round(v)]));
    console.log('TEMPOS DAS JANELAS LATERAIS:', JSON.stringify(resumo));
    for (const [, , nome] of janelas) conferirTempo(nome, tempos[nome]!, 1000);
    // cada troca de recorte, em até 300 ms
    for (const [k, v] of Object.entries(tempos)) if (/recorte|os dois|R17/.test(k) && !k.startsWith('abrir')) conferirTempo(k, v, 300);
    // Vídeo, Juntos e Atores: abrir a janela e abrir a lista de um clique, em até 1 s
    for (const [k, v] of Object.entries(tempos)) if (/^(Vídeo|Juntos|Atores)/.test(k) && !/corrigir|Ctrl\+Z/.test(k)) conferirTempo(k, v, 1000);
    // corrigir um ator e desfazer gravam no banco (o disco D: é um USB lento, e a gravação varia de 0,3 a 1,2 s): folga de 3 s; a janela em si repinta em milissegundos
    for (const [k, v] of Object.entries(tempos)) if (/corrigir|Ctrl\+Z/.test(k)) conferirTempo(k, v, 3000);
  } finally {
    await app.close();
  }
});
