import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { Progresso } from '../../src/compartilhado/tipos';
import { lerZip } from '../apoio/ler-zip';
import { filhos, lerQde, todos } from '../unit/exportar/ler-qde';
import { entrarNoProjeto, lancar, pacoteFicticio, pacoteGrande, pastaTemporaria } from './ajuda';
import { conferirTempo } from './tempo';

// Exportar o QDPX (contrato 2.10 e 4, v1.9; Tarefa 8, Step 4) pelo preload real e o gancho `SISTEMICA_EXPORTAR_PARA`.
// No projeto sintético grande (o corpus inteiro, 4.335 comentários fictícios), com a Tabela rolando: o tempo até o
// arquivo pronto, o atraso do laço do principal fora da janela da cópia instantânea (`__sistemicaAtrasoLaco`, zerado
// quando a thread manda o primeiro progresso com total, que só vem depois da cópia) e os números do arquivo (tamanho,
// documentos, seleções por citação e de documento inteiro, codificações), relido com o `saxes`. Só números vão para a
// saída do teste. O limite de tempo é o da planilha (20 s): o plano não dá um próprio para o QDPX.

type Janela = Window & { __progressos?: Progresso[]; __resposta?: unknown; __rolar?: boolean; __quadros?: number };

/** Comentários elegíveis do projeto sintético grande (`TOTAL_GRANDE` de tests/apoio/projeto-grande.ts: L 2.227, E 2.108). */
const TOTAL_GRANDE = 4335;

const atrasoLaco = (app: ElectronApplication) => app.evaluate(() => (globalThis as { __sistemicaAtrasoLaco?: number }).__sistemicaAtrasoLaco ?? -1);

async function ouvirProgresso(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as Janela;
    w.__progressos = [];
    window.sistemica.tarefa.aoProgresso((p) => w.__progressos!.push(p));
  });
}

