import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { CodigoInfo, GrupoResumo, LinhaTabela } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar, pacoteFicticio, pacoteGrande, pastaTemporaria } from './ajuda';
import { conferirTempo } from './tempo';

// Painel (Tarefa 5) com o preload real: os números dos cartões e dos quadros conferidos contra uma conta feita aqui, só
// com as linhas e o livro (sem usar o núcleo de análise); cliques (lista, Revisão, Tabelas e gráficos, Atores); o recorte;
// o PNG de um quadro de verdade; e os tempos com o projeto sintético grande (primeira tela e troca de recorte).

type Dados = { linhas: LinhaTabela[]; livro: CodigoInfo[]; grupos: GrupoResumo[] };
type Recorte = { video: 'ambos' | 'L' | 'E'; comR17: boolean };

const f = (x: number) => x.toLocaleString('pt-BR');
const pct1 = (n: number, base: number) => (base > 0 ? `${((n / base) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : 'sem dados');

async function lerDados(page: Page): Promise<Dados> {
  return page.evaluate(async () => ({
    linhas: (await window.sistemica.tabela.obter()) as LinhaTabela[],
    livro: (await window.sistemica.livro.obter()) as CodigoInfo[],
    grupos: (await window.sistemica.verificar.grupos()) as GrupoResumo[],
  }));
}

/** A conta do Painel feita direto das linhas e do livro (categoria = código ativo que não é SEM; sem esquema). */
function conta({ linhas, livro }: Dados, r: Recorte) {
  const ativos = new Map(livro.filter((c) => c.ativo && c.id !== 'SEM').map((c) => [c.id, c]));
  const codigosDe = (l: LinhaTabela) => new Set(l.codigos.filter((a) => ativos.has(a.codigo) && (r.comR17 || a.camada !== 'r17')).map((a) => a.codigo));
  const base = { L: linhas.filter((l) => l.video === 'L').length, E: linhas.filter((l) => l.video === 'E').length };
  const doRecorte = linhas.filter((l) => r.video === 'ambos' || l.video === r.video);
  const comCategoria = (l: LinhaTabela, conjunto: Set<string>) => [...codigosDe(l)].some((c) => conjunto.has(c));
  const porVideo = (v: 'L' | 'E', conjunto: Set<string>) => linhas.filter((l) => l.video === v && comCategoria(l, conjunto)).length;
  const nasDuas = [...ativos.keys()].filter((c) => (['L', 'E'] as const).every((v) => porVideo(v, new Set([c])) * 100 >= 2 * base[v]));
  return {
    ativos,
    base,
    total: doRecorte.length,
    L: doRecorte.filter((l) => l.video === 'L').length,
    E: doRecorte.filter((l) => l.video === 'E').length,
    comTema: doRecorte.filter((l) => codigosDe(l).size > 0).length,
    nasDuas: nasDuas.length,
    categorias: ativos.size,
    comMomento: doRecorte.filter((l) => l.momentosSeg.length > 0).length,
    comGrupo: doRecorte.filter((l) => l.grupos.length > 0),
    superDe: (nome: string) => new Set([...ativos.values()].filter((c) => c.supercategoria === nome).map((c) => c.id)),
    porVideo,
    // comentários do recorte e do vídeo com ao menos uma categoria do conjunto
    ids: (v: 'L' | 'E', conjunto: Set<string>) => doRecorte.filter((l) => l.video === v && comCategoria(l, conjunto)).map((l) => l.id),
  };
}

const cartao = (page: Page, id: string) => page.getByTestId(`cartao-painel-${id}`);
const quadro = (page: Page, titulo: string) => page.getByRole('region', { name: titulo, exact: true });
const mudarVideo = (page: Page, rotulo: 'Os dois vídeos' | 'Laje' | 'Eduardo') =>
  page.getByTestId('barra-recorte').locator('label', { hasText: rotulo }).click();

async function abrirPainel(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'Painel', exact: true }).click();
  await expect(page.getByTestId('painel')).toBeVisible();
  await expect(cartao(page, 'comentarios')).toBeVisible();
}

async function abrir(opcoes: { pacote: string; exportarPara?: string }): Promise<{ app: ElectronApplication; page: Page }> {
  const { app, page } = await lancar(opcoes);
  await entrarNoProjeto(page, 'Pesquisador Teste');
  await expect(page.getByTestId('grade')).toBeVisible();
  return { app, page };
}

test('Painel com o projeto fictício: números dos cartões e dos quadros, recorte, cliques e atalhos', async () => {
  const { app, page } = await abrir({ pacote: await pacoteFicticio() });
  try {
    const dados = await lerDados(page);
    await abrirPainel(page);

    // ---- cartões, os dois vídeos, com R17 (padrão) ----
    const c = conta(dados, { video: 'ambos', comR17: true });
    expect(c.total).toBeGreaterThan(0);
    await expect(cartao(page, 'comentarios').getByTestId('valor')).toHaveText(f(c.total));
    await expect(cartao(page, 'comentarios').getByTestId('legenda')).toContainText(`Laje ${f(c.L)} · Eduardo ${f(c.E)}`);
    await expect(cartao(page, 'tema').getByTestId('valor')).toHaveText(`${Math.round((c.comTema / c.total) * 100)}%`);
    await expect(cartao(page, 'tema').getByTestId('legenda')).toHaveText('os demais não têm categoria do livro');
    await expect(cartao(page, 'duas').getByTestId('valor')).toHaveText(`${c.nasDuas} de ${c.categorias}`);
    await expect(cartao(page, 'momento').getByTestId('valor')).toHaveText(f(c.comMomento));
    const revisados = c.comGrupo.filter((l) => ['confiavel', 'nao_confiavel', 'analisado'].includes(l.estado)).length;
    await expect(cartao(page, 'revisao').getByTestId('valor')).toHaveText(c.comGrupo.length === 0 ? 'sem dados' : `${Math.round((revisados / c.comGrupo.length) * 100)}%`);
    const duvidas = dados.grupos.find((g) => g.id === 'duvidas')!.membros;
    await expect(cartao(page, 'revisao').getByTestId('legenda')).toContainText(`${f(duvidas)} ${duvidas === 1 ? 'dúvida' : 'dúvidas'} e 9 perguntas abertas`);

    // o "i" das duas audiências explica a regra e que ela segue o R17
    await cartao(page, 'duas').getByRole('button', { name: 'Explicação' }).click();
    await expect(page.getByRole('tooltip')).toContainText('2%');
    await expect(page.getByRole('tooltip')).toContainText('R17');
    await page.keyboard.press('Escape');

    // todo quadro tem o seu "i"
    for (const t of ['Supercategorias', 'Posição em relação ao vídeo', 'Categorias com mais incidência', 'Estado da revisão', 'Atores mais citados', 'Verificar']) {
      await expect(quadro(page, t).getByRole('button', { name: 'Explicação' })).toBeVisible();
    }

    // ---- Supercategorias: a primeira barra de Laje confere com a conta feita aqui ----
    const marcaL = quadro(page, 'Supercategorias').getByRole('button', { name: /, Laje: / }).first();
    const rotulo = (await marcaL.getAttribute('aria-label'))!;
    const m = /^(.*), Laje: (.*) \((\d[\d.]*) comentários?\)$/.exec(rotulo)!;
    expect(m).not.toBeNull();
    const nomeSuper = m[1]!;
    const nL = c.ids('L', c.superDe(nomeSuper)).length;
    expect(m[2]).toBe(pct1(nL, c.base.L));
    expect(m[3]).toBe(f(nL));

    // clicar na barra abre a lista dos comentários dessa supercategoria no Laje; a Ficha segue a fila da lista
    await marcaL.click();
    await expect(page.getByTestId('painel-lista')).toBeVisible();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(`${nL} ${nL === 1 ? 'comentário' : 'comentários'}`);
    const idsLista = c.ids('L', c.superDe(nomeSuper));
    await expect(page.getByTestId('linha-lista-comentarios').first()).toHaveAttribute('data-id', idsLista[0]!);
    if (idsLista.length >= 2) {
      await page.getByTestId('linha-lista-comentarios').first().getByRole('button', { name: /^Abrir a ficha de/ }).click();
      await expect(page.getByTestId('ficha-id')).toHaveText(`Laje · ${idsLista[0]}`);
      await page.getByRole('button', { name: /Próximo da fila/ }).click();
      await expect(page.getByTestId('ficha-id')).toHaveText(`Laje · ${idsLista[1]}`);
      await page.getByRole('tab', { name: 'Painel', exact: true }).click();
    }

    // posição: clicar num trecho da barra de Laje abre a lista de posição do vídeo
    const posL = quadro(page, 'Posição em relação ao vídeo').getByRole('button', { name: /^Laje, alinhado: / });
    const nA = dados.linhas.filter((l) => l.video === 'L' && l.posicao === 'A').length;
    await posL.click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(`${nA} ${nA === 1 ? 'comentário' : 'comentários'}`);
    await page.getByRole('button', { name: 'Fechar lista' }).click();
    await expect(page.getByTestId('painel-lista')).toHaveCount(0);

    // ---- Categorias com mais incidência: no máximo 12 ----
    const categorias = quadro(page, 'Categorias com mais incidência').getByRole('button', { name: /, Laje: / });
    expect(await categorias.count()).toBe(Math.min(12, c.categorias));

    // ---- recorte: Laje ----
    await mudarVideo(page, 'Laje');
    const l = conta(dados, { video: 'L', comR17: true });
    await expect(cartao(page, 'comentarios').getByTestId('valor')).toHaveText(f(l.total));
    await expect(cartao(page, 'comentarios').getByTestId('legenda')).toContainText('Eduardo 0');
    // temas nas duas audiências usa sempre os dois vídeos
    await expect(cartao(page, 'duas').getByTestId('valor')).toHaveText(`${c.nasDuas} de ${c.categorias}`);
    // Eduardo sem base no recorte: "sem dados", nunca NaN
    await expect(quadro(page, 'Supercategorias').getByRole('button', { name: /, Eduardo: sem dados/ }).first()).toBeVisible();
    expect(await page.getByTestId('painel').innerText()).not.toMatch(/NaN|Infinity|undefined/);

    // ---- recorte: sem R17 ----
    await mudarVideo(page, 'Os dois vídeos');
    await page.getByTestId('barra-recorte').getByLabel('Com R17').uncheck();
    const s = conta(dados, { video: 'ambos', comR17: false });
    await expect(cartao(page, 'duas').getByTestId('valor')).toHaveText(`${s.nasDuas} de ${s.categorias}`);
    await expect(cartao(page, 'tema').getByTestId('valor')).toHaveText(`${Math.round((s.comTema / s.total) * 100)}%`);
    await page.getByTestId('barra-recorte').getByLabel('Com R17').check();
    await expect(cartao(page, 'duas').getByTestId('valor')).toHaveText(`${c.nasDuas} de ${c.categorias}`);

    // ---- atalhos ----
    await quadro(page, 'Categorias com mais incidência').getByRole('button', { name: 'Ver todas' }).click();
    await expect(page.getByRole('tab', { name: 'Tabelas e gráficos' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: 'Painel', exact: true }).click();

    await quadro(page, 'Estado da revisão').getByRole('button', { name: 'Ir para a revisão' }).click();
    await expect(page.getByRole('tab', { name: 'Revisão' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: 'Painel', exact: true }).click();

    // Verificar: um atalho por grupo; o grupo chega escolhido na Revisão
    const grupo = dados.grupos.find((g) => g.id === 'r10-h4')!;
    await expect(page.getByTestId('painel-verificar-lista').getByRole('button')).toHaveCount(dados.grupos.length);
    await page.getByTestId('verificar-r10-h4').click();
    await expect(page.getByRole('tab', { name: 'Revisão' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('chip-r10-h4')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('painel-verificar')).toContainText(grupo.titulo);
    await page.getByRole('tab', { name: 'Painel', exact: true }).click();

    // Atores: no máximo 8; clicar abre a janela Atores
    const atores = page.getByTestId('painel-atores').getByRole('button');
    const nAtores = await atores.count();
    expect(nAtores).toBeGreaterThan(0);
    expect(nAtores).toBeLessThanOrEqual(8);
    await atores.first().click();
    await expect(page.getByRole('button', { name: 'Atores', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 1, name: 'Atores citados' })).toBeVisible();
  } finally {
    await app.close();
  }
});

test('Painel: exportar um quadro de verdade em PNG com o recorte em Laje (arquivo válido; o recorte está no arquivo)', async () => {
  const pasta = pastaTemporaria('sistemica-e2e-painel-png-');
  const { app, page } = await abrir({ pacote: await pacoteFicticio(), exportarPara: pasta });
  try {
    await abrirPainel(page);
    // recorte em Laje antes de exportar: o título e o rodapé do arquivo levam o recorte
    await mudarVideo(page, 'Laje');
    await expect(cartao(page, 'comentarios').getByTestId('legenda')).toContainText('Eduardo 0');
    await quadro(page, 'Supercategorias').getByRole('button', { name: 'Exportar Supercategorias em PNG' }).click();
    await expect(page.getByText('Exportado: Supercategorias (PNG).')).toBeVisible();
    const arquivos = readdirSync(pasta);
    expect(arquivos).toHaveLength(1);
    expect(arquivos[0]).toMatch(/Supercategorias\.png$/);
    const caminho = join(pasta, arquivos[0]!);
    const png = readFileSync(caminho);
    mkdirSync(test.info().outputDir, { recursive: true });
    writeFileSync(test.info().outputPath('painel-supercategorias.png'), png);
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(png.subarray(12, 16).toString('latin1')).toBe('IHDR');
    expect(png.readUInt32BE(16)).toBeGreaterThan(300);
    expect(png.readUInt32BE(20)).toBeGreaterThan(200);

    // relido pelo nativeImage: as barras são só as de Laje (o azul); o laranja de Eduardo fica só no quadradinho da legenda
    const cores = await app.evaluate(({ nativeImage }, p) => {
      const bmp = nativeImage.createFromPath(p).toBitmap(); // BGRA
      let azul = 0;
      let laranja = 0;
      for (let i = 0; i < bmp.length; i += 4) {
        const [b, g, r] = [bmp[i]!, bmp[i + 1]!, bmp[i + 2]!];
        if (Math.abs(r - 0x2f) < 6 && Math.abs(g - 0x6f) < 6 && Math.abs(b - 0xb3) < 6) azul++;
        if (Math.abs(r - 0xb3) < 6 && Math.abs(g - 0x56) < 6 && Math.abs(b - 0x2f) < 6) laranja++;
      }
      return { azul, laranja };
    }, caminho);
    console.log('PNG sob Laje (pixels):', JSON.stringify(cores));
    expect(cores.azul).toBeGreaterThan(100);
    expect(cores.laranja * 5).toBeLessThan(cores.azul);

    // o texto do título e do rodapé no PNG é desenhado em pixels e não dá para ler; o mesmo quadro exportado em csv passa
    // pela mesma moldura (`molduraDaExportacao`) e traz o recorte como texto
    await quadro(page, 'Supercategorias').getByRole('button', { name: 'Exportar Supercategorias em csv' }).click();
    await expect(page.getByText('Exportado: Supercategorias (csv).')).toBeVisible();
    const csv = readdirSync(pasta).find((a) => a.endsWith('.csv'))!;
    const texto = readFileSync(join(pasta, csv), 'utf8');
    expect(texto).toMatch(/Supercategorias — Laje, com R17, /);
    expect(texto).toMatch(/Recorte: Laje, com R17, /);
    expect(texto).not.toMatch(/os dois vídeos/);
  } finally {
    await app.close();
  }
});

/** Clica e espera o efeito pintado (dois quadros), devolvendo os milissegundos; `espera` é o texto que o valor do cartão passa a ter. */
async function medir(page: Page, alvo: { seletor?: string; tab?: string }, espera: { seletor: string; texto?: string } | { seletor: string; texto?: string }[]): Promise<number> {
  return page.evaluate(
    async ({ alvo: a, espera }) => {
      const esperas = Array.isArray(espera) ? espera : [espera];
      const botao = a.tab
        ? ([...document.querySelectorAll<HTMLElement>('[role=tab]')].find((b) => b.textContent === a.tab) ?? null)
        : document.querySelector<HTMLElement>(a.seletor!);
      if (!botao) throw new Error('alvo do clique não encontrado');
      const t0 = performance.now();
      botao.click();
      const pronto = () => {
        return esperas.every((e) => {
          const el = document.querySelector(e.seletor);
          return el !== null && (e.texto === undefined || el.textContent === e.texto);
        });
      };
      while (!pronto()) {
        if (performance.now() - t0 > 20_000) throw new Error('o Painel não ficou pronto');
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      return performance.now() - t0;
    },
    { alvo, espera },
  );
}

test('Painel com o projeto sintético grande: primeira tela em até 1 s e troca de recorte em até 300 ms', async () => {
  test.setTimeout(600_000);
  const { app, page } = await abrir({ pacote: await pacoteGrande() });
  try {
    const dados = await lerDados(page);
    expect(dados.linhas.length).toBe(4335);

    // primeira vez no Painel (a Tabela mestre já carregou as linhas; o índice é feito agora)
    const primeira = await medir(page, { tab: 'Painel' }, { seletor: 'section[aria-label="Supercategorias"] svg.grafico-svg' });
    await expect(cartao(page, 'comentarios').getByTestId('valor')).toHaveText('4.335');
    const c = conta(dados, { video: 'ambos', comR17: true });
    await expect(cartao(page, 'duas').getByTestId('valor')).toHaveText(`${c.nasDuas} de ${c.categorias}`);
    expect(c.categorias).toBe(33);
    await expect(cartao(page, 'tema').getByTestId('valor')).toHaveText(`${Math.round((c.comTema / c.total) * 100)}%`);
    await expect(page.getByTestId('painel-verificar-lista').getByRole('button').first()).toBeVisible();

    // captura para o relatório
    // (a janela cresce só para a foto: o Painel inteiro cabe, sem a faixa do convite das cópias)
    const agoraNao = page.getByRole('button', { name: 'Agora não' });
    if (await agoraNao.isVisible()) await agoraNao.click();
    const janela = await app.browserWindow(page);
    await janela.evaluate((w) => w.setContentSize(1440, 1250));
    await page.waitForTimeout(500);
    mkdirSync(test.info().outputDir, { recursive: true });
    await page.screenshot({ path: test.info().outputPath('painel.png') });
    await janela.evaluate((w) => w.setContentSize(1440, 900));

    // troca de recorte (cada recorte novo constrói o índice; os já vistos voltam do cache)
    const L = conta(dados, { video: 'L', comR17: true });
    const E = conta(dados, { video: 'E', comR17: true });
    const valor = '[data-testid=cartao-painel-comentarios] [data-testid=valor]';
    const radio = (v: string) => `[data-testid=barra-recorte] input[type=radio][value=${v}]`;
    const tempos: Record<string, number> = {};
    tempos['Laje'] = await medir(page, { seletor: radio('L') }, { seletor: valor, texto: f(L.total) });
    tempos['Eduardo'] = await medir(page, { seletor: radio('E') }, { seletor: valor, texto: f(E.total) });
    tempos['os dois'] = await medir(page, { seletor: radio('ambos') }, { seletor: valor, texto: f(c.total) });
    // as trocas de R17 esperam os textos novos dos cartões de tema (o que só muda com o índice refeito), e o teste
    // confere que pelo menos um deles muda de verdade, para a medida não ser vazia
    const s = conta(dados, { video: 'ambos', comR17: false });
    const duas = (x: { nasDuas: number; categorias: number }) => `${x.nasDuas} de ${x.categorias}`;
    const tema = (x: { comTema: number; total: number }) => `${Math.round((x.comTema / x.total) * 100)}%`;
    expect(duas(s) !== duas(c) || tema(s) !== tema(c), 'sem R17 muda ao menos um cartão de tema').toBe(true);
    const esperaDe = (x: typeof c) => [
      { seletor: '[data-testid=cartao-painel-duas] [data-testid=valor]', texto: duas(x) },
      { seletor: '[data-testid=cartao-painel-tema] [data-testid=valor]', texto: tema(x) },
    ];
    const caixaR17 = '[data-testid=barra-recorte] input[type=checkbox]';
    tempos['sem R17'] = await medir(page, { seletor: caixaR17 }, esperaDe(s));
    tempos['com R17 (de volta)'] = await medir(page, { seletor: caixaR17 }, esperaDe(c));

    // a maior categoria no Laje: a lista abre depressa e tem o número certo de comentários
    const marca = quadro(page, 'Categorias com mais incidência').getByRole('button', { name: /, Laje: / }).first();
    const rotuloCat = (await marca.getAttribute('aria-label'))!;
    const nCat = Number(/\((\d[\d.]*) comentários?\)$/.exec(rotuloCat)![1]!.replace(/\./g, ''));
    const t0 = Date.now();
    await marca.click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(`${f(nCat)} ${nCat === 1 ? 'comentário' : 'comentários'}`);
    tempos['abrir a lista da maior categoria (Playwright, inclui espera)'] = Date.now() - t0;

    const resumo = { 'primeira tela (ms)': Math.round(primeira), ...Object.fromEntries(Object.entries(tempos).map(([k, v]) => [`${k} (ms)`, Math.round(v)])) };
    console.log('TEMPOS DO PAINEL:', JSON.stringify(resumo));
    conferirTempo('primeira tela', primeira, 1000);
    for (const k of ['Laje', 'Eduardo', 'os dois', 'sem R17', 'com R17 (de volta)']) conferirTempo(k, tempos[k]!, 300);
  } finally {
    await app.close();
  }
});
