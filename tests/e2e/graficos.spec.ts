import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { CodigoInfo, LinhaTabela } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar, pacoteFicticio, pacoteGrande, pastaTemporaria } from './ajuda';
import { conferirTempo } from './tempo';

// Tabelas e gráficos (Tarefa 6) com o preload real: a tabela categoria × vídeo conferida contra uma conta feita aqui, só
// com as linhas e o livro (sem usar o núcleo de análise); o xlsx exportado relido com ExcelJS (cabeçalho, linhas, base e
// rodapé com o recorte); as nove análises, cada uma com "i", exportação e lista de comentários; o Review Focus 4 (o texto
// `<img src=x onerror=alert(1)>` e `javascript:` aparece como texto e nada executa); e os tempos com o projeto sintético
// grande (cada análise desenhada em até 1 s).

type Dados = { linhas: LinhaTabela[]; livro: CodigoInfo[] };
type Recorte = { video: 'ambos' | 'L' | 'E'; comR17: boolean };

const f = (x: number) => x.toLocaleString('pt-BR');
const comentariosDe = (n: number) => `${f(n)} ${n === 1 ? 'comentário' : 'comentários'}`;
const um = (n: number) => Math.round(n * 10) / 10;

async function lerDados(page: Page): Promise<Dados> {
  return page.evaluate(async () => ({
    linhas: (await window.sistemica.tabela.obter()) as LinhaTabela[],
    livro: (await window.sistemica.livro.obter()) as CodigoInfo[],
  }));
}

/** A conta categoria × vídeo feita direto das linhas e do livro (categoria = código ativo que não é SEM; sem esquema). */
function contaCategorias({ linhas, livro }: Dados, r: Recorte) {
  const ativos = livro.filter((c) => c.ativo && c.id !== 'SEM').sort((a, b) => a.ordem - b.ordem || (a.id < b.id ? -1 : 1));
  const tem = (l: LinhaTabela, id: string) => l.codigos.some((a) => a.codigo === id && (r.comR17 || a.camada !== 'r17'));
  const dentro = (v: 'L' | 'E') => r.video === 'ambos' || r.video === v;
  const base = { L: dentro('L') ? linhas.filter((l) => l.video === 'L').length : 0, E: dentro('E') ? linhas.filter((l) => l.video === 'E').length : 0 };
  return {
    ativos,
    base,
    linhas: ativos.map((c) => {
      const L = dentro('L') ? linhas.filter((l) => l.video === 'L' && tem(l, c.id)).length : 0;
      const E = dentro('E') ? linhas.filter((l) => l.video === 'E' && tem(l, c.id)).length : 0;
      return { id: c.id, nome: c.nome, L, E };
    }),
  };
}

const quadro = (page: Page, titulo: string) => page.getByRole('region', { name: titulo, exact: true });
const indice = (page: Page, id: string) => page.getByTestId(`indice-${id}`);
const mudarVideo = (page: Page, rotulo: 'Os dois vídeos' | 'Laje' | 'Eduardo') => page.getByTestId('barra-recorte').locator('label', { hasText: rotulo }).click();

async function abrirAba(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'Tabelas e gráficos', exact: true }).click();
  await expect(page.getByTestId('tabelas-graficos')).toBeVisible();
  await expect(page.getByTestId('tg-tabela')).toBeVisible();
}

async function abrir(opcoes: { pacote: string; exportarPara?: string }): Promise<{ app: ElectronApplication; page: Page }> {
  const { app, page } = await lancar(opcoes);
  await entrarNoProjeto(page, 'Pesquisador Teste');
  await expect(page.getByTestId('grade')).toBeVisible();
  return { app, page };
}

