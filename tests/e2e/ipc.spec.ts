import { existsSync, readFileSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { BackupInfo, EsquemaSalvo, EventoResumo, LinhaTabela } from '../../src/compartilhado/tipos';
import { lancar, pacoteFicticio } from './ajuda';

// Catálogo IPC da Etapa 1 pelo preload real (window.sistemica), sem passar pela interface; e os backups da Etapa 2.

const MENSAGEM_ADMIN = 'Ligue o modo administrador em Configurações para editar códigos.';
const L1 = { video: 'L' as const, id: 'C0001' };

const chamadas = (app: ElectronApplication) => app.evaluate(() => ({ ...(globalThis as { __sistemicaChamadas?: Record<string, number> }).__sistemicaChamadas }));

/**
 * O último lote e o último evento do registro, e quantos eventos há. A abertura para escrita grava lotes do programa
 * (o esquema proposto, a sugestão de atores; contrato 1.8): os números dos testes são relativos ao que havia depois dela.
 */
async function registro(page: Page): Promise<{ lote: number; evento: number; eventos: number }> {
  const h = (await page.evaluate(() => window.sistemica.historico.consultar({ pagina: 0 }))) as EventoResumo[];
  return { lote: h[0]?.lote ?? 0, evento: h[0]?.n ?? 0, eventos: h.length };
}

async function instalarEAbrir(page: Page): Promise<string> {
  const pacote = await page.evaluate(() => window.sistemica.projeto.abrirPacote());
  if (!('idProjeto' in pacote)) throw new Error(`pacote não instalou: ${pacote.erro}`);
  const aberto = await page.evaluate((idProjeto) => window.sistemica.projeto.abrir({ idProjeto }), pacote.idProjeto);
  expect(aberto).toEqual({ somenteLeitura: false, videoDisponivel: { L: true, E: true } });
  return pacote.idProjeto;
}

test('canais de dados: tabela, ficha, transcrição, livro, lote com zod e modo administrador, desfazer, refazer, reconstrução', async () => {
  const { app, page } = await lancar({ pacote: await pacoteFicticio() });
  try {
    // sem projeto aberto, os canais de dados recusam
    expect(await page.evaluate(() => window.sistemica.tabela.obter())).toEqual({ erro: 'sem-projeto' });
    expect(await page.evaluate(() => window.sistemica.pilha.obter())).toEqual({ erro: 'sem-projeto' });

    // preferências: valor fora do esquema e chave desconhecida são recusados
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    expect((await page.evaluate(() => window.sistemica.preferencias.obter())).nome).toBe('Pesquisador Teste');
    const tema = await page.evaluate(() =>
      window.sistemica.preferencias.mudar({ chave: 'tema', valor: 'roxo' as 'claro' }).then(() => 'gravou', (e: Error) => e.message),
    );
    expect(tema).toContain('Valor inválido para tema');
    const chave = await page.evaluate(() =>
      window.sistemica.preferencias.mudar({ chave: 'naoExiste' as 'nome', valor: 'x' }).then(() => 'gravou', (e: Error) => e.message),
    );
    expect(chave).toContain('Pedido inválido');
    // a pasta de cópias de segurança (v1.6) só vem do diálogo do principal: preferencias.mudar sempre recusa
    const copias = await page.evaluate(() =>
      window.sistemica.preferencias.mudar({ chave: 'pastaCopias', valor: 'C:\\Copias' }).then(() => 'gravou', (e: Error) => e.message),
    );
    expect(copias).toContain('A pasta de cópias de segurança só pode ser escolhida');
    expect((await page.evaluate(() => window.sistemica.preferencias.obter())).pastaCopias).toBeNull();

    const idProjeto = await instalarEAbrir(page);
    expect(await page.evaluate(() => window.sistemica.projeto.abrirPacote())).toMatchObject({ erro: 'ja-instalado' });
    expect(await page.evaluate(() => window.sistemica.projeto.listar())).toEqual([
      { idProjeto, titulo: expect.stringMatching(/^Laje e Eduardo/), ultimaAbertura: expect.any(String) },
    ]);

    const linhas = await page.evaluate(() => window.sistemica.tabela.obter());
    expect(Array.isArray(linhas) && linhas.length).toBe(48);

    // operação inválida: recusada pelo zod, nada gravado (os números são relativos ao registro depois da abertura)
    const base = await registro(page);
    const historico = () => page.evaluate(() => window.sistemica.historico.consultar({ pagina: 0 }));
    expect(await historico()).toHaveLength(base.eventos);
    const invalida = await page.evaluate(() =>
      window.sistemica.lote.aplicar({ descricao: 'x', operacoes: [{ tipo: 'apagar.tudo', alvo: { video: 'L', id: 'C0001' } }] } as never),
    );
    expect(invalida).toMatchObject({ recusado: true, motivo: 'A ação pedida não está num formato válido.', pilha: { desfazer: null, refazer: null } });
    const idRuim = await page.evaluate(() =>
      window.sistemica.lote.aplicar({ descricao: 'x', operacoes: [{ tipo: 'estado.mudar', alvo: { video: 'L', id: '../x' }, valor: 'analisar' }] } as never),
    );
    expect(idRuim).toMatchObject({ recusado: true });
    expect(await historico()).toHaveLength(base.eventos);

    // sem o modo administrador, código é recusado; com ele, passa
    const adicionar = {
      descricao: 'Acrescentar código',
      operacoes: [{ tipo: 'codigo.adicionar' as const, alvo: L1, codigo: 'APOIO-OBRA', citacao: '', fonte: 'especialista' as const, camada: 'literal' as const }],
    };
    expect(await page.evaluate((e) => window.sistemica.lote.aplicar(e), adicionar)).toMatchObject({ recusado: true, motivo: MENSAGEM_ADMIN });
    expect(await historico()).toHaveLength(base.eventos);
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    const r = await page.evaluate((e) => window.sistemica.lote.aplicar(e), adicionar);
    expect(r).toEqual({ lote: base.lote + 1, avisos: [], alvos: [L1], pilha: { desfazer: 'Acrescentar código', refazer: null, ultimoLoteEm: expect.any(String) }, mudou: [] });

    const [linha] = (await page.evaluate((a) => window.sistemica.tabela.linhas({ alvos: [a] }), L1)) as { codigos: { codigo: string }[] }[];
    expect(linha!.codigos.map((c) => c.codigo)).toContain('APOIO-OBRA');

    // desfazer e refazer devolvem a pilha
    const d = await page.evaluate(() => window.sistemica.desfazer());
    expect(d).toEqual({
      lote: base.lote + 2, resumo: 'Desfeito: Acrescentar código', avisos: [], alvos: [L1], pilha: { desfazer: null, refazer: 'Acrescentar código', ultimoLoteEm: expect.any(String) }, mudou: [],
    });
    const f = await page.evaluate(() => window.sistemica.refazer());
    expect(f).toMatchObject({ lote: base.lote + 3, resumo: 'Refeito: Acrescentar código', pilha: { desfazer: 'Acrescentar código', refazer: null } });
    expect(await page.evaluate(() => window.sistemica.refazer())).toMatchObject({ recusado: true, motivo: 'Não há nada para refazer.' });
    expect(await page.evaluate(() => window.sistemica.pilha.obter())).toMatchObject({ desfazer: 'Acrescentar código', refazer: null });

    // leituras
    const ficha = await page.evaluate((a) => window.sistemica.comentario.obter(a), L1);
    expect(ficha).toMatchObject({ linha: { video: 'L', id: 'C0001' }, pai: null });
    const erroFicha = await page.evaluate(() => window.sistemica.comentario.obter({ video: 'L', id: 'C9999' }).then(() => 'achou', (e: Error) => e.message));
    expect(erroFicha).toContain('comentário não encontrado: L C9999');
    const segmentos = await page.evaluate(() => window.sistemica.transcricao.obter({ video: 'L' }));
    expect(Array.isArray(segmentos) && segmentos.length).toBeGreaterThan(0);
    const livro = await page.evaluate(() => window.sistemica.livro.obter());
    expect(Array.isArray(livro) && livro.length).toBe(34);
    const doAlvo = await page.evaluate((alvo) => window.sistemica.historico.consultar({ alvo, pagina: 0 }), L1);
    expect(Array.isArray(doAlvo) && doAlvo.map((e) => e.descricaoLote)).toEqual([
      'Refazer: Acrescentar código', 'Desfazer: Acrescentar código', 'Acrescentar código',
    ]);
    expect(await page.evaluate(() => window.sistemica.reconstruir.conferir())).toEqual({ igual: true, diferencas: [] });

    // sem nome, nada grava
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: '' }));
    expect(await page.evaluate(() => window.sistemica.desfazer())).toMatchObject({ recusado: true, motivo: 'Informe seu nome em Configurações.' });

    // o principal contou as chamadas (gancho de teste)
    const n = await chamadas(app);
    expect(n['lote.aplicar']).toBe(4);
    expect(n['desfazer']).toBe(2);
    expect(n['tabela.obter']).toBe(2);
  } finally {
    await app.close();
  }
});

