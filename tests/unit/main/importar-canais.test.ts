// Canais `importar.analisar`, `importar.aplicar` e `importar.descartar` (contrato 2.9, 4 e 4.1, v1.9), registrados de
// verdade (`registrarCanais`) com um Electron de mentira, a thread dos trabalhos de verdade (o trabalhador do app,
// carregado pelo tsx) e o processo isolado de verdade (a entrada do app, por `child_process.fork` no lugar do
// `utilityProcess`). O principal só passa o caminho (do diálogo ou do gancho `SISTEMICA_IMPORTAR_DE`); o processo isolado
// lê o arquivo [I7] e a thread compara; a análise fica guardada no principal, sem as operações para a interface, e é
// apagada ao aplicar, ao descartar e ao fechar o projeto. Arquivo que não se lê e o processo isolado que cai (sem memória,
// abort) viram `Recusa`, e a falha vai para `diario/erros.log` só com a classe e o código: uma cadeia reconhecível
// dentro de um XML quebrado não aparece em lugar nenhum [I14]; o principal segue.
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { AnaliseImportacao, Progresso } from '../../../src/compartilhado/tipos';
import { MENSAGENS_IMPORTAR } from '../../../src/main/importar/analisar-entrada';
import { lerZip } from '../../../src/main/importar/zip-seguro';
import { configurarTrabalhos } from '../../../src/main/trabalho/fila';
import { configurarIsolado, iniciarPorFork } from '../../../src/main/trabalho/isolado';
import { limparTemporarias, temporaria } from '../../temporarias';
import { zipNaMemoria } from '../../apoio/zip-hostil';
import { limparAjuda, pacoteFicticio } from './ajuda-pacote';
import { bootDoTrabalhador } from './boot-trabalhador';

