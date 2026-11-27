import { execFile } from 'node:child_process';
import { closeSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import type { LinhaTabela } from '../../src/compartilhado/tipos';
import { entrarNoProjeto, lancar, pacoteFicticio } from './ajuda';

// Ponta a ponta da Etapa 1 com o pacote fictício (48 comentários elegíveis) e o preload real (Tarefa 11).

type Alvo = { video: 'L' | 'E'; id: string };

const linha = (page: Page, i: number): Locator => page.locator('[data-testid=linha]').nth(i);
const celula = (page: Page, i: number, coluna: string): Locator => linha(page, i).locator(`[data-coluna=${coluna}]`);
const conferir = (page: Page) => page.evaluate(() => window.sistemica.reconstruir.conferir());
const IGUAL = { igual: true, diferencas: [] };

async function linhaDe(page: Page, alvo: Alvo): Promise<LinhaTabela> {
  const [l] = (await page.evaluate((a) => window.sistemica.tabela.linhas({ alvos: [a] }), alvo)) as LinhaTabela[];
  return l!;
}
const literais = (l: LinhaTabela) => l.codigos.filter((c) => c.camada === 'literal' && c.codigo !== 'SEM').map((c) => c.codigo).sort();

async function filtrar(page: Page, texto: string) {
  const etiquetas = page.getByTestId('etiqueta-filtro');
  while ((await etiquetas.count()) > 0) await etiquetas.first().getByRole('button', { name: /Remover condição/ }).click();
  await page.getByTestId('menu-condicao').click();
  await page.getByLabel('Texto da condição').fill(texto);
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(etiquetas).toHaveCount(1);
}

/** Banco do projeto instalado na pasta de dados do teste (um projeto só). */
function arquivoBanco(dadosApp: string): string {
  const raiz = join(dadosApp, 'projetos');
  const [projeto] = readdirSync(raiz);
  return join(raiz, projeto!, 'projeto.sqlite');
}

test('etapa 1 de ponta a ponta: nome, Abrir pacote, filtrar, editar, desfazer e refazer, ficha, anotação, vídeo; ao reabrir, tudo como deixado', async () => {
  test.setTimeout(240_000);
  let { app, page, dadosApp } = await lancar({ pacote: await pacoteFicticio() });
  let alvo!: Alvo;
  let codigosDepois!: string[];
  let pilhaAoFechar!: { desfazer: string | null; ultimoLoteEm: string | null };
  try {
    // primeira abertura: o nome; depois Abrir pacote instala e abre na Tabela mestre
    await expect(page.getByLabel('Seu nome')).toBeVisible();
    await entrarNoProjeto(page, 'Pesquisador Teste');
    await expect(page.getByTestId('grade')).toBeVisible();
    await expect(page.getByTestId('contador')).toContainText('48 de 48');
    await expect(page.getByRole('tab', { name: 'Tabela mestre' })).toHaveAttribute('aria-selected', 'true');

    // modo administrador (para editar código)
    await page.getByRole('button', { name: 'Configurações', exact: true }).click();
    await page.getByLabel('Modo administrador').check();
    await page.getByRole('tab', { name: 'Tabela mestre' }).click();
    await expect(page.getByTestId('grade')).toBeVisible();

    // filtrar: sobra L C0013 ("recorrido del video"), que tem vídeo, momentos e transcrição
    await filtrar(page, 'recorrido del video');
    await expect(page.getByTestId('contador')).toContainText('1 de 48');
    alvo = { video: (await linha(page, 0).getAttribute('data-video')) as 'L' | 'E', id: (await linha(page, 0).getAttribute('data-id'))! };
    expect(alvo).toEqual({ video: 'L', id: 'C0013' });
    const original = await linhaDe(page, alvo);

    // editar o estado
    await celula(page, 0, 'estado').click();
    await page.getByRole('dialog', { name: 'Editar Estado' }).getByRole('button', { name: 'Confiável', exact: true }).click();
    await expect(celula(page, 0, 'estado')).toHaveText('Confiável');

    // editar o código (com o modo administrador)
    await celula(page, 0, 'codigos').click();
    const editor = page.getByRole('dialog', { name: 'Editar Códigos' });
    await expect(editor).toBeVisible();
    const livre = editor.locator('input[type=checkbox]:not(:checked)').first();
    const nomeCodigo = (await livre.locator('xpath=..').innerText()).trim();
    await livre.check();
    await editor.getByRole('button', { name: 'Aplicar' }).click();
    await expect(editor).toHaveCount(0);
    await expect(celula(page, 0, 'codigos')).toContainText(nomeCodigo);
    codigosDepois = literais(await linhaDe(page, alvo));
    expect(codigosDepois).toHaveLength(literais(original).length + 1);

    // desfazer volta o código (o último lote) e deixa o estado; refazer devolve o código
    await page.getByTestId('grade').focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => literais(await linhaDe(page, alvo))).toEqual(literais(original));
    expect((await linhaDe(page, alvo)).estado).toBe('confiavel');
    await page.keyboard.press('ControlOrMeta+y');
    await expect.poll(async () => literais(await linhaDe(page, alvo))).toEqual(codigosDepois);
    await expect(celula(page, 0, 'codigos')).toContainText(nomeCodigo);
    expect(await conferir(page)).toEqual(IGUAL);

    // ficha pela Tabela mestre
    await page.getByRole('button', { name: /^Abrir a ficha de/ }).first().click();
    await expect(page.getByTestId('ficha')).toBeVisible();
    await expect(page.getByTestId('ficha-id')).toHaveText('Laje · C0013');
    await expect(page.getByTestId('faixa-categorias').getByRole('button', { name: 'Confiável', exact: true })).toHaveAttribute('aria-pressed', 'true');

    // anotação: digita e sai do campo
    const caixa = page.getByLabel('Nova anotação');
    await caixa.fill('Anotação da ponta a ponta');
    await page.getByTestId('quadro-anotacoes').getByRole('heading', { name: 'Anotações' }).click();
    await expect(page.getByTestId('anotacao')).toHaveCount(1);
    await expect(page.getByTestId('anotacao')).toContainText('Anotação da ponta a ponta');

    // vídeo e transcrição: sem som; clicar num segmento move o vídeo, mover o vídeo move o destaque
    const v = page.getByTestId('video-ficha');
    await v.evaluate((el: HTMLVideoElement) => {
      el.muted = true;
      return el.readyState >= 1 ? undefined : new Promise<void>((res) => el.addEventListener('loadedmetadata', () => res(), { once: true }));
    });
    const atual = page.locator('[data-testid=segmento][aria-current=true]');
    await expect(atual).toHaveAttribute('data-id', '0');
    const seeked = v.evaluate((el: HTMLVideoElement) => new Promise<number>((res) => el.addEventListener('seeked', () => res(el.currentTime), { once: true })));
    await page.locator('[data-testid=segmento][data-id="2"]').click(); // 00:09-00:14
    expect(Math.abs((await seeked) - 9)).toBeLessThan(0.5);
    await expect(atual).toHaveAttribute('data-id', '2');
    await v.evaluate((el: HTMLVideoElement) => {
      el.currentTime = 16;
    });
    await expect(atual).toHaveAttribute('data-id', '3'); // 00:14-00:19
    expect(await v.evaluate((el: HTMLVideoElement) => el.paused)).toBe(true);

    expect(await conferir(page)).toEqual(IGUAL);
    pilhaAoFechar = (await page.evaluate(() => window.sistemica.pilha.obter())) as typeof pilhaAoFechar;
    expect(pilhaAoFechar).toMatchObject({ desfazer: expect.stringMatching(/\S/) });
  } finally {
    await app.close();
  }

  // fechar e abrir de novo: nome, modo administrador, dados e anotação como deixados
  ({ app, page } = await lancar({ dadosApp }));
  try {
    await expect(page.getByRole('button', { name: /Laje e Eduardo/ })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByLabel('Seu nome')).toHaveCount(0);
    await entrarNoProjeto(page);
    await expect(page.getByTestId('grade')).toBeVisible();

    const l = await linhaDe(page, alvo);
    expect(l.estado).toBe('confiavel');
    expect(literais(l)).toEqual(codigosDepois);
    expect(l.nAnotacoes).toBe(1);
    // a pilha de desfazer é da sessão (contrato 3.3): começa vazia; o último lote gravado continua o mesmo
    expect(await page.evaluate(() => window.sistemica.pilha.obter())).toEqual({ desfazer: null, refazer: null, ultimoLoteEm: pilhaAoFechar.ultimoLoteEm });
    expect(await conferir(page)).toEqual(IGUAL);

    await page.getByRole('button', { name: 'Configurações', exact: true }).click();
    await expect(page.getByLabel('Modo administrador')).toBeChecked();
    await expect(page.getByLabel('Seu nome')).toHaveValue('Pesquisador Teste');
    await page.getByRole('tab', { name: 'Tabela mestre' }).click();
    await filtrar(page, 'recorrido del video');
    await page.getByRole('button', { name: /^Abrir a ficha de/ }).first().click();
    await expect(page.getByTestId('ficha-id')).toHaveText('Laje · C0013');
    await expect(page.getByTestId('anotacao')).toHaveCount(1);
    await expect(page.getByTestId('anotacao')).toContainText('Anotação da ponta a ponta');
    await expect(page.getByTestId('faixa-categorias').getByRole('button', { name: 'Confiável', exact: true })).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await app.close();
  }
});