test('subquadro: sem window.sistemica, e o principal recusaria o remetente', async () => {
  const { app, page } = await lancar();
  try {
    await expect(page.getByTestId('versao')).toHaveText(/\d/);
    // o quadro existe (a CSP, com frame-src 'none' e script-src 'self', não deixa o conteúdo dele rodar), mas o
    // preload só vale para o quadro principal: nele não há window.sistemica
    const noIframe = await page.evaluate(async () => {
      const f = document.createElement('iframe');
      f.srcdoc = '<p>subquadro</p>';
      const carregou = new Promise((r) => f.addEventListener('load', () => r(true), { once: true }));
      document.body.append(f);
      await Promise.race([carregou, new Promise((r) => setTimeout(r, 2000))]);
      let sistemica = 'inacessível';
      try {
        sistemica = typeof (f.contentWindow as (Window & { sistemica?: unknown }) | null)?.sistemica;
      } catch {
        /* quadro de outra origem (página de erro) */
      }
      return { principal: typeof window.sistemica, sistemica, quadros: window.frames.length };
    });
    expect(noIframe.principal).toBe('object');
    expect(noIframe.sistemica).toBe('undefined');
    expect(noIframe.quadros).toBe(1);

    const remetente = await app.evaluate(({ BrowserWindow }) => {
      const valido = (globalThis as { __sistemicaRemetenteValido?: (e: unknown) => boolean }).__sistemicaRemetenteValido!;
      const wc = BrowserWindow.getAllWindows()[0]!.webContents;
      const sub = wc.mainFrame.frames[0];
      return {
        principal: valido({ sender: wc, senderFrame: wc.mainFrame }),
        subquadro: sub ? valido({ sender: wc, senderFrame: sub }) : 'sem subquadro',
        semQuadro: valido({ sender: wc, senderFrame: null }),
      };
    });
    expect(remetente).toEqual({ principal: true, subquadro: false, semQuadro: false });
  } finally {
    await app.close();
  }
});

