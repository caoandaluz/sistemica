import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { Alvo, Progresso } from '../../src/compartilhado/tipos';
import { emLf, operacoesDificeis, TEXTOS_DIFICEIS } from '../apoio/textos-dificeis';
import { lerPlanilha } from '../unit/exportar/ler';
import { entrarNoProjeto, lancar, pacoteFicticio, pacoteGrande, pastaTemporaria } from './ajuda';
import { conferirTempo } from './tempo';

// Exportar a tabela mestre (contrato 2.8 e 4, v1.9; I10) pelo preload real e o gancho `SISTEMICA_EXPORTAR_PARA`. No
// projeto sintético grande, com a Tabela rolando: a planilha fica pronta em até 20 s, o laço do principal não atrasa mais
// de 100 ms fora da janela da cópia instantânea (`__sistemicaAtrasoLaco`, zerado quando a thread manda o primeiro
// progresso com total, que só vem depois da cópia) e o ExcelJS relê as linhas, a marca e os textos difíceis. No
// projeto fictício: csv, ods, vista filtrada, alvo inexistente sem arquivo e a pasta das exportações.

type Janela = Window & { __progressos?: Progresso[]; __resposta?: unknown; __rolar?: boolean; __quadros?: number };

/** Comentários elegíveis do projeto sintético grande (`TOTAL_GRANDE` de tests/apoio/projeto-grande.ts: L 2.227, E 2.108). */
const TOTAL_GRANDE = 4335;

const ALVOS_DIFICEIS: [Alvo, Alvo, Alvo] = [{ video: 'L', id: 'C0001' }, { video: 'L', id: 'C0002' }, { video: 'E', id: 'C0001' }];

const atrasoLaco = (app: ElectronApplication) => app.evaluate(() => (globalThis as { __sistemicaAtrasoLaco?: number }).__sistemicaAtrasoLaco ?? -1);

async function ouvirProgresso(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as Janela;
    w.__progressos = [];
    window.sistemica.tarefa.aoProgresso((p) => w.__progressos!.push(p));
  });
}

async function gravarDificeis(page: Page): Promise<void> {
  const r = await page.evaluate((e) => window.sistemica.lote.aplicar(e as never), operacoesDificeis(ALVOS_DIFICEIS));
  expect(r).toMatchObject({ lote: expect.any(Number) });
}

/** As linhas de uma aba relida pelo ExcelJS, como texto/número (`null` nas vazias), a partir da coluna A. */
function linhas(ws: ExcelJS.Worksheet): unknown[][] {
  const r: unknown[][] = [];
  ws.eachRow({ includeEmpty: true }, (row, n) => {
    r[n - 1] = (row.values as unknown[]).slice(1).map((v) => (v === undefined ? null : v));
  });
  return r;
}

