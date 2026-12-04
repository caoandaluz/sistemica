import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { BackupInfo, EsquemaSalvo, EventoResumo, GrupoResumo, AtorInfo, PontoInfo } from '../../src/compartilhado/tipos';
import { CANAIS_ADMIN, MENSAGEM_ADMIN_CANAL, PERMISSOES } from '../../src/main/permissoes';
import { CANAIS_PENDENTES } from '../apoio/canais-pendentes';
import { lancar, pacoteFicticio } from './ajuda';

// Permissões centrais (contrato 4.2, v1.9) pelo preload real, percorrendo `PERMISSOES`: com o modo administrador
// desligado, cada canal `admin` devolve `Recusa`, não abre diálogo (os `dialogo.*` de `__sistemicaChamadas`) e não grava
// (o último evento e a pasta do projeto ficam iguais); com o projeto em só leitura, cada canal que grava faz o mesmo.
// As entradas são válidas: sem a regra central, cada chamada mudaria o projeto.

const L1 = { video: 'L' as const, id: 'C0001' };
const SUGESTAO = JSON.stringify({ 'Ana Exemplo': { pais: 'Brasil', tipo: 'pessoa' } });

/** Caminho do método no `window.sistemica` de cada canal (o nome dividido no ponto, salvo estas exceções). */
const EXCECOES: Record<string, string[] | null> = {
  'app.versao': ['versao'],
  'prova.banco': ['provaBanco'],
  'app.prontoParaFechar': null, // o preload o chama sozinho, na descarga ao fechar
};
const caminho = (canal: string): string[] | null => (canal in EXCECOES ? EXCECOES[canal]! : canal.split('.'));

/** Chama o canal pelo método do preload. */
function chamar(page: Page, canal: string, entrada: unknown): Promise<unknown> {
  const c = caminho(canal);
  if (!c) throw new Error(`canal sem método no preload: ${canal}`);
  return page.evaluate(
    ({ c, entrada }) => {
      let f: unknown = window.sistemica;
      for (const k of c) f = (f as Record<string, unknown>)[k];
      return (f as (e: unknown) => Promise<unknown>)(entrada);
    },
    { c, entrada },
  );
}

type Ids = { ponto: number; backup: string; esquema: number; grupo: string; ator: string };

/** Uma entrada válida para cada canal que grava (inclusive os `admin`), com os ids do projeto aberto. */
function entradas(x: Ids): Record<string, unknown> {
  return {
    'lote.aplicar': { descricao: 'Mudar estado', operacoes: [{ tipo: 'estado.mudar', alvo: L1, valor: 'analisar' }] },
    desfazer: undefined,
    refazer: undefined,
    'ponto.criar': { nome: 'Outro ponto' },
    'ponto.restaurar': { id: x.ponto },
    'backup.criar': undefined,
    'backup.restaurar': { id: x.backup },
    'verificar.responder': { grupo: x.grupo, resposta: 'sim' },
    'esquema.salvar': { conteudo: { formato: 1, nome: 'Novo esquema', grupos: [] } },
    'esquema.apagar': { id: x.esquema },
    'atores.classificar': { ator: x.ator, pais: 'Portugal', tipo: 'pessoa' },
    'esquema.ativar': { id: x.esquema },
    // uma conferência que não é a guardada: a recusa central vem antes (sem ela, a recusa seria outra, sem gravar)
    'reconstruir.substituir': { idConferencia: '3f2c1b0a-0000-4000-8000-000000000000' },
    // Tarefa 7: sem o gancho SISTEMICA_IMPORTAR_DE, a análise abriria o diálogo; a recusa central vem antes dele
    'importar.analisar': { formato: 'xlsx' },
    'importar.aplicar': { idAnalise: '3f2c1b0a-0000-4000-8000-000000000000', escolhidos: ['L:C0001:posicao'] },
  };
}

