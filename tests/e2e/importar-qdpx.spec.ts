import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { AnaliseImportacao, Progresso } from '../../src/compartilhado/tipos';
import { lerZip } from '../apoio/ler-zip';
import { zipNaMemoria } from '../apoio/zip-hostil';
import { entrarNoProjeto, lancar, pacoteFicticio, pacoteGrande, pastaTemporaria } from './ajuda';
import { conferirTempo } from './tempo';

// Importar o QDPX devolvido pelo ATLAS.ti (contrato 2.10 e 4, v1.9; Tarefa 9) pelo preload real e os ganchos
// `SISTEMICA_EXPORTAR_PARA` e `SISTEMICA_IMPORTAR_DE`, com a leitura no processo isolado de verdade (`utilityProcess`). No
// projeto fictício: o QDPX exportado e reimportado sem mudança dá zero itens; uma codificação apagada dá um item, que se
// aplica num lote e se desfaz num passo; sem o modo administrador, Recusa. No projeto sintético grande (4.335
// comentários), com a Tabela rolando: a ida e volta (exportar e analisar) com os tempos, e o laço do principal até
// 100 ms fora da janela da cópia instantânea durante a análise.

type Janela = Window & { __progressos?: Progresso[]; __resposta?: unknown; __rolar?: boolean; __quadros?: number };

const atrasoLaco = (app: ElectronApplication) => app.evaluate(() => (globalThis as { __sistemicaAtrasoLaco?: number }).__sistemicaAtrasoLaco ?? -1);
const analisar = (page: Page) => page.evaluate(() => window.sistemica.importar.analisar({ formato: 'qdpx' }));

/** Exporta o QDPX para `pasta` e copia o arquivo para `destino` (o caminho do gancho de importar). */
async function exportarPara(page: Page, pasta: string, destino: string): Promise<Buffer> {
  expect(await page.evaluate(() => window.sistemica.exportar.qdpx())).toEqual({ ok: true });
  const [nome] = readdirSync(pasta).filter((a) => a.endsWith('.qdpx'));
  copyFileSync(join(pasta, nome!), destino);
  return readFileSync(destino);
}

/** O `.qdpx` com a primeira codificação (`Coding`) do `project.qde` tirada, como o ATLAS.ti a gravaria. */
async function semAPrimeiraCodificacao(arquivo: string): Promise<Buffer> {
  const entradas = (await lerZip(arquivo)).filter((e) => !e.nome.endsWith('/'));
  const mexidas = entradas.map((e) => {
    if (e.nome !== 'project.qde') return { nome: e.nome, dados: e.dados };
    const qde = e.dados.toString('utf8').replace(/\n *<Coding guid="[^"]+"[^>]*>\n *<CodeRef targetGUID="[^"]+"\/>\n *<\/Coding>/, '');
    expect(qde.length).toBeLessThan(e.dados.length);
    return { nome: e.nome, dados: qde };
  });
  return zipNaMemoria(mexidas);
}

test('projeto fictício: QDPX exportado e reimportado sem mudança, zero itens; uma codificação apagada, um item aplicado num lote e desfeito num passo; sem o modo, Recusa', async () => {
  const pasta = pastaTemporaria('sistemica-e2e-importar-qdpx-');
  const arquivo = join(pastaTemporaria('sistemica-e2e-importar-qdpx-de-'), 'volta.qdpx');
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), exportarPara: pasta, importarDe: arquivo });
  try {
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    const pacote = await page.evaluate(() => window.sistemica.projeto.abrirPacote());
    if (!('idProjeto' in pacote)) throw new Error('pacote não instalou');
    expect(await page.evaluate((idProjeto) => window.sistemica.projeto.abrir({ idProjeto }), pacote.idProjeto)).toMatchObject({ somenteLeitura: false });
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    await exportarPara(page, pasta, arquivo);

    expect(await analisar(page)).toMatchObject({ formato: 'qdpx', arquivo: 'volta.qdpx', itens: [], avisos: [], erros: [] });

    writeFileSync(arquivo, await semAPrimeiraCodificacao(arquivo));
    const a = (await analisar(page)) as AnaliseImportacao;
    expect(a.erros).toEqual([]);
    expect(a.itens.map((i) => [i.tipo, i.situacao, i.marcado])).toEqual([['codigo.remover', 'muda', true]]);
    expect('operacoes' in a.itens[0]!).toBe(false);
    const r = await page.evaluate((e) => window.sistemica.importar.aplicar(e), { idAnalise: a.idAnalise, escolhidos: [a.itens[0]!.id] });
    expect(r).toMatchObject({ lote: expect.any(Number), pilha: { desfazer: 'Importação do QDPX (volta.qdpx)' } });
    expect(await page.evaluate(() => window.sistemica.desfazer())).toMatchObject({ resumo: 'Desfeito: Importação do QDPX (volta.qdpx)' });

    // sem o modo administrador: Recusa antes do diálogo
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: false }));
    expect(await analisar(page)).toMatchObject({ recusado: true, motivo: expect.stringMatching(/modo administrador/) });
  } finally {
    await app.close();
  }
});

test('projeto grande com a Tabela rolando: ida e volta do QDPX (exportar e analisar), análise em até 15 s, laço do principal até 100 ms fora da cópia, zero itens', async () => {
  test.setTimeout(300_000);
  const pasta = pastaTemporaria('sistemica-e2e-importar-qdpx-grande-');
  const arquivo = join(pastaTemporaria('sistemica-e2e-importar-qdpx-de-'), 'grande.qdpx');
  const { app, page } = await lancar({ pacote: await pacoteGrande(), exportarPara: pasta, importarDe: arquivo });
  try {
    await entrarNoProjeto(page);
    await expect(page.getByTestId('grade')).toBeVisible();
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    const te = Date.now();
    await exportarPara(page, pasta, arquivo);
    const exportar = Date.now() - te;
    await page.evaluate(() => {
      const w = window as Janela;
      w.__progressos = [];
      window.sistemica.tarefa.aoProgresso((p) => w.__progressos!.push(p));
    });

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
      void window.sistemica.importar.analisar({ formato: 'qdpx' }).then((r) => (w.__resposta = r), (e: Error) => (w.__resposta = { rejeitou: e.message }));
    });
    // a cópia instantânea acaba antes do processo isolado: o primeiro progresso com total vem dele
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
    console.log(`[tempo] QDPX: exportar ${exportar} ms; analisar ${pronto} ms; ida e volta ${exportar + pronto} ms`);
    console.log(`[tempo] janela da cópia instantânea até a leitura isolada começar: ${janelaCopia} ms (atraso do laço nela: ${naCopia} ms); ${quadros} quadros de rolagem`);
    expect(resposta).toMatchObject({ formato: 'qdpx', itens: [], avisos: [], erros: [] });
    conferirTempo('analisar o QDPX do projeto grande', pronto, 15_000);
    conferirTempo('atraso máximo do laço do principal fora da cópia (análise do QDPX)', maior, 100);
    expect(quadros).toBeGreaterThan(10);
    const ps = await page.evaluate(() => (window as Janela).__progressos ?? []);
    expect(ps[0]).toMatchObject({ rotulo: 'Analisando o QDPX', feito: 0, total: null });
    expect(new Set(ps.map((p) => p.id)).size).toBe(1);
  } finally {
    await app.close();
  }
});