test('descarga ao fechar: o que a interface grava em aoAntesDeFechar fica no banco; descarga presa não segura mais de 3 s', async () => {
  const pacote = await pacoteFicticio();
  let { app, page, dadosApp } = await lancar({ pacote });
  await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
  const idProjeto = await instalarEAbrir(page);
  await page.evaluate(() => {
    window.sistemica.aoAntesDeFechar(async () => {
      await window.sistemica.lote.aplicar({
        descricao: 'Comentário rápido',
        operacoes: [{ tipo: 'comentario_rapido.mudar', alvo: { video: 'L', id: 'C0001' }, valor: 'gravado ao fechar' }],
      });
    });
    const desfeito = window.sistemica.aoAntesDeFechar(async () => {
      throw new Error('não deveria rodar');
    });
    desfeito();
  });
  await app.close();

  ({ app, page } = await lancar({ dadosApp }));
  let ms = 0;
  try {
    await page.evaluate((id) => window.sistemica.projeto.abrir({ idProjeto: id }), idProjeto);
    const [linha] = (await page.evaluate(() => window.sistemica.tabela.linhas({ alvos: [{ video: 'L', id: 'C0001' }] }))) as { comentarioRapido: string }[];
    expect(linha!.comentarioRapido).toBe('gravado ao fechar');
    const lotes = await page.evaluate(() => window.sistemica.historico.consultar({ pagina: 0 }));
    expect(Array.isArray(lotes) && lotes.filter((e) => e.descricaoLote === 'Comentário rápido')).toHaveLength(1);

    // descarga que nunca termina: o principal fecha depois do prazo
    await page.evaluate(() => {
      window.sistemica.aoAntesDeFechar(() => new Promise<void>(() => {}));
    });
  } finally {
    const t0 = Date.now();
    await app.close();
    ms = Date.now() - t0;
  }
  // o prazo da descarga (3 s) vale: fecha depois dele, sem esperar a descarga para sempre. O teto tem folga para a
  // espera do backup de abertura ao sair (até 10 s, contrato 3.5) e para a máquina carregada
  expect(ms).toBeGreaterThanOrEqual(2500);
  expect(ms).toBeLessThan(20_000);
});

