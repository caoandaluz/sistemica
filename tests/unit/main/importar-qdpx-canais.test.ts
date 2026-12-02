// `importar.analisar` com `formato: 'qdpx'` (contrato 2.10 e 4, v1.9; Tarefa 9), registrado de verdade (`registrarCanais`)
// com um Electron de mentira, a thread dos trabalhos de verdade e o processo isolado de verdade (a entrada do app, por
// `child_process.fork`). O projeto fictício é exportado pelo canal `exportar.qdpx` e reimportado: sem mudança, zero itens;
// com uma codificação apagada, um item, aplicado num lote que se desfaz num passo. O QDPX que não se lê vira `Recusa`,
// com só a classe e o código em `diario/erros.log`; o `name` de uma seleção e uma cadeia num XML quebrado não aparecem
// em lugar nenhum [I14].
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { AnaliseImportacao, Progresso } from '../../../src/compartilhado/tipos';
import { MENSAGENS_IMPORTAR } from '../../../src/main/importar/analisar-entrada';
import { configurarTrabalhos } from '../../../src/main/trabalho/fila';
import { configurarIsolado, iniciarPorFork } from '../../../src/main/trabalho/isolado';
import { limparTemporarias, temporaria } from '../../temporarias';
import { VoltaQdpx } from '../../apoio/volta-qdpx';
import { zipNaMemoria } from '../../apoio/zip-hostil';
import { limparAjuda, pacoteFicticio } from './ajuda-pacote';
import { bootDoTrabalhador } from './boot-trabalhador';

const eletron = vi.hoisted(() => {
  const tratadores = new Map<string, (e: unknown, entrada: unknown) => Promise<unknown>>();
  const abrir: { title?: string; filters?: { name: string; extensions: string[] }[] }[] = [];
  const estado = { arquivoEscolhido: null as string | null };
  const enviados: [string, unknown][] = [];
  return { tratadores, abrir, estado, enviados };
});

vi.mock('electron', () => ({
  app: { getVersion: () => '0.4.0', getPath: () => tmpdir() },
  ipcMain: {
    handle: (nome: string, fn: (e: unknown, entrada: unknown) => Promise<unknown>) => {
      eletron.tratadores.set(nome, fn);
    },
  },
  dialog: {
    showOpenDialog: async (_j: unknown, o: { title?: string; filters?: { name: string; extensions: string[] }[] }) => {
      eletron.abrir.push(o);
      return eletron.estado.arquivoEscolhido ? { canceled: false, filePaths: [eletron.estado.arquivoEscolhido] } : { canceled: true, filePaths: [] };
    },
    showSaveDialog: async () => ({ canceled: true }),
    showMessageBox: async () => ({ response: 1 }),
  },
  nativeImage: { createFromBuffer: () => ({ isEmpty: () => true }) },
  shell: { openPath: async () => '' },
}));

const { registrarCanais } = await import('../../../src/main/ipc');
const { mudarPreferencia } = await import('../../../src/main/preferencias');

const AQUI = dirname(fileURLToPath(import.meta.url));
let boot = '';
let isolado: ReturnType<typeof iniciarPorFork>;
beforeAll(() => {
  const trabalho = join(AQUI, '..', '..', '..', 'src', 'main', 'trabalho');
  boot = bootDoTrabalhador(temporaria(join(tmpdir(), 'sis-qdpx-canais-boot-')), join(trabalho, 'trabalhador.ts'));
  configurarTrabalhos({ script: boot });
  isolado = iniciarPorFork(bootDoTrabalhador(temporaria(join(tmpdir(), 'sis-qdpx-canais-isolado-')), join(trabalho, 'isolado-filho.ts')));
  configurarIsolado({ iniciar: isolado, heapMb: 1024 });
});
afterAll(() => {
  configurarTrabalhos({ script: null });
  configurarIsolado({ iniciar: null });
  limparAjuda();
  limparTemporarias();
});

const quadro = { url: 'sistemica://app/index.html' };
const conteudo = { mainFrame: quadro, isCrashed: () => false, send: (canal: string, dado: unknown) => void eletron.enviados.push([canal, dado]) };
const janela = { isDestroyed: () => false, webContents: conteudo };
const evento = { sender: conteudo, senderFrame: quadro };

let arquivoPreferencias = '';
let raiz = '';
let saida = '';
let importarDe = '';
let canais: ReturnType<typeof registrarCanais>;

const chamar = (nome: string, entrada?: unknown) => {
  const fn = eletron.tratadores.get(nome);
  if (!fn) throw new Error(`canal não registrado: ${nome}`);
  return fn(evento, entrada);
};