test('projeto grande com a Tabela rolando: xlsx em até 20 s, laço do principal até 100 ms fora da cópia, ExcelJS relê linhas e marca', async () => {
  test.setTimeout(300_000);
  const pasta = pastaTemporaria('sistemica-e2e-mestre-');
  const { app, page } = await lancar({ pacote: await pacoteGrande(), exportarPara: pasta });
  try {
    await entrarNoProjeto(page);
    await expect(page.getByTestId('grade')).toBeVisible();
    await gravarDificeis(page);
    await ouvirProgresso(page);

    // a Tabela rola sem parar (um passo por quadro, de cima a baixo e de volta) enquanto a exportação roda
    await page.getByTestId('grade').evaluate((g) => {
      const w = window as Janela;
      w.__rolar = true;
      w.__quadros = 0;
      let i = 0;
      const passo = () => {
        if (!w.__rolar) return;
        const max = g.scrollHeight - g.clientHeight;
        i = (i + 1) % 160;
        g.scrollTop = (max * (i < 80 ? i : 160 - i)) / 80;
        w.__quadros!++;
        requestAnimationFrame(passo);
      };
      requestAnimationFrame(passo);
    });

    const t0 = Date.now();
    await page.evaluate(() => {
      const w = window as Janela;
      void window.sistemica.exportar.planilha({ formato: 'xlsx' }).then((r) => (w.__resposta = r), (e: Error) => (w.__resposta = { rejeitou: e.message }));
    });
    // a cópia instantânea acaba antes de a thread começar: o primeiro progresso com total vem dela
    await expect.poll(() => page.evaluate(() => ((window as Janela).__progressos ?? []).some((p) => p.total !== null)), { timeout: 30_000, intervals: [20] }).toBe(true);
    const janelaCopia = Date.now() - t0;
    // ler zera a medida: daqui em diante, fora da janela da cópia (o que veio antes só vai para o registro)
    const naCopia = await atrasoLaco(app);
    let maior = 0;
    let leituras = 0;
    for (;;) {
      const resposta = await page.evaluate(() => (window as Janela).__resposta);
      maior = Math.max(maior, await atrasoLaco(app));
      leituras++;
      if (resposta !== undefined) {
        expect(resposta).toEqual({ ok: true });
        break;
      }
      expect(Date.now() - t0).toBeLessThan(120_000);
      await page.waitForTimeout(200);
    }
    const pronto = Date.now() - t0;
    const quadros = await page.evaluate(() => {
      const w = window as Janela;
      w.__rolar = false;
      return w.__quadros ?? 0;
    });
    console.log(`[tempo] janela da cópia instantânea até a thread começar: ${janelaCopia} ms (atraso do laço nela: ${naCopia} ms); ${leituras} leituras do laço; ${quadros} quadros de rolagem`);
    conferirTempo('exportar o xlsx do projeto grande', pronto, 20_000);
    conferirTempo('atraso máximo do laço do principal fora da cópia', maior, 100);
    expect(quadros).toBeGreaterThan(10);

    // progresso: o primeiro com feito 0, crescente, um só trabalho, terminando no total
    const ps = await page.evaluate(() => (window as Janela).__progressos ?? []);
    expect(ps[0]).toMatchObject({ rotulo: 'Exportando a tabela mestre', feito: 0, total: null });
    expect(new Set(ps.map((p) => p.id)).size).toBe(1);
    expect(ps.at(-1)!.feito).toBe(ps.at(-1)!.total);
    expect(ps.length).toBeGreaterThan(10); // a cada 500 linhas, mais uma por aba

    // o ExcelJS relê o arquivo: linhas, marca e os textos difíceis
    const arquivos = readdirSync(pasta);
    expect(arquivos).toHaveLength(1);
    expect(arquivos[0]).toMatch(/^Sistemica - tabela mestre - \d{4}-\d{2}-\d{2} - e\d+\.xlsx$/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(join(pasta, arquivos[0]!));
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Leia primeiro', 'Comentários', 'Códigos', 'Contagens', 'Livro de códigos', 'Excluídos', '_sistemica']);
    expect(wb.getWorksheet('_sistemica')!.state).toBe('hidden');
    const com = linhas(wb.getWorksheet('Comentários')!);
    expect(com.length).toBe(TOTAL_GRANDE + 1);
    const cab = com[0]!;
    expect(cab.slice(-4)).toEqual(['Estado de revisão', 'Comentário rápido', 'Anotações', 'Grupos do esquema ativo']);
    const marca = Object.fromEntries(linhas(wb.getWorksheet('_sistemica')!).map((l) => [l[0], l[1]]));
    const ultimo = Number(/ - e(\d+)\.xlsx$/.exec(arquivos[0]!)![1]);
    expect(marca).toMatchObject({ formato: 2, ultimoEvento: ultimo, vista: 'nao' });
    expect(String(marca.idProjeto)).toMatch(/^[a-z0-9-]{8,64}$/);
    expect(String(marca.hashUltimoEvento)).toMatch(/^[0-9a-f]{64}$/);
    const leia = Object.fromEntries(linhas(wb.getWorksheet('Leia primeiro')!).filter((l) => l && l[1] !== null).map((l) => [l[0], l[1]]));
    expect(leia).toMatchObject({ Projeto: marca.idProjeto, 'Último evento': String(ultimo), 'Hash do último evento': marca.hashUltimoEvento, 'Esquema ativo': 'nenhum' });
    const rapido = cab.indexOf('Comentário rápido');
    const linhaDe = (v: string, id: string) => com.find((l) => l[0] === v && l[1] === id)!;
    expect(linhaDe('Laje', 'C0001')[rapido]).toBe(emLf(TEXTOS_DIFICEIS.formula));
    expect(linhaDe('Laje', 'C0002')[rapido]).toBe(emLf(TEXTOS_DIFICEIS.arroba));
    expect(linhaDe('Eduardo', 'C0001')[rapido]).toBe(TEXTOS_DIFICEIS.emoji);
    expect(wb.getWorksheet('Comentários')!.getCell(2, rapido + 1).formula).toBeUndefined();
  } finally {
    await app.close();
  }
});

test('projeto fictício: csv com "," e ";", ods, vista filtrada, alvo inexistente sem arquivo e a pasta das exportações', async () => {
  const pasta = pastaTemporaria('sistemica-e2e-mestre-');
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), exportarPara: pasta });
  try {
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    const pacote = await page.evaluate(() => window.sistemica.projeto.abrirPacote());
    if (!('idProjeto' in pacote)) throw new Error('pacote não instalou');
    expect(await page.evaluate((idProjeto) => window.sistemica.projeto.abrir({ idProjeto }), pacote.idProjeto)).toMatchObject({ somenteLeitura: false });
    await gravarDificeis(page);
    const exportar = (e: unknown) => page.evaluate((e) => window.sistemica.exportar.planilha(e as never), e);

    // csv: ";" e ","; só a aba Comentários, BOM, CRLF, apóstrofo no =1+1 e no @x
    expect(await exportar({ formato: 'csv' })).toEqual({ ok: true });
    const csv = readdirSync(pasta).find((a) => a.endsWith('.csv'))!;
    const texto = readFileSync(join(pasta, csv)).toString('utf8');
    expect(texto.charCodeAt(0)).toBe(0xfeff);
    expect(texto.slice(1).startsWith('Vídeo;ID;Tipo;')).toBe(true);
    expect(texto).toContain(`"'${TEXTOS_DIFICEIS.formula}"`);
    expect(texto).toContain(`"'${TEXTOS_DIFICEIS.arroba}"`);
    expect(await exportar({ formato: 'csv', separador: ',' })).toEqual({ ok: true });
    expect(readFileSync(join(pasta, csv)).toString('utf8').slice(1).startsWith('Vídeo,ID,Tipo,')).toBe(true);

    // ods: as abas sem a _sistemica, os textos difíceis
    expect(await exportar({ formato: 'ods' })).toEqual({ ok: true });
    const ods = lerPlanilha(join(pasta, readdirSync(pasta).find((a) => a.endsWith('.ods'))!));
    expect(ods.nomes).toEqual(['Leia primeiro', 'Comentários', 'Códigos', 'Contagens', 'Livro de códigos', 'Excluídos']);
    const l = ods.linhas('Comentários');
    expect(l.find((x) => x[0] === 'Eduardo' && x[1] === 'C0001')![l[0]!.indexOf('Comentário rápido')]).toBe(TEXTOS_DIFICEIS.emoji);

    // vista de 3 alvos fora de ordem
    const vista = { alvos: [{ video: 'E', id: 'C0003' }, { video: 'L', id: 'C0002' }, { video: 'L', id: 'C0001' }], descricao: 'Posição: alinhado' };
    expect(await exportar({ formato: 'xlsx', vista })).toEqual({ ok: true });
    const nomeVista = readdirSync(pasta).find((a) => a.endsWith(' - vista filtrada.xlsx'))!;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(join(pasta, nomeVista));
    expect(linhas(wb.getWorksheet('Comentários')!).slice(1).map((r) => `${r[0]} ${r[1]}`)).toEqual(['Eduardo C0003', 'Laje C0002', 'Laje C0001']);
    expect(linhas(wb.getWorksheet('Excluídos')!)).toEqual([['Vídeo', 'ID', 'Motivo', 'Texto original'], ['Vista filtrada: os excluídos não entram']]);
    const leia = linhas(wb.getWorksheet('Leia primeiro')!).find((r) => r?.[0] === 'Vista filtrada');
    expect(String(leia?.[1])).toMatch(/^3 de \d+ comentários\. Filtro: Posição: alinhado$/);

    // alvo inexistente: { erro } com o rótulo, nenhum arquivo novo
    const antes = readdirSync(pasta).sort();
    const r = await exportar({ formato: 'xlsx', vista: { alvos: [{ video: 'L', id: 'C9999' }], descricao: '' } });
    expect(r).toEqual({ erro: 'A vista tem um comentário que não está na tabela mestre deste projeto (Laje C9999). Nada foi exportado.' });
    expect(readdirSync(pasta).sort()).toEqual(antes);
    expect(antes.some((a) => a.endsWith('.parcial'))).toBe(false);

    // entrada fora do contrato: recusada antes de tudo
    const recusada = await page.evaluate(() => window.sistemica.exportar.planilha({ formato: 'xlsx', separador: ';' } as never).then(() => 'aceitou', (e: Error) => e.message));
    expect(recusada).toContain('Pedido inválido.');

    // a pasta das exportações volta ao padrão sem diálogo
    expect(await page.evaluate(() => window.sistemica.exportar.escolherPasta({ padrao: true }))).toEqual({ pasta: null });
    expect(await page.evaluate(() => window.sistemica.preferencias.obter())).toMatchObject({ pastaExportacao: null });
    expect(existsSync(join(pasta, 'Sistemica'))).toBe(false);
  } finally {
    await app.close();
  }
});