/** O que a tabela mostra: por linha, o nome e, por coluna, o número e a porcentagem (texto). */
async function lerTabela(page: Page): Promise<{ cab: string[]; linhas: { nome: string; cel: { n: string; pct: string }[] }[]; rodape: { nome: string; cel: { n: string; pct: string }[] } | null }> {
  return page.getByTestId('tg-tabela').evaluate((t) => {
    const linha = (tr: Element) => ({
      nome: tr.querySelector('th')!.textContent ?? '',
      cel: [...tr.querySelectorAll('td')].map((td) => ({ n: td.querySelector('.tg-celula')?.textContent ?? '', pct: td.querySelector('.tg-pct')?.textContent ?? '' })),
    });
    const rodape = t.querySelector('tfoot tr');
    return {
      cab: [...t.querySelectorAll('thead th')].map((th) => th.textContent ?? ''),
      linhas: [...t.querySelectorAll('tbody tr')].map(linha),
      rodape: rodape ? linha(rodape) : null,
    };
  });
}

/** Exporta o quadro no formato e devolve o caminho do arquivo gravado (apagado antes, para não ler um velho). */
async function exportar(page: Page, pasta: string, titulo: string, formato: 'xlsx' | 'csv' | 'png'): Promise<string> {
  for (const a of readdirSync(pasta)) if (a.includes(titulo)) rmSync(join(pasta, a), { force: true });
  await quadro(page, titulo).getByRole('button', { name: `Exportar ${titulo} em ${formato === 'png' ? 'PNG' : formato}` }).click();
  const achar = () => readdirSync(pasta).find((a) => a.includes(titulo) && a.endsWith(`.${formato}`));
  await expect.poll(achar, { message: `arquivo ${formato} de ${titulo}` }).toBeTruthy();
  await expect(page.getByText(`Exportado: ${titulo} (${formato === 'png' ? 'PNG' : formato}).`).first()).toBeVisible();
  return join(pasta, achar()!);
}

async function lerXlsx(caminho: string): Promise<{ nome: string; linhas: unknown[][] }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(caminho);
  const ws = wb.worksheets[0]!;
  const linhas: unknown[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => linhas.push((row.values as unknown[]).slice(1)));
  return { nome: ws.name, linhas };
}

/** Os alertas de verdade (stub de `window.alert`) e os diálogos que a página abriu. */
async function vigiarAlertas(page: Page): Promise<() => Promise<number>> {
  let dialogos = 0;
  page.on('dialog', (d) => {
    dialogos++;
    void d.dismiss();
  });
  await page.evaluate(() => {
    (window as unknown as { __alertas: number }).__alertas = 0;
    window.alert = () => {
      (window as unknown as { __alertas: number }).__alertas++;
    };
  });
  return async () => dialogos + (await page.evaluate(() => (window as unknown as { __alertas: number }).__alertas));
}

