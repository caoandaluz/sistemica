import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { AnaliseImportacao, Alvo, Progresso } from '../../src/compartilhado/tipos';
import { lerZip as lerZipApoio } from '../apoio/ler-zip';
import { operacoesDificeis, TEXTOS_DIFICEIS } from '../apoio/textos-dificeis';
import { zipNaMemoria } from '../apoio/zip-hostil';
import { entrarNoProjeto, lancar, pacoteFicticio, pacoteGrande, pastaTemporaria } from './ajuda';
import { conferirTempo } from './tempo';

// Importar a planilha exportada (contrato 2.9 e 4, v1.9) pelo preload real e os ganchos `SISTEMICA_EXPORTAR_PARA` e
// `SISTEMICA_IMPORTAR_DE`. No projeto fictício, com os textos difíceis (CR, CRLF, emoji, ZWJ, URL) nos campos
// importáveis: a planilha exportada e reimportada sem mudança dá zero itens; três células mudadas dão exatamente três
// itens, que se aplicam num lote só e se desfazem num passo; sem o modo administrador, Recusa. No projeto sintético
// grande, com a Tabela rolando: a análise fica pronta em até 15 s e o laço do principal não atrasa mais de 100 ms fora
// da janela da cópia instantânea (`__sistemicaAtrasoLaco`, zerado quando chega o primeiro progresso com total, que o
// processo isolado da leitura manda logo depois da cópia). O processo isolado (utilityProcess) que estoura a memória só
// recusa a importação: o programa segue.

type Janela = Window & { __progressos?: Progresso[]; __resposta?: unknown; __rolar?: boolean; __quadros?: number };

const ALVOS_DIFICEIS: [Alvo, Alvo, Alvo] = [{ video: 'L', id: 'C0001' }, { video: 'L', id: 'C0002' }, { video: 'E', id: 'C0001' }];

const atrasoLaco = (app: ElectronApplication) => app.evaluate(() => (globalThis as { __sistemicaAtrasoLaco?: number }).__sistemicaAtrasoLaco ?? -1);

async function ouvirProgresso(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as Janela;
    w.__progressos = [];
    window.sistemica.tarefa.aoProgresso((p) => w.__progressos!.push(p));
  });
}

async function prepararProjeto(page: Page): Promise<void> {
  await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
  const r = await page.evaluate((e) => window.sistemica.lote.aplicar(e as never), operacoesDificeis(ALVOS_DIFICEIS));
  expect(r).toMatchObject({ lote: expect.any(Number) });
}

/** Exporta a tabela mestre (xlsx) para `pasta` e copia o arquivo para `destino` (o caminho do gancho de importar). */
async function exportarPara(page: Page, pasta: string, destino: string): Promise<Buffer> {
  expect(await page.evaluate(() => window.sistemica.exportar.planilha({ formato: 'xlsx' }))).toEqual({ ok: true });
  const [nome] = readdirSync(pasta).filter((a) => a.endsWith('.xlsx'));
  copyFileSync(join(pasta, nome!), destino);
  return readFileSync(destino);
}

const analisar = (page: Page) => page.evaluate(() => window.sistemica.importar.analisar({ formato: 'xlsx' }));

