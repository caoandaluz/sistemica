import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { BackupInfo, Progresso } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar, pacoteFicticio, pacoteGrande } from './ajuda';
import { conferirTempo } from './tempo';

// Reconstruir e substituir (contrato 4 e 3.5, v1.9; Tarefa 5) pelo preload real: conferir com a origem fora da janela
// (com progresso), uma mudança feita por fora do programa vira diferença com `idConferencia`, e substituir (modo
// administrador) guarda o banco reconstruído como backup `reconstrucao`, restaura-o com o `antes-restauracao` e reabre o
// projeto; a conferência seguinte dá igual. No projeto sintético grande, os tempos de conferir e de substituir e o atraso
// do laço do principal durante a conferência (fora da janela da cópia instantânea).

type Janela = Window & { __progressos?: Progresso[]; __resposta?: unknown; __ouvindo?: boolean };
type Conferencia = { igual: boolean; diferencas: string[]; idConferencia?: string };

const atrasoLaco = (app: ElectronApplication) => app.evaluate(() => (globalThis as { __sistemicaAtrasoLaco?: number }).__sistemicaAtrasoLaco ?? -1);

/** Muda o banco do projeto por fora do programa (outra conexão, do processo do teste). */
function porFora(banco: string, sql: string): void {
  const db = new DatabaseSync(banco);
  try {
    db.exec(sql);
  } finally {
    db.close();
  }
}

async function bancoDoProjeto(page: Page, dadosApp: string): Promise<string> {
  const [p] = await page.evaluate(() => window.sistemica.projeto.listar());
  return join(dadosApp, 'projetos', p!.idProjeto, 'projeto.sqlite');
}

type Medida = { ms: number; atraso: number; janelaCopia: number; resposta: Conferencia; progressos: Progresso[] };

/** Confere pelo preload e mede o tempo até a resposta e o atraso do laço do principal fora da janela da cópia. */
async function conferirMedindo(app: ElectronApplication, page: Page): Promise<Medida> {
  await page.evaluate(() => {
    const w = window as Janela;
    w.__progressos = [];
    w.__resposta = undefined;
    if (w.__ouvindo) return;
    w.__ouvindo = true;
    window.sistemica.tarefa.aoProgresso((p) => w.__progressos!.push(p));
  });
  await atrasoLaco(app); // zera a medida
  const t0 = Date.now();
  await page.evaluate(() => {
    const w = window as Janela;
    void window.sistemica.reconstruir.conferir().then((r) => (w.__resposta = r), (e: Error) => (w.__resposta = { rejeitou: e.message }));
  });
  // a cópia instantânea é feita pelo principal antes de a thread começar a montar; o primeiro progresso com total vem
  // da thread, depois da criação do banco pela origem
  const comecou = () =>
    page.evaluate(() => {
      const w = window as Janela;
      return (w.__progressos ?? []).some((p) => p.total !== null) || w.__resposta !== undefined;
    });
  await expect.poll(comecou, { timeout: 120_000, intervals: [10] }).toBe(true);
  const janelaCopia = Date.now() - t0;
  await atrasoLaco(app); // ler zera: daqui em diante, fora da janela da cópia
  let atraso = 0;
  let resposta: unknown;
  for (;;) {
    resposta = await page.evaluate(() => (window as Janela).__resposta);
    atraso = Math.max(atraso, await atrasoLaco(app));
    if (resposta !== undefined) break;
    expect(Date.now() - t0).toBeLessThan(300_000);
    await page.waitForTimeout(50);
  }
  const ms = Date.now() - t0;
  const progressos = await page.evaluate(() => (window as Janela).__progressos ?? []);
  return { ms, atraso, janelaCopia, resposta: resposta as Conferencia, progressos };
}

async function substituirMedindo(page: Page, idConferencia: string): Promise<{ ms: number; resposta: unknown }> {
  const t0 = Date.now();
  const resposta = await page.evaluate((id) => window.sistemica.reconstruir.substituir({ idConferencia: id }), idConferencia);
  return { ms: Date.now() - t0, resposta };
}

