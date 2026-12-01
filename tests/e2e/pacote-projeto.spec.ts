import { readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { Progresso } from '../../src/compartilhado/tipos';
import { lerZip } from '../apoio/ler-zip';
import { entrarNoProjeto, lancar, pacoteFicticio, pacoteGrande, pastaTemporaria } from './ajuda';
import { conferirTempo } from './tempo';

// Exportar o pacote do projeto (contrato 1.5, "Pacote com o trabalho", e 4, v1.9; D4 = A) pelo preload real e o gancho
// `SISTEMICA_EXPORTAR_PARA`: o tamanho estimado, o zip sem e com os vídeos (entradas na ordem do contrato, vídeos sem
// compressão), o nome sugerido, o progresso e o tempo; o laço do principal não atrasa mais de 100 ms fora da janela da
// cópia instantânea (`__sistemicaAtrasoLaco`, zerado quando chega o primeiro progresso com total, que a thread só manda
// depois da cópia e das conferências dela). A volta (Step 6): exportar sem vídeos, apagar o projeto da pasta de dados,
// abrir o pacote pelo Abrir pacote, os mesmos estados e o aviso de vídeo, e ja-instalado no mesmo computador.

type Janela = Window & { __progressos?: Progresso[]; __resposta?: unknown; __ouvindo?: boolean };

const ORIGEM = [
  'corpus_comentarios.csv', 'mestre.jsonl', 'mestre.csv', 'codigos.json', 'mapa-dos-videos.json', 'transcricao-L.json', 'transcricao-E.json',
  'momentos-nao-casados.json', 'grupos-verificar.json', 'livro-de-codigos.md',
].map((n) => `origem/${n}`);
const SEM_VIDEOS = ['manifesto.json', ...ORIGEM, 'trabalho/info.json', 'trabalho/projeto.sqlite'];
const COM_VIDEOS = ['manifesto.json', ...ORIGEM, 'midia/video-L.mp4', 'midia/video-E.mp4', 'trabalho/info.json', 'trabalho/projeto.sqlite'];

const atrasoLaco = (app: ElectronApplication) => app.evaluate(() => (globalThis as { __sistemicaAtrasoLaco?: number }).__sistemicaAtrasoLaco ?? -1);

type Medida = { ms: number; atraso: number; janelaCopia: number; atrasoNaCopia: number; progressos: Progresso[] };

/** Exporta o pacote pelo preload e mede o tempo até a resposta e o atraso do laço do principal fora da janela da cópia. */
async function exportarMedindo(app: ElectronApplication, page: Page, comVideos: boolean): Promise<Medida> {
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
  await page.evaluate((comVideos) => {
    const w = window as Janela;
    void window.sistemica.projeto.exportarPacote({ comVideos }).then((r) => (w.__resposta = r), (e: Error) => (w.__resposta = { rejeitou: e.message }));
  }, comVideos);
  // a cópia instantânea (e a conferência dela, na thread) acabam antes do primeiro progresso com total
  const comecou = () =>
    page.evaluate(() => {
      const w = window as Janela;
      return (w.__progressos ?? []).some((p) => p.total !== null) || w.__resposta !== undefined;
    });
  await expect.poll(comecou, { timeout: 60_000, intervals: [10] }).toBe(true);
  const janelaCopia = Date.now() - t0;
  const atrasoNaCopia = await atrasoLaco(app); // ler zera: daqui em diante, fora da janela da cópia
  let atraso = 0;
  for (;;) {
    const resposta = await page.evaluate(() => (window as Janela).__resposta);
    atraso = Math.max(atraso, await atrasoLaco(app));
    if (resposta !== undefined) {
      expect(resposta).toEqual({ ok: true });
      break;
    }
    expect(Date.now() - t0).toBeLessThan(180_000);
    await page.waitForTimeout(50);
  }
  const ms = Date.now() - t0;
  const progressos = await page.evaluate(() => (window as Janela).__progressos ?? []);
  return { ms, atraso, janelaCopia, atrasoNaCopia, progressos };
}

test('projeto fictício: tamanho estimado, pacote sem e com os vídeos, nome sugerido, entradas, progresso, tempo e laço do principal', async () => {
  test.setTimeout(240_000);
  const pasta = pastaTemporaria('sistemica-e2e-pacote-exp-');
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), exportarPara: pasta });
  try {
    await entrarNoProjeto(page);
    const lote = { descricao: 'Mudar estado', operacoes: [{ tipo: 'estado.mudar', alvo: { video: 'L', id: 'C0001' }, valor: 'analisar' }] };
    const r = await page.evaluate((e) => window.sistemica.lote.aplicar(e as never), lote);
    expect(r).toMatchObject({ lote: expect.any(Number) });

    const tamanho = await page.evaluate(() => window.sistemica.projeto.tamanhoPacote());
    if ('erro' in tamanho) throw new Error('sem projeto');
    expect(tamanho.semVideos).toBeGreaterThan(0);
    expect(tamanho.comVideos).toBeGreaterThan(tamanho.semVideos);

    const sem = await exportarMedindo(app, page, false);
    const nomeSem = readdirSync(pasta).find((a) => !a.includes('com vídeos'))!;
    expect(nomeSem).toMatch(/^Sistemica - projeto - \d{4}-\d{2}-\d{2} - e\d+\.zip$/);
    const esSem = await lerZip(join(pasta, nomeSem));
    expect(esSem.map((e) => e.nome)).toEqual(SEM_VIDEOS);
    const info = JSON.parse(esSem.find((e) => e.nome === 'trabalho/info.json')!.dados.toString('utf8')) as { ultimoEvento: number; comVideos: boolean };
    expect(info).toMatchObject({ comVideos: false, ultimoEvento: Number(/ - e(\d+)\.zip$/.exec(nomeSem)![1]) });
    expect(sem.progressos[0]).toMatchObject({ rotulo: 'Exportando o pacote do projeto', feito: 0, total: null });
    expect(sem.progressos.at(-1)!.feito).toBe(sem.progressos.at(-1)!.total);

    const com = await exportarMedindo(app, page, true);
    const nomeCom = readdirSync(pasta).find((a) => a.endsWith(' - com vídeos.zip'))!;
    expect(nomeCom).toBeDefined();
    const esCom = await lerZip(join(pasta, nomeCom));
    expect(esCom.map((e) => e.nome)).toEqual(COM_VIDEOS);
    expect(esCom.filter((e) => e.metodo === 0).map((e) => e.nome)).toEqual(['midia/video-L.mp4', 'midia/video-E.mp4']);
    expect(readdirSync(pasta).some((a) => a.endsWith('.parcial'))).toBe(false);

    const mb = (n: string) => (statSync(join(pasta, n)).size / 1e6).toFixed(2);
    console.log(`[tempo] pacote fictício sem vídeos: ${sem.ms} ms (${mb(nomeSem)} MB; cópia e conferência até o primeiro total: ${sem.janelaCopia} ms, atraso do laço nela ${sem.atrasoNaCopia} ms)`);
    console.log(`[tempo] pacote fictício com vídeos: ${com.ms} ms (${mb(nomeCom)} MB; cópia e conferência até o primeiro total: ${com.janelaCopia} ms, atraso do laço nela ${com.atrasoNaCopia} ms)`);
    console.log(`[tempo] estimativa do tamanho: sem vídeos ${tamanho.semVideos} bytes, com vídeos ${tamanho.comVideos} bytes`);
    conferirTempo('atraso máximo do laço do principal fora da cópia (pacote fictício sem vídeos)', sem.atraso, 100);
    conferirTempo('atraso máximo do laço do principal fora da cópia (pacote fictício com vídeos)', com.atraso, 100);
  } finally {
    await app.close();
  }
});