/** Arquivos da pasta do projeto com tamanho e data (a trava, renovada a cada 30 s, fica de fora). */
function retrato(pasta: string): string[] {
  const linhas: string[] = [];
  const andar = (dir: string) => {
    for (const n of readdirSync(dir, { withFileTypes: true })) {
      const c = join(dir, n.name);
      if (n.isDirectory()) andar(c);
      else if (n.name !== 'projeto.trava') {
        const s = statSync(c);
        linhas.push(`${relative(pasta, c)}\t${s.size}\t${s.mtimeMs}`);
      }
    }
  };
  andar(pasta);
  return linhas.sort();
}

const dialogosAbertos = (app: ElectronApplication) =>
  app.evaluate(() => {
    const c = (globalThis as { __sistemicaChamadas?: Record<string, number> }).__sistemicaChamadas ?? {};
    return Object.entries(c).filter(([k]) => k.startsWith('dialogo.')).reduce((s, [, n]) => s + n, 0);
  });

const ultimoEvento = async (page: Page) => ((await page.evaluate(() => window.sistemica.historico.consultar({ pagina: 0 }))) as EventoResumo[])[0]!.n;

async function idsDoProjeto(page: Page): Promise<Ids> {
  const pontos = (await page.evaluate(() => window.sistemica.ponto.listar())) as PontoInfo[];
  const backups = (await page.evaluate(() => window.sistemica.backup.listar())) as BackupInfo[];
  const esquemas = (await page.evaluate(() => window.sistemica.esquema.listar())) as EsquemaSalvo[];
  const grupos = (await page.evaluate(() => window.sistemica.verificar.grupos())) as GrupoResumo[];
  const atores = (await page.evaluate(() => window.sistemica.atores.listar())) as AtorInfo[];
  return {
    ponto: pontos[0]!.id,
    backup: backups.find((b) => b.motivo === 'manual')!.id,
    esquema: esquemas[0]!.id,
    grupo: grupos.find((g) => g.temResposta && g.conferido)!.id,
    ator: atores.find((a) => a.ator === 'Ana Exemplo')!.ator,
  };
}

test('PERMISSOES e o preload: todo canal da tabela tem método, menos os das tarefas seguintes; o canal de teste existe com o gancho', async () => {
  const { app, page } = await lancar();
  try {
    const canais = Object.keys(PERMISSOES).filter((c) => caminho(c) !== null);
    const semMetodo = await page.evaluate(
      (lista) =>
        lista
          .filter(([, c]) => {
            let f: unknown = window.sistemica;
            for (const k of c as string[]) f = (f as Record<string, unknown> | undefined)?.[k];
            return typeof f !== 'function';
          })
          .map(([nome]) => nome as string),
      canais.map((c) => [c, caminho(c)]),
    );
    expect(semMetodo.sort()).toEqual([...CANAIS_PENDENTES].sort());
    expect(canais).toContain('teste.trabalhoLento');
  } finally {
    await app.close();
  }
});

test('modo administrador desligado: cada canal admin devolve Recusa (mesmo com entrada inválida), sem diálogo e sem gravar', async () => {
  const { app, page, dadosApp } = await lancar({ pacote: await pacoteFicticio(), conferidas: '*', sugestaoAtores: SUGESTAO });
  try {
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    const pacote = await page.evaluate(() => window.sistemica.projeto.abrirPacote());
    if (!('idProjeto' in pacote)) throw new Error(`pacote não instalou: ${pacote.erro}`);
    expect(await page.evaluate((idProjeto) => window.sistemica.projeto.abrir({ idProjeto }), pacote.idProjeto)).toMatchObject({ somenteLeitura: false });
    await expect.poll(async () => ((await page.evaluate(() => window.sistemica.backup.listar())) as BackupInfo[]).length).toBe(1); // o de abertura
    expect(await page.evaluate(() => window.sistemica.ponto.criar({ nome: 'Antes' }))).toEqual({ id: expect.any(Number) });
    expect(await page.evaluate(() => window.sistemica.backup.criar())).toMatchObject({ ok: true });
    const ids = await idsDoProjeto(page);
    const validas = entradas(ids);
    expect((await page.evaluate(() => window.sistemica.preferencias.obter())).modoAdministrador).toBe(false);

    const pasta = join(dadosApp, 'projetos', pacote.idProjeto);
    const antes = { evento: await ultimoEvento(page), pasta: retrato(pasta), dialogos: await dialogosAbertos(app) };
    let percorridos = 0;
    for (const canal of CANAIS_ADMIN) {
      if (CANAIS_PENDENTES.includes(canal)) continue;
      expect(canal in validas, `sem entrada válida para ${canal}`).toBe(true);
      for (const entrada of [validas[canal], 'lixo']) {
        expect(await chamar(page, canal, entrada), canal).toMatchObject({ recusado: true, motivo: MENSAGEM_ADMIN_CANAL[canal] });
      }
      percorridos++;
    }
    expect(percorridos).toBe(CANAIS_ADMIN.filter((c) => !CANAIS_PENDENTES.includes(c)).length);
    expect(percorridos).toBeGreaterThanOrEqual(3);
    expect(await ultimoEvento(page)).toBe(antes.evento);
    expect(retrato(pasta)).toEqual(antes.pasta);
    expect(await dialogosAbertos(app)).toBe(antes.dialogos);
  } finally {
    await app.close();
  }
});

