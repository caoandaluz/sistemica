import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { expect, test } from '@playwright/test';
import type { EntradaExportarTabela } from '../../src/compartilhado/tipos';
import { lancar, pastaTemporaria } from './ajuda';

// Canais de exportar (contrato 4, v1.8) com o preload real e o gancho `SISTEMICA_EXPORTAR_PARA` no lugar do diálogo:
// uma tabela pequena em xlsx e em csv e um PNG de verdade (desenhado num canvas da janela e regravado pelo nativeImage
// do principal), relidos do disco. Não precisa de projeto aberto.

const TABELA: EntradaExportarTabela = {
  nome: '../Contagens: categoria',
  formato: 'xlsx',
  titulo: 'Contagens — os dois vídeos, com R17, ativo: Proposta, evento 3, 29/11/2026',
  rodape: 'Recorte: os dois vídeos, com R17, ativo: Proposta, evento 3, 29/11/2026',
  colunas: ['Categoria', '=1+1', 'Comentários'],
  linhas: [
    ['Economia', '@x', 12],
    ['Política', '-3', 4.5],
    ['Sem dados', null, 0],
  ],
};

test('exporta tabela em xlsx e csv e um gráfico PNG pelo gancho, e recusa entrada fora do contrato', async () => {
  const pasta = pastaTemporaria('sistemica-e2e-exportar-');
  const { app, page } = await lancar({ exportarPara: pasta });
  try {
    // xlsx
    expect(await page.evaluate((t) => window.sistemica.exportar.tabela(t), TABELA)).toEqual({ ok: true });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(join(pasta, '_Contagens_ categoria.xlsx'));
    const ws = wb.worksheets[0]!;
    expect(ws.name).toBe('_Contagens_ categoria');
    const valores = (n: number) => (ws.getRow(n).values as unknown[]).slice(1);
    expect(valores(1)).toEqual([TABELA.titulo]);
    expect(valores(2)).toEqual(['Categoria', '=1+1', 'Comentários']);
    expect(valores(3)).toEqual(['Economia', '@x', 12]);
    expect(valores(4)).toEqual(['Política', '-3', 4.5]);
    expect(valores(5)).toEqual(['Sem dados', undefined, 0]);
    expect(valores(6)).toEqual([TABELA.rodape]);
    expect(ws.getCell(2, 2).formula).toBeUndefined();
    expect(ws.getCell(2, 2).type).toBe(ExcelJS.ValueType.String);

    // csv
    expect(await page.evaluate((t) => window.sistemica.exportar.tabela({ ...t, formato: 'csv', nome: 'nul' }), TABELA)).toEqual({ ok: true });
    const csv = readFileSync(join(pasta, '_nul.csv'));
    expect([...csv.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(csv.subarray(3).toString('utf8').split('\r\n')).toEqual([
      TABELA.titulo,
      "Categoria;'=1+1;Comentários",
      "Economia;'@x;12",
      "Política;'-3;4,5",
      'Sem dados;;0',
      TABELA.rodape,
      '',
    ]);

    // PNG desenhado na janela, regravado pelo nativeImage do principal
    const enviado = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 120;
      c.height = 80;
      const g = c.getContext('2d')!;
      g.fillStyle = '#2f6fb3';
      g.fillRect(0, 0, 60, 80);
      g.fillStyle = '#b3562f';
      g.fillRect(60, 0, 60, 80);
      return c.toDataURL('image/png').slice('data:image/png;base64,'.length);
    });
    expect(await page.evaluate((png) => window.sistemica.exportar.grafico({ nome: 'Gráfico: Laje/Eduardo', png }), enviado)).toEqual({ ok: true });
    const gravado = readFileSync(join(pasta, 'Gráfico_ Laje_Eduardo.png'));
    expect([...gravado.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect([gravado.readUInt32BE(16), gravado.readUInt32BE(20)]).toEqual([120, 80]);
    // o arquivo gravado decodifica de novo, com o mesmo tamanho e as duas cores
    const relido = await app.evaluate(({ nativeImage }, arquivo) => {
      const img = nativeImage.createFromPath(arquivo);
      const bmp = img.toBitmap(); // BGRA
      const px = (x: number, y: number) => [...bmp.subarray((y * 120 + x) * 4, (y * 120 + x) * 4 + 4)];
      return { vazia: img.isEmpty(), tamanho: img.getSize(), esquerda: px(10, 10), direita: px(110, 70) };
    }, join(pasta, 'Gráfico_ Laje_Eduardo.png'));
    expect(relido).toEqual({ vazia: false, tamanho: { width: 120, height: 80 }, esquerda: [0xb3, 0x6f, 0x2f, 0xff], direita: [0x2f, 0x56, 0xb3, 0xff] });

    // assinatura e IHDR certos, corpo estragado: o nativeImage de verdade decodifica vazio e o canal recusa
    const estragado = Buffer.concat([Buffer.from(enviado, 'base64').subarray(0, 33), Buffer.alloc(30, 7)]).toString('base64');
    const r = await page.evaluate((png) => window.sistemica.exportar.grafico({ nome: 'estragado', png }), estragado);
    expect(r).toEqual({ erro: 'A imagem do gráfico não é um PNG válido.' });
    // prefixo data: e texto que não é PNG
    expect(await page.evaluate((png) => window.sistemica.exportar.grafico({ nome: 'g', png: `data:image/png;base64,${png}` }), enviado)).toHaveProperty('erro');
    expect(await page.evaluate(() => window.sistemica.exportar.grafico({ nome: 'g', png: btoa('não é png') }))).toHaveProperty('erro');

    // entrada fora do contrato: o principal recusa (a promessa rejeita) e não grava nada
    const fora = await page.evaluate(async (t) => {
      const tentar = (p: unknown) =>
        window.sistemica.exportar.tabela(p as never).then(
          () => 'aceitou',
          (e: Error) => e.message,
        );
      return [
        await tentar({ ...t, colunas: ['a'], linhas: Array.from({ length: 5001 }, () => [1]) }),
        await tentar({ ...t, linhas: [['a', 'b']] }),
        await tentar({ ...t, colunas: ['a'], linhas: [['x'.repeat(501)]] }),
        await tentar({ ...t, caminho: 'C:\\fora.xlsx' }),
      ];
    }, TABELA);
    for (const m of fora) expect(m).toContain('Pedido inválido.');
    expect(readdirSync(pasta).sort()).toEqual(['Gráfico_ Laje_Eduardo.png', '_Contagens_ categoria.xlsx', '_nul.csv'].sort());
  } finally {
    await app.close();
  }
});
