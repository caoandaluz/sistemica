import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { expect, test, type Page } from '@playwright/test';
import { build, type Rollup } from 'vite';
import { entrarNoProjeto, lancar, pacoteFicticio, pastaTemporaria } from './ajuda';

// Prova do PNG (Tarefa 4a, Review Focus 4): um SVG com rótulo comprido, emoji com modificador de tom de pele, bandeira e
// `<img src=x onerror=alert(1)>` vira PNG pelo caminho da interface (`src/renderer/graficos/exportarGrafico.ts`: SVG →
// `data:image/svg+xml` → canvas → PNG) e pelo canal `exportar.grafico`, dentro da janela real do app (CSP de verdade,
// `img-src` com `data:` e sem `blob:`), com o projeto fictício aberto. O código da interface é empacotado aqui pelo vite
// (`prova-png/entrada.tsx`) e rodado na janela: o app não tem gancho de teste na interface.

type Prova = {
  ROTULOS: Record<string, string>;
  desenhar(): SVGSVGElement;
  exportar(nome: string, titulo: string, rodape: string): Promise<{ ok: true } | { erro: string }>;
  svgExportado(titulo: string, rodape: string): string;
  moldura(titulo: string): Promise<{ titulo: string; rodape: string }>;
};
declare global {
  interface Window {
    __provaPng: Prova;
    __alertas: string[];
  }
}

let codigo: Promise<string> | null = null;

/** A entrada da prova empacotada num IIFE (`window.__provaPng`), uma vez por execução. */
function codigoDaProva(): Promise<string> {
  codigo ??= (async () => {
    const saida = await build({
      configFile: false,
      logLevel: 'warn',
      root: resolve(__dirname, '..', '..'),
      plugins: [react()],
      define: { 'process.env.NODE_ENV': '"production"' },
      build: {
        write: false,
        minify: false,
        emptyOutDir: false,
        lib: { entry: join(__dirname, 'prova-png', 'entrada.tsx'), formats: ['iife'], name: '__provaPng', fileName: () => 'prova.js' },
      },
    });
    const r = (Array.isArray(saida) ? saida[0] : saida) as Rollup.RollupOutput;
    const js = r.output.find((o) => o.type === 'chunk');
    if (!js || js.type !== 'chunk') throw new Error('a prova não foi empacotada');
    return js.code;
  })();
  return codigo;
}

async function carregarProva(page: Page): Promise<void> {
  // o alert vira registro: se algo executar, o teste vê
  await page.evaluate(() => {
    window.__alertas = [];
    window.alert = (m?: unknown) => void window.__alertas.push(String(m));
  });
  await page.evaluate(`${await codigoDaProva()}\n;window.__provaPng = __provaPng; void 0;`);
}

const TITULO = 'Prova do PNG — os dois vídeos, com R17, sem esquema, evento 1, 29/11/2026';
const RODAPE = 'Recorte: os dois vídeos, com R17, sem esquema, evento 1, 29/11/2026';