/** Pid do processo principal do Electron. No Windows, `app.process()` é o lançador, e o principal é filho dele. */
const pidPrincipal = (app: ElectronApplication) => app.evaluate(() => process.pid);

const vivo = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/**
 * No Windows, mata a árvore de processos do Electron que parte de `raizes` (principal, lançador e os filhos: renderer,
 * GPU, rede) e espera cada um sair de verdade. `process.kill(pid, 0)` não serve de espera: o TerminateProcess só começa
 * a terminar o processo, e o código de saída aparece logo; com o disco lento (o principal parado num fsync do SQLite),
 * o processo continua de pé por segundos, com os arquivos abertos e as travas do banco presas. Reabrir nessa hora dá
 * "database is locked". O `WaitForExit` espera o processo sinalizado, quando o Windows já fechou os arquivos (e soltou
 * as travas). Os filhos órfãos também são mortos e esperados, para não sobrar Electron segurando a pasta de dados.
 */
async function matarArvoreNoWindows(raizes: number[]): Promise<void> {
  const script = [
    "$todos = @(Get-CimInstance Win32_Process -Filter \"Name='electron.exe'\")",
    '$arvore = @{}',
    '$fila = [Collections.Queue]::new()',
    ...raizes.map((pid) => `$fila.Enqueue(${Math.trunc(pid)})`),
    'while ($fila.Count) {',
    '  $id = [int]$fila.Dequeue()',
    '  if ($arvore.ContainsKey($id) -or -not ($todos | Where-Object ProcessId -eq $id)) { continue }',
    '  $arvore[$id] = $true',
    '  foreach ($f in $todos) { if ($f.ParentProcessId -eq $id) { $fila.Enqueue([int]$f.ProcessId) } }',
    '}',
    // as alças primeiro: a espera é no processo certo, mesmo depois de morto
    '$procs = @(foreach ($id in $arvore.Keys) { try { $p = Get-Process -Id $id -ErrorAction Stop; $null = $p.Handle; $p } catch {} })',
    'foreach ($p in $procs) { try { $p.Kill() } catch {} }',
    '$presos = @(foreach ($p in $procs) { if (-not $p.WaitForExit(30000)) { $p.Id } })',
    '"mortos=$($procs.Count) presos=$($presos -join \',\')"',
  ].join('\n');
  const { stdout } = await promisify(execFile)('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 60_000 });
  expect(stdout.trim(), 'algum processo do Electron não saiu em 30 s').toMatch(/^mortos=\d+ presos=$/);
}

/**
 * Mata o processo principal com SIGKILL (no Windows, TerminateProcess: sem fechar janela nem banco) e espera ele e o
 * lançador saírem. Matar só `app.process()` não basta no Windows: o principal continuaria vivo, com o banco aberto; e
 * lá a espera é a da árvore inteira (`matarArvoreNoWindows`), não a de `vivo`.
 */
async function matar(app: ElectronApplication, principal: number): Promise<void> {
  const lancador = app.process();
  const lancadorSaiu = new Promise<void>((res) => {
    if (lancador.exitCode !== null || lancador.signalCode !== null) res();
    else lancador.once('exit', () => res());
  });
  if (process.platform === 'win32') await matarArvoreNoWindows(lancador.pid === undefined ? [principal] : [principal, lancador.pid]);
  else if (vivo(principal)) process.kill(principal, 'SIGKILL');
  if (lancador.pid !== principal) lancador.kill('SIGKILL');
  await lancadorSaiu;
  await expect.poll(() => vivo(principal), { timeout: 30_000 }).toBe(false);
}

// Cabeçalho do diário de reversão do SQLite (modo DELETE). O diário "quente" (transação em curso, ou interrompida)
// começa por ele; depois de desfazer uma transação interrompida, o SQLite pode deixar o arquivo com o cabeçalho zerado,
// que não vale mais nada e some na próxima gravação. Por isso a vigia olha o cabeçalho, e não só se o arquivo existe.
const MAGICA_DIARIO = Buffer.from('d9d505f920a163d7', 'hex');

function diarioQuente(diario: string): boolean {
  let fd: number;
  try {
    fd = openSync(diario, 'r');
  } catch {
    return false;
  }
  try {
    const b = Buffer.alloc(8);
    return readSync(fd, b, 0, 8, 0) === 8 && b.equals(MAGICA_DIARIO);
  } catch {
    return false;
  } finally {
    closeSync(fd);
  }
}

/** Espera uma transação de escrita em curso (diário quente), até `limiteMs`. */
async function esperarDiario(diario: string, limiteMs: number): Promise<boolean> {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    if (diarioQuente(diario)) return true;
    await new Promise((r) => setImmediate(r));
  }
  return false;
}

