import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { entrarNoProjeto, lancar, pacoteFicticio, pacoteGrande, pastaTemporaria } from './ajuda';

// Tela Importar e exportar (Tarefa 11) pelo preload real e pela interface, no projeto fictício: exportar a vista pela
// Tabela mestre; mexer no xlsx com o ExcelJS (como outro programa faria); sem o modo administrador não há importar; com
// ele, analisar, a tela de diferenças (resumo, conflito desmarcado, os três valores, erros e avisos), aplicar com a
// confirmação (Ctrl+Z não age com ela aberta), ver a Tabela mudada e desfazer a importação inteira com um Ctrl+Z. No
// projeto sintético grande, "Cancelar" no meio da exportação não deixa arquivo nem `.parcial`. Um xlsx sem a coluna
// `Texto original` traz as mudanças desmarcadas, com o selo e o motivo, e "Marcar todos os sem conflito" não as marca.

const chamadas = (app: ElectronApplication) => app.evaluate(() => ({ ...(globalThis as { __sistemicaChamadas?: Record<string, number> }).__sistemicaChamadas }));

const posicaoDe = async (page: Page, id: string) => {
  const f = (await page.evaluate((x) => window.sistemica.comentario.obter({ video: 'L', id: x }), id)) as { linha: { posicao: string } };
  return f.linha.posicao;
};

/** A célula de uma coluna da linha de um comentário da Laje na grade (o filtro da Tabela só deixa a Laje). */
const celula = (page: Page, id: string, coluna: string) => page.locator('[data-testid=linha]', { has: page.locator('[data-coluna=id]', { hasText: new RegExp(`^${id}$`) }) }).locator(`[data-coluna=${coluna}]`);