let pacote = '';
let idProjeto = '';
async function abrirProjeto(o: { gancho?: boolean } = {}): Promise<void> {
  pacote ||= await pacoteFicticio(join(temporaria(join(tmpdir(), 'sis-qdpx-canais-pacote-')), 'pacote.zip'));
  eletron.tratadores.clear();
  const pasta = temporaria(join(tmpdir(), 'sis-qdpx-canais-'));
  arquivoPreferencias = join(pasta, 'preferencias.json');
  raiz = join(pasta, 'projetos');
  saida = join(pasta, 'saida');
  importarDe = join(pasta, 'importar.qdpx');
  canais = registrarCanais({ janela: () => janela as never, raiz, arquivoPreferencias, pacoteDeTeste: pacote, exportarPara: saida, importarDe: (o.gancho ?? true) ? importarDe : undefined });
  mudarPreferencia(arquivoPreferencias, 'nome', 'Pesquisador Teste');
  mudarPreferencia(arquivoPreferencias, 'modoAdministrador', true);
  ({ idProjeto } = (await chamar('projeto.abrirPacote')) as { idProjeto: string });
  expect(await chamar('projeto.abrir', { idProjeto })).toMatchObject({ somenteLeitura: false });
}

/** Exporta o QDPX pelo canal e devolve os bytes. */
async function exportarQdpx(): Promise<Buffer> {
  expect(await chamar('exportar.qdpx')).toEqual({ ok: true });
  const [nome] = readdirSync(saida).filter((a) => a.endsWith('.qdpx')).sort().slice(-1);
  return readFileSync(join(saida, nome!));
}

const progressos = () => eletron.enviados.filter(([c]) => c === 'tarefa.progresso').map(([, p]) => p as Progresso);
const erros = () => (existsSync(join(raiz, idProjeto, 'diario', 'erros.log')) ? readFileSync(join(raiz, idProjeto, 'diario', 'erros.log'), 'utf8') : '');

beforeEach(() => {
  eletron.enviados.length = 0;
  eletron.abrir.length = 0;
  eletron.estado.arquivoEscolhido = null;
});
afterEach(async () => {
  configurarIsolado({ iniciar: isolado, heapMb: 1024 });
  await canais?.fecharProjetoAtual();
});