test('processo morto logo depois de mandar um lote de 500 operações: banco íntegro e lote inteiro ou ausente', async () => {
  test.setTimeout(300_000);
  let { app, page, dadosApp } = await lancar({ pacote: await pacoteFicticio() });
  await entrarNoProjeto(page, 'Pesquisador Teste');
  await expect(page.getByTestId('grade')).toBeVisible();
  const banco = arquivoBanco(dadosApp);
  const diario = `${banco}-journal`;
  const alvos = ((await page.evaluate(() => window.sistemica.tabela.obter())) as LinhaTabela[]).map((l) => ({ video: l.video, id: l.id }));
  expect(alvos.length).toBe(48);

  // três momentos de morte: no meio da transação (o diário do SQLite apareceu), logo depois de mandar, e bem depois
  const rodadas = [
    { nome: 'no meio', quando: 'diario' },
    { nome: 'logo depois de mandar', quando: 0 },
    { nome: 'depois de 3 s', quando: 3000 },
  ] as const;
  const resultados: string[] = [];
  for (const [r, rodada] of rodadas.entries()) {
    const marca = `lote-morto-${r}`;
    const operacoes = Array.from({ length: 500 }, (_, i) => ({ tipo: 'anotacao.criar' as const, alvo: alvos[i % alvos.length]!, texto: `${marca} ${i}` }));
    expect(diarioQuente(diario)).toBe(false);
    const principal = await pidPrincipal(app);

    // manda o lote sem esperar a resposta e mata o processo (a vigia do diário começa antes de mandar)
    // (na rodada "no meio", a própria vigia mata o principal assim que o diário aparece)
    const vigia =
      rodada.quando === 'diario'
        ? esperarDiario(diario, 10_000).then((visto) => {
            if (visto) process.kill(principal, 'SIGKILL');
            return visto;
          })
        : Promise.resolve(false);
    await page
      .evaluate((entrada) => {
        void window.sistemica.lote.aplicar(entrada);
      }, { descricao: marca, operacoes })
      .catch(() => undefined); // o principal pode morrer antes de a resposta chegar
    const pegouNoMeio = await vigia;
    if (rodada.quando !== 'diario' && rodada.quando > 0) await new Promise((res) => setTimeout(res, rodada.quando));
    await matar(app, principal);
    const diarioFicou = diarioQuente(diario);

    // reabre: o SQLite desfaz a transação pela metade com o diário
    ({ app, page } = await lancar({ dadosApp }));
    await entrarNoProjeto(page);
    await expect(page.getByTestId('grade')).toBeVisible();
    expect(await conferir(page)).toEqual(IGUAL);

    const db = new DatabaseSync(banco, { readOnly: true });
    try {
      expect(db.prepare('PRAGMA integrity_check').all()).toEqual([{ integrity_check: 'ok' }]);
      expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
      const lotes = db.prepare('SELECT n FROM lote WHERE descricao = ?').all(marca) as { n: number }[];
      const eventos = (db.prepare('SELECT count(*) AS n FROM evento e JOIN lote l ON l.n = e.lote WHERE l.descricao = ?').get(marca) as { n: number }).n;
      const anotacoes = (db.prepare("SELECT count(*) AS n FROM anotacao WHERE texto LIKE ? || ' %'").get(marca) as { n: number }).n;
      const inteiro = lotes.length === 1 && eventos === 500 && anotacoes === 500;
      const ausente = lotes.length === 0 && eventos === 0 && anotacoes === 0;
      expect(inteiro || ausente, `${marca}: ${lotes.length} lote(s), ${eventos} eventos, ${anotacoes} anotações`).toBe(true);
      if (rodada.quando === 'diario') expect(pegouNoMeio, 'a morte "no meio" precisa pegar a transação em curso').toBe(true);
      // diário quente depois da morte = transação interrompida: ao reabrir, o SQLite a desfez inteira
      if (diarioFicou) expect(ausente).toBe(true);
      resultados.push(`${rodada.nome}: ${inteiro ? 'inteiro' : 'ausente'} (diário ${pegouNoMeio ? 'visto antes da morte' : 'não visto'}, ${diarioFicou ? 'quente depois da morte' : 'frio depois da morte'})`);
    } finally {
      db.close();
    }
  }
  console.log(`lote de 500 operações e processo morto -> ${resultados.join(' | ')}`);
  await app.close();
});
