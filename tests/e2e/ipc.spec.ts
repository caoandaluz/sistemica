import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { lancar, pacoteFicticio } from './ajuda';

// Catálogo IPC da Etapa 1 pelo preload real (window.sistemica), sem passar pela interface.

const MENSAGEM_ADMIN = 'Ligue o modo administrador em Configurações para editar códigos.';
const L1 = { video: 'L' as const, id: 'C0001' };

const chamadas = (app: ElectronApplication) => app.evaluate(() => ({ ...(globalThis as { __sistemicaChamadas?: Record<string, number> }).__sistemicaChamadas }));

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

    const idProjeto = await instalarEAbrir(page);
    expect(await page.evaluate(() => window.sistemica.projeto.abrirPacote())).toMatchObject({ erro: 'ja-instalado' });
    expect(await page.evaluate(() => window.sistemica.projeto.listar())).toEqual([
      { idProjeto, titulo: expect.stringMatching(/^Laje e Eduardo/), ultimaAbertura: expect.any(String) },
    ]);

    const linhas = await page.evaluate(() => window.sistemica.tabela.obter());
    expect(Array.isArray(linhas) && linhas.length).toBe(48);

    // operação inválida: recusada pelo zod, nada gravado
    const historico = () => page.evaluate(() => window.sistemica.historico.consultar({ pagina: 0 }));
    expect(await historico()).toHaveLength(1);
    const invalida = await page.evaluate(() =>
      window.sistemica.lote.aplicar({ descricao: 'x', operacoes: [{ tipo: 'apagar.tudo', alvo: { video: 'L', id: 'C0001' } }] } as never),
    );
    expect(invalida).toMatchObject({ recusado: true, motivo: 'A ação pedida não está num formato válido.', pilha: { desfazer: null, refazer: null } });
    const idRuim = await page.evaluate(() =>
      window.sistemica.lote.aplicar({ descricao: 'x', operacoes: [{ tipo: 'estado.mudar', alvo: { video: 'L', id: '../x' }, valor: 'analisar' }] } as never),
    );
    expect(idRuim).toMatchObject({ recusado: true });
    expect(await historico()).toHaveLength(1);

    // sem o modo administrador, código é recusado; com ele, passa
    const adicionar = {
      descricao: 'Acrescentar código',
      operacoes: [{ tipo: 'codigo.adicionar' as const, alvo: L1, codigo: 'APOIO-OBRA', citacao: '', fonte: 'especialista' as const, camada: 'literal' as const }],
    };
    expect(await page.evaluate((e) => window.sistemica.lote.aplicar(e), adicionar)).toMatchObject({ recusado: true, motivo: MENSAGEM_ADMIN });
    expect(await historico()).toHaveLength(1);
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    const r = await page.evaluate((e) => window.sistemica.lote.aplicar(e), adicionar);
    expect(r).toEqual({ lote: 2, avisos: [], alvos: [L1], pilha: { desfazer: 'Acrescentar código', refazer: null, ultimoLoteEm: expect.any(String) } });

    const [linha] = (await page.evaluate((a) => window.sistemica.tabela.linhas({ alvos: [a] }), L1)) as { codigos: { codigo: string }[] }[];
    expect(linha!.codigos.map((c) => c.codigo)).toContain('APOIO-OBRA');

    // desfazer e refazer devolvem a pilha
    const d = await page.evaluate(() => window.sistemica.desfazer());
    expect(d).toEqual({ lote: 3, resumo: 'Desfeito: Acrescentar código', avisos: [], alvos: [L1], pilha: { desfazer: null, refazer: 'Acrescentar código', ultimoLoteEm: expect.any(String) } });
    const f = await page.evaluate(() => window.sistemica.refazer());
    expect(f).toMatchObject({ lote: 4, resumo: 'Refeito: Acrescentar código', pilha: { desfazer: 'Acrescentar código', refazer: null } });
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
  expect(ms).toBeGreaterThanOrEqual(2500);
  expect(ms).toBeLessThan(8000);
});
