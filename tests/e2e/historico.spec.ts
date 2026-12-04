import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { LinhaTabela, LoteResumo } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar, pacoteFicticio, pacoteGrande, pastaTemporaria } from './ajuda';
import { conferirTempo } from './tempo';

// A aba Histórico completa (Tarefa 12): a linha do tempo com filtros em etiquetas, o passo agrupado de anotação como um
// item só, desfazer e refazer marcados, "Ver mais" num lote grande, o comentário que abre a Ficha, exportar o registro
// com os filtros de agora, e Reconstruir (conferir com a origem e substituir pelo reconstruído com confirmação).

const chamadas = (app: ElectronApplication) => app.evaluate(() => ({ ...(globalThis as { __sistemicaChamadas?: Record<string, number> }).__sistemicaChamadas }));
const n = async (app: ElectronApplication, canal: string) => (await chamadas(app))[canal] ?? 0;

/** Capturas de tela só quando pedidas (SISTEMICA_CAPTURAS = pasta de destino). */
async function capturar(page: Page, nome: string): Promise<void> {
  const pasta = process.env.SISTEMICA_CAPTURAS;
  if (pasta) await page.screenshot({ path: join(pasta, nome), fullPage: false });
}

type Op = Record<string, unknown>;

const aplicar = (page: Page, descricao: string, operacoes: Op[]) =>
  page.evaluate((e) => window.sistemica.lote.aplicar(e as never), { descricao, operacoes }) as Promise<{ lote: number }>;

const mudarNome = (page: Page, valor: string) => page.evaluate((v) => window.sistemica.preferencias.mudar({ chave: 'nome', valor: v }), valor);

const historico = (page: Page) => page.getByRole('tab', { name: 'Histórico', exact: true });
const lotes = (page: Page) => page.getByTestId('lote');

async function adicionarFiltro(page: Page, campo: 'autor' | 'tipo' | 'comentario' | 'de' | 'ate', preencher: () => Promise<void>, total: number) {
  await page.getByLabel('Filtrar por').selectOption(campo);
  await preencher();
  await page.getByRole('button', { name: 'Adicionar filtro' }).click();
  await expect(page.getByTestId('etiqueta-historico')).toHaveCount(total);
}

async function limparFiltros(page: Page) {
  const limpar = page.getByRole('button', { name: 'Limpar filtros' });
  if (await limpar.count()) await limpar.click();
  await expect(page.getByTestId('etiqueta-historico')).toHaveCount(0);
}

const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function lerCsv(pasta: string, prefixo = 'Sistemica - registro'): string[][] {
  const nomes = readdirSync(pasta).filter((a) => a.startsWith(prefixo) && a.endsWith('.csv')).sort();
  const texto = readFileSync(join(pasta, nomes[nomes.length - 1]!), 'utf8').replace(/^﻿/, '');
  return texto.split(/\r?\n/).filter((l) => l !== '').map((l) => l.split(';'));
}