test('projeto fictício: sem mudança, zero itens; três células mudadas, três itens aplicados num lote e desfeitos num passo; sem o modo, Recusa', async () => {
  const pasta = pastaTemporaria('sistemica-e2e-importar-');
  const arquivo = join(pastaTemporaria('sistemica-e2e-importar-de-'), 'planilha.xlsx');
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), exportarPara: pasta, importarDe: arquivo });
  try {
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    const pacote = await page.evaluate(() => window.sistemica.projeto.abrirPacote());
    if (!('idProjeto' in pacote)) throw new Error('pacote não instalou');
    expect(await page.evaluate((idProjeto) => window.sistemica.projeto.abrir({ idProjeto }), pacote.idProjeto)).toMatchObject({ somenteLeitura: false });
    await prepararProjeto(page);
    const original = await exportarPara(page, pasta, arquivo);

    const vazia = (await analisar(page)) as AnaliseImportacao;
    expect(vazia).toMatchObject({ formato: 'xlsx', arquivo: 'planilha.xlsx', itens: [], avisos: [], erros: [] });

    // três células mudadas pelo ExcelJS (que regrava o arquivo inteiro, como outro programa faria)
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(original as unknown as ExcelJS.Buffer);
    const ws = wb.getWorksheet('Comentários')!;
    const col = (h: string) => {
      let n = 0;
      ws.getRow(1).eachCell((c, i) => void (c.value === h && !n && (n = i)));
      return n;
    };
    const linha = (video: string, id: string) => {
      for (let i = 2; i <= ws.rowCount; i++) if (ws.getCell(i, 1).value === video && ws.getCell(i, 2).value === id) return i;
      throw new Error('linha');
    };
    const l = linha('Laje', 'C0004');
    ws.getCell(l, col('Posição')).value = ws.getCell(l, col('Posição')).value === 'contrário' ? ' Alinhado ' : ' Contrario ';
    ws.getCell(l, col('Estado de revisão')).value = 'confiável';
    ws.getCell(linha('Eduardo', 'C0001'), col('Comentário rápido')).value = `${TEXTOS_DIFICEIS.arroba}\r\nnova linha`;
    writeFileSync(arquivo, Buffer.from(await wb.xlsx.writeBuffer()));

    const a = (await analisar(page)) as AnaliseImportacao;
    expect(a.erros).toEqual([]);
    expect(a.itens.map((i) => i.id)).toEqual(['L:C0004:posicao', 'L:C0004:estado', 'E:C0001:comentario_rapido']);
    expect(a.itens.every((i) => i.marcado && !('operacoes' in i))).toBe(true);
    const r = await page.evaluate((e) => window.sistemica.importar.aplicar(e), { idAnalise: a.idAnalise, escolhidos: a.itens.map((i) => i.id) });
    expect(r).toMatchObject({ lote: expect.any(Number), pilha: { desfazer: 'Importação da planilha (planilha.xlsx)' } });
    const ficha = await page.evaluate(() => window.sistemica.comentario.obter({ video: 'E', id: 'C0001' }));
    expect(ficha).toMatchObject({ linha: { comentarioRapido: `${TEXTOS_DIFICEIS.arroba.replace('\r', '\n')}\nnova linha` } });
    expect(await page.evaluate(() => window.sistemica.desfazer())).toMatchObject({ resumo: 'Desfeito: Importação da planilha (planilha.xlsx)' });
    expect(await page.evaluate(() => window.sistemica.comentario.obter({ video: 'E', id: 'C0001' }))).toMatchObject({ linha: { comentarioRapido: TEXTOS_DIFICEIS.emoji } });

    // sem o modo administrador: Recusa antes do diálogo
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: false }));
    expect(await analisar(page)).toMatchObject({ recusado: true, motivo: expect.stringMatching(/modo administrador/) });
    expect(await page.evaluate(() => window.sistemica.importar.descartar({ idAnalise: 'x' }))).toEqual({ ok: true });
  } finally {
    await app.close();
  }
});