test('projeto fictício: conferir igual, mudança por fora vira diferença, substituir pelo reconstruído e conferir igual de novo', async () => {
  test.setTimeout(240_000);
  const { app, page, dadosApp } = await lancar({ pacote: await pacoteFicticio() });
  try {
    await entrarNoProjeto(page);
    const lote = { descricao: 'Mudar estado', operacoes: [{ tipo: 'estado.mudar', alvo: { video: 'L', id: 'C0001' }, valor: 'analisar' }] };
    expect(await page.evaluate((e) => window.sistemica.lote.aplicar(e as never), lote)).toMatchObject({ lote: expect.any(Number) });
    const igual = await conferirMedindo(app, page);
    expect(igual.resposta).toEqual({ igual: true, diferencas: [] });
    expect(igual.progressos[0]).toMatchObject({ rotulo: 'Conferindo com a origem', feito: 0, total: null });

    const banco = await bancoDoProjeto(page, dadosApp);
    porFora(banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0001'");
    const dif = await conferirMedindo(app, page);
    expect(dif.resposta).toEqual({
      igual: false, diferencas: ['comentario_estado L:C0001: coluna estado: no banco "analisado", na reconstrução "analisar"'], idConferencia: expect.any(String),
    });

    // sem o modo administrador: recusa, sem mexer em nada
    expect(await page.evaluate((id) => window.sistemica.reconstruir.substituir({ idConferencia: id }), dif.resposta.idConferencia!)).toMatchObject({
      recusado: true, motivo: 'Ligue o modo administrador em Configurações para substituir pela reconstrução.',
    });
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    const sub = await substituirMedindo(page, dif.resposta.idConferencia!);
    expect(sub.resposta).toMatchObject({ somenteLeitura: false });
    const backups = (await page.evaluate(() => window.sistemica.backup.listar())) as BackupInfo[];
    expect(backups.filter((b) => b.motivo === 'reconstrucao')).toEqual([expect.objectContaining({ protegido: true })]);
    expect(backups.filter((b) => b.motivo === 'antes-restauracao')).toEqual([expect.objectContaining({ protegido: true })]);
    expect(await page.evaluate(() => window.sistemica.pilha.obter())).toMatchObject({ desfazer: null, refazer: null });
    expect((await conferirMedindo(app, page)).resposta).toEqual({ igual: true, diferencas: [] });
    console.log(`[tempo] reconstruir fictício: conferir igual ${igual.ms} ms, conferir com diferença ${dif.ms} ms, substituir ${sub.ms} ms`);
  } finally {
    await app.close();
  }
});

test('projeto sintético grande: tempos de conferir e de substituir e o laço do principal durante a conferência', async () => {
  test.setTimeout(480_000);
  const { app, page, dadosApp } = await lancar({ pacote: await pacoteGrande() });
  try {
    await entrarNoProjeto(page);
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    // eventos de dados para a reconstrução refazer: um lote grande (até 5.000 operações), desfeito e refeito, e outro
    const comentarios = await page.evaluate(async () => {
      const linhas = (await window.sistemica.tabela.obter()) as { video: 'L' | 'E'; id: string }[];
      const ops = (valor: string) => linhas.slice(0, 4000).map((l) => ({ tipo: 'estado.mudar', alvo: { video: l.video, id: l.id }, valor }));
      await window.sistemica.lote.aplicar({ descricao: 'Lote grande', operacoes: ops('analisar') } as never);
      await window.sistemica.desfazer();
      await window.sistemica.refazer();
      await window.sistemica.lote.aplicar({ descricao: 'Lote grande 2', operacoes: ops('confiavel') } as never);
      return linhas.length;
    });
    expect(comentarios).toBeGreaterThan(4000);
    const igual = await conferirMedindo(app, page);
    expect(igual.resposta).toEqual({ igual: true, diferencas: [] });
    porFora(
      await bancoDoProjeto(page, dadosApp),
      `UPDATE comentario_estado SET estado = CASE estado WHEN 'analisado' THEN 'analisar' ELSE 'analisado' END
        WHERE (video, id) = (SELECT video, id FROM comentario_estado ORDER BY video, id LIMIT 1)`,
    );
    const dif = await conferirMedindo(app, page);
    expect(dif.resposta).toMatchObject({ igual: false, idConferencia: expect.any(String) });
    expect(dif.resposta.diferencas).toHaveLength(1);
    const sub = await substituirMedindo(page, dif.resposta.idConferencia!);
    expect(sub.resposta).toMatchObject({ somenteLeitura: false });
    const depois = await conferirMedindo(app, page);
    expect(depois.resposta).toEqual({ igual: true, diferencas: [] });
    const eventos = igual.progressos.at(-1)?.total ?? 0;
    console.log(`[tempo] reconstruir grande (${eventos} eventos de dados): conferir igual ${igual.ms} ms (cópia até o primeiro total ${igual.janelaCopia} ms)`);
    console.log(`[tempo] reconstruir grande: conferir com diferença ${dif.ms} ms; substituir ${sub.ms} ms; conferir depois ${depois.ms} ms`);
    conferirTempo('atraso máximo do laço do principal durante a conferência (grande, igual)', igual.atraso, 100);
    conferirTempo('atraso máximo do laço do principal durante a conferência (grande, com diferença)', dif.atraso, 100);
  } finally {
    await app.close();
  }
});