test('projeto só para leitura: cada canal que grava devolve Recusa, sem diálogo e sem gravar (com o modo administrador ligado)', async () => {
  const primeira = await lancar({ pacote: await pacoteFicticio(), conferidas: '*', sugestaoAtores: SUGESTAO });
  let idProjeto = '';
  try {
    const { page } = primeira;
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'nome', valor: 'Pesquisador Teste' }));
    const pacote = await page.evaluate(() => window.sistemica.projeto.abrirPacote());
    if (!('idProjeto' in pacote)) throw new Error(`pacote não instalou: ${pacote.erro}`);
    idProjeto = pacote.idProjeto;
    await page.evaluate((id) => window.sistemica.projeto.abrir({ idProjeto: id }), idProjeto);
    await expect.poll(async () => ((await page.evaluate(() => window.sistemica.backup.listar())) as BackupInfo[]).length).toBe(1);
    await page.evaluate(() => window.sistemica.ponto.criar({ nome: 'Antes' }));
    expect(await page.evaluate(() => window.sistemica.backup.criar())).toMatchObject({ ok: true });
  } finally {
    await primeira.app.close();
  }
  const pasta = join(primeira.dadosApp, 'projetos', idProjeto);
  // cadeia quebrada por fora: o projeto abre só para leitura
  const db = new DatabaseSync(join(pasta, 'projeto.sqlite'));
  db.exec(`UPDATE evento SET hash = '${'a'.repeat(64)}' WHERE n = 1`);
  db.close();

  const { app, page } = await lancar({ dadosApp: primeira.dadosApp, conferidas: '*', sugestaoAtores: SUGESTAO });
  try {
    await page.evaluate(() => window.sistemica.preferencias.mudar({ chave: 'modoAdministrador', valor: true }));
    expect(await page.evaluate((id) => window.sistemica.projeto.abrir({ idProjeto: id }), idProjeto)).toMatchObject({ somenteLeitura: true });
    const validas = entradas(await idsDoProjeto(page));
    const antes = { evento: await ultimoEvento(page), pasta: retrato(pasta), dialogos: await dialogosAbertos(app) };
    const gravam = Object.keys(PERMISSOES).filter((c) => PERMISSOES[c]!.grava && !CANAIS_PENDENTES.includes(c));
    for (const canal of gravam) {
      expect(canal in validas, `sem entrada válida para ${canal}`).toBe(true);
      expect(await chamar(page, canal, validas[canal]), canal).toMatchObject({
        recusado: true, motivo: 'Este projeto está aberto só para leitura: O registro de mudanças não confere.',
      });
    }
    expect(gravam.length).toBeGreaterThanOrEqual(12);
    expect(await ultimoEvento(page)).toBe(antes.evento);
    expect(retrato(pasta)).toEqual(antes.pasta);
    expect(await dialogosAbertos(app)).toBe(antes.dialogos);
  } finally {
    await app.close();
  }
});