const eletron = vi.hoisted(() => {
  const tratadores = new Map<string, (e: unknown, entrada: unknown) => Promise<unknown>>();
  const abrir: { filters?: { name: string; extensions: string[] }[] }[] = [];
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
    showOpenDialog: async (_j: unknown, o: { filters?: { name: string; extensions: string[] }[] }) => {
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
  boot = bootDoTrabalhador(temporaria(join(tmpdir(), 'sis-importar-boot-')), join(trabalho, 'trabalhador.ts'));
  configurarTrabalhos({ script: boot });
  isolado = iniciarPorFork(bootDoTrabalhador(temporaria(join(tmpdir(), 'sis-importar-isolado-')), join(trabalho, 'isolado-filho.ts')));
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

function registrar(gancho = true): void {
  eletron.tratadores.clear();
  const pasta = temporaria(join(tmpdir(), 'sis-importar-'));
  arquivoPreferencias = join(pasta, 'preferencias.json');
  raiz = join(pasta, 'projetos');
  saida = join(pasta, 'saida');
  importarDe = join(pasta, 'importar.xlsx');
  canais = registrarCanais({ janela: () => janela as never, raiz, arquivoPreferencias, pacoteDeTeste: pacote, exportarPara: saida, importarDe: gancho ? importarDe : undefined });
}

let pacote = '';
let idProjeto = '';
async function abrirProjeto(o: { gancho?: boolean; admin?: boolean } = {}): Promise<void> {
  pacote ||= await pacoteFicticio(join(temporaria(join(tmpdir(), 'sis-importar-pacote-')), 'pacote.zip'));
  registrar(o.gancho ?? true);
  mudarPreferencia(arquivoPreferencias, 'nome', 'Pesquisador Teste');
  mudarPreferencia(arquivoPreferencias, 'modoAdministrador', o.admin ?? true);
  ({ idProjeto } = (await chamar('projeto.abrirPacote')) as { idProjeto: string });
  expect(await chamar('projeto.abrir', { idProjeto })).toMatchObject({ somenteLeitura: false });
}

/** Exporta a tabela mestre pelo canal e devolve os bytes. */
async function exportar(): Promise<Buffer> {
  expect(await chamar('exportar.planilha', { formato: 'xlsx' })).toEqual({ ok: true });
  const [nome] = readdirSync(saida).filter((a) => a.endsWith('.xlsx')).sort().slice(-1);
  const bytes = readFileSync(join(saida, nome!));
  for (const a of readdirSync(saida)) writeFileSync(join(saida, a), ''); // não confunde a próxima exportação
  return bytes;
}

async function mexer(bytes: Buffer, fn: (wb: ExcelJS.Workbook) => void): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  fn(wb);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
/** Troca a Posição de L C0004 por um rótulo diferente do que está lá. */
function mudarPosicao(wb: ExcelJS.Workbook): void {
  const ws = wb.getWorksheet('Comentários')!;
  let col = 0;
  ws.getRow(1).eachCell((c, n) => void (c.value === 'Posição' && (col = n)));
  for (let i = 2; i <= ws.rowCount; i++)
    if (ws.getCell(i, 1).value === 'Laje' && ws.getCell(i, 2).value === 'C0004') ws.getCell(i, col).value = ws.getCell(i, col).value === 'contrário' ? 'alinhado' : 'contrário';
}

const progressos = () => eletron.enviados.filter(([c]) => c === 'tarefa.progresso').map(([, p]) => p as Progresso);
const erros = () => (existsSync(join(raiz, idProjeto, 'diario', 'erros.log')) ? readFileSync(join(raiz, idProjeto, 'diario', 'erros.log'), 'utf8') : '');

beforeEach(() => {
  eletron.enviados.length = 0;
  eletron.abrir.length = 0;
  eletron.estado.arquivoEscolhido = null;
});
afterEach(async () => {
  configurarTrabalhos({ script: boot, heapMb: 1024 });
  configurarIsolado({ iniciar: isolado, heapMb: 1024 });
  await canais?.fecharProjetoAtual();
});

describe('permissões e entrada', () => {
  test('modo administrador desligado: Recusa antes de tudo, sem diálogo; entrada inválida; QDPX (Tarefa 9) abre o diálogo dele', async () => {
    await abrirProjeto({ admin: false, gancho: false });
    for (const [canal, entrada] of [['importar.analisar', { formato: 'xlsx' }], ['importar.aplicar', { idAnalise: 'x', escolhidos: [] }]] as const)
      expect(await chamar(canal, entrada)).toMatchObject({ recusado: true, motivo: expect.stringMatching(/modo administrador/) });
    expect(eletron.abrir).toEqual([]);
    mudarPreferencia(arquivoPreferencias, 'modoAdministrador', true);
    await expect(chamar('importar.analisar', { formato: 'xlsx', caminho: 'C:\\x.xlsx' })).rejects.toThrow('Pedido inválido.');
    expect(await chamar('importar.analisar', { formato: 'qdpx' })).toEqual({ erro: 'cancelado' });
    expect(eletron.abrir.at(-1)!.filters).toEqual([{ name: 'Projeto do ATLAS.ti (QDPX)', extensions: ['qdpx'] }]);
    expect(await chamar('importar.descartar', { idAnalise: 'qualquer' })).toEqual({ ok: true });
  });

  test('sem projeto: SemProjeto', async () => {
    pacote ||= await pacoteFicticio(join(temporaria(join(tmpdir(), 'sis-importar-pacote-')), 'pacote.zip'));
    registrar();
    mudarPreferencia(arquivoPreferencias, 'modoAdministrador', true);
    expect(await chamar('importar.analisar', { formato: 'xlsx' })).toEqual({ erro: 'sem-projeto' });
    expect(await chamar('importar.aplicar', { idAnalise: 'x', escolhidos: ['a'] })).toEqual({ erro: 'sem-projeto' });
  });

  test('sem o gancho: o diálogo de abrir do principal, com o filtro do xlsx; fechado sem escolher → cancelado; escolhido → analisa', async () => {
    await abrirProjeto({ gancho: false });
    expect(await chamar('importar.analisar', { formato: 'xlsx' })).toEqual({ erro: 'cancelado' });
    expect(eletron.abrir[0]!.filters).toEqual([{ name: 'Planilha do Excel', extensions: ['xlsx'] }]);
    const escolhido = join(temporaria(join(tmpdir(), 'sis-importar-escolhido-')), 'planilha.xlsx');
    writeFileSync(escolhido, await exportar());
    eletron.estado.arquivoEscolhido = escolhido;
    expect(await chamar('importar.analisar', { formato: 'xlsx' })).toMatchObject({ formato: 'xlsx', arquivo: 'planilha.xlsx', itens: [], erros: [] });
  });
});

describe('analisar, aplicar, descartar', () => {
  test('sem mudança: análise vazia, com progresso; mexida: um item, sem operações para a interface; aplicar grava um lote só, que se desfaz num passo', async () => {
    await abrirProjeto();
    const original = await exportar();
    writeFileSync(importarDe, original);
    eletron.enviados.length = 0; // só o progresso da análise
    const vazia = (await chamar('importar.analisar', { formato: 'xlsx' })) as AnaliseImportacao;
    expect(vazia).toMatchObject({ formato: 'xlsx', arquivo: 'importar.xlsx', itens: [], avisos: [], erros: [] });
    expect(vazia.idAnalise).toMatch(/^[0-9a-f-]{36}$/);
    const ps = progressos();
    expect(ps[0]).toMatchObject({ rotulo: 'Analisando a planilha', feito: 0, total: null });
    expect(ps.at(-1)!.feito).toBe(ps.at(-1)!.total);

    writeFileSync(importarDe, await mexer(original, mudarPosicao));
    const a = (await chamar('importar.analisar', { formato: 'xlsx' })) as AnaliseImportacao;
    expect(a.itens.map((i) => [i.id, i.tipo, i.situacao, i.marcado])).toEqual([['L:C0004:posicao', 'posicao.mudar', 'muda', true]]);
    expect(Object.keys(a.itens[0]!).sort()).toEqual(['alvo', 'arquivo', 'atual', 'base', 'codigo', 'dependeDe', 'id', 'marcado', 'situacao', 'tipo']);
    // a primeira análise foi substituída pela segunda
    expect(await chamar('importar.aplicar', { idAnalise: vazia.idAnalise, escolhidos: ['L:C0004:posicao'] })).toMatchObject({
      recusado: true, motivo: MENSAGENS_IMPORTAR.analiseDesconhecida,
    });

    const r = (await chamar('importar.aplicar', { idAnalise: a.idAnalise, escolhidos: ['L:C0004:posicao'] })) as { lote: number; pilha: { desfazer: string | null } };
    expect(r.lote).toBeGreaterThan(0);
    expect(r.pilha.desfazer).toBe('Importação da planilha (importar.xlsx)');
    const backups = (await chamar('backup.listar')) as { motivo: string }[];
    expect(backups.some((b) => b.motivo === 'antes-importacao')).toBe(true);
    // depois de aplicar, a análise sai
    expect(await chamar('importar.aplicar', { idAnalise: a.idAnalise, escolhidos: ['L:C0004:posicao'] })).toMatchObject({ recusado: true });
    // um Ctrl+Z desfaz a importação inteira
    expect(await chamar('desfazer')).toMatchObject({ lote: expect.any(Number), resumo: 'Desfeito: Importação da planilha (importar.xlsx)' });
    expect(await chamar('pilha.obter')).toMatchObject({ desfazer: null });
    // sem o nome: recusa (canal que grava)
    const b = (await chamar('importar.analisar', { formato: 'xlsx' })) as AnaliseImportacao;
    mudarPreferencia(arquivoPreferencias, 'nome', '');
    expect(await chamar('importar.aplicar', { idAnalise: b.idAnalise, escolhidos: ['L:C0004:posicao'] })).toMatchObject({ recusado: true, motivo: 'Informe seu nome em Configurações.' });
  });

  test('o arquivo parece aberto noutro programa (a trava do Excel ou do LibreOffice ao lado) → aviso (Fable M7)', async () => {
    await abrirProjeto();
    writeFileSync(importarDe, await exportar());
    const aviso = 'O arquivo parece estar aberto em outro programa; mudanças ainda não salvas nele não entram (1): o arquivo escolhido.';
    for (const trava of ['~$importar.xlsx', '.~lock.importar.xlsx#']) {
      writeFileSync(join(dirname(importarDe), trava), 'trava');
      expect(await chamar('importar.analisar', { formato: 'xlsx' })).toMatchObject({ itens: [], erros: [], avisos: [aviso] });
      rmSync(join(dirname(importarDe), trava));
    }
    expect(await chamar('importar.analisar', { formato: 'xlsx' })).toMatchObject({ itens: [], erros: [], avisos: [] });
  });

  test('descartar e fechar o projeto apagam a análise', async () => {
    await abrirProjeto();
    writeFileSync(importarDe, await mexer(await exportar(), mudarPosicao));
    const a = (await chamar('importar.analisar', { formato: 'xlsx' })) as AnaliseImportacao;
    expect(await chamar('importar.descartar', { idAnalise: a.idAnalise })).toEqual({ ok: true });
    expect(await chamar('importar.aplicar', { idAnalise: a.idAnalise, escolhidos: ['L:C0004:posicao'] })).toMatchObject({ recusado: true, motivo: MENSAGENS_IMPORTAR.analiseDesconhecida });
    const b = (await chamar('importar.analisar', { formato: 'xlsx' })) as AnaliseImportacao;
    await canais.fecharProjetoAtual();
    expect(await chamar('projeto.abrir', { idProjeto })).toMatchObject({ somenteLeitura: false });
    expect(await chamar('importar.aplicar', { idAnalise: b.idAnalise, escolhidos: ['L:C0004:posicao'] })).toMatchObject({ recusado: true, motivo: MENSAGENS_IMPORTAR.analiseDesconhecida });
  });

  test('recusa da análise (sem marca) volta como Recusa, sem nada em diario/erros.log', async () => {
    await abrirProjeto();
    writeFileSync(
      importarDe,
      await mexer(await exportar(), (wb) => {
        wb.removeWorksheet(wb.getWorksheet('_sistemica')!.id);
        wb.removeWorksheet(wb.getWorksheet('Leia primeiro')!.id);
      }),
    );
    expect(await chamar('importar.analisar', { formato: 'xlsx' })).toMatchObject({ recusado: true, motivo: expect.stringMatching(/^O arquivo não tem a marca da exportação/) });
    expect(erros()).toBe('');
  });

  test('arquivo acima de 64 MiB → Recusa antes de ler; arquivo que sumiu → Recusa própria (o código vai para o erros.log)', async () => {
    await abrirProjeto();
    writeFileSync(importarDe, Buffer.alloc(64 * 1024 * 1024 + 1));
    expect(await chamar('importar.analisar', { formato: 'xlsx' })).toMatchObject({
      recusado: true, motivo: 'O arquivo passa de 64 MiB; só a planilha exportada pelo Sistemica pode ser importada.',
    });
    expect(erros()).toBe('');
    rmSync(importarDe);
    expect(await chamar('importar.analisar', { formato: 'xlsx' })).toMatchObject({ recusado: true, motivo: MENSAGENS_IMPORTAR.arquivo });
    expect(erros()).toMatch(/\timportar\.analisar\tError \(ENOENT\)\n$/);
  });
});

describe('arquivo que não se lê e thread sem memória [I14]', () => {
  test('XML quebrado com uma cadeia reconhecível: Recusa "não é uma planilha legível"; erros.log só com a classe e o código; a cadeia em lugar nenhum', async () => {
    await abrirProjeto();
    const original = await exportar();
    const m = await lerZip(original, { entradas: 256, porArquivo: 128 * 1024 * 1024, total: 256 * 1024 * 1024 });
    const aba = m.get('xl/worksheets/sheet2.xml')!.toString('utf8').replace('</sheetData>', '<row><c>CADEIA-RECONHECIVEL-7Q</x></sheetData>');
    m.set('xl/worksheets/sheet2.xml', Buffer.from(aba));
    writeFileSync(importarDe, await zipNaMemoria([...m].map(([nome, dados]) => ({ nome, dados }))));
    const console_ = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'log')];
    try {
      const r = await chamar('importar.analisar', { formato: 'xlsx' });
      expect(r).toMatchObject({ recusado: true, motivo: MENSAGENS_IMPORTAR.ilegivel });
      expect(JSON.stringify(r)).not.toContain('CADEIA');
      const impressos = console_.flatMap((s) => s.mock.calls.map((c) => c.map(String).join(' ')));
      expect(impressos.join('\n')).not.toContain('CADEIA');
      expect(impressos.some((l) => l.includes('[importar.analisar] ErroLeituraXml (EXML)'))).toBe(true);
    } finally {
      for (const s of console_) s.mockRestore();
    }
    const log = erros();
    expect(log).toMatch(/\timportar\.analisar\tErroLeituraXml \(EXML\)\n$/);
    expect(log).not.toContain('CADEIA');
    // o arquivo que não é zip
    writeFileSync(importarDe, 'isto não é um zip CADEIA-RECONHECIVEL-7Q');
    expect(await chamar('importar.analisar', { formato: 'xlsx' })).toMatchObject({ recusado: true, motivo: MENSAGENS_IMPORTAR.ilegivel });
    expect(erros()).toMatch(/\tErroZip \(EZIP\)\n$/);
    expect(erros()).not.toContain('CADEIA');
  });

  test('o processo isolado estoura a memória → Recusa "não pôde ser lido com segurança"; o principal segue e a próxima análise funciona', async () => {
    await abrirProjeto();
    const original = await exportar();
    const m = await lerZip(original, { entradas: 256, porArquivo: 128 * 1024 * 1024, total: 256 * 1024 * 1024 });
    // dentro dos tetos (5.000 linhas, 190 colunas, menos de 1 milhão de células), mas o ExcelJS não cabe em 96 MiB: só o
    // processo isolado cai
    const linhas = Array.from({ length: 5_000 }, (_, i) => `<row r="${i + 2}">${'<c><v>1</v></c>'.repeat(190)}</row>`).join('');
    const aba = m.get('xl/worksheets/sheet2.xml')!.toString('utf8').replace(/<sheetData>[\s\S]*<\/sheetData>/, `<sheetData>${linhas}</sheetData>`);
    m.set('xl/worksheets/sheet2.xml', Buffer.from(aba));
    writeFileSync(importarDe, await zipNaMemoria([...m].map(([nome, dados]) => ({ nome, dados }))));
    configurarIsolado({ heapMb: 96 });
    expect(await chamar('importar.analisar', { formato: 'xlsx' })).toMatchObject({ recusado: true, motivo: MENSAGENS_IMPORTAR.inseguro });
    expect(erros()).toMatch(/\timportar\.analisar\tErroIsolado \(EISOLADO\)\n$/);
    configurarIsolado({ heapMb: 1024 });
    writeFileSync(importarDe, original);
    expect(await chamar('importar.analisar', { formato: 'xlsx' })).toMatchObject({ itens: [], erros: [] });
  }, 120_000);

  test('o processo isolado aborta no meio da leitura → Recusa, sem nada do arquivo; o principal segue', async () => {
    await abrirProjeto();
    writeFileSync(importarDe, await exportar());
    configurarIsolado({ iniciar: iniciarPorFork(bootDoTrabalhador(temporaria(join(tmpdir(), 'sis-importar-aborta-')), join(AQUI, 'isolado-filho-aborta.ts'))) });
    expect(await chamar('importar.analisar', { formato: 'xlsx' })).toMatchObject({ recusado: true, motivo: MENSAGENS_IMPORTAR.inseguro });
    configurarIsolado({ iniciar: isolado });
    expect(await chamar('importar.analisar', { formato: 'xlsx' })).toMatchObject({ itens: [], erros: [] });
  }, 60_000);
});