test('linha do tempo: lotes de duas pessoas, filtros, passo agrupado, desfazer e refazer, ver mais, ficha e registro exportado', async () => {
  test.setTimeout(240_000);
  const pasta = pastaTemporaria('sistemica-e2e-hist-tela-');
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), exportarPara: pasta });
  try {
    await entrarNoProjeto(page, 'Ana');
    const linhas = (await page.evaluate(() => window.sistemica.tabela.obter())) as LinhaTabela[];
    const [l1, l2, l3] = linhas.filter((l) => l.video === 'L' && !l.id.includes('.')).slice(0, 3).map((l) => ({ video: l.video, id: l.id }));
    const e1 = linhas.find((l) => l.video === 'E' && !l.id.includes('.'))!;
    const E1 = { video: e1.video, id: e1.id };

    // Ana: dois lotes (o segundo com dois tipos de evento)
    await aplicar(page, 'Ana: estado do primeiro', [{ tipo: 'estado.mudar', alvo: l1, valor: 'analisar' }]);
    await aplicar(page, 'Ana: estado e posição', [
      { tipo: 'estado.mudar', alvo: l2, valor: 'confiavel' },
      { tipo: 'posicao.mudar', alvo: l2, valor: 'C' },
    ]);

    // Beto: um lote grande (250 estados e, no fim, uma posição), um de estado, uma anotação criada e editada (um passo
    // só), o desfazer desse passo e o refazer
    await mudarNome(page, 'Beto');
    const alternados: Op[] = Array.from({ length: 250 }, (_, i) => ({ tipo: 'estado.mudar', alvo: l3, valor: i % 2 === 0 ? 'analisar' : 'confiavel' }));
    await aplicar(page, 'Beto: lote grande', [...alternados, { tipo: 'posicao.mudar', alvo: l3, valor: 'I' }]);
    await aplicar(page, 'Beto: estado do Eduardo', [{ tipo: 'estado.mudar', alvo: E1, valor: 'analisar' }]);
    await aplicar(page, 'Anotar', [{ tipo: 'anotacao.criar', alvo: E1, texto: 'primeira versão' }]);
    const ficha = (await page.evaluate((a) => window.sistemica.comentario.obter(a), E1)) as { anotacoes: { anotacaoId: number }[] };
    await aplicar(page, 'Editar anotação', [{ tipo: 'anotacao.editar', alvo: E1, anotacaoId: ficha.anotacoes[0]!.anotacaoId, texto: 'segunda versão' }]);
    expect(await page.evaluate(() => window.sistemica.desfazer())).toMatchObject({ lote: expect.any(Number) });
    expect(await page.evaluate(() => window.sistemica.refazer())).toMatchObject({ lote: expect.any(Number) });

    const grande = ((await page.evaluate(() => window.sistemica.historico.buscar({ filtro: { autor: 'Beto', tipos: ['posicao.mudar'] }, cursor: null }))) as { lotes: LoteResumo[] }).lotes;
    expect(grande).toHaveLength(1);
    expect(grande[0]!.totalEventos).toBe(251);

    await historico(page).click();
    await expect(page.getByTestId('linha-do-tempo')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Voltar', exact: true })).toBeVisible();
    await expect(lotes(page).first()).toBeVisible();

    // o passo agrupado da anotação é UM item; o desfazer dele e o refazer dele também; nenhum botão "Desfazer" por lote
    await expect(page.locator('[data-passo-agrupado="sim"]')).toHaveCount(3);
    await expect(page.locator('[data-passo-agrupado="sim"][data-marca="desfazer"]')).toHaveCount(1);
    await expect(page.locator('[data-passo-agrupado="sim"][data-marca="refazer"]')).toHaveCount(1);
    await expect(page.getByTestId('marca-lote').filter({ hasText: 'Desfazer' })).toHaveCount(1);
    await expect(page.getByTestId('marca-lote').filter({ hasText: 'Refazer' })).toHaveCount(1);
    const passo = page.locator('[data-passo-agrupado="sim"]:not([data-marca])');
    await expect(passo).toContainText('um passo só: 2 gravações seguidas, desfeitas juntas');
    await passo.scrollIntoViewIfNeeded(); // os eventos de um lote só são desenhados quando ele chega perto da janela
    await expect(passo.getByTestId('evento')).toHaveCount(2);
    await expect(passo.getByTestId('evento').first()).toContainText('Anotação criada: “primeira versão”');
    await expect(passo.getByTestId('evento').last()).toContainText('Anotação editada: “segunda versão”');
    await expect(page.locator('.lotes').getByRole('button', { name: /Desfazer/ })).toHaveCount(0);
    // o comentário é botão com o vídeo por nome (e cor), não só cor
    await expect(passo.getByTestId('evento-comentario').first()).toContainText('Eduardo');
    await expect(passo.getByTestId('evento-comentario').first()).toHaveAttribute('aria-label', `Abrir a ficha de Eduardo ${E1.id}`);

    await capturar(page, 'historico-linha-do-tempo.png');

    // o histórico da Ficha junta do mesmo jeito: o passo, o desfazer dele e o refazer dele são uma linha cada (revisão da
    // Tarefa 12), mais a linha do estado
    await passo.getByTestId('evento-comentario').first().click();
    await expect(page.getByTestId('ficha-id')).toHaveText(`Eduardo · ${E1.id}`);
    await page.getByTestId('faixa-categorias').getByRole('button', { name: 'Histórico da ficha' }).click();
    const linhasFicha = page.getByTestId('evento-ficha');
    await expect(linhasFicha).toHaveCount(4);
    await expect(linhasFicha.and(page.locator('[data-gravacoes="2"]'))).toHaveCount(3);
    await expect(linhasFicha.first()).toContainText('(Refazer: Anotar)');
    await expect(linhasFicha.nth(1)).toContainText('(Desfazer: Anotar)');
    await expect(linhasFicha.nth(2)).toContainText('(Anotar)');
    await expect(linhasFicha.nth(2)).toContainText('um passo só: 2 gravações seguidas, desfeitas juntas');
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await expect(page.getByTestId('linha-do-tempo')).toBeVisible();

    // filtro Pessoa: só os lotes de Ana
    await adicionarFiltro(page, 'autor', () => page.getByLabel('Pessoa', { exact: true }).selectOption('Ana').then(() => undefined), 1);
    await expect(lotes(page)).toHaveCount(2);
    await expect(lotes(page).first()).toContainText('Ana: estado e posição');
    await expect(lotes(page).last()).toContainText('Ana: estado do primeiro');
    await expect(page.getByTestId('lotes')).not.toContainText('Beto');
    await limparFiltros(page);

    // filtro Tipo: o lote inteiro aparece, o evento que passou vem marcado ("no filtro"), e o grande tem o evento atrás de "Ver mais"
    await adicionarFiltro(page, 'tipo', () => page.getByLabel('Tipo de mudança', { exact: true }).selectOption('posicao.mudar').then(() => undefined), 1);
    await expect(lotes(page)).toHaveCount(2);
    const duplo = lotes(page).filter({ hasText: 'Ana: estado e posição' });
    await duplo.scrollIntoViewIfNeeded();
    await expect(duplo.getByTestId('evento')).toHaveCount(2);
    await expect(duplo.locator('[data-do-filtro="sim"]')).toHaveCount(1);
    await expect(duplo.locator('[data-do-filtro="sim"]')).toContainText('Posição de');
    const grandeNaTela = lotes(page).filter({ hasText: 'Beto: lote grande' });
    await expect(grandeNaTela.getByTestId('evento')).toHaveCount(200);
    await expect(grandeNaTela.locator('[data-do-filtro="sim"]')).toHaveCount(0);
    await expect(grandeNaTela.getByTestId('nota-ver-mais')).toBeVisible();
    await expect(grandeNaTela.getByTestId('eventos-mostrados')).toHaveText('Mostrando 200 de 251 eventos.');
    await capturar(page, 'historico-filtro-tipo.png');
    await grandeNaTela.getByRole('button', { name: 'Ver mais eventos' }).click();
    await expect(grandeNaTela.getByTestId('evento')).toHaveCount(251);
    await expect(grandeNaTela.locator('[data-do-filtro="sim"]')).toHaveCount(1);
    await expect(grandeNaTela.getByTestId('nota-ver-mais')).toHaveCount(0);
    await expect(grandeNaTela.getByRole('button', { name: 'Ver mais eventos' })).toHaveCount(0);
    await expect(grandeNaTela).toBeFocused(); // o botão sumiu: o foco vai para o lote, não cai no corpo da página

    // exportar o registro com este filtro: o arquivo traz só os eventos de posição (uma linha cada), mesmo que a tela mostre os lotes inteiros
    await page.getByLabel('Formato').selectOption('csv');
    await page.getByRole('button', { name: 'Exportar o registro' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Registro exportado.' })).toBeVisible();
    const csv = lerCsv(pasta);
    expect(csv[0]!.slice(0, 6)).toEqual(['Nº', 'Lote', 'Data e hora', 'Pessoa', 'Tipo', 'Alvo']);
    expect(csv[0]).toContain('Hash');
    expect(csv.slice(1).map((l) => l[4])).toEqual(['posicao.mudar', 'posicao.mudar']);
    expect(csv.slice(1).map((l) => l[3]).sort()).toEqual(['Ana', 'Beto']);
    expect(csv.slice(1).every((l) => /^[0-9a-f]{64}$/.test(l[l.length - 1]!))).toBe(true);
    await limparFiltros(page);

    // filtro Comentário e a Ficha: o botão do comentário abre a ficha dele
    await adicionarFiltro(
      page,
      'comentario',
      async () => {
        await page.getByLabel('Vídeo do comentário').selectOption(l1.video);
        await page.getByLabel('Número do comentário').fill(l1.id.toLowerCase());
      },
      1,
    );
    await expect(lotes(page)).toHaveCount(1);
    await expect(lotes(page).first()).toContainText('Ana: estado do primeiro');
    await expect(lotes(page).first().getByTestId('evento')).toHaveText(/Estado de Não revisado para Analisar/);
    await lotes(page).first().getByTestId('evento-comentario').click();
    await expect(page.getByTestId('ficha-id')).toHaveText(`Laje · ${l1.id}`);
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await expect(page.getByTestId('linha-do-tempo')).toBeVisible();
    await expect(page.getByTestId('etiqueta-historico')).toHaveCount(1); // o filtro continua
    await limparFiltros(page);

    // datas: de hoje em diante traz tudo; até ontem não traz nada
    await adicionarFiltro(page, 'de', () => page.getByLabel('A partir do dia').fill(hoje()), 1);
    await expect(lotes(page).first()).toBeVisible();
    await adicionarFiltro(page, 'ate', () => page.getByLabel('Até o dia').fill('2020-01-01'), 2);
    await expect(page.getByTestId('historico-vazio')).toBeVisible();
    await expect(lotes(page)).toHaveCount(0);
    // resposta (C0005.R01, 9 caracteres) cabe no campo e vira etiqueta
    await limparFiltros(page);
    await expect(page.getByLabel('Filtrar por')).toBeFocused(); // a etiqueta que sumiu levou o foco: ele volta para os filtros
    await adicionarFiltro(
      page,
      'comentario',
      async () => {
        await page.getByLabel('Número do comentário').fill(' c0005.r01 '); // colado com espaços: o limite do campo não corta o número
        await expect(page.getByLabel('Número do comentário')).toHaveValue(' c0005.r01 ');
      },
      1,
    );
    await expect(page.getByTestId('etiqueta-historico')).toHaveText(/Comentário: Laje C0005.R01/);
    await limparFiltros(page);
    await adicionarFiltro(page, 'de', () => page.getByLabel('A partir do dia').fill(hoje()), 1);
    await adicionarFiltro(page, 'ate', () => page.getByLabel('Até o dia').fill('2020-01-01'), 2);
    // comentário inválido: a mensagem, sem mudar o filtro
    await page.getByLabel('Filtrar por').selectOption('comentario');
    await page.getByLabel('Número do comentário').fill('xx');
    await page.getByRole('button', { name: 'Adicionar filtro' }).click();
    await expect(page.getByTestId('filtro-erro')).toContainText('C0001');
    await limparFiltros(page);
    await expect(lotes(page).first()).toBeVisible();

    // o texto que vem dos dados é só texto: um autor com marcação não vira elemento
    await mudarNome(page, '<b id="intruso">Zé</b>');
    await aplicar(page, '<i id="intruso2">lote</i>', [{ tipo: 'estado.mudar', alvo: l1, valor: 'confiavel' }]);
    await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
    await expect(lotes(page).first()).toContainText('<i id="intruso2">lote</i>');
    await expect(page.locator('#intruso, #intruso2')).toHaveCount(0);

    // um Ctrl+Z (que muda a pilha) não derruba o "Ver mais" aberto: a página nova se junta ao que estava na tela
    await adicionarFiltro(page, 'tipo', () => page.getByLabel('Tipo de mudança', { exact: true }).selectOption('posicao.mudar').then(() => undefined), 1);
    const grande2 = lotes(page).filter({ hasText: 'Beto: lote grande' });
    await grande2.getByRole('button', { name: 'Ver mais eventos' }).click();
    await expect(grande2.getByTestId('evento')).toHaveCount(251);
    const leiturasAntes = await n(app, 'historico.buscar');
    await page.locator('h1').click();
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => n(app, 'historico.buscar')).toBeGreaterThan(leiturasAntes); // a pilha mudou: a primeira página foi relida
    await expect(grande2.getByTestId('evento')).toHaveCount(251); // e o "Ver mais" aberto ficou
    await page.getByRole('button', { name: 'Atualizar', exact: true }).click(); // "Atualizar" recarrega do zero
    await expect(grande2.getByRole('button', { name: 'Ver mais eventos' })).toBeVisible();
  } finally {
    await app.close();
  }
});