test('exportar a vista pela Tabela, mexer no xlsx, analisar, ver as diferenças, aplicar e desfazer num passo; sem o modo não há importar', async () => {
  test.setTimeout(180_000);
  const pasta = pastaTemporaria('sistemica-e2e-impexp-');
  const arquivo = join(pastaTemporaria('sistemica-e2e-impexp-de-'), 'vista.xlsx');
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), exportarPara: pasta, importarDe: arquivo });
  try {
    await entrarNoProjeto(page);
    await expect(page.getByTestId('grade')).toBeVisible();

    // a vista: só a Laje, pelo funil do Vídeo
    await page.getByRole('button', { name: 'Filtrar Vídeo' }).click();
    const funil = page.getByRole('dialog', { name: 'Filtro de Vídeo' });
    await funil.getByLabel('Eduardo').uncheck();
    await funil.getByRole('button', { name: 'OK' }).click();
    const contador = await page.getByTestId('contador').textContent();
    const [, nVista] = /(\d+) de 48/.exec(contador ?? '') ?? [];
    expect(Number(nVista)).toBeGreaterThan(0);
    expect(Number(nVista)).toBeLessThan(48);

    // Exportar na Tabela mestre: a vista vem escolhida
    await page.getByTestId('menu-exportar-tabela').click();
    const menu = page.getByRole('dialog', { name: 'Exportar' });
    await expect(menu.getByLabel(/^Só a vista da Tabela mestre/)).toBeChecked();
    await menu.getByRole('button', { name: 'Exportar a vista' }).click();
    await expect(page.getByText('Vista da tabela mestre exportada.')).toBeVisible({ timeout: 30_000 });
    // o menu fechou e a descarga tirou o foco do botão: ele volta para "Exportar"
    await expect(page.getByTestId('menu-exportar-tabela')).toBeFocused();
    const [nome] = readdirSync(pasta).filter((a) => a.endsWith('.xlsx'));
    expect(nome).toMatch(/vista/i);
    copyFileSync(join(pasta, nome!), arquivo);

    // a planilha da vista só tem a Laje; o ExcelJS muda a Posição de C0004 e o Estado de C0002
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(readFileSync(arquivo) as unknown as ExcelJS.Buffer);
    const ws = wb.getWorksheet('Comentários')!;
    const col = (h: string) => {
      let c = 0;
      ws.getRow(1).eachCell((cel, i) => void (cel.value === h && !c && (c = i)));
      return c;
    };
    const linhas: string[] = [];
    for (let i = 2; i <= ws.rowCount; i++) if (ws.getCell(i, 1).value) linhas.push(String(ws.getCell(i, 1).value));
    expect(linhas.length).toBe(Number(nVista));
    expect(new Set(linhas)).toEqual(new Set(['Laje']));
    const linha = (id: string) => {
      for (let i = 2; i <= ws.rowCount; i++) if (ws.getCell(i, 2).value === id) return i;
      throw new Error(`linha ${id}`);
    };
    const posicaoAntes = await posicaoDe(page, 'C0004');
    const novaPosicao = posicaoAntes === 'C' ? 'alinhado' : 'contrário';
    ws.getCell(linha('C0004'), col('Posição')).value = novaPosicao;
    ws.getCell(linha('C0002'), col('Estado de revisão')).value = 'Confiável';
    ws.getCell(linha('C0001'), col('Estado de revisão')).value = 'talvez';
    writeFileSync(arquivo, Buffer.from(await wb.xlsx.writeBuffer()));

    // o projeto anda depois da exportação: C0002 vai para Analisar (o arquivo diz Confiável → conflito)
    expect(
      await page.evaluate(() => window.sistemica.lote.aplicar({ descricao: 'Analisar', operacoes: [{ tipo: 'estado.mudar', alvo: { video: 'L', id: 'C0002' }, valor: 'analisar' }] })),
    ).toMatchObject({ lote: expect.any(Number) });

    // sem o modo administrador: a parte de importar explica e não tem os botões
    await page.getByRole('tab', { name: 'Importar e exportar' }).click();
    const tela = page.getByTestId('importar-exportar');
    await expect(tela.getByRole('heading', { name: 'Importar e exportar', level: 1 })).toBeVisible();
    await expect(page.getByTestId('importar-sem-admin')).toContainText('modo administrador');
    await expect(page.getByRole('button', { name: 'Analisar uma planilha' })).toHaveCount(0);
    // cada parte com "i"
    for (const t of ['exportar-planilha', 'exportar-qdpx', 'exportar-pacote']) await expect(page.getByTestId(t).getByRole('button', { name: 'Explicação' })).toHaveCount(1);
    await expect(page.getByTestId('tamanho-pacote')).toContainText('Tamanho estimado');

    // liga o modo pelas Configurações e volta
    await page.getByRole('button', { name: 'Abrir Configurações' }).click();
    await page.getByLabel('Modo administrador').check();
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Analisar uma planilha' })).toBeVisible();

    // analisar → diferenças
    await page.getByRole('button', { name: 'Analisar uma planilha' }).click();
    const dif = page.getByTestId('diferencas');
    await expect(dif).toBeVisible({ timeout: 30_000 });
    await expect(dif.getByRole('heading', { name: /Diferenças: vista\.xlsx/ })).toBeFocused();
    await expect(page.getByTestId('resumo-itens')).toHaveText('2');
    await expect(page.getByTestId('resumo-conflitos')).toHaveText('1');
    await expect(page.getByTestId('resumo-escolhidas')).toHaveText('1');
    await expect(page.getByTestId('resumo-erros')).toHaveText('1');

    const itemPosicao = page.locator('[data-testid=dif-item][data-item="L:C0004:posicao"]');
    const itemEstado = page.locator('[data-testid=dif-item][data-item="L:C0002:estado"]');
    await expect(itemPosicao.getByRole('checkbox')).toBeChecked();
    await expect(itemEstado).toHaveAttribute('data-situacao', 'conflito');
    await expect(itemEstado.getByRole('checkbox')).not.toBeChecked();
    await expect(itemEstado).toContainText('Na exportação');
    await expect(itemEstado.locator('.dif-valor-arquivo')).toContainText('Confiável');
    await expect(itemEstado.locator('.dif-valor-agora')).toContainText('Analisar');
    await expect(itemPosicao.locator('.dif-valor-arquivo')).toContainText(novaPosicao);
    // o leitor de tela ouve, além do nome, o conflito e os três valores
    await expect(itemEstado.getByRole('checkbox')).toHaveAccessibleName(/^Estado de revisão, Laje C0002$/);
    await expect(itemEstado.getByRole('checkbox')).toHaveAccessibleDescription(/^Conflito: o projeto também mudou\. Na exportação: Não revisado\. No arquivo: Confiável\. Agora: Analisar\.$/);
    await expect(itemPosicao.getByRole('checkbox')).toHaveAccessibleDescription(new RegExp(`^Na exportação: \\S+\\. No arquivo: ${novaPosicao}\\. Agora: \\S+\\.$`));

    // teclado: o foco itinerante anda com as setas e o espaço marca
    await itemPosicao.getByRole('checkbox').focus();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowDown');
    await expect(itemPosicao.getByRole('checkbox')).toBeFocused();

    // erros com aba, linha e coluna
    await dif.getByLabel(/^Erros e avisos/).check();
    await expect(page.getByTestId('dif-lista-erros')).toContainText(/Comentários, linha \d+, coluna [A-Z]+/);
    await dif.getByLabel(/^Todas/).check();

    // marcar o conflito e desmarcar de novo: a contagem acompanha
    await itemEstado.getByRole('checkbox').check();
    await expect(page.getByTestId('resumo-escolhidas')).toHaveText('2');
    await itemEstado.getByRole('checkbox').uncheck();
    await expect(page.getByTestId('resumo-escolhidas')).toHaveText('1');

    // Ver na ficha e Voltar: as diferenças voltam com a escolha como estava
    await page.locator('[data-testid=dif-grupo]', { hasText: 'C0004' }).getByRole('button', { name: /^Ver na ficha/ }).click();
    await expect(page.getByTestId('ficha')).toHaveAttribute('data-alvo', /C0004/);
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await expect(page.getByTestId('diferencas')).toBeVisible();
    await expect(page.getByTestId('resumo-escolhidas')).toHaveText('1');
    // o foco volta para a linha de onde a ficha foi aberta
    await expect(page.locator('[data-testid=dif-grupo]', { hasText: 'C0004' }).getByRole('button', { name: /^Ver na ficha/ })).toBeFocused();

    // aplicar: a confirmação diz que é um passo só; Ctrl+Z com ela aberta não desfaz nada

    const antes = (await chamadas(app)).desfazer ?? 0;
    await page.getByTestId('aplicar-importacao').click();
    const confirmar = page.getByTestId('confirmar-importacao');
    await expect(confirmar).toContainText('um passo só');
    await expect(confirmar).toContainText('backup');
    await page.keyboard.press('ControlOrMeta+z');
    await page.waitForTimeout(300);
    expect((await chamadas(app)).desfazer ?? 0).toBe(antes);
    await confirmar.getByRole('button', { name: 'Aplicar' }).click();
    await expect(page.getByTestId('resultado-importacao')).toContainText('Importação aplicada');
    await expect(page.getByTestId('resultado-importacao').getByRole('heading', { name: 'Importação aplicada' })).toBeFocused();
    expect(await posicaoDe(page, 'C0004')).not.toBe(posicaoAntes);
    expect(await page.evaluate(() => window.sistemica.pilha.obter())).toMatchObject({ desfazer: 'Importação da planilha (vista.xlsx)' });
    const backups = (await page.evaluate(() => window.sistemica.backup.listar())) as { motivo: string }[];
    expect(backups.some((b) => b.motivo === 'antes-importacao')).toBe(true);

    // a Tabela mudada
    await page.getByRole('tab', { name: 'Tabela mestre' }).click();
    await expect(celula(page, 'C0004', 'posicao')).toHaveText(novaPosicao);

    // um Ctrl+Z volta a importação inteira
    await page.getByRole('heading', { name: 'Tabela mestre' }).click();
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => posicaoDe(page, 'C0004')).toBe(posicaoAntes);
    await expect(celula(page, 'C0004', 'posicao')).not.toHaveText(novaPosicao);
    expect(await page.evaluate(() => window.sistemica.pilha.obter())).toMatchObject({ refazer: 'Importação da planilha (vista.xlsx)', desfazer: 'Analisar' });

    // a tela volta ao começo; descartar uma análise nova não grava nada
    await page.getByRole('tab', { name: 'Importar e exportar' }).click();
    await page.getByRole('button', { name: 'Voltar a Importar e exportar' }).click();
    await page.getByRole('button', { name: 'Analisar uma planilha' }).click();
    await expect(page.getByTestId('diferencas')).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Descartar' }).click();
    await expect(page.getByTestId('diferencas')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Importar e exportar', level: 1 })).toBeFocused();
    expect(await page.evaluate(() => window.sistemica.pilha.obter())).toMatchObject({ refazer: 'Importação da planilha (vista.xlsx)' });

    // o QDPX: até o principal aceitar (Tarefa 9), a recusa dele aparece na tela
    await page.getByRole('button', { name: 'Analisar um QDPX' }).click();
    await expect(page.getByTestId('importar-mensagem').or(page.getByTestId('diferencas'))).toBeVisible({ timeout: 30_000 });
  } finally {
    await app.close();
  }
});

