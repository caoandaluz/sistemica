import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { EventoResumo, LinhaTabela, PontoInfo } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar } from './ajuda';

// Medidas da Etapa 2 com o pacote real (Tarefa 10, Step 2): backup de abertura e quadros da Tabela enquanto ele corre,
// abrir com as checagens e restaurar um ponto com ~500 eventos depois dele. Roda só localmente, com
// SISTEMICA_PACOTE_REAL apontando para o pacote, sempre numa pasta de dados temporária. Só imprime tempos e contagens.
const PACOTE = process.env.SISTEMICA_PACOTE_REAL;

test.skip(!PACOTE || !existsSync(PACOTE), 'sem SISTEMICA_PACOTE_REAL');

const RODADAS = 5;

function pastaBackups(dadosApp: string): string {
  const raiz = join(dadosApp, 'projetos');
  const [id] = readdirSync(raiz).filter((n) => !n.startsWith('.'));
  return join(raiz, id!, 'backups');
}

const jsonsDeAbertura = (pasta: string) => readdirSync(pasta).filter((n) => /-abertura(-\d+)?\.json$/.test(n));

/** Liga, na página, a medida do maior intervalo entre quadros com a grade rolando um passo a cada quadro. */
async function comecarQuadros(page: Page): Promise<void> {
  await page.getByTestId('grade').evaluate((g) => {
    const m = { maior: 0, quadros: 0, parar: false };
    (window as unknown as { __quadros: typeof m }).__quadros = m;
    const max = g.scrollHeight - g.clientHeight;
    let ultimo = performance.now();
    let i = 0;
    const passo = (agora: number) => {
      m.maior = Math.max(m.maior, agora - ultimo);
      m.quadros++;
      ultimo = agora;
      i = (i + 1) % 80;
      g.scrollTop = (max * (i < 40 ? i : 80 - i)) / 40;
      if (!m.parar) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  });
}

async function pararQuadros(page: Page): Promise<{ maior: number; quadros: number }> {
  return page.evaluate(() => {
    const m = (window as unknown as { __quadros: { maior: number; quadros: number; parar: boolean } }).__quadros;
    m.parar = true;
    return { maior: m.maior, quadros: m.quadros };
  });
}

/**
 * Espera um `.json` de abertura novo na pasta de backups; devolve os instantes (Date.now) em que apareceram o
 * `.parcial` (a cópia começou a ser gravada) e o `.json` (o backup conferido e com nome final).
 */
async function esperarBackupNovo(pasta: string, antes: Set<string>, prazoMs = 60_000): Promise<{ parcial: number | null; json: number }> {
  const fim = Date.now() + prazoMs;
  let parcial: number | null = null;
  while (Date.now() < fim) {
    const nomes = readdirSync(pasta);
    if (parcial === null && nomes.some((n) => /-abertura(-\d+)?\.sqlite\.parcial$/.test(n))) parcial = Date.now();
    if (nomes.some((n) => /-abertura(-\d+)?\.json$/.test(n) && !antes.has(n))) return { parcial, json: Date.now() };
    await new Promise((r) => setTimeout(r, 2));
  }
  throw new Error('o backup de abertura não apareceu no prazo');
}

test('etapa 2 real: backup de abertura, quadros da Tabela, abrir com checagens e restaurar ponto', async () => {
  test.setTimeout(900_000);
  // primeira abertura: instala o pacote real e espera o primeiro backup de abertura
  const primeira = await lancar({ pacote: PACOTE! });
  const dadosApp = primeira.dadosApp;
  try {
    await entrarNoProjeto(primeira.page, 'Teste');
    await primeira.page.locator('[data-testid=linha]').first().waitFor({ timeout: 120_000 });
    await expect.poll(() => jsonsDeAbertura(pastaBackups(dadosApp)).length, { timeout: 60_000 }).toBe(1);
  } finally {
    await primeira.app.close();
  }

  const { app, page } = await lancar({ dadosApp });
  try {
    const botao = page.getByRole('button', { name: /Laje e Eduardo/ });
    await expect(botao).toBeVisible();
    const pasta = pastaBackups(dadosApp);

    // 1) abrir pela interface: do clique à primeira linha (checagens, SHA-256 da origem, tabela) e o backup de abertura
    let antes = new Set(jsonsDeAbertura(pasta));
    const t0 = Date.now();
    await botao.click();
    await page.locator('[data-testid=linha]').first().waitFor();
    const primeiraLinha = Date.now() - t0;
    await comecarQuadros(page);
    const b0 = await esperarBackupNovo(pasta, antes);
    const q0 = await pararQuadros(page);
    console.log(`[medida] interface: clique até a primeira linha ${primeiraLinha} ms; backup de abertura pronto ${b0.json - t0} ms depois do clique; maior intervalo entre quadros depois da primeira linha ${Math.round(q0.maior)} ms (${q0.quadros} quadros)`);

    // 2) reabrir o mesmo projeto pelo canal, com a Tabela na tela rolando: tempo de `projeto.abrir` (checagens) e
    // do backup de abertura, e o maior intervalo entre quadros na Tabela durante tudo isso
    const id = await page.evaluate(() => window.sistemica.projeto.listar().then((l) => l[0]!.idProjeto));
    for (let r = 1; r <= RODADAS; r++) {
      antes = new Set(jsonsDeAbertura(pasta));
      await comecarQuadros(page);
      await page.waitForTimeout(300);
      const a0 = Date.now();
      const espera = esperarBackupNovo(pasta, antes);
      const resposta = await page.evaluate((idProjeto) => {
        const t = performance.now();
        return window.sistemica.projeto.abrir({ idProjeto }).then((x) => ({ ms: performance.now() - t, x }));
      }, id);
      const a1 = Date.now();
      expect(resposta.x).toMatchObject({ somenteLeitura: false });
      const b = await espera;
      await page.waitForTimeout(300);
      const q = await pararQuadros(page);
      const parcial = b.parcial === null ? '?' : `${b.parcial - a0}`;
      console.log(`[medida] rodada ${r}: projeto.abrir ${Math.round(resposta.ms)} ms (resposta em ${a1 - a0} ms); .parcial visto em ${parcial} ms e backup pronto em ${b.json - a0} ms, contados do pedido; maior intervalo entre quadros ${Math.round(q.maior)} ms (${q.quadros} quadros)`);
    }

    // 3) ponto com ~500 eventos depois dele: ponto, um lote de 500 estado.mudar, restaurar com o modo administrador
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    const linhas = (await page.evaluate(() => window.sistemica.tabela.obter())) as LinhaTabela[];
    const alvos = linhas.filter((l) => l.estado !== 'analisar').slice(0, 500).map((l) => ({ video: l.video, id: l.id }));
    expect(alvos).toHaveLength(500);
    const ponto = await page.evaluate(() => window.sistemica.ponto.criar({ nome: 'Medida 500 eventos' }));
    expect(ponto).toHaveProperty('id');
    const lote = await page.evaluate(
      (as) => window.sistemica.lote.aplicar({ descricao: 'Medida', operacoes: as.map((alvo) => ({ tipo: 'estado.mudar' as const, alvo, valor: 'analisar' as const })) }),
      alvos,
    );
    expect(lote).toHaveProperty('lote');
    const pontos = (await page.evaluate(() => window.sistemica.ponto.listar())) as PontoInfo[];
    const p = pontos.find((x) => x.nome === 'Medida 500 eventos')!;
    const ultimo = ((await page.evaluate(() => window.sistemica.historico.consultar({ pagina: 0 }))) as EventoResumo[])[0]!.n;
    const restaurado = await page.evaluate((idPonto) => {
      const t = performance.now();
      return window.sistemica.ponto.restaurar({ id: idPonto }).then((x) => ({ ms: performance.now() - t, ok: 'lote' in x }));
    }, p.id);
    expect(restaurado.ok).toBe(true);
    const depois = (await page.evaluate((as) => window.sistemica.tabela.linhas({ alvos: as }), alvos)) as LinhaTabela[];
    expect(depois.filter((l) => l.estado === 'analisar')).toHaveLength(0);
    console.log(`[medida] restaurar ponto com ${ultimo - p.evento} eventos depois dele: ${Math.round(restaurado.ms)} ms`);
  } finally {
    await app.close();
  }
});