/** Muda o banco do projeto por fora do programa (outra conexão, do processo do teste). */
function porFora(banco: string, sql: string): void {
  const db = new DatabaseSync(banco);
  try {
    db.exec(sql);
  } finally {
    db.close();
  }
}

async function modoAdministrador(page: Page, ligado: boolean) {
  await page.getByRole('button', { name: 'Configurações', exact: true }).click();
  const caixa = page.getByLabel('Modo administrador');
  if (ligado) await caixa.check();
  else await caixa.uncheck();
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
}

const estadoDe = async (page: Page, video: 'L' | 'E', id: string) =>
  ((await page.evaluate((a) => window.sistemica.tabela.linhas({ alvos: [a] }), { video, id })) as LinhaTabela[])[0]!.estado;

test('reconstruir pela tela: igual, diferenças (lista parada em 50), substituir só com o modo e com confirmação; Salvamentos relê uma vez', async () => {
  test.setTimeout(240_000);
  const { app, page, dadosApp } = await lancar({ pacote: await pacoteFicticio() });
  try {
    await entrarNoProjeto(page, 'Ana');
    const L1 = { video: 'L' as const, id: 'C0001' };
    await aplicar(page, 'Estado do primeiro', [{ tipo: 'estado.mudar', alvo: L1, valor: 'analisar' }]);
    await aplicar(page, 'Outro estado', [{ tipo: 'estado.mudar', alvo: { video: 'L', id: 'C0002' }, valor: 'analisar' }]);
    await historico(page).click();
    const reconstruir = page.getByTestId('reconstruir');
    await expect(reconstruir).toBeVisible();

    // igual
    await reconstruir.getByRole('button', { name: 'Conferir com a origem' }).click();
    await expect(page.getByTestId('conferencia-igual')).toBeVisible();
    await expect(reconstruir.getByRole('button', { name: 'Substituir pelo reconstruído' })).toHaveCount(0);

    // mudança por fora: diferença com a lista; sem o modo administrador, o botão não aparece e o motivo está na tela
    const [p] = await page.evaluate(() => window.sistemica.projeto.listar());
    const banco = join(dadosApp, 'projetos', p!.idProjeto, 'projeto.sqlite');
    porFora(banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0001'");
    await reconstruir.getByRole('button', { name: 'Conferir com a origem' }).click();
    await expect(page.getByTestId('conferencia-diferente')).toBeVisible();
    await expect(page.getByTestId('diferencas').getByRole('listitem')).toHaveText(['comentario_estado L:C0001: coluna estado: no banco "analisado", na reconstrução "analisar"']);
    await expect(page.getByTestId('conferencia-truncada')).toHaveCount(0);
    await expect(page.getByTestId('substituir-desligado')).toContainText('modo administrador');
    await expect(reconstruir.getByRole('button', { name: 'Substituir pelo reconstruído' })).toHaveCount(0);

    // com o modo administrador: o botão aparece; a confirmação trava o Ctrl+Z, Cancelar não muda nada
    await modoAdministrador(page, true);
    const substituir = reconstruir.getByRole('button', { name: 'Substituir pelo reconstruído' });
    await expect(substituir).toBeVisible();
    await substituir.click();
    const confirmar = page.getByRole('alertdialog');
    await expect(confirmar).toContainText('O banco de agora será trocado pelo que a origem e os eventos reconstroem');
    await expect(confirmar.getByRole('button', { name: 'Cancelar' })).toBeFocused();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(confirmar).toBeVisible();
    expect(await n(app, 'desfazer')).toBe(0);
    await confirmar.getByRole('button', { name: 'Cancelar' }).click();
    await expect(confirmar).toHaveCount(0);
    expect(await estadoDe(page, 'L', 'C0001')).toBe('analisado');
    expect(await n(app, 'reconstruir.substituir')).toBe(0);

    // mexer no projeto depois da conferência (um Ctrl+Z que desfaz "Outro estado") a deixa velha: o botão some até conferir de novo
    await page.locator('h1').click();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByTestId('conferencia-velha')).toBeVisible();
    expect(await estadoDe(page, 'L', 'C0002')).toBe('nao_revisado');
    await expect(page.locator('[data-marca="desfazer"]').first()).toContainText('Desfazer: Outro estado');
    await expect(substituir).toHaveCount(0);
    await reconstruir.getByRole('button', { name: 'Conferir com a origem' }).click();
    await expect(substituir).toBeVisible();

    // substituir de verdade; o Salvamentos relê a lista de pontos uma vez só
    const pontosAntes = await n(app, 'ponto.listar');
    await substituir.click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Substituir', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'O banco foi substituído pelo reconstruído.' })).toBeVisible();
    expect(await estadoDe(page, 'L', 'C0001')).toBe('analisar');
    await expect(page.getByTestId('conferencia-diferente')).toHaveCount(0);
    expect(await n(app, 'ponto.listar')).toBe(pontosAntes + 1);
    await expect(page.getByTestId('backup').filter({ hasText: 'Reconstrução' })).toHaveCount(1);
    await expect(page.getByTestId('backup').filter({ hasText: 'Antes de restaurar' })).toHaveCount(1);
    await reconstruir.getByRole('button', { name: 'Conferir com a origem' }).click();
    await expect(page.getByTestId('conferencia-igual')).toBeVisible();

    // muita diferença: a lista para em 50 e a tela diz
    porFora(banco, "UPDATE comentario_estado SET comentario_rapido = 'x', estado = 'analisado' WHERE estado <> 'analisado' OR comentario_rapido = ''");
    await reconstruir.getByRole('button', { name: 'Conferir com a origem' }).click();
    await expect(page.getByTestId('conferencia-truncada')).toContainText('50 primeiras');
    await expect(page.getByTestId('diferencas').getByRole('listitem')).toHaveCount(50);
    await reconstruir.scrollIntoViewIfNeeded();
    await capturar(page, 'historico-reconstruir.png');
  } finally {
    await app.close();
  }
});

