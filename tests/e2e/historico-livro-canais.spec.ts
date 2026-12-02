import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { LoteResumo } from '../../src/compartilhado/tipos';
import { lerPlanilha } from '../unit/exportar/ler';
import { entrarNoProjeto, lancar, pacoteFicticio, pastaTemporaria } from './ajuda';

// Os canais da Tarefa 10 (contrato 4, v1.9) pelo preload real, antes das telas (Tarefas 12 a 14): histórico com
// filtros e cursor, registro exportado pelo gancho `SISTEMICA_EXPORTAR_PARA`, regras e exemplos do livro, renomear com
// recusa e `mudou: ['livro']`, e a preferência `intervaloBackup`.

const L1 = { video: 'L' as const, id: 'C0001' };

test('histórico, registro, livro, renomear e intervalo do backup pelo preload', async () => {
  test.setTimeout(120_000);
  const pasta = pastaTemporaria('sistemica-e2e-hist-');
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), exportarPara: pasta });
  try {
    await entrarNoProjeto(page, '=x');
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));

    // dois lotes: um de estado (descrição @x) e um de renomear
    const r1 = await page.evaluate((alvo) => window.sistemica.lote.aplicar({ descricao: '@x', operacoes: [{ tipo: 'estado.mudar', alvo, valor: 'analisar' }] }), L1);
    expect(r1).toMatchObject({ lote: expect.any(Number) });
    const r2 = await page.evaluate(() =>
      window.sistemica.lote.aplicar({ descricao: 'Renomear', operacoes: [{ tipo: 'categoria.renomear', codigo: 'SEG', nome: 'Segurança pública' }] }),
    );
    expect(r2).toMatchObject({ mudou: ['livro'] });
    // repetido (sem maiúsculas nem acentos) volta como Recusa
    const r3 = await page.evaluate(() =>
      window.sistemica.lote.aplicar({ descricao: 'Renomear', operacoes: [{ tipo: 'categoria.renomear', codigo: 'PRESO', nome: 'SEGURANCA PUBLICA' }] }),
    );
    expect(r3).toMatchObject({ recusado: true, motivo: expect.stringContaining('Já existe outro código com esse nome (SEG)') });

    // histórico: autor, tipo, alvo; o cursor
    const buscar = (filtro: object, cursor: number | null = null) =>
      page.evaluate(({ filtro, cursor }) => window.sistemica.historico.buscar({ filtro, cursor }), { filtro, cursor }) as Promise<{ lotes: LoteResumo[]; proximo: number | null }>;
    const doAutor = await buscar({ autor: '=x' });
    expect(doAutor.lotes.map((l) => l.descricao)).toEqual(['Renomear', '@x']);
    expect(doAutor.proximo).toBeNull();
    expect((await buscar({ tipos: ['categoria.renomear'] })).lotes.map((l) => l.descricao)).toEqual(['Renomear']);
    expect((await buscar({ alvo: L1 })).lotes.map((l) => l.descricao)).toEqual(['@x']);
    const tudo = await buscar({});
    expect(tudo.lotes.at(-1)!.n).toBe(1);
    expect(await buscar({}, tudo.lotes[0]!.n)).toMatchObject({ lotes: tudo.lotes.slice(1) });
    expect(await page.evaluate(() => window.sistemica.historico.autores())).toEqual(['=x', 'programa']);
    const lote = doAutor.lotes[1]!;
    expect(await page.evaluate((p) => window.sistemica.historico.eventos(p), { lote: lote.n, depois: 0 })).toMatchObject({ eventos: [{ tipo: 'estado.mudar' }], proximo: null });
    const recusado = await page.evaluate(() => window.sistemica.historico.buscar({ filtro: { tipos: ['x'] }, cursor: null }).then(() => 'aceitou', (e: Error) => e.message));
    expect(recusado).toContain('Pedido inválido.');

    // o registro, em csv e xlsx
    expect(await page.evaluate(() => window.sistemica.historico.exportar({ filtro: {}, formato: 'csv' }))).toEqual({ ok: true });
    expect(await page.evaluate(() => window.sistemica.historico.exportar({ filtro: { autor: '=x' }, formato: 'xlsx' }))).toEqual({ ok: true });
    const arquivos = readdirSync(pasta).sort();
    expect(arquivos.map((a) => a.replace(/\d{4}-\d{2}-\d{2} - e\d+/, 'D'))).toEqual(['Sistemica - registro - D.csv', 'Sistemica - registro - D.xlsx']);
    const csv = readFileSync(join(pasta, arquivos[0]!), 'utf8');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain(";'=x;");
    expect(csv).toContain(";'@x;");
    const xlsx = lerPlanilha(join(pasta, arquivos[1]!));
    expect(xlsx.linhas('Registro').slice(1).map((l) => l[3])).toEqual(['=x', '=x']);
    expect(xlsx.celula('Registro', 'D2')).toMatchObject({ tipo: 'texto', valor: '=x', formula: null });

    // o livro
    const regras = await page.evaluate(() => window.sistemica.livro.regras());
    expect(regras).toMatchObject({ regras: [{ id: 'R1' }, { id: 'R2' }, { id: 'R3' }] });
    expect((regras as { harmonizacao: unknown[] }).harmonizacao).toHaveLength(9);
    expect(await page.evaluate(() => window.sistemica.livro.exemplos({ codigo: 'SEG' }))).toMatchObject([{ alvo: { video: 'L', id: 'C0026' }, camada: 'literal' }]);

    // o intervalo do backup: 45 recusado, 15 gravado
    const r45 = await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'intervaloBackup', valor: 45 as never }).then(() => 'aceitou', (e: Error) => e.message));
    expect(r45).toContain('Valor inválido para intervaloBackup.');
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'intervaloBackup', valor: 15 }));
    expect(await page.evaluate(() => window.sistemica.preferencias.obter())).toMatchObject({ intervaloBackup: 15 });
  } finally {
    await app.close();
  }
});