test('backups pelo IPC: o de abertura, o manual, restaurar só no modo administrador e a reabertura com a pilha vazia', async () => {
  const { app, page } = await lancar({ pacote: await pacoteFicticio() });
  try {
    expect(await page.evaluate(() => window.sistemica.backup.listar())).toEqual({ erro: 'sem-projeto' });
    expect(await page.evaluate(() => window.sistemica.backup.criar())).toEqual({ erro: 'sem-projeto' });
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    await instalarEAbrir(page);
    const listar = () => page.evaluate(() => window.sistemica.backup.listar()) as Promise<BackupInfo[]>;

    // o backup de abertura sai logo depois de abrir para escrita, com o último evento da abertura
    const base = await registro(page);
    await expect.poll(listar).toEqual([expect.objectContaining({ motivo: 'abertura', evento: base.evento, protegido: false })]);
    const manual = await page.evaluate(() => window.sistemica.backup.criar());
    expect(manual).toEqual({ ok: true, id: expect.stringMatching(new RegExp(`^\\d{8}-\\d{6}-e${base.evento}-manual(-\\d+)?$`)) });
    const id = (manual as { id: string }).id;
    expect((await listar()).map((b) => b.motivo)).toEqual(['manual', 'abertura']);

    const estado = async () => ((await page.evaluate((a) => window.sistemica.tabela.linhas({ alvos: [a] }), L1)) as LinhaTabela[])[0]!.estado;
    const antes = await estado();
    const novo: 'analisar' | 'confiavel' = antes === 'confiavel' ? 'analisar' : 'confiavel';
    expect(await page.evaluate(({ alvo, valor }) => window.sistemica.lote.aplicar({ descricao: 'Mudar estado', operacoes: [{ tipo: 'estado.mudar', alvo, valor }] }), { alvo: L1, valor: novo })).toMatchObject({ lote: base.lote + 1 });
    expect(await estado()).toBe(novo);

    // sem o modo administrador, recusado; id fora da regex nem chega ao principal; id desconhecido recusado sem fechar
    expect(await page.evaluate((x) => window.sistemica.backup.restaurar({ id: x }), id)).toMatchObject({
      recusado: true, motivo: 'Ligue o modo administrador em Configurações para restaurar um backup.', pilha: { desfazer: 'Mudar estado' },
    });
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    expect(await page.evaluate(() => window.sistemica.backup.restaurar({ id: '../projeto' }).then(() => 'aceitou', (e: Error) => e.message))).toContain('Pedido inválido');
    expect(await page.evaluate(() => window.sistemica.backup.restaurar({ id: '20990101-000000-e1-manual' }))).toMatchObject({
      recusado: true, motivo: 'Backup não encontrado.', pilha: { desfazer: 'Mudar estado' },
    });

    // restaurar: fecha, restaura, reabre; o estado volta, a pilha zera e o antes-restauracao (protegido) aparece na lista
    expect(await page.evaluate((x) => window.sistemica.backup.restaurar({ id: x }), id)).toEqual({ somenteLeitura: false, videoDisponivel: { L: true, E: true } });
    expect(await estado()).toBe(antes);
    expect(await page.evaluate(() => window.sistemica.pilha.obter())).toMatchObject({ desfazer: null, refazer: null });
    await expect.poll(async () => (await listar()).map((b) => b.motivo).sort()).toEqual(['abertura', 'abertura', 'antes-restauracao', 'manual']);
    expect((await listar()).find((b) => b.motivo === 'antes-restauracao')).toMatchObject({ evento: base.evento + 1, protegido: true });
    expect(await page.evaluate(() => window.sistemica.reconstruir.conferir())).toEqual({ igual: true, diferencas: [] });
  } finally {
    await app.close();
  }
});