test('Tabelas e gráficos com o projeto fictício: categoria × vídeo conferida, xlsx e csv relidos, recorte e Review Focus 4', async () => {
  const pasta = pastaTemporaria('sistemica-e2e-graficos-');
  const { app, page } = await abrir({ pacote: await pacoteFicticio(), exportarPara: pasta });
  try {
    const dados = await lerDados(page);
    const alertas = await vigiarAlertas(page);

    // "Ver todas" do Painel abre esta aba, com a análise de categorias na frente
    await page.getByRole('tab', { name: 'Painel', exact: true }).click();
    await quadro(page, 'Categorias com mais incidência').getByRole('button', { name: 'Ver todas' }).click();
    await expect(page.getByRole('tab', { name: 'Tabelas e gráficos' })).toHaveAttribute('aria-selected', 'true');
    await expect(indice(page, 'categoria-video')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('tg-tabela')).toBeVisible();
    await expect(quadro(page, 'Categoria × vídeo').getByRole('button', { name: 'Explicação' })).toBeVisible();

    // ---- a tabela na tela confere com a conta feita aqui ----
    const c = contaCategorias(dados, { video: 'ambos', comR17: true });
    expect(c.linhas.length).toBeGreaterThan(5);
    const tela = await lerTabela(page);
    expect(tela.cab).toEqual(['Categoria', 'Laje', 'Eduardo', 'Os dois']);
    expect(tela.linhas.map((l) => l.nome)).toEqual(c.linhas.map((l) => l.nome));
    c.linhas.forEach((l, i) => {
      expect(tela.linhas[i]!.cel.map((x) => x.n), l.nome).toEqual([f(l.L), f(l.E), f(l.L + l.E)]);
      const p = (n: number, b: number) => (b > 0 ? `${((n / b) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : 'sem dados');
      expect(tela.linhas[i]!.cel.map((x) => x.pct), l.nome).toEqual([p(l.L, c.base.L), p(l.E, c.base.E), p(l.L + l.E, c.base.L + c.base.E)]);
    });
    expect(tela.rodape!.nome).toBe('Todos os comentários do recorte');
    expect(tela.rodape!.cel.map((x) => x.n)).toEqual([f(c.base.L), f(c.base.E), f(c.base.L + c.base.E)]);
    expect(await page.getByTestId('tabelas-graficos').innerText()).not.toMatch(/NaN|Infinity|undefined/);

    // clicar num número abre a lista com o mesmo número de comentários, na ordem das linhas; a Ficha segue a fila
    const comLaje = c.linhas.find((l) => l.L >= 2)!;
    await page.getByRole('button', { name: `${comLaje.nome}, Laje: ${comentariosDe(comLaje.L)}`, exact: true }).click();
    await expect(page.getByTestId('tg-lista')).toBeVisible();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(comentariosDe(comLaje.L));
    const esperados = dados.linhas.filter((l) => l.video === 'L' && l.codigos.some((a) => a.codigo === comLaje.id)).map((l) => l.id);
    await expect(page.getByTestId('linha-lista-comentarios').first()).toHaveAttribute('data-id', esperados[0]!);
    await page.getByTestId('linha-lista-comentarios').first().getByRole('button', { name: /^Abrir a ficha de/ }).click();
    await expect(page.getByTestId('ficha-id')).toHaveText(`Laje · ${esperados[0]}`);
    await page.getByRole('button', { name: /Próximo da fila/ }).click();
    await expect(page.getByTestId('ficha-id')).toHaveText(`Laje · ${esperados[1]}`);
    await page.getByRole('tab', { name: 'Tabelas e gráficos', exact: true }).click();
    await expect(page.getByTestId('tg-tabela')).toBeVisible();
    // o nome da linha abre os comentários dos dois vídeos
    await page.getByRole('button', { name: `Ver os comentários de ${comLaje.nome}`, exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(comentariosDe(comLaje.L + comLaje.E));
    await page.getByRole('button', { name: 'Fechar lista' }).click();
    await expect(page.getByTestId('tg-lista')).toHaveCount(0);

    // ---- xlsx: título, cabeçalho, uma linha por categoria, a base e o rodapé com o recorte ----
    const xlsx = await lerXlsx(await exportar(page, pasta, 'Categoria × vídeo', 'xlsx'));
    expect(xlsx.linhas[0]).toHaveLength(1);
    expect(xlsx.linhas[0]![0]).toMatch(/^Categoria × vídeo — os dois vídeos, com R17, sem esquema, /);
    expect(xlsx.linhas[1]).toEqual(['Categoria', 'Laje', 'Laje (%)', 'Eduardo', 'Eduardo (%)', 'Os dois', 'Os dois (%)']);
    const pctX = (n: number, b: number) => (b > 0 ? um((n / b) * 100) : 'sem dados');
    c.linhas.forEach((l, i) => {
      expect(xlsx.linhas[2 + i], l.nome).toEqual([l.nome, l.L, pctX(l.L, c.base.L), l.E, pctX(l.E, c.base.E), l.L + l.E, pctX(l.L + l.E, c.base.L + c.base.E)]);
    });
    const n = c.linhas.length;
    expect(xlsx.linhas[2 + n]).toEqual(['Todos os comentários do recorte', c.base.L, 100, c.base.E, 100, c.base.L + c.base.E, 100]);
    expect(xlsx.linhas).toHaveLength(2 + n + 2);
    expect(xlsx.linhas[3 + n]![0]).toMatch(/^Recorte: os dois vídeos, com R17, sem esquema, /);
    expect(xlsx.linhas[3 + n]![0]).toBe((xlsx.linhas[0]![0] as string).replace(/^Categoria × vídeo — /, 'Recorte: '));

    // ---- recorte em Laje: uma coluna só, e o rodapé do arquivo muda ----
    await mudarVideo(page, 'Laje');
    const l = contaCategorias(dados, { video: 'L', comR17: true });
    await expect(page.getByTestId('tg-tabela').locator('thead th')).toHaveCount(2);
    const telaL = await lerTabela(page);
    expect(telaL.cab).toEqual(['Categoria', 'Laje']);
    l.linhas.forEach((x, i) => expect(telaL.linhas[i]!.cel[0]!.n, x.nome).toBe(f(x.L)));
    const xlsxL = await lerXlsx(await exportar(page, pasta, 'Categoria × vídeo', 'xlsx'));
    expect(xlsxL.linhas[1]).toEqual(['Categoria', 'Laje', 'Laje (%)']);
    expect(xlsxL.linhas[0]![0]).toMatch(/^Categoria × vídeo — Laje, com R17, /);
    expect(xlsxL.linhas.at(-1)![0]).toMatch(/^Recorte: Laje, com R17, /);
    expect(xlsxL.linhas.at(-1)![0]).not.toMatch(/os dois vídeos/);
    await mudarVideo(page, 'Os dois vídeos');

    // ---- csv: o mesmo quadro, em texto ----
    const csv = readFileSync(await exportar(page, pasta, 'Categoria × vídeo', 'csv'));
    expect([...csv.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const linhasCsv = csv.subarray(3).toString('utf8').split('\r\n');
    expect(linhasCsv[1]).toBe('Categoria;Laje;Laje (%);Eduardo;Eduardo (%);Os dois;Os dois (%)');
    expect(linhasCsv[2]!.startsWith(`${c.linhas[0]!.nome};${c.linhas[0]!.L};`)).toBe(true);

    // ---- Review Focus 4: o texto de risco aparece como texto e nada executa ----
    const duvidaDados = c.linhas.find((x) => x.id === 'DUVIDA-DADOS')!;
    const duvidaFonte = c.linhas.find((x) => x.id === 'DUVIDA-FONTE')!;
    await page.getByRole('button', { name: `${duvidaDados.nome}, Laje: ${comentariosDe(duvidaDados.L)}`, exact: true }).click();
    const lista = page.getByTestId('tg-lista');
    await expect(lista.locator('.lista-comentarios-texto', { hasText: '<img src=x onerror=alert(1)>' })).toBeVisible();
    expect(await lista.locator('img, script, iframe').count()).toBe(0);
    await page.getByRole('button', { name: `${duvidaFonte.nome}, Laje: ${comentariosDe(duvidaFonte.L)}`, exact: true }).click();
    await expect(lista.locator('.lista-comentarios-texto', { hasText: 'javascript:alert(1)' })).toBeVisible();
    expect(await lista.locator('a[href], img').count()).toBe(0);
    // o olho abre os detalhes do comentário: o mesmo texto, só como texto
    await lista.getByRole('button', { name: /^Ver detalhes de/ }).first().click();
    await expect(page.getByTestId('detalhes-texto')).toContainText('javascript:alert(1)');
    // com a lista aberta, PNG e xlsx de verdade
    const png = readFileSync(await exportar(page, pasta, 'Categoria × vídeo', 'png'));
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(png.readUInt32BE(16)).toBeGreaterThan(400);
    await exportar(page, pasta, 'Categoria × vídeo', 'xlsx');
    expect(await page.locator('main img, main a[href^="javascript"]').count()).toBe(0);
    expect(await alertas()).toBe(0);
  } finally {
    await app.close();
  }
});

test('Tabelas e gráficos: as nove análises, cada uma com "i", exportação e lista; coocorrência, atores, origem, contagem e camadas', async () => {
  const pasta = pastaTemporaria('sistemica-e2e-graficos-todas-');
  const { app, page } = await abrir({ pacote: await pacoteFicticio(), exportarPara: pasta });
  try {
    const dados = await lerDados(page);
    const alertas = await vigiarAlertas(page);
    await abrirAba(page);

    const titulos: Record<string, { titulo: string; png: boolean }> = {
      'categoria-video': { titulo: 'Categoria × vídeo', png: true },
      'categoria-posicao': { titulo: 'Categoria × posição', png: true },
      'categoria-ironia': { titulo: 'Categoria × ironia', png: false },
      'categoria-camada': { titulo: 'Categoria × camada', png: false },
      'super-video': { titulo: 'Supercategoria × vídeo', png: true },
      coocorrencia: { titulo: 'Coocorrência de categorias', png: true },
      'atores-pais': { titulo: 'Atores por país', png: false },
      'origem-video': { titulo: 'Origem por vídeo', png: true },
      contagem: { titulo: 'Categorias por comentário', png: true },
    };
    await expect(page.getByTestId('tg-indice').getByRole('button')).toHaveCount(9);
    for (const [id, { titulo, png }] of Object.entries(titulos)) {
      await indice(page, id).click();
      await expect(indice(page, id)).toHaveAttribute('aria-current', 'true');
      const q = quadro(page, titulo);
      await expect(q).toBeVisible();
      await expect(q.getByRole('button', { name: 'Explicação' })).toBeVisible();
      await expect(q.getByRole('button', { name: `Exportar ${titulo} em xlsx` })).toBeVisible();
      await expect(q.getByRole('button', { name: `Exportar ${titulo} em csv` })).toBeVisible();
      await expect(q.getByRole('button', { name: `Exportar ${titulo} em PNG` })).toHaveCount(png ? 1 : 0);
      if (id !== 'coocorrencia') await expect(q.getByTestId('tg-tabela')).toBeVisible();
      if (png) await expect(q.locator('svg.grafico-svg').first()).toBeVisible();
      expect(await q.innerText(), titulo).not.toMatch(/NaN|Infinity|undefined/);
    }

    // ---- categoria × posição: o clique num número abre os comentários da categoria com aquela posição ----
    await indice(page, 'categoria-posicao').click();
    const ativos = dados.livro.filter((x) => x.ativo && x.id !== 'SEM');
    const doCodigo = (id: string) => dados.linhas.filter((l) => l.codigos.some((a) => a.codigo === id));
    const comPosicao = ativos.find((x) => doCodigo(x.id).filter((l) => l.posicao === 'A').length >= 1)!;
    const nA = doCodigo(comPosicao.id).filter((l) => l.posicao === 'A').length;
    await page.getByRole('button', { name: `${comPosicao.nome}, Alinhado: ${comentariosDe(nA)}`, exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(comentariosDe(nA));
    await page.getByRole('button', { name: 'Fechar lista' }).click();

    // ---- categoria × camada: sem R17, a coluna R17 zera ----
    await indice(page, 'categoria-camada').click();
    const comR17 = await lerTabela(page);
    expect(comR17.cab).toEqual(['Categoria', 'Literal', 'R17', 'Total']);
    expect(comR17.linhas.some((x) => x.cel[1]!.n !== '0')).toBe(true);
    await page.getByTestId('barra-recorte').getByLabel('Com R17').uncheck();
    await expect.poll(async () => (await lerTabela(page)).linhas.every((x) => x.cel[1]!.n === '0')).toBe(true);
    await page.getByTestId('barra-recorte').getByLabel('Com R17').check();

    // ---- coocorrência: clicar na diagonal abre os comentários da categoria; fora dela, os que têm as duas ----
    await indice(page, 'coocorrencia').click();
    const matriz = quadro(page, 'Coocorrência de categorias');
    const diagonal = matriz.getByRole('button', { name: /^[^:]+: [1-9][\d.]* comentários?$/ }).first();
    const rotuloDiag = (await diagonal.getAttribute('aria-label'))!;
    const nDiag = Number(/: (\d[\d.]*) comentários?$/.exec(rotuloDiag)![1]!.replace(/\./g, ''));
    await diagonal.click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(comentariosDe(nDiag));
    const juntas = matriz.getByRole('button', { name: /e .+: [1-9][\d.]* comentários? com as duas/ }).first();
    const rotuloJ = (await juntas.getAttribute('aria-label'))!;
    const nJ = Number(/: (\d[\d.]*) comentários? com as duas$/.exec(rotuloJ)![1]!.replace(/\./g, ''));
    await juntas.click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(comentariosDe(nJ));
    // a matriz inteira no xlsx: cabeçalho com as categorias e uma linha por categoria
    const xm = await lerXlsx(await exportar(page, pasta, 'Coocorrência de categorias', 'xlsx'));
    expect(xm.linhas[1]).toEqual(['Categoria', ...ativos.map((x) => x.nome)]);
    expect(xm.linhas).toHaveLength(2 + ativos.length + 1);
    ativos.forEach((x, i) => expect(xm.linhas[2 + i]![0]).toBe(x.nome));
    await exportar(page, pasta, 'Coocorrência de categorias', 'png');

    // ---- atores por país: país e ator abrem a lista; o xlsx leva país, ator, tipo e temas ----
    await indice(page, 'atores-pais').click();
    const paises = page.locator('tr[data-nivel=pais]');
    expect(await paises.count()).toBeGreaterThan(0);
    const primeiroPais = paises.first().getByRole('button', { name: /^Ver os comentários do país / });
    const nomePais = (await primeiroPais.textContent())!;
    await primeiroPais.click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toBeVisible();
    const totalPais = Number((await paises.first().locator('td.tg-num').last().textContent())!.replace(/\./g, ''));
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(comentariosDe(totalPais));
    const linhaAtor = page.locator('tr[data-nivel=ator]').first();
    const primeiroAtor = linhaAtor.getByRole('button', { name: /^Ver os comentários do ator / });
    const nomeAtor = (await primeiroAtor.textContent())!;
    await primeiroAtor.click();
    await expect(page.getByRole('heading', { name: `Ator: ${nomeAtor}` })).toBeVisible();
    // cada número (menos o zero) abre os comentários daquele vídeo (revisão da Etapa 3)
    const numeroAtor = linhaAtor.locator('td.tg-num button').first();
    const valorAtor = Number((await numeroAtor.textContent())!.replace(/\./g, ''));
    const colunaAtor = (await numeroAtor.getAttribute('aria-label'))!.split(', ').at(-1)!.split(':')[0]!;
    await numeroAtor.click();
    await expect(page.getByRole('heading', { name: colunaAtor === 'Os dois' ? `Ator: ${nomeAtor}` : `Ator: ${nomeAtor} — ${colunaAtor}`, exact: true })).toBeVisible();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(comentariosDe(valorAtor));
    const xa = await lerXlsx(await exportar(page, pasta, 'Atores por país', 'xlsx'));
    expect(xa.linhas[1]).toEqual(['País', 'Ator', 'Tipo', 'Laje', 'Eduardo', 'Os dois', 'Temas mais ligados']);
    expect(xa.linhas[2]![0]).toBe(nomePais);
    expect(xa.linhas.some((x) => x[1] === nomeAtor)).toBe(true);

    // ---- origem por vídeo ----
    await indice(page, 'origem-video').click();
    const origem = await lerTabela(page);
    expect(origem.linhas.map((x) => x.nome).slice(-2)).toEqual(['Outros (como escrito)', 'Sem origem']);
    const comOrigem = origem.linhas.find((x) => x.cel[2]!.n !== '0')!;
    const nOrigem = Number(comOrigem.cel[2]!.n.replace(/\./g, ''));
    await page.getByRole('button', { name: `Ver os comentários de ${comOrigem.nome}`, exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(comentariosDe(nOrigem));
    await page.getByRole('button', { name: 'Fechar lista' }).click();

    // ---- categorias por comentário: a última linha soma os comentários; clicar abre os do grupo ----
    await indice(page, 'contagem').click();
    const contagem = await lerTabela(page);
    expect(contagem.rodape!.nome).toBe('Total de comentários');
    const somaL = contagem.linhas.reduce((s, x) => s + Number(x.cel[0]!.n.replace(/\./g, '')), 0);
    expect(f(somaL)).toBe(contagem.rodape!.cel[0]!.n);
    expect(contagem.rodape!.cel[2]!.n).toBe(f(dados.linhas.length));
    const umaCategoria = contagem.linhas.find((x) => x.nome === '1')!;
    const nUma = dados.linhas.filter((l) => new Set(l.codigos.filter((a) => dados.livro.some((x) => x.id === a.codigo && x.ativo && x.id !== 'SEM')).map((a) => a.codigo)).size === 1).length;
    expect(umaCategoria.cel[2]!.n).toBe(f(nUma));
    await page.getByRole('button', { name: 'Ver os comentários de 1', exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(comentariosDe(nUma));

    // trocar de análise fecha a lista; o texto de risco não executou nada
    await indice(page, 'categoria-video').click();
    await expect(page.getByTestId('tg-lista')).toHaveCount(0);
    expect(await alertas()).toBe(0);
  } finally {
    await app.close();
  }
});

async function rotulosDaMatriz(page: Page): Promise<string> {
  return page.locator('section[aria-label="Coocorrência de categorias"] svg.grafico-svg [role=button]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')).join('|'));
}

/** Clica e espera o efeito pintado (dois quadros), devolvendo os milissegundos; `espera` são seletores que precisam existir. */
async function medir(page: Page, alvo: { seletor?: string; tab?: string }, espera: string[]): Promise<number> {
  return page.evaluate(
    async ({ alvo: a, espera }) => {
      const botao = a.tab
        ? ([...document.querySelectorAll<HTMLElement>('[role=tab]')].find((b) => b.textContent === a.tab) ?? null)
        : document.querySelector<HTMLElement>(a.seletor!);
      if (!botao) throw new Error('alvo do clique não encontrado');
      const t0 = performance.now();
      botao.click();
      while (!espera.every((s) => document.querySelector(s) !== null)) {
        if (performance.now() - t0 > 20_000) throw new Error('a análise não ficou pronta');
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      return performance.now() - t0;
    },
    { alvo, espera },
  );
}

test('Tabelas e gráficos com o projeto sintético grande: cada análise desenhada em até 1 s', async () => {
  test.setTimeout(600_000);
  const pasta = pastaTemporaria('sistemica-e2e-graficos-grande-');
  const { app, page } = await abrir({ pacote: await pacoteGrande(), exportarPara: pasta });
  try {
    const dados = await lerDados(page);
    expect(dados.linhas.length).toBe(4335);

    const analises: { id: string; titulo: string; esperaTabela: boolean; esperaGrafico: boolean }[] = [
      { id: 'categoria-video', titulo: 'Categoria × vídeo', esperaTabela: true, esperaGrafico: true },
      { id: 'categoria-posicao', titulo: 'Categoria × posição', esperaTabela: true, esperaGrafico: true },
      { id: 'categoria-ironia', titulo: 'Categoria × ironia', esperaTabela: true, esperaGrafico: false },
      { id: 'categoria-camada', titulo: 'Categoria × camada', esperaTabela: true, esperaGrafico: false },
      { id: 'super-video', titulo: 'Supercategoria × vídeo', esperaTabela: true, esperaGrafico: true },
      { id: 'coocorrencia', titulo: 'Coocorrência de categorias', esperaTabela: false, esperaGrafico: true },
      { id: 'atores-pais', titulo: 'Atores por país', esperaTabela: true, esperaGrafico: false },
      { id: 'origem-video', titulo: 'Origem por vídeo', esperaTabela: true, esperaGrafico: true },
      { id: 'contagem', titulo: 'Categorias por comentário', esperaTabela: true, esperaGrafico: true },
    ];
    const prontoDe = (a: (typeof analises)[number]) => [
      ...(a.esperaTabela ? [`section[aria-label="${a.titulo}"] table[data-testid=tg-tabela]`] : []),
      ...(a.esperaGrafico ? [`section[aria-label="${a.titulo}"] svg.grafico-svg`] : []),
    ];

    // primeira vez na aba: o índice do recorte é feito agora e a primeira análise (categorias) desenha
    const tempos: Record<string, number> = {};
    tempos['abrir a aba (categoria × vídeo)'] = await medir(page, { tab: 'Tabelas e gráficos' }, prontoDe(analises[0]!));
    const c = contaCategorias(dados, { video: 'ambos', comR17: true });
    expect(c.ativos.length).toBe(33);
    const tela = await lerTabela(page);
    expect(tela.rodape!.cel.map((x) => x.n)).toEqual([f(c.base.L), f(c.base.E), '4.335']);
    c.linhas.forEach((l, i) => expect(tela.linhas[i]!.cel.map((x) => x.n), l.nome).toEqual([f(l.L), f(l.E), f(l.L + l.E)]));

    // captura para o relatório (a janela cresce só para a foto)
    const agoraNao = page.getByRole('button', { name: 'Agora não' });
    if (await agoraNao.isVisible()) await agoraNao.click();
    const janela = await app.browserWindow(page);
    await janela.evaluate((w) => w.setContentSize(1440, 1100));
    await page.waitForTimeout(500);
    mkdirSync(test.info().outputDir, { recursive: true });
    await page.screenshot({ path: test.info().outputPath('graficos.png') });
    await janela.evaluate((w) => w.setContentSize(1440, 900));

    // cada análise, uma a uma (a primeira já foi vista; volta a ela no fim); fotos das que mudam o desenho
    for (const a of analises.slice(1)) {
      tempos[a.titulo] = await medir(page, { seletor: `[data-testid=indice-${a.id}]` }, prontoDe(a));
      if (['coocorrencia', 'atores-pais', 'categoria-posicao'].includes(a.id)) {
        await janela.evaluate((w) => w.setContentSize(1440, 1100));
        await page.waitForTimeout(300);
        await page.screenshot({ path: test.info().outputPath(`graficos-${a.id}.png`) });
        await janela.evaluate((w) => w.setContentSize(1440, 900));
      }
    }
    tempos['categoria × vídeo (de volta)'] = await medir(page, { seletor: '[data-testid=indice-categoria-video]' }, prontoDe(analises[0]!));

    // troca de recorte com a análise mais pesada na tela (a matriz)
    await indice(page, 'coocorrencia').click();
    await expect(page.locator('section[aria-label="Coocorrência de categorias"] svg.grafico-svg')).toBeVisible();
    const rotulosAntes = await rotulosDaMatriz(page);
    tempos['coocorrência com Laje'] = await page.evaluate(async () => {
      const marcas = () => [...document.querySelectorAll('section[aria-label="Coocorrência de categorias"] svg.grafico-svg [role=button]')].map((e) => e.getAttribute('aria-label')).join('|');
      const antes = marcas();
      const t0 = performance.now();
      document.querySelector<HTMLElement>('[data-testid=barra-recorte] input[type=radio][value=L]')!.click();
      while (marcas() === antes) {
        if (performance.now() - t0 > 20_000) throw new Error('a matriz não mudou');
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      return performance.now() - t0;
    });
    // o recorte novo desenhou de verdade: os números das células mudaram
    expect(await rotulosDaMatriz(page)).not.toBe(rotulosAntes);
    await mudarVideo(page, 'Os dois vídeos');

    // a lista de uma célula abre com o número certo
    await indice(page, 'categoria-video').click();
    const maior = [...c.linhas].sort((x, y) => y.L - x.L)[0]!;
    const t0 = Date.now();
    await page.getByRole('button', { name: `${maior.nome}, Laje: ${comentariosDe(maior.L)}`, exact: true }).click();
    await expect(page.getByTestId('lista-comentarios-contagem')).toHaveText(comentariosDe(maior.L));
    tempos['abrir a lista da maior categoria (Playwright, inclui espera)'] = Date.now() - t0;

    // exportar as duas tabelas maiores (atores e origem) funciona com o projeto grande
    await indice(page, 'atores-pais').click();
    const xa = await lerXlsx(await exportar(page, pasta, 'Atores por país', 'xlsx'));
    expect(xa.linhas.length).toBeGreaterThan(20);
    expect(xa.linhas.at(-1)![0]).toMatch(/^Recorte: os dois vídeos, com R17, /);

    const resumo = Object.fromEntries(Object.entries(tempos).map(([k, v]) => [`${k} (ms)`, Math.round(v)]));
    console.log('TEMPOS DE TABELAS E GRÁFICOS:', JSON.stringify(resumo));
    writeFileSync(test.info().outputPath('tempos.json'), JSON.stringify(resumo, null, 2));
    for (const [k, v] of Object.entries(tempos)) if (!k.includes('Playwright')) conferirTempo(k, v, 1000);
  } finally {
    await app.close();
  }
});