test('projeto grande com a Tabela rolando: análise em até 15 s, laço do principal até 100 ms fora da cópia, zero itens', async () => {
  test.setTimeout(300_000);
  const pasta = pastaTemporaria('sistemica-e2e-importar-grande-');
  const arquivo = join(pastaTemporaria('sistemica-e2e-importar-de-'), 'grande.xlsx');
  const { app, page } = await lancar({ pacote: await pacoteGrande(), exportarPara: pasta, importarDe: arquivo });
  try {
    await entrarNoProjeto(page);
    await expect(page.getByTestId('grade')).toBeVisible();
    await prepararProjeto(page);
    await exportarPara(page, pasta, arquivo);
    await ouvirProgresso(page);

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
      void window.sistemica.importar.analisar({ formato: 'xlsx' }).then((r) => (w.__resposta = r), (e: Error) => (w.__resposta = { rejeitou: e.message }));
    });
    // a cópia instantânea acaba antes de a thread começar: o primeiro progresso com total vem dela
    await expect.poll(() => page.evaluate(() => ((window as Janela).__progressos ?? []).some((p) => p.total !== null)), { timeout: 30_000, intervals: [20] }).toBe(true);
    const janelaCopia = Date.now() - t0;
    const naCopia = await atrasoLaco(app);
    let maior = 0;
    let resposta: unknown;
    for (;;) {
      resposta = await page.evaluate(() => (window as Janela).__resposta);
      maior = Math.max(maior, await atrasoLaco(app));
      if (resposta !== undefined) break;
      expect(Date.now() - t0).toBeLessThan(120_000);
      await page.waitForTimeout(200);
    }
    const pronto = Date.now() - t0;
    const quadros = await page.evaluate(() => {
      const w = window as Janela;
      w.__rolar = false;
      return w.__quadros ?? 0;
    });
    console.log(`[tempo] janela da cópia instantânea até a thread começar: ${janelaCopia} ms (atraso do laço nela: ${naCopia} ms); ${quadros} quadros de rolagem`);
    expect(resposta).toMatchObject({ formato: 'xlsx', itens: [], avisos: [], erros: [] });
    conferirTempo('analisar a importação do projeto grande', pronto, 15_000);
    conferirTempo('atraso máximo do laço do principal fora da cópia (análise)', maior, 100);
    expect(quadros).toBeGreaterThan(10);
    const ps = await page.evaluate(() => (window as Janela).__progressos ?? []);
    expect(ps[0]).toMatchObject({ rotulo: 'Analisando a planilha', feito: 0, total: null });
    expect(new Set(ps.map((p) => p.id)).size).toBe(1);
  } finally {
    await app.close();
  }
});

test('o processo isolado da leitura (utilityProcess) estoura a memória: Recusa "não pôde ser lido com segurança", e o programa segue', async () => {
  test.setTimeout(180_000);
  const pasta = pastaTemporaria('sistemica-e2e-importar-isolado-');
  const arquivo = join(pastaTemporaria('sistemica-e2e-importar-de-'), 'inchada.xlsx');
  // o limite do processo isolado em 96 MiB (gancho de teste): uma planilha dentro dos tetos, mas que o ExcelJS não monta nele
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), exportarPara: pasta, importarDe: arquivo, isoladoHeapMb: 96 });
  try {
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    const pacote = await page.evaluate(() => window.sistemica.projeto.abrirPacote());
    if (!('idProjeto' in pacote)) throw new Error('pacote não instalou');
    expect(await page.evaluate((idProjeto) => window.sistemica.projeto.abrir({ idProjeto }), pacote.idProjeto)).toMatchObject({ somenteLeitura: false });
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    expect(await page.evaluate(() => window.sistemica.exportar.planilha({ formato: 'xlsx' }))).toEqual({ ok: true });
    const [nome] = readdirSync(pasta).filter((a) => a.endsWith('.xlsx'));
    const entradas = await lerZipApoio(join(pasta, nome!));
    const linhas = Array.from({ length: 5_000 }, (_, i) => `<row r="${i + 2}">${'<c><v>1</v></c>'.repeat(190)}</row>`).join('');
    const z = await zipNaMemoria(
      entradas
        .filter((e) => !e.nome.endsWith('/'))
        .map((e) => ({
          nome: e.nome,
          dados: e.nome === 'xl/worksheets/sheet2.xml' ? e.dados.toString('utf8').replace(/<sheetData>[\s\S]*<\/sheetData>/, `<sheetData>${linhas}</sheetData>`) : e.dados,
        })),
    );
    writeFileSync(arquivo, z);
    const r = await page.evaluate(() => window.sistemica.importar.analisar({ formato: 'xlsx' }));
    expect(r).toMatchObject({ recusado: true, motivo: expect.stringMatching(/^O arquivo não pôde ser lido com segurança/) });
    // o programa segue: o principal responde e o projeto continua aberto
    expect(await page.evaluate(() => window.sistemica.versao())).toMatch(/^\d+\.\d+\.\d+/);
    expect(Array.isArray(await page.evaluate(() => window.sistemica.tabela.obter()))).toBe(true);
    expect(app.process().exitCode).toBeNull();
  } finally {
    await app.close();
  }
});