test('Cancelar no meio da exportação da tabela mestre (projeto grande) não deixa arquivo nem .parcial', async () => {
  test.setTimeout(300_000);
  const pasta = pastaTemporaria('sistemica-e2e-impexp-cancelar-');
  const { app, page } = await lancar({ pacote: await pacoteGrande(), exportarPara: pasta });
  try {
    await entrarNoProjeto(page);
    await page.getByRole('tab', { name: 'Importar e exportar' }).click();
    const cartao = page.getByTestId('exportar-planilha');
    await cartao.getByRole('button', { name: 'Exportar a tabela mestre' }).click();
    const progresso = page.getByTestId('progresso-exportar');
    await expect(progresso).toContainText('Exportando a tabela mestre');
    // os botões de exportar ficam desligados enquanto o trabalho roda
    await expect(page.getByTestId('exportar-qdpx').getByRole('button', { name: 'Exportar o QDPX' })).toBeDisabled();
    const cancelar = progresso.getByRole('button', { name: 'Cancelar' });
    await expect(cancelar).toBeEnabled({ timeout: 30_000 });
    await cancelar.click();
    await expect(page.getByTestId('exportar-mensagem')).toHaveText('Exportação cancelada. Nada foi gravado.', { timeout: 30_000 });
    // a descarga tirou o foco do botão: ele vem para a mensagem
    await expect(page.getByTestId('exportar-mensagem')).toBeFocused();
    await expect(progresso).toHaveCount(0);
    expect(readdirSync(pasta)).toEqual([]);

    // o QDPX também: cancelado, nada fica na pasta
    await page.getByTestId('exportar-qdpx').getByRole('button', { name: 'Exportar o QDPX' }).click();
    await progresso.getByRole('button', { name: 'Cancelar' }).click({ timeout: 30_000 });
    await expect(page.getByTestId('exportar-mensagem')).toHaveText('Exportação cancelada. Nada foi gravado.', { timeout: 30_000 });
    expect(readdirSync(pasta)).toEqual([]);

    // sair da aba no meio de uma exportação: o resultado vira o aviso do programa
    await cartao.getByRole('button', { name: 'Exportar a tabela mestre' }).click();
    await expect(progresso).toContainText('Exportando a tabela mestre');
    await page.getByRole('tab', { name: 'Painel' }).click();
    await expect(page.locator('.aviso')).toContainText('Tabela mestre exportada.', { timeout: 60_000 });
    expect(readdirSync(pasta).filter((a) => a.endsWith('.xlsx'))).toHaveLength(1);

  } finally {
    await app.close();
  }
});