test('projeto sintético grande: pacote sem e com vídeos, tempo e laço do principal até 100 ms fora da cópia', async () => {
  test.setTimeout(300_000);
  const pasta = pastaTemporaria('sistemica-e2e-pacote-exp-grande-');
  const { app, page } = await lancar({ pacote: await pacoteGrande(), exportarPara: pasta });
  let tabela: unknown;
  try {
    await entrarNoProjeto(page);
    // eventos de dados para a volta montar: um lote grande (4.000 operações) desfeito e refeito, e outro (16.000 eventos)
    await page.evaluate(async () => {
      const linhas = (await window.sistemica.tabela.obter()) as { video: 'L' | 'E'; id: string }[];
      const ops = (valor: string) => linhas.slice(0, 4000).map((l) => ({ tipo: 'estado.mudar', alvo: { video: l.video, id: l.id }, valor }));
      await window.sistemica.lote.aplicar({ descricao: 'Lote grande', operacoes: ops('analisar') } as never);
      await window.sistemica.desfazer();
      await window.sistemica.refazer();
      await window.sistemica.lote.aplicar({ descricao: 'Lote grande 2', operacoes: ops('confiavel') } as never);
    });
    tabela = await page.evaluate(() => window.sistemica.tabela.obter());
    const sem = await exportarMedindo(app, page, false);
    const com = await exportarMedindo(app, page, true);
    const arquivos = readdirSync(pasta).sort();
    expect(arquivos).toHaveLength(2);
    const nomeSem = arquivos.find((a) => !a.includes('com vídeos'))!;
    expect((await lerZip(join(pasta, nomeSem))).map((e) => e.nome)).toEqual(SEM_VIDEOS);
    const mb = (n: string) => (statSync(join(pasta, n)).size / 1e6).toFixed(2);
    console.log(`[tempo] pacote grande sem vídeos: ${sem.ms} ms (${mb(nomeSem)} MB; cópia e conferência até o primeiro total: ${sem.janelaCopia} ms, atraso do laço nela ${sem.atrasoNaCopia} ms)`);
    console.log(`[tempo] pacote grande com vídeos: ${com.ms} ms (cópia e conferência até o primeiro total: ${com.janelaCopia} ms, atraso do laço nela ${com.atrasoNaCopia} ms)`);
    conferirTempo('atraso máximo do laço do principal fora da cópia (pacote grande sem vídeos)', sem.atraso, 100);
    conferirTempo('atraso máximo do laço do principal fora da cópia (pacote grande com vídeos)', com.atraso, 100);
  } finally {
    await app.close();
  }

  // a volta do pacote sem vídeos noutra pasta de dados: o tempo de abrir o pacote (conferir e montar 16.000 eventos na
  // thread) e o atraso do laço do principal enquanto isso
  const zip = join(pasta, readdirSync(pasta).find((a) => !a.includes('com vídeos'))!);
  const volta = await lancar({ pacote: zip });
  try {
    await volta.page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    await atrasoLaco(volta.app);
    const t0 = Date.now();
    await volta.page.evaluate(() => {
      const w = window as Janela;
      w.__resposta = undefined;
      void window.sistemica.projeto.abrirPacote().then((r) => (w.__resposta = r), (e: Error) => (w.__resposta = { rejeitou: e.message }));
    });
    let atraso = 0;
    let resposta: unknown;
    for (;;) {
      resposta = await volta.page.evaluate(() => (window as Janela).__resposta);
      atraso = Math.max(atraso, await atrasoLaco(volta.app));
      if (resposta !== undefined) break;
      expect(Date.now() - t0).toBeLessThan(180_000);
      await volta.page.waitForTimeout(50);
    }
    const ms = Date.now() - t0;
    expect(resposta).toMatchObject({ idProjeto: expect.any(String) });
    const { idProjeto } = resposta as { idProjeto: string };
    expect(await volta.page.evaluate((id) => window.sistemica.projeto.abrir({ idProjeto: id }), idProjeto)).toMatchObject({ videoDisponivel: { L: false, E: false } });
    expect(await volta.page.evaluate(() => window.sistemica.tabela.obter())).toEqual(tabela);
    console.log(`[tempo] abrir o pacote grande sem vídeos (16.000 eventos de dados): ${ms} ms; atraso máximo do laço do principal: ${atraso} ms`);
  } finally {
    await volta.app.close();
  }
});