describe('importar.analisar com formato qdpx', () => {
  test('sem o gancho: o diálogo de abrir do principal, com o filtro do QDPX; fechado sem escolher → cancelado; escolhido → analisa', async () => {
    await abrirProjeto({ gancho: false });
    expect(await chamar('importar.analisar', { formato: 'qdpx' })).toEqual({ erro: 'cancelado' });
    expect(eletron.abrir[0]).toMatchObject({ title: 'Importar o QDPX', filters: [{ name: 'Projeto do ATLAS.ti (QDPX)', extensions: ['qdpx'] }] });
    const escolhido = join(temporaria(join(tmpdir(), 'sis-qdpx-canais-escolhido-')), 'volta.qdpx');
    writeFileSync(escolhido, await exportarQdpx());
    eletron.estado.arquivoEscolhido = escolhido;
    expect(await chamar('importar.analisar', { formato: 'qdpx' })).toMatchObject({ formato: 'qdpx', arquivo: 'volta.qdpx', itens: [], avisos: [], erros: [] });
  });

  test('exportado e reimportado sem mudança: zero itens, com o progresso; uma codificação apagada: um item, aplicado num lote que se desfaz num passo', async () => {
    await abrirProjeto();
    const ida = await exportarQdpx();
    writeFileSync(importarDe, ida);
    eletron.enviados.length = 0;
    const vazia = (await chamar('importar.analisar', { formato: 'qdpx' })) as AnaliseImportacao;
    expect(vazia).toMatchObject({ formato: 'qdpx', arquivo: 'importar.qdpx', itens: [], avisos: [], erros: [] });
    const ps = progressos();
    expect(ps[0]).toMatchObject({ rotulo: 'Analisando o QDPX', feito: 0, total: null });
    expect(ps.at(-1)!.feito).toBe(ps.at(-1)!.total);

    const v = await VoltaQdpx.de(ida);
    const coding = /<Coding guid="([0-9A-F-]+)"/.exec(v.qde)![1]!;
    v.remover('Coding', coding);
    writeFileSync(importarDe, await v.bytes());
    const a = (await chamar('importar.analisar', { formato: 'qdpx' })) as AnaliseImportacao;
    expect(a.erros).toEqual([]);
    expect(a.itens.map((i) => [i.tipo, i.situacao, i.marcado])).toEqual([['codigo.remover', 'muda', true]]);
    expect(Object.keys(a.itens[0]!).sort()).toEqual(['alvo', 'arquivo', 'atual', 'base', 'codigo', 'dependeDe', 'id', 'marcado', 'situacao', 'tipo']);
    const r = (await chamar('importar.aplicar', { idAnalise: a.idAnalise, escolhidos: [a.itens[0]!.id] })) as { lote: number; pilha: { desfazer: string | null } };
    expect(r.lote).toBeGreaterThan(0);
    expect(r.pilha.desfazer).toBe('Importação do QDPX (importar.qdpx)');
    expect(await chamar('desfazer')).toMatchObject({ resumo: 'Desfeito: Importação do QDPX (importar.qdpx)' });
  });

  test('QDPX que não se lê: Recusa própria; erros.log só com a classe e o código; a cadeia e o name da seleção em lugar nenhum [I14]', async () => {
    await abrirProjeto();
    const v = await VoltaQdpx.de(await exportarQdpx());
    const sel = /<PlainTextSelection guid="([0-9A-F-]+)"/.exec(v.qde)![1]!;
    v.atributo('PlainTextSelection', sel, 'name', 'CADEIA-RECONHECIVEL-QDPX-7Q');
    v.trocar('</Sources>', '<Quebrado>CADEIA-RECONHECIVEL-QDPX-7Q</Errado></Sources>');
    writeFileSync(importarDe, await v.bytes());
    const console_ = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'log')];
    try {
      const r = await chamar('importar.analisar', { formato: 'qdpx' });
      expect(r).toMatchObject({ recusado: true, motivo: MENSAGENS_IMPORTAR.ilegivelQdpx });
      expect(JSON.stringify(r)).not.toContain('CADEIA');
      const impressos = console_.flatMap((s) => s.mock.calls.map((c) => c.map(String).join(' ')));
      expect(impressos.join('\n')).not.toContain('CADEIA');
    } finally {
      for (const s of console_) s.mockRestore();
    }
    expect(erros()).toMatch(/\timportar\.analisar\tErroLeituraXml \(EXML\)\n$/);
    expect(erros()).not.toContain('CADEIA');
    // o name da seleção num arquivo que se lê, com mudanças que dão avisos e erros: nada dele na resposta
    const w = await VoltaQdpx.de(await exportarQdpx());
    w.atributo('PlainTextSelection', sel, 'name', 'CADEIA-RECONHECIVEL-QDPX-7Q');
    w.atributo('PlainTextSelection', sel, 'endPosition', '99999');
    w.naSecao('Notes', ['<Note guid="12345678-1234-1234-1234-123456789ABC" name="CADEIA-RECONHECIVEL-QDPX-7Q"/>']);
    writeFileSync(importarDe, await w.bytes());
    const a = await chamar('importar.analisar', { formato: 'qdpx' });
    expect(a).toMatchObject({ formato: 'qdpx' });
    expect(JSON.stringify(a)).not.toContain('CADEIA');
    expect(erros()).not.toContain('CADEIA');
    // o arquivo que não é zip
    writeFileSync(importarDe, 'isto não é um zip CADEIA-RECONHECIVEL-QDPX-7Q');
    expect(await chamar('importar.analisar', { formato: 'qdpx' })).toMatchObject({ recusado: true, motivo: MENSAGENS_IMPORTAR.ilegivelQdpx });
    expect(erros()).toMatch(/\tErroZip \(EZIP\)\n$/);
  });

  test('recusa da análise (DTD, sem marca, outro projeto) volta como Recusa, sem nada em diario/erros.log', async () => {
    await abrirProjeto();
    writeFileSync(importarDe, await zipNaMemoria([{ nome: 'project.qde', dados: '<?xml version="1.0"?><!DOCTYPE Project><Project/>' }]));
    expect(await chamar('importar.analisar', { formato: 'qdpx' })).toMatchObject({ recusado: true, motivo: expect.stringMatching(/DTD/) });
    writeFileSync(importarDe, await zipNaMemoria([{ nome: 'project.qde', dados: '<?xml version="1.0"?><Project/>' }]));
    expect(await chamar('importar.analisar', { formato: 'qdpx' })).toMatchObject({ recusado: true, motivo: expect.stringMatching(/^O arquivo não tem a marca da exportação/) });
    const outro = await VoltaQdpx.de(await exportarQdpx());
    outro.qde = outro.qde.replaceAll(`"idProjeto":"${idProjeto}"`, '"idProjeto":"outro-projeto"');
    writeFileSync(importarDe, await outro.bytes());
    expect(await chamar('importar.analisar', { formato: 'qdpx' })).toMatchObject({ recusado: true, motivo: 'Este arquivo foi exportado de outro projeto.' });
    expect(erros()).toBe('');
  });
});