test('muitas mudanças: o teclado atravessa a parte da lista ainda não desenhada, e um valor de 10.000 caracteres faz a linha crescer', async () => {
  test.setTimeout(180_000);
  const pasta = pastaTemporaria('sistemica-e2e-impexp-lista-');
  const arquivo = join(pastaTemporaria('sistemica-e2e-impexp-lista-de-'), 'todas.xlsx');
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), exportarPara: pasta, importarDe: arquivo });
  try {
    await entrarNoProjeto(page);
    expect(await page.evaluate(() => window.sistemica.exportar.planilha({ formato: 'xlsx' }))).toEqual({ ok: true });
    const [nome] = readdirSync(pasta).filter((a) => a.endsWith('.xlsx'));
    copyFileSync(join(pasta, nome!), arquivo);

    // um comentário rápido novo em cada uma das 48 linhas; o da terceira com 9.984 caracteres
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(readFileSync(arquivo) as unknown as ExcelJS.Buffer);
    const ws = wb.getWorksheet('Comentários')!;
    let c = 0;
    ws.getRow(1).eachCell((cel, i) => void (cel.value === 'Comentário rápido' && !c && (c = i)));
    const LONGO = 'palavra '.repeat(1_248);
    for (let i = 2; i <= 49; i++) ws.getCell(i, c).value = i === 4 ? LONGO : `nota nova ${i}`;
    writeFileSync(arquivo, Buffer.from(await wb.xlsx.writeBuffer()));

    await page.getByRole('tab', { name: 'Importar e exportar' }).click();
    await page.getByRole('button', { name: 'Abrir Configurações' }).click();
    await page.getByLabel('Modo administrador').check();
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await page.getByRole('button', { name: 'Analisar uma planilha' }).click();
    await expect(page.getByTestId('resumo-itens')).toHaveText('48', { timeout: 30_000 });

    const lista = page.getByTestId('lista-diferencas');
    const linhas = lista.locator('[role=listitem]');
    // 48 comentários, cada um com o cabeçalho e o item: 96 linhas, mas só a parte perto da rolagem está desenhada
    await expect(linhas.first()).toHaveAttribute('aria-setsize', '96');
    expect(await linhas.count()).toBeLessThan(96);
    await expect(lista.locator('[role=listitem][aria-posinset="41"]')).toHaveCount(0);

    // nenhuma linha por cima da outra, e a do valor longo bem mais alta que as outras
    const geometria = () =>
      lista
        .locator('[role=listitem]')
        .evaluateAll((els) =>
          els.map((e) => ({ pos: Number(e.getAttribute('aria-posinset')), topo: (e as HTMLElement).offsetTop, altura: (e as HTMLElement).offsetHeight })).sort((a, b) => a.pos - b.pos),
        );
    await expect
      .poll(async () => {
        const g = await geometria();
        return g.every((x, i) => i === 0 || g[i - 1]!.pos !== x.pos - 1 || x.topo >= g[i - 1]!.topo + g[i - 1]!.altura - 1);
      })
      .toBe(true);
    // cabeçalho e item de dois comentários antes, e o cabeçalho do terceiro: o item do valor longo é a 6ª linha
    const g = await geometria();
    const longa = g.find((x) => x.pos === 6)!;
    const curta = g.find((x) => x.pos === 2)!;
    expect(longa.altura).toBeGreaterThan(curta.altura * 3);

    // teclado: End vai até a última linha (que não estava desenhada), Home volta, 40 setas para baixo
    const posicaoDoFoco = () => page.evaluate(() => Number(document.activeElement?.closest('[role=listitem]')?.getAttribute('aria-posinset') ?? 0));
    await lista.locator('[data-principal]').first().focus();
    expect(await posicaoDoFoco()).toBe(1);
    await page.keyboard.press('End');
    await expect.poll(posicaoDoFoco).toBe(96);
    await page.keyboard.press('Home');
    await expect.poll(posicaoDoFoco).toBe(1);
    for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowDown');
    await expect.poll(posicaoDoFoco).toBe(41);
    // espaço na caixa ativa (a linha 42 é um item): desmarca só aquele
    await expect(page.getByTestId('resumo-escolhidas')).toHaveText('48');
    await page.keyboard.press('ArrowDown');
    await expect.poll(posicaoDoFoco).toBe(42);
    await page.keyboard.press('Space');
    await expect(page.getByTestId('resumo-escolhidas')).toHaveText('47');
    // só a linha ativa entra no Tab
    expect(await lista.locator('[data-principal][tabindex="0"]').count()).toBe(1);
  } finally {
    await app.close();
  }
});