test('um SVG com emoji, bandeira e <img onerror> vira PNG pelo canal, sem executar nada', async () => {
  const pasta = pastaTemporaria('sistemica-e2e-png-');
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), exportarPara: pasta });
  const dialogos: string[] = [];
  page.on('dialog', (d) => {
    dialogos.push(d.type());
    void d.dismiss();
  });
  try {
    await entrarNoProjeto(page, 'Teste');
    await carregarProva(page);

    // o SVG da tela tem os rótulos como texto (nenhum <img> nasceu deles)
    await page.evaluate(() => window.__provaPng.desenhar());
    const svg = page.locator('[data-prova-png] svg');
    await expect(svg).toHaveAttribute('role', 'img');
    await expect(svg).toContainText('<img src=x onerror=alert(1)>');
    expect(await page.locator('img[src="x"]').count()).toBe(0);

    // o SVG exportado: estilos em atributos, rótulos escapados, título e rodapé do recorte, cores do tema claro mesmo
    // com o tema escuro ligado
    const xml = await page.evaluate(
      ([t, r]) => {
        document.body.classList.add('tema-escuro');
        try {
          return window.__provaPng.svgExportado(t, r);
        } finally {
          document.body.classList.remove('tema-escuro');
        }
      },
      [TITULO, RODAPE] as const,
    );
    expect(xml).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(xml).not.toMatch(/<img|<script|<foreignObject|onerror=["']/i);
    expect(xml).toContain('👍🏽');
    expect(xml).toContain('🇧🇷');
    expect(xml).toContain(TITULO);
    expect(xml).toContain(RODAPE);
    expect(xml).not.toContain('var(');
    expect(xml).not.toMatch(/ class=/);
    expect(xml).toContain('rgb(27, 36, 48)'); // --texto do tema claro
    expect(xml).not.toContain('rgb(233, 237, 242)'); // --texto do tema escuro
    // o rótulo comprido não foi cortado no gráfico (o corte é de quem desenha); o título e o rodapé cabem inteiros
    expect(xml).toContain(await page.evaluate(() => window.__provaPng.ROTULOS.comprido!));

    // SVG → data: → canvas → PNG → canal → arquivo
    const r = await page.evaluate(([t, ro]) => window.__provaPng.exportar('Prova: PNG <img>', t, ro), [TITULO, RODAPE] as const);
    expect(r).toEqual({ ok: true });
    expect(readdirSync(pasta)).toEqual(['Prova_ PNG _img_.png']);
    const arquivo = join(pasta, 'Prova_ PNG _img_.png');
    const png = readFileSync(arquivo);
    // fica em test-results/ para quem quiser olhar
    mkdirSync(test.info().outputDir, { recursive: true });
    writeFileSync(test.info().outputPath('prova.png'), png);
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(png.subarray(12, 16).toString('latin1')).toBe('IHDR');
    const largura = png.readUInt32BE(16);
    const altura = png.readUInt32BE(20);
    expect(largura).toBeGreaterThan(0);
    expect(altura).toBeGreaterThan(0);

    // relido pelo nativeImage do principal: o tamanho do IHDR, fundo claro no canto, e as barras desenhadas
    const relido = await app.evaluate(({ nativeImage }, caminho) => {
      const img = nativeImage.createFromPath(caminho);
      const { width, height } = img.getSize();
      const bmp = img.toBitmap(); // BGRA
      const px = (x: number, y: number) => [...bmp.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
      let azul = 0;
      let laranja = 0;
      let escuro = 0;
      for (let i = 0; i < bmp.length; i += 4) {
        const [b, g, r] = [bmp[i]!, bmp[i + 1]!, bmp[i + 2]!];
        if (Math.abs(r - 0x2f) < 6 && Math.abs(g - 0x6f) < 6 && Math.abs(b - 0xb3) < 6) azul++;
        if (Math.abs(r - 0xb3) < 6 && Math.abs(g - 0x56) < 6 && Math.abs(b - 0x2f) < 6) laranja++;
        if (r < 80 && g < 80 && b < 80) escuro++;
      }
      return { vazia: img.isEmpty(), width, height, canto: px(1, 1), azul, laranja, escuro };
    }, arquivo);
    expect(relido.vazia).toBe(false);
    expect([relido.width, relido.height]).toEqual([largura, altura]);
    expect(relido.canto).toEqual([0xff, 0xff, 0xff, 0xff]);
    expect(relido.azul).toBeGreaterThan(100);
    expect(relido.laranja).toBeGreaterThan(100);
    expect(relido.escuro).toBeGreaterThan(100); // o texto (título, rótulos, rodapé)

    // pelo botão do Quadro: o mesmo caminho, com título e rodapé do recorte e o último evento do projeto aberto
    const [ultimo] = (await page.evaluate(() => window.sistemica.historico.consultar({ pagina: 0 }))) as { n: number }[];
    const m = await page.evaluate(() => window.__provaPng.moldura('Prova do quadro'));
    expect(m.titulo).toMatch(new RegExp(`^Prova do quadro — os dois vídeos, com R17, (sem esquema|ativo: .+), evento ${ultimo!.n}, \\d\\d/\\d\\d/\\d{4}$`));
    expect(m.rodape).toBe(`Recorte: ${m.titulo.slice('Prova do quadro — '.length)}`);
    const quadro = page.locator('[data-prova-quadro]');
    await expect(quadro.getByRole('heading', { name: 'Prova do quadro' })).toBeVisible();
    await expect(quadro.getByRole('button', { name: 'Explicação' })).toBeVisible();
    await quadro.getByRole('button', { name: 'Exportar Prova do quadro em PNG' }).click();
    await expect.poll(() => readdirSync(pasta).sort()).toEqual(['Prova do quadro.png', 'Prova_ PNG _img_.png']);
    const doQuadro = readFileSync(join(pasta, 'Prova do quadro.png'));
    expect([...doQuadro.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(doQuadro.readUInt32BE(16)).toBeGreaterThan(0);
    expect(doQuadro.readUInt32BE(20)).toBeGreaterThan(0);

    // o gráfico com role="group" (marcas clicáveis) também exporta pelo Quadro
    const quadroGrupo = page.locator('[data-prova-quadro-grupo]');
    await expect(quadroGrupo.locator('svg')).toHaveAttribute('role', 'group');
    await quadroGrupo.getByRole('button', { name: 'Exportar Prova do quadro interativo em PNG' }).click();
    await expect.poll(() => readdirSync(pasta).sort()).toEqual(['Prova do quadro interativo.png', 'Prova do quadro.png', 'Prova_ PNG _img_.png']);
    expect([...readFileSync(join(pasta, 'Prova do quadro interativo.png')).subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    // nada executou: nenhum alert, nenhum diálogo, nenhum <img> criado
    expect(await page.evaluate(() => window.__alertas)).toEqual([]);
    expect(dialogos).toEqual([]);
    expect(await page.locator('img[src="x"]').count()).toBe(0);
  } finally {
    await app.close();
  }
});