test('desempenho: uma página de 50 lotes de 200 eventos no projeto sintético grande', async () => {
  test.setTimeout(300_000);
  const { app, page } = await lancar({ pacote: await pacoteGrande() });
  try {
    await entrarNoProjeto(page, 'Ana');
    const alvo = await page.evaluate(async () => {
      const linhas = (await window.sistemica.tabela.obter()) as { video: 'L' | 'E'; id: string }[];
      const a = { video: linhas[0]!.video, id: linhas[0]!.id };
      for (let k = 0; k < 50; k++) {
        const operacoes = Array.from({ length: 200 }, (_, i) => ({ tipo: 'estado.mudar', alvo: a, valor: i % 2 === 0 ? 'analisar' : 'confiavel' }));
        await window.sistemica.lote.aplicar({ descricao: `Lote de teste ${k}`, operacoes } as never);
      }
      return a;
    });
    expect(alvo.id).toMatch(/^C\d{4}/);
    // a leitura no principal (IPC): a página de 50 lotes com 200 eventos cada
    const leituraMs = await page.evaluate(async () => {
      const t0 = performance.now();
      const r = (await window.sistemica.historico.buscar({ filtro: {}, cursor: null })) as { lotes: { eventos: unknown[] }[] };
      if (r.lotes.length !== 50 || r.lotes[0]!.eventos.length !== 200) throw new Error('página inesperada');
      return performance.now() - t0;
    });
    // o desenho da aba: do clique até o primeiro lote ter os 200 eventos na tela (os outros se desenham ao chegar perto)
    const t0 = Date.now();
    await historico(page).click();
    await expect(lotes(page).first().getByTestId('evento')).toHaveCount(200, { timeout: 60_000 });
    const primeiraTelaMs = Date.now() - t0;
    await expect(lotes(page)).toHaveCount(50);
    console.log(`[tempo] histórico: leitura ${Math.round(leituraMs)} ms, clique até o primeiro lote desenhado ${primeiraTelaMs} ms`);
    conferirTempo('histórico, página de 50 lotes × 200 eventos: leitura + primeira tela', primeiraTelaMs, 300);
    // o resto se desenha aos poucos, nas folgas, sem esperar a rolagem: o documento inteiro (e o teclado) fica completo
    await expect(page.getByTestId('evento')).toHaveCount(10_000, { timeout: 30_000 });
    conferirTempo('histórico, página de 50 lotes × 200 eventos: todos os eventos no documento', Date.now() - t0, 3000);
    // rolar até o fim desenha o resto, e ninguém some
    await lotes(page).last().scrollIntoViewIfNeeded();
    await expect(lotes(page).last().getByTestId('evento')).toHaveCount(200);
  } finally {
    await app.close();
  }
});