test('checagens ao abrir e restauração guiada pelo IPC: trava, cadeia quebrada em só leitura, banco danificado', async () => {
  const pacote = await pacoteFicticio();
  const primeira = await lancar({ pacote });
  const { dadosApp } = primeira;
  let idProjeto = '';
  let idBackup = '';
  try {
    const { page } = primeira;
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    idProjeto = await instalarEAbrir(page);
    // aberto para escrita: a trava da pasta é deste processo
    const trava = JSON.parse(readFileSync(join(dadosApp, 'projetos', idProjeto, 'projeto.trava'), 'utf8')) as { pid: number };
    expect(trava.pid).toBe(await primeira.app.evaluate(() => process.pid));
    await expect.poll(() => page.evaluate(() => window.sistemica.backup.listar()) as Promise<BackupInfo[]>).toHaveLength(1);
    idBackup = ((await page.evaluate(() => window.sistemica.backup.listar())) as BackupInfo[])[0]!.id;
    // restauração guiada recusada: a última abertura deu certo
    expect(await page.evaluate((x) => window.sistemica.projeto.restaurarGuiado(x), { idProjeto, idBackup })).toEqual({
      erro: 'recusado', detalhe: expect.stringContaining('restauração guiada'),
    });
  } finally {
    await primeira.app.close();
  }
  const pasta = join(dadosApp, 'projetos', idProjeto);
  expect(existsSync(join(pasta, 'projeto.trava'))).toBe(false); // fechar solta a trava

  // cadeia quebrada por fora: abre só em leitura, com os backups; nada é gravado e a restauração guiada reabre
  const db = new DatabaseSync(join(pasta, 'projeto.sqlite'));
  db.exec(`UPDATE evento SET hash = '${'a'.repeat(64)}' WHERE n = 1`);
  db.close();
  const segunda = await lancar({ dadosApp });
  try {
    const { page } = segunda;
    const aberto = await page.evaluate((x) => window.sistemica.projeto.abrir({ idProjeto: x }), idProjeto);
    expect(aberto).toEqual({
      somenteLeitura: true, motivo: 'O registro de mudanças não confere.', videoDisponivel: { L: true, E: true }, backups: [expect.objectContaining({ id: idBackup })],
    });
    expect(existsSync(join(pasta, 'projeto.trava'))).toBe(false);
    expect(await page.evaluate((a) => window.sistemica.lote.aplicar({ descricao: 'x', operacoes: [{ tipo: 'estado.mudar', alvo: a, valor: 'analisar' }] }), L1)).toMatchObject({
      recusado: true, motivo: 'Este projeto está aberto só para leitura: O registro de mudanças não confere.',
    });
    // v1.9 (contrato 4.2): backup.criar grava, então em só leitura volta Recusa, antes de qualquer cópia
    expect(await page.evaluate(() => window.sistemica.backup.criar())).toMatchObject({ recusado: true, motivo: expect.stringContaining('só para leitura') });
    expect(await page.evaluate((x) => window.sistemica.projeto.restaurarGuiado(x), { idProjeto, idBackup: '20990101-000000-e1-manual' })).toEqual({
      erro: 'recusado', detalhe: 'Backup não encontrado.',
    });
    expect(await page.evaluate((x) => window.sistemica.projeto.restaurarGuiado(x), { idProjeto, idBackup })).toEqual({ somenteLeitura: false, videoDisponivel: { L: true, E: true } });
    expect(existsSync(join(pasta, 'projeto.trava'))).toBe(true);
    await expect.poll(async () => ((await page.evaluate(() => window.sistemica.backup.listar())) as BackupInfo[]).map((b) => b.motivo).sort()).toEqual(['abertura', 'abertura', 'antes-restauracao']);
  } finally {
    await segunda.app.close();
  }

  // banco truncado: banco-danificado com os backups, e a restauração guiada (sem modo administrador) reabre
  const arq = join(pasta, 'projeto.sqlite');
  truncateSync(arq, Math.floor(statSync(arq).size / 2));
  const terceira = await lancar({ dadosApp });
  try {
    const { page } = terceira;
    const aberto = await page.evaluate((x) => window.sistemica.projeto.abrir({ idProjeto: x }), idProjeto);
    expect(aberto).toMatchObject({ erro: 'banco-danificado', backups: expect.arrayContaining([expect.objectContaining({ id: idBackup })]) });
    expect(await page.evaluate((x) => window.sistemica.projeto.restaurarGuiado(x), { idProjeto, idBackup })).toEqual({ somenteLeitura: false, videoDisponivel: { L: true, E: true } });
    expect(await page.evaluate(() => window.sistemica.reconstruir.conferir())).toEqual({ igual: true, diferencas: [] });
  } finally {
    await terceira.app.close();
  }

  // manifesto estragado: manifesto-invalido, sem backups, e a restauração guiada recusa (restaurar não conserta o manifesto)
  writeFileSync(join(pasta, 'manifesto.json'), '{');
  const quarta = await lancar({ dadosApp });
  try {
    const { page } = quarta;
    expect(await page.evaluate((x) => window.sistemica.projeto.abrir({ idProjeto: x }), idProjeto)).toEqual({ erro: 'manifesto-invalido' });
    expect(await page.evaluate((x) => window.sistemica.projeto.restaurarGuiado(x), { idProjeto, idBackup })).toEqual({
      erro: 'recusado', detalhe: expect.stringContaining('restauração guiada'),
    });
  } finally {
    await quarta.app.close();
  }
});