test('xlsx sem a coluna Texto original: as mudanças vêm desmarcadas, com o selo e o motivo, e "Marcar todos os sem conflito" não as marca', async () => {
  test.setTimeout(180_000);
  const pasta = pastaTemporaria('sistemica-e2e-impexp-semtexto-');
  const arquivo = join(pastaTemporaria('sistemica-e2e-impexp-semtexto-de-'), 'sem-texto.xlsx');
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), exportarPara: pasta, importarDe: arquivo });
  try {
    await entrarNoProjeto(page);
    expect(await page.evaluate(() => window.sistemica.exportar.planilha({ formato: 'xlsx' }))).toEqual({ ok: true });
    const [nome] = readdirSync(pasta).filter((a) => a.endsWith('.xlsx'));
    copyFileSync(join(pasta, nome!), arquivo);

    // a coluna Texto original some (outro programa a apagou) e a Posição de uma linha muda
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(readFileSync(arquivo) as unknown as ExcelJS.Buffer);
    const ws = wb.getWorksheet('Comentários')!;
    const col = (h: string) => {
      let c = 0;
      ws.getRow(1).eachCell((cel, i) => void (cel.value === h && !c && (c = i)));
      return c;
    };
    ws.spliceColumns(col('Texto original'), 1);
    expect(col('Texto original')).toBe(0);
    let linha = 0;
    for (let i = 2; i <= ws.rowCount && !linha; i++) if (ws.getCell(i, 1).value === 'Laje' && ws.getCell(i, 2).value === 'C0004') linha = i;
    const posicaoAntes = await posicaoDe(page, 'C0004');
    ws.getCell(linha, col('Posição')).value = posicaoAntes === 'C' ? 'alinhado' : 'contrário';
    writeFileSync(arquivo, Buffer.from(await wb.xlsx.writeBuffer()));

    await page.getByRole('tab', { name: 'Importar e exportar' }).click();
    await page.getByRole('button', { name: 'Abrir Configurações' }).click();
    await page.getByLabel('Modo administrador').check();
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await page.getByRole('button', { name: 'Analisar uma planilha' }).click();
    const dif = page.getByTestId('diferencas');
    await expect(dif).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('resumo-itens')).toHaveText('1');
    await expect(page.getByTestId('resumo-conflitos')).toHaveText('0');
    await expect(page.getByTestId('resumo-escolhidas')).toHaveText('0');

    const item = page.locator('[data-testid=dif-item][data-item="L:C0004:posicao"]');
    await expect(item.getByRole('checkbox')).not.toBeChecked();
    // o selo curto e o motivo que o principal deu (a frase do aviso, sem os rótulos)
    await expect(item.getByTestId('dif-selo-desmarcada')).toHaveText('Veio desmarcada: confira');
    await expect(item.getByTestId('dif-motivo-desmarcada')).toContainText('sem a coluna Texto original para conferir');
    await expect(item.getByRole('checkbox')).toHaveAccessibleDescription(/sem a coluna Texto original para conferir/);

    // "Marcar todos os sem conflito" não marca o que veio desmarcado; o "i" diz isso
    await dif.getByRole('button', { name: 'Marcar todos os sem conflito' }).click();
    await expect(page.getByTestId('resumo-escolhidas')).toHaveText('0');
    await expect(item.getByRole('checkbox')).not.toBeChecked();
    const controles = dif.locator('.dif-controles', { has: page.getByRole('button', { name: 'Marcar todos os sem conflito' }) });
    await controles.getByRole('button', { name: 'Explicação' }).click();
    await expect(controles).toContainText('“Veio desmarcada” (o programa as deixou desmarcadas de propósito; o motivo está na linha e em Erros e avisos) não são marcados por este botão');

    // marcada à mão, uma a uma, ela entra
    await item.getByRole('checkbox').check();
    await expect(page.getByTestId('resumo-escolhidas')).toHaveText('1');
  } finally {
    await app.close();
  }
});