test('projeto grande (corpus inteiro) com a Tabela rolando: QDPX em até 20 s, laço do principal até 100 ms fora da cópia, números do arquivo', async () => {
  test.setTimeout(300_000);
  const pasta = pastaTemporaria('sistemica-e2e-qdpx-');
  const { app, page } = await lancar({ pacote: await pacoteGrande(), exportarPara: pasta });
  try {
    await entrarNoProjeto(page);
    await expect(page.getByTestId('grade')).toBeVisible();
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
      void window.sistemica.exportar.qdpx().then((r) => (w.__resposta = r), (e: Error) => (w.__resposta = { rejeitou: e.message }));
    });
    // a cópia instantânea acaba antes de a thread começar: o primeiro progresso com total vem dela
    await expect.poll(() => page.evaluate(() => ((window as Janela).__progressos ?? []).some((p) => p.total !== null)), { timeout: 30_000, intervals: [20] }).toBe(true);
    const janelaCopia = Date.now() - t0;
    // ler zera a medida: daqui em diante, fora da janela da cópia
    const naCopia = await atrasoLaco(app);
    let maior = 0;
    for (;;) {
      const resposta = await page.evaluate(() => (window as Janela).__resposta);
      maior = Math.max(maior, await atrasoLaco(app));
      if (resposta !== undefined) {
        expect(resposta).toEqual({ ok: true });
        break;
      }
      expect(Date.now() - t0).toBeLessThan(120_000);
      await page.waitForTimeout(100);
    }
    const pronto = Date.now() - t0;
    const quadros = await page.evaluate(() => {
      const w = window as Janela;
      w.__rolar = false;
      return w.__quadros ?? 0;
    });
    console.log(`[tempo] QDPX: janela da cópia instantânea até a thread começar: ${janelaCopia} ms (atraso do laço nela: ${naCopia} ms); ${quadros} quadros de rolagem`);
    conferirTempo('exportar o QDPX do projeto grande', pronto, 20_000);
    conferirTempo('atraso máximo do laço do principal fora da cópia (QDPX)', maior, 100);
    expect(quadros).toBeGreaterThan(10);

    // progresso: o primeiro com feito 0, um só trabalho, terminando no total de documentos
    const ps = await page.evaluate(() => (window as Janela).__progressos ?? []);
    expect(ps[0]).toMatchObject({ rotulo: 'Exportando o QDPX', feito: 0, total: null });
    expect(new Set(ps.map((p) => p.id)).size).toBe(1);
    expect(ps.at(-1)).toMatchObject({ feito: TOTAL_GRANDE, total: TOTAL_GRANDE });

    // o arquivo: relido, só números na saída
    const arquivos = readdirSync(pasta);
    expect(arquivos).toHaveLength(1);
    expect(arquivos[0]).toMatch(/^Sistemica - QDPX - \d{4}-\d{2}-\d{2} - e\d+\.qdpx$/);
    const bytes = statSync(join(pasta, arquivos[0]!)).size;
    const entradas = await lerZip(join(pasta, arquivos[0]!));
    expect(entradas[0]!.nome).toBe('project.qde');
    const fontes = entradas.slice(1);
    expect(fontes).toHaveLength(TOTAL_GRANDE);
    expect(fontes.every((e) => /^sources\/[0-9A-F-]{36}\.txt$/.test(e.nome) && !e.dados.includes(0x0d) && !(e.dados[0] === 0xef && e.dados[1] === 0xbb))).toBe(true);
    const raiz = lerQde(entradas[0]!.dados.toString('utf8'));
    const docs = todos(raiz, 'TextSource');
    expect(docs).toHaveLength(TOTAL_GRANDE);
    const pontos = new Map(fontes.map((e) => [e.nome.slice('sources/'.length, -'.txt'.length), [...e.dados.toString('utf8')].length]));
    let porCitacao = 0;
    let inteiros = 0;
    let codificacoes = 0;
    let docsComSelecao = 0;
    for (const d of docs) {
      const ss = filhos(d, 'PlainTextSelection');
      if (ss.length) docsComSelecao++;
      const total = pontos.get(d.atributos.guid!)!;
      for (const s of ss) {
        const ini = Number(s.atributos.startPosition);
        const fim = Number(s.atributos.endPosition);
        expect(ini >= 0 && ini <= fim && fim <= total).toBe(true);
        if (ini === 0 && fim === total) inteiros++;
        else porCitacao++;
        codificacoes += filhos(s, 'Coding').length;
      }
    }
    const codigos = todos(raiz, 'Code').filter((c) => c.atributos.isCodable === 'true').length;
    console.log(
      `[números] QDPX do projeto grande: ${Math.round(bytes / 1024)} KiB (project.qde ${Math.round(entradas[0]!.dados.length / 1024)} KiB); ${docs.length} documentos (${docsComSelecao} com seleção); ` +
        `${porCitacao + inteiros} seleções (${porCitacao} por citação, ${inteiros} do documento inteiro); ${codificacoes} codificações; ${codigos} códigos codificáveis`,
    );
    expect(porCitacao).toBeGreaterThan(0);
  } finally {
    await app.close();
  }
});

test('projeto fictício pelo preload: o .qdpx com o nome sugerido; entrada recusada', async () => {
  const pasta = pastaTemporaria('sistemica-e2e-qdpx-');
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), exportarPara: pasta });
  try {
    expect(await page.evaluate(() => window.sistemica.exportar.qdpx())).toEqual({ erro: 'sem-projeto' });
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    const pacote = await page.evaluate(() => window.sistemica.projeto.abrirPacote());
    if (!('idProjeto' in pacote)) throw new Error('pacote não instalou');
    expect(await page.evaluate((idProjeto) => window.sistemica.projeto.abrir({ idProjeto }), pacote.idProjeto)).toMatchObject({ somenteLeitura: false });
    expect(await page.evaluate(() => window.sistemica.exportar.qdpx())).toEqual({ ok: true });
    const arquivos = readdirSync(pasta);
    expect(arquivos).toHaveLength(1);
    expect(arquivos[0]).toMatch(/^Sistemica - QDPX - \d{4}-\d{2}-\d{2} - e\d+\.qdpx$/);
    const entradas = await lerZip(join(pasta, arquivos[0]!));
    expect(todos(lerQde(entradas[0]!.dados.toString('utf8')), 'TextSource')).toHaveLength(48);
    // o canal não recebe nada: qualquer entrada é recusada antes de tudo
    const recusada = await page.evaluate(() => (window.sistemica.exportar.qdpx as (x: unknown) => Promise<unknown>)({ caminho: 'C:\\x' }).then(() => 'aceitou', (e: Error) => e.message));
    expect(recusada).toContain('Pedido inválido.');
    expect(readdirSync(pasta)).toEqual(arquivos);
  } finally {
    await app.close();
  }
});