test('Verificar pelo IPC: sem o gancho recusa; com SISTEMICA_CONFERIDAS responde num lote só, desfaz e conta os revisados de hoje', async () => {
  const pacote = await pacoteFicticio();
  const responder = (page: Page, grupo: string, resposta: 'sim' | 'nao' | null) =>
    page.evaluate((x) => window.sistemica.verificar.responder(x), { grupo, resposta });

  // sem o gancho vale RESPOSTAS_CONFERIDAS (hashes do pacote real; o pacote fictício não casa): nada conferido, responder recusa
  const sem = await lancar({ pacote });
  try {
    const { page } = sem;
    expect(await page.evaluate(() => window.sistemica.verificar.grupos())).toEqual({ erro: 'sem-projeto' });
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    await instalarEAbrir(page);
    const base = await registro(page);
    const grupos = await page.evaluate(() => window.sistemica.verificar.grupos());
    expect(Array.isArray(grupos) && grupos.map((g) => [g.id, g.membros, g.temResposta, g.conferido])).toEqual([
      ['duvidas', expect.any(Number), false, false], ['r10-h4', 4, true, false], ['r13-h3', 1, true, false], ['divergencias', 3, false, false],
      ['r17', expect.any(Number), false, false], ['video-r8-r9-r16', expect.any(Number), false, false], ['ironia', expect.any(Number), false, false],
      ['contrario', expect.any(Number), false, false], ['raros', expect.any(Number), false, false], ['seis-ou-mais', expect.any(Number), false, false],
      ['coordenada', expect.any(Number), false, false],
    ]);
    expect(await responder(page, 'r13-h3', 'nao')).toMatchObject({ recusado: true, motivo: 'Este grupo aguarda a conferência do pesquisador.' });
    expect(await registro(page)).toEqual(base); // nada gravado
  } finally {
    await sem.app.close();
  }

  // com o gancho (*): responde no modo comum, um passo de desfazer
  const com = await lancar({ pacote, conferidas: '*' });
  try {
    const { page } = com;
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    await instalarEAbrir(page);
    const inicio = await registro(page);
    const conferidos = await page.evaluate(() => window.sistemica.verificar.grupos());
    expect(Array.isArray(conferidos) && conferidos.filter((g) => g.conferido).map((g) => g.id)).toEqual(['r10-h4', 'r13-h3']);
    expect(await page.evaluate(() => window.sistemica.verificar.membros({ grupo: 'r13-h3' }))).toEqual([{ video: 'L', id: 'C0024' }]);
    expect(await responder(page, 'duvidas', 'sim')).toMatchObject({ recusado: true, motivo: 'Este grupo não tem resposta em bloco.' });
    expect(await page.evaluate(() => window.sistemica.verificar.responder({ grupo: 'r13-h3', resposta: 'talvez' } as never))).toMatchObject({
      recusado: true, motivo: 'A ação pedida não está num formato válido.',
    });

    const r = await responder(page, 'r13-h3', 'nao');
    expect(r).toEqual({
      lote: inicio.lote + 1, avisos: [], alvos: [{ video: 'L', id: 'C0024' }],
      pilha: { desfazer: 'Recusar todos (não): Fraude eleitoral (R13-H3)', refazer: null, ultimoLoteEm: expect.any(String) }, mudou: [],
    });
    const respostaDe = async (g: string) => {
      const lista = await page.evaluate(() => window.sistemica.verificar.grupos());
      return Array.isArray(lista) ? lista.find((x) => x.id === g)?.respostaAtual : 'sem-projeto';
    };
    expect(await respostaDe('r13-h3')).toBe('nao');
    expect(await responder(page, 'r13-h3', 'nao')).toMatchObject({ lote: 0, avisos: ['O grupo já estava com a resposta "não".'] });
    expect(await page.evaluate(() => window.sistemica.desfazer())).toMatchObject({ resumo: 'Desfeito: Recusar todos (não): Fraude eleitoral (R13-H3)' });
    expect(await respostaDe('r13-h3')).toBeNull();

    expect(await page.evaluate(() => window.sistemica.revisao.revisadosHoje())).toBe(0);
    expect(await responder(page, 'r10-h4', 'sim')).toMatchObject({ avisos: [], pilha: { desfazer: 'Aprovar todos (sim): Apelidos da regra R10 (H4)' } });
    expect(await page.evaluate(() => window.sistemica.revisao.revisadosHoje())).toBe(4);
    expect(await page.evaluate(() => window.sistemica.reconstruir.conferir())).toEqual({ igual: true, diferencas: [] });
  } finally {
    await com.app.close();
  }
});