test('teclado: Tab percorre todos os botões de comentário, inclusive os dos lotes de baixo, sem pular nenhum', async () => {
  test.setTimeout(240_000);
  const { app, page } = await lancar({ pacote: await pacoteFicticio() });
  try {
    await entrarNoProjeto(page, 'Ana');
    const alvo = await page.evaluate(async () => {
      const linhas = (await window.sistemica.tabela.obter()) as { video: 'L' | 'E'; id: string }[];
      const a = { video: linhas[0]!.video, id: linhas[0]!.id };
      for (let k = 0; k < 30; k++) {
        const operacoes = Array.from({ length: 3 }, (_, i) => ({ tipo: 'estado.mudar', alvo: a, valor: i % 2 === 0 ? 'analisar' : 'confiavel' }));
        await window.sistemica.lote.aplicar({ descricao: `Lote de teclado ${k}`, operacoes } as never);
      }
      return a;
    });
    expect(alvo.id).toBeTruthy();
    await historico(page).click();
    await expect(lotes(page).first()).toBeVisible();
    // os eventos dos lotes de baixo se desenham aos poucos, sem esperar a rolagem: logo, todos os botões existem
    const eventosNoRegistro = ((await page.evaluate(() => window.sistemica.historico.buscar({ filtro: {}, cursor: null }))) as { lotes: LoteResumo[] }).lotes.reduce(
      (soma, l) => soma + l.totalEventos,
      0,
    );
    await expect(page.getByTestId('evento')).toHaveCount(eventosNoRegistro, { timeout: 15_000 });
    const botoes = page.getByTestId('evento-comentario');
    const total = await botoes.count();
    expect(total).toBeGreaterThan(50);
    await botoes.first().focus();
    // a cada Tab o foco cai no botão seguinte, na ordem do documento
    const indiceDoFoco = () =>
      page.evaluate(() => {
        const todos = [...document.querySelectorAll('[data-testid="evento-comentario"]')];
        return todos.indexOf(document.activeElement as Element);
      });
    expect(await indiceDoFoco()).toBe(0);
    for (let i = 1; i < total; i++) {
      await page.keyboard.press('Tab');
      expect(await indiceDoFoco(), `Tab ${i}`).toBe(i);
    }
    // e de volta com Shift+Tab, a partir do último
    for (let i = total - 2; i >= total - 12; i--) {
      await page.keyboard.press('Shift+Tab');
      expect(await indiceDoFoco(), `Shift+Tab até ${i}`).toBe(i);
    }
  } finally {
    await app.close();
  }
});