test('volta (Step 6): exportar sem vídeos, apagar o projeto da pasta de dados, abrir o pacote pelo Abrir pacote: os mesmos estados e o aviso de vídeo; com o projeto instalado, ja-instalado', async () => {
  test.setTimeout(240_000);
  const pasta = pastaTemporaria('sistemica-e2e-pacote-volta-');
  const primeira = await lancar({ pacote: await pacoteFicticio(), exportarPara: pasta });
  let idProjeto = '';
  let tabela: unknown;
  let zip = '';
  try {
    await entrarNoProjeto(primeira.page);
    const lote = {
      descricao: 'Mudanças antes do pacote',
      operacoes: [
        { tipo: 'estado.mudar', alvo: { video: 'L', id: 'C0001' }, valor: 'analisar' },
        { tipo: 'posicao.mudar', alvo: { video: 'E', id: 'C0003' }, valor: 'C' },
        { tipo: 'comentario_rapido.mudar', alvo: { video: 'L', id: 'C0002' }, valor: 'nota rápida fictícia' },
      ],
    };
    expect(await primeira.page.evaluate((e) => window.sistemica.lote.aplicar(e as never), lote)).toMatchObject({ lote: expect.any(Number) });
    tabela = await primeira.page.evaluate(() => window.sistemica.tabela.obter());
    const t0 = Date.now();
    expect(await primeira.page.evaluate(() => window.sistemica.projeto.exportarPacote({ comVideos: false }))).toEqual({ ok: true });
    console.log(`[tempo] exportar o pacote sem vídeos (antes da volta): ${Date.now() - t0} ms`);
    zip = join(pasta, readdirSync(pasta)[0]!);
    idProjeto = readdirSync(join(primeira.dadosApp, 'projetos'))[0]!;
  } finally {
    await primeira.app.close();
  }
  // "outro computador": o projeto sai da pasta de dados de teste; o pacote volta pelo Abrir pacote
  rmSync(join(primeira.dadosApp, 'projetos', idProjeto), { recursive: true, force: true });
  const segunda = await lancar({ pacote: zip, dadosApp: primeira.dadosApp });
  try {
    const t1 = Date.now();
    await entrarNoProjeto(segunda.page);
    console.log(`[tempo] abrir o pacote (conferir, montar e abrir): ${Date.now() - t1} ms`);
    expect(readdirSync(join(primeira.dadosApp, 'projetos', idProjeto))).not.toContain('trabalho');
    expect(await segunda.page.evaluate(() => window.sistemica.tabela.obter())).toEqual(tabela);
    // sem os vídeos: a Ficha avisa no lugar do tocador
    await segunda.page.getByRole('tab', { name: 'Tabela mestre' }).click();
    await expect(segunda.page.getByTestId('grade')).toBeVisible();
    await segunda.page.getByRole('button', { name: /^Abrir a ficha de/ }).first().click();
    await expect(segunda.page.getByTestId('ficha')).toBeVisible();
    await expect(segunda.page.getByTestId('video-indisponivel')).toHaveText('Vídeo não encontrado no projeto; a transcrição continua disponível');
    // no mesmo computador, com o projeto instalado: ja-instalado, nada é restaurado
    expect(await segunda.page.evaluate(() => window.sistemica.projeto.abrirPacote())).toEqual({
      erro: 'ja-instalado', detalhe: 'Este projeto já está instalado neste computador.', idProjeto,
    });
  } finally {
    await segunda.app.close();
  }
});