test('pontos de salvamento pelo IPC: criar no modo comum, restaurar só no modo administrador, a pilha zera', async () => {
  const { app, page } = await lancar({ pacote: await pacoteFicticio() });
  try {
    expect(await page.evaluate(() => window.sistemica.ponto.listar())).toEqual({ erro: 'sem-projeto' });
    expect(await page.evaluate(() => window.sistemica.ponto.criar({ nome: 'P' }))).toEqual({ erro: 'sem-projeto' });
    await instalarEAbrir(page);
    // sem o nome de quem usa, recusado
    expect(await page.evaluate(() => window.sistemica.ponto.criar({ nome: 'P' }))).toMatchObject({ recusado: true, motivo: 'Informe seu nome em Configurações.' });
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    const nomeInvalido = 'O nome do ponto de salvamento precisa ter de 1 a 120 caracteres.';
    expect(await page.evaluate(() => window.sistemica.ponto.criar({ nome: '   ' }))).toMatchObject({ recusado: true, motivo: nomeInvalido });
    expect(await page.evaluate((n) => window.sistemica.ponto.criar({ nome: n }), 'x'.repeat(121))).toMatchObject({ recusado: true, motivo: nomeInvalido });
    expect(await page.evaluate(() => window.sistemica.ponto.criar({ nome: 1 } as never))).toMatchObject({ recusado: true, motivo: 'A ação pedida não está num formato válido.' });

    const estado = async () => ((await page.evaluate((a) => window.sistemica.tabela.linhas({ alvos: [a] }), L1)) as LinhaTabela[])[0]!.estado;
    const antes = await estado();
    const base = await registro(page);
    expect(await page.evaluate(() => window.sistemica.ponto.criar({ nome: '  Antes da revisão ' }))).toEqual({ id: 1 });
    const novo: 'analisar' | 'confiavel' = antes === 'confiavel' ? 'analisar' : 'confiavel';
    expect(await page.evaluate(({ alvo, valor }) => window.sistemica.lote.aplicar({ descricao: 'Mudar estado', operacoes: [{ tipo: 'estado.mudar', alvo, valor }] }), { alvo: L1, valor: novo })).toMatchObject({ lote: base.lote + 2 });
    expect(await page.evaluate(() => window.sistemica.ponto.listar())).toEqual([
      { id: 1, nome: 'Antes da revisão', evento: base.evento, autor: 'Pesquisador Teste', criadoEm: expect.any(String), automatico: false },
    ]);

    // restaurar: só no modo administrador; id fora do formato e ponto inexistente recusados; a pilha fica
    expect(await page.evaluate(() => window.sistemica.ponto.restaurar({ id: 1 }))).toMatchObject({
      recusado: true, motivo: 'Ligue o modo administrador em Configurações para restaurar um ponto de salvamento.', pilha: { desfazer: 'Mudar estado' },
    });
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    expect(await page.evaluate(() => window.sistemica.ponto.restaurar({ id: -1 }))).toMatchObject({ recusado: true, motivo: 'A ação pedida não está num formato válido.' });
    expect(await page.evaluate(() => window.sistemica.ponto.restaurar({ id: 9 }))).toMatchObject({
      recusado: true, motivo: 'Ponto de salvamento não encontrado.', pilha: { desfazer: 'Mudar estado' },
    });
    expect(await page.evaluate(() => window.sistemica.ponto.restaurar({ id: 1 }))).toEqual({
      lote: base.lote + 4, avisos: [], alvos: [L1], pilha: { desfazer: null, refazer: null, ultimoLoteEm: expect.any(String) }, mudou: [],
    });
    expect(await estado()).toBe(antes);
    expect(await page.evaluate(() => window.sistemica.desfazer())).toMatchObject({ recusado: true, motivo: 'Não há nada para desfazer.' });
    const pontos = await page.evaluate(() => window.sistemica.ponto.listar());
    expect(Array.isArray(pontos) && pontos.map((p) => [p.id, p.nome, p.automatico])).toEqual([
      [2, 'antes de restaurar Antes da revisão', true], [1, 'Antes da revisão', false],
    ]);
    expect(await page.evaluate(() => window.sistemica.reconstruir.conferir())).toEqual({ igual: true, diferencas: [] });
  } finally {
    await app.close();
  }
});

test('esquemas e atores pelo IPC: salvar fora do registro, ativar só no modo administrador e depois do backup antes-esquema, desfazer com mudou, classificar', async () => {
  const sugestao = JSON.stringify({ 'Ana Exemplo': { pais: 'Brasil', tipo: 'pessoa' } });
  const { app, page } = await lancar({ pacote: await pacoteFicticio(), sugestaoAtores: sugestao });
  try {
    expect(await page.evaluate(() => window.sistemica.esquema.listar())).toEqual({ erro: 'sem-projeto' });
    expect(await page.evaluate(() => window.sistemica.esquema.salvar({ conteudo: { formato: 1, nome: 'X', grupos: [] } }))).toEqual({ erro: 'sem-projeto' });
    expect(await page.evaluate(() => window.sistemica.atores.listar())).toEqual({ erro: 'sem-projeto' });
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    await instalarEAbrir(page);
    const listarBackups = () => page.evaluate(() => window.sistemica.backup.listar()) as Promise<BackupInfo[]>;
    await expect.poll(async () => (await listarBackups()).length).toBe(1); // o de abertura

    // a abertura gravou o lote da sugestão (ator fictício injetado) e depois o do esquema proposto
    const base = await registro(page);
    const lotesDaAbertura = ((await page.evaluate(() => window.sistemica.historico.consultar({ pagina: 0 }))) as EventoResumo[])
      .map((e) => [e.autor, e.tipo, e.descricaoLote.replace(/ \(.*$/, '')])
      .reverse();
    expect(lotesDaAbertura).toEqual([
      ['programa', 'projeto.criar', 'Projeto criado a partir da origem'],
      ['programa', 'ator.classificar', 'Sugestão de atores'],
      ['programa', 'esquema.propor', 'Esquema proposto criado'],
    ]);
    const esquemas = async () => ((await page.evaluate(() => window.sistemica.esquema.listar())) as EsquemaSalvo[]).map((e) => e.nome);
    expect(await esquemas()).toEqual(['Proposta do especialista']);

    // salvar: fora do registro; recusas com a frase do principal
    const obras = { formato: 1 as const, nome: 'Obras', grupos: [{ id: 'obra', nome: 'Obra', modo: 'agrupar' as const, codigos: ['APOIO-OBRA', 'CRITICA-OBRA'] }] };
    const salvo = (await page.evaluate((c) => window.sistemica.esquema.salvar({ conteudo: c }), obras)) as { id: number };
    expect(salvo).toEqual({ id: expect.any(Number) });
    expect(await esquemas()).toEqual(['Proposta do especialista', 'Obras']);
    const foraDoLivro = { formato: 1 as const, nome: 'Outro', grupos: [{ id: 'a', nome: 'A', modo: 'agrupar' as const, codigos: ['NAO-EXISTE'] }] };
    expect(await page.evaluate((c) => window.sistemica.esquema.salvar({ conteudo: c }), foraDoLivro)).toMatchObject({ recusado: true, motivo: 'O código NAO-EXISTE não existe no livro.' });
    expect(await page.evaluate(() => window.sistemica.esquema.salvar({ conteudo: { formato: 1, nome: 'obras', grupos: [] } }))).toMatchObject({
      recusado: true, motivo: 'Já existe um esquema salvo com esse nome.',
    });
    expect(await page.evaluate(() => window.sistemica.esquema.salvar({ id: -1, conteudo: { formato: 1, nome: 'Y', grupos: [] } }))).toMatchObject({
      recusado: true, motivo: 'A ação pedida não está num formato válido.',
    });
    expect(await registro(page)).toEqual(base); // salvar e as recusas não gravam no registro

    // ativar: só no modo administrador; depois do backup antes-esquema; um passo de desfazer com mudou
    expect(await page.evaluate((id) => window.sistemica.esquema.ativar({ id }), salvo.id)).toMatchObject({
      recusado: true, motivo: 'Ligue o modo administrador em Configurações para aplicar um esquema.',
    });
    expect((await listarBackups()).map((b) => b.motivo)).toEqual(['abertura']);
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    expect(await page.evaluate(() => window.sistemica.esquema.ativar({ id: 999 }))).toMatchObject({ recusado: true, motivo: 'Esquema salvo não encontrado.' });
    const r = await page.evaluate((id) => window.sistemica.esquema.ativar({ id }), salvo.id);
    expect(r).toEqual({ lote: base.lote + 1, avisos: [], alvos: [], pilha: { desfazer: 'Aplicar o esquema: Obras', refazer: null, ultimoLoteEm: expect.any(String) }, mudou: ['esquema'] });
    expect(await page.evaluate(() => window.sistemica.esquema.ativo())).toEqual(obras);
    const antesEsquema = (await listarBackups()).filter((b) => b.motivo === 'antes-esquema');
    expect(antesEsquema).toEqual([expect.objectContaining({ evento: base.evento })]); // feito antes do evento do esquema.ativar
    const d = await page.evaluate(() => window.sistemica.desfazer());
    expect(d).toMatchObject({ resumo: 'Desfeito: Aplicar o esquema: Obras', mudou: ['esquema'] });
    expect(await page.evaluate(() => window.sistemica.esquema.ativo())).toBeNull();

    // apagar: fora do registro
    expect(await page.evaluate((id) => window.sistemica.esquema.apagar({ id }), salvo.id)).toEqual({ ok: true });
    expect(await page.evaluate((id) => window.sistemica.esquema.apagar({ id }), salvo.id)).toMatchObject({ recusado: true, motivo: 'Esquema salvo não encontrado.' });

    // atores: a sugestão gravada na abertura, classificar no modo comum, desconhecido recusado
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: false }));
    const atores = await page.evaluate(() => window.sistemica.atores.listar());
    expect(atores).toEqual([
      { ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao', comSugestao: true },
      { ator: 'Concejal Ejemplo', pais: '', tipo: '', fonte: 'nenhuma', comSugestao: false },
      { ator: 'Prefeito Fictício', pais: '', tipo: '', fonte: 'nenhuma', comSugestao: false },
      { ator: 'Vereadora Ficticia', pais: '', tipo: '', fonte: 'nenhuma', comSugestao: false },
    ]);
    const c = await page.evaluate(() => window.sistemica.atores.classificar({ ator: 'Concejal Ejemplo', pais: 'Argentina', tipo: 'governo' }));
    expect(c).toMatchObject({ avisos: [], alvos: [], mudou: ['atores'], pilha: { desfazer: 'Classificar ator: Concejal Ejemplo' } });
    expect(await page.evaluate(() => window.sistemica.atores.classificar({ ator: 'Ninguém', pais: '', tipo: '' }))).toMatchObject({ recusado: true, motivo: 'Ator desconhecido.' });
    expect(await page.evaluate(() => window.sistemica.atores.classificar({ ator: 'Ana Exemplo', pais: '', tipo: 'presidente' } as never))).toMatchObject({ recusado: true });
    expect(await page.evaluate(() => window.sistemica.desfazer())).toMatchObject({ mudou: ['atores'] });
    expect(await page.evaluate(() => window.sistemica.reconstruir.conferir())).toEqual({ igual: true, diferencas: [] });
  } finally {
    await app.close();
  }
});
