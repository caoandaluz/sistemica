// Canais da Tarefa 10 (contrato 2.4, 3.2 e 4, v1.9), registrados de verdade (`registrarCanais`) com um Electron de
// mentira e a thread dos trabalhos de verdade: `historico.buscar`, `historico.eventos`, `historico.autores`,
// `historico.exportar` (trabalho fora da janela, gravado pelo `.parcial`), `livro.regras`, `livro.exemplos`, a recusa de
// `categoria.renomear` por `lote.aplicar` e a preferência `intervaloBackup`, que reprograma a agenda dos backups.
import { readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { LoteResumo, Progresso } from '../../../src/compartilhado/tipos';
import { AgendaBackup } from '../../../src/main/backup/agenda';
import { configurarTrabalhos } from '../../../src/main/trabalho/fila';
import { PREFIXO_TRABALHO } from '../../../src/main/trabalho/temporarios';
import { HARMONIZACAO_CRITERIO } from '../../../src/origem/harmonizacao';
import { limparTemporarias, temporaria } from '../../temporarias';
import { lerPlanilha } from '../exportar/ler';
import { limparAjuda, pacoteFicticio } from './ajuda-pacote';
import { bootDoTrabalhador } from './boot-trabalhador';

const eletron = vi.hoisted(() => {
  const tratadores = new Map<string, (e: unknown, entrada: unknown) => Promise<unknown>>();
  const enviados: [string, unknown][] = [];
  return { tratadores, enviados };
});

vi.mock('electron', () => ({
  app: { getVersion: () => '0.4.0', getPath: () => tmpdir() },
  ipcMain: {
    handle: (nome: string, fn: (e: unknown, entrada: unknown) => Promise<unknown>) => {
      eletron.tratadores.set(nome, fn);
    },
  },
  dialog: {
    showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
    showSaveDialog: async () => ({ canceled: true }),
    showMessageBox: async () => ({ response: 1 }),
  },
  nativeImage: { createFromBuffer: () => ({ isEmpty: () => true }) },
  shell: { openPath: async () => '' },
}));

const { registrarCanais } = await import('../../../src/main/ipc');
const { mudarPreferencia } = await import('../../../src/main/preferencias');

const AQUI = dirname(fileURLToPath(import.meta.url));

beforeAll(() => {
  const trabalhador = join(AQUI, '..', '..', '..', 'src', 'main', 'trabalho', 'trabalhador.ts');
  configurarTrabalhos({ script: bootDoTrabalhador(temporaria(join(tmpdir(), 'sis-hist-boot-')), trabalhador) });
});
afterAll(() => {
  configurarTrabalhos({ script: null });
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
let canais: ReturnType<typeof registrarCanais> | null = null;

const chamar = (nome: string, entrada?: unknown) => {
  const fn = eletron.tratadores.get(nome);
  if (!fn) throw new Error(`canal não registrado: ${nome}`);
  return fn(evento, entrada);
};

function registrar(pacoteDeTeste?: string): void {
  eletron.tratadores.clear();
  const pasta = temporaria(join(tmpdir(), 'sis-hist-'));
  arquivoPreferencias = join(pasta, 'preferencias.json');
  raiz = join(pasta, 'projetos');
  saida = join(pasta, 'saida');
  canais = registrarCanais({ janela: () => janela as never, raiz, arquivoPreferencias, pacoteDeTeste, exportarPara: saida });
}

let pacote = '';
async function abrirProjeto(preferencias: (arq: string) => void = () => undefined): Promise<string> {
  pacote ||= await pacoteFicticio(join(temporaria(join(tmpdir(), 'sis-hist-pacote-')), 'pacote.zip'));
  registrar(pacote);
  mudarPreferencia(arquivoPreferencias, 'nome', '=x');
  mudarPreferencia(arquivoPreferencias, 'modoAdministrador', true);
  preferencias(arquivoPreferencias);
  const { idProjeto } = (await chamar('projeto.abrirPacote')) as { idProjeto: string };
  expect(await chamar('projeto.abrir', { idProjeto })).toMatchObject({ somenteLeitura: false });
  return idProjeto;
}

const progressos = () => eletron.enviados.filter(([c]) => c === 'tarefa.progresso').map(([, p]) => p as Progresso);
const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const pastasDeTrabalho = () => readdirSync(tmpdir()).filter((n) => n.startsWith(`${PREFIXO_TRABALHO}${process.pid}-`));
const L1 = { video: 'L' as const, id: 'C0001' };

beforeEach(() => {
  eletron.enviados.length = 0;
});
afterEach(async () => {
  await canais?.fecharProjetoAtual();
  canais = null;
  vi.restoreAllMocks();
});

describe('sem projeto', () => {
  test('os canais de dados devolvem SemProjeto; entrada fora da forma é recusada antes', async () => {
    registrar();
    expect(await chamar('historico.buscar', { filtro: {}, cursor: null })).toEqual({ erro: 'sem-projeto' });
    expect(await chamar('historico.eventos', { lote: 1, depois: 0 })).toEqual({ erro: 'sem-projeto' });
    expect(await chamar('historico.autores')).toEqual({ erro: 'sem-projeto' });
    expect(await chamar('historico.exportar', { filtro: {}, formato: 'csv' })).toEqual({ erro: 'sem-projeto' });
    expect(await chamar('livro.regras')).toEqual({ erro: 'sem-projeto' });
    expect(await chamar('livro.exemplos', { codigo: 'SEG' })).toEqual({ erro: 'sem-projeto' });
    for (const [nome, entrada] of [
      ['historico.buscar', { filtro: {}, cursor: 0 }],
      ['historico.buscar', { filtro: { autor: '' }, cursor: null }],
      ['historico.buscar', { filtro: { tipos: ['x.y'] }, cursor: null }],
      ['historico.buscar', { filtro: {} }],
      ['historico.eventos', { lote: 1 }],
      ['historico.eventos', { lote: 0, depois: 0 }],
      ['historico.autores', { x: 1 }],
      ['historico.exportar', { filtro: {}, formato: 'ods' }],
      ['livro.regras', {}],
      ['livro.exemplos', { codigo: '' }],
      ['livro.exemplos', { codigo: 'x'.repeat(101) }],
    ] as const)
      await expect(chamar(nome, entrada), `${nome} ${JSON.stringify(entrada)}`).rejects.toThrow('Pedido inválido.');
  });
});

describe('histórico', () => {
  test('buscar, eventos e autores com o projeto aberto', async () => {
    await abrirProjeto();
    await chamar('lote.aplicar', { descricao: '@x', operacoes: [{ tipo: 'estado.mudar', alvo: L1, valor: 'analisar' }] });
    const r = (await chamar('historico.buscar', { filtro: { autor: '=x' }, cursor: null })) as { lotes: LoteResumo[]; proximo: number | null };
    expect(r.proximo).toBeNull();
    expect(r.lotes).toHaveLength(1);
    expect(r.lotes[0]).toMatchObject({ autor: '=x', descricao: '@x', totalEventos: 1, desfazLote: null, desfazivel: true });
    const tudo = (await chamar('historico.buscar', { filtro: {}, cursor: null })) as { lotes: LoteResumo[] };
    expect(tudo.lotes.at(-1)!.n).toBe(1);
    expect(await chamar('historico.eventos', { lote: r.lotes[0]!.n, depois: r.lotes[0]!.eventos[0]!.n })).toEqual({ eventos: [], proximo: null });
    expect(await chamar('historico.autores')).toEqual(['=x', 'programa']);
  });

  test('exportar o registro em csv e xlsx pelo gancho: nome sugerido, progresso, hash igual ao do banco, =x e @x protegidos', async () => {
    const idProjeto = await abrirProjeto();
    await chamar('lote.aplicar', { descricao: '@x', operacoes: [{ tipo: 'estado.mudar', alvo: L1, valor: 'analisar' }] });
    const antes = pastasDeTrabalho();
    expect(await chamar('historico.exportar', { filtro: {}, formato: 'csv' })).toEqual({ ok: true });
    expect(await chamar('historico.exportar', { filtro: { autor: '=x' }, formato: 'xlsx' })).toEqual({ ok: true });
    const arquivos = readdirSync(saida).sort();
    expect(arquivos).toHaveLength(2);
    for (const a of arquivos) expect(a).toMatch(new RegExp(`^Sistemica - registro - ${hoje()} - e\\d+\\.(csv|xlsx)$`));

    const db = new DatabaseSync(join(raiz, idProjeto, 'projeto.sqlite'), { readOnly: true });
    const hashes = db.prepare('SELECT n, hash FROM evento ORDER BY n').all() as { n: number; hash: string }[];
    const doAutor = db.prepare("SELECT e.n, e.hash FROM evento e JOIN lote l ON l.n = e.lote WHERE l.autor = '=x' ORDER BY e.n").all() as { n: number; hash: string }[];
    db.close();

    const csv = readFileSync(join(saida, arquivos.find((a) => a.endsWith('.csv'))!), 'utf8');
    const linhas = csv.slice(1).split('\r\n').filter((l) => l !== '');
    expect(linhas.slice(1).map((l) => [Number(l.split(';')[0]), l.slice(l.lastIndexOf(';') + 1)])).toEqual(hashes.map((h) => [h.n, h.hash]));
    expect(linhas.at(-1)!.split(';')[3]).toBe("'=x");
    expect(linhas.at(-1)).toContain(";'@x;");

    const xlsx = lerPlanilha(join(saida, arquivos.find((a) => a.endsWith('.xlsx'))!));
    const lx = xlsx.linhas('Registro');
    expect(lx.slice(1).map((l) => [l[0], l[11]])).toEqual(doAutor.map((h) => [h.n, h.hash]));
    expect(xlsx.celula('Registro', 'D2')).toEqual({ tipo: 'texto', valor: '=x', formula: null });
    expect(xlsx.celula('Registro', 'J2')).toEqual({ tipo: 'texto', valor: '@x', formula: null });

    const ps = progressos();
    expect(ps[0]).toMatchObject({ rotulo: 'Exportando o registro', feito: 0, total: null });
    expect(ps.at(-1)!.feito).toBe(ps.at(-1)!.total);
    expect(pastasDeTrabalho()).toEqual(antes);
  });
});

describe('livro', () => {
  test('livro.regras: R1 a R3 do livro do projeto, H1 a H9 e o critério; livro.exemplos', async () => {
    await abrirProjeto();
    const r = (await chamar('livro.regras')) as { regras: { id: string }[]; harmonizacao: { id: string }[]; criterioHarmonizacao: string };
    expect(r.regras.map((x) => x.id)).toEqual(['R1', 'R2', 'R3']);
    expect(r.harmonizacao.map((x) => x.id)).toEqual(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8', 'H9']);
    expect(r.criterioHarmonizacao).toBe(HARMONIZACAO_CRITERIO);
    const ex = (await chamar('livro.exemplos', { codigo: 'SEG' })) as { alvo: unknown; citacao: string; camada: string }[];
    expect(ex).toHaveLength(1);
    expect(ex[0]).toMatchObject({ alvo: { video: 'L', id: 'C0026' }, camada: 'literal' });
    expect(await chamar('livro.exemplos', { codigo: 'NAO-EXISTE' })).toEqual([]);
  });

  test("renomear com nome repetido volta como Recusa; renomear e desfazer trazem mudou: ['livro']", async () => {
    await abrirProjeto();
    const recusa = (await chamar('lote.aplicar', { descricao: 'Renomear', operacoes: [{ tipo: 'categoria.renomear', codigo: 'SEG', nome: 'custo da OBRA' }] })) as {
      recusado: boolean;
      motivo: string;
    };
    expect(recusa).toMatchObject({ recusado: true });
    expect(recusa.motivo).toMatch(/Já existe outro código com esse nome \(CUSTO-OBRA\)/);
    const ok = await chamar('lote.aplicar', { descricao: 'Renomear', operacoes: [{ tipo: 'categoria.renomear', codigo: 'SEG', nome: 'Segurança pública' }] });
    expect(ok).toMatchObject({ mudou: ['livro'] });
    expect(await chamar('desfazer')).toMatchObject({ mudou: ['livro'] });
    // sem o modo administrador, renomear é recusado antes
    mudarPreferencia(arquivoPreferencias, 'modoAdministrador', false);
    expect(await chamar('lote.aplicar', { descricao: 'Renomear', operacoes: [{ tipo: 'categoria.renomear', codigo: 'SEG', nome: 'Outro' }] })).toMatchObject({ recusado: true });
  });
});

describe('intervaloBackup', () => {
  test('a agenda nasce com o intervalo das preferências; preferencias.mudar reprograma na hora; 45 é recusado', async () => {
    const intervalos: number[] = [];
    const iniciar = AgendaBackup.prototype.iniciar;
    vi.spyOn(AgendaBackup.prototype, 'iniciar').mockImplementation(function (this: AgendaBackup) {
      intervalos.push(this.intervaloMs);
      iniciar.call(this);
    });
    const reprogramar = vi.spyOn(AgendaBackup.prototype, 'reprogramar');
    await abrirProjeto((arq) => mudarPreferencia(arq, 'intervaloBackup', 60));
    expect(intervalos).toEqual([60 * 60_000]);
    await chamar('preferencias.mudar', { chave: 'intervaloBackup', valor: 15 });
    expect(reprogramar).toHaveBeenCalledTimes(1);
    expect(reprogramar).toHaveBeenLastCalledWith(15 * 60_000);
    expect(reprogramar.mock.contexts[0]).toBeInstanceOf(AgendaBackup);
    expect((reprogramar.mock.contexts[0] as AgendaBackup).intervaloMs).toBe(15 * 60_000);
    await expect(chamar('preferencias.mudar', { chave: 'intervaloBackup', valor: 45 })).rejects.toThrow('Valor inválido para intervaloBackup.');
    expect(reprogramar).toHaveBeenCalledTimes(1);
    // outra preferência não mexe na agenda
    await chamar('preferencias.mudar', { chave: 'tema', valor: 'escuro' });
    expect(reprogramar).toHaveBeenCalledTimes(1);
  });

  test('sem projeto aberto, mudar o intervalo só grava a preferência', async () => {
    registrar();
    const reprogramar = vi.spyOn(AgendaBackup.prototype, 'reprogramar');
    await chamar('preferencias.mudar', { chave: 'intervaloBackup', valor: 15 });
    expect(reprogramar).not.toHaveBeenCalled();
    expect(await chamar('preferencias.obter')).toMatchObject({ intervaloBackup: 15 });
  });
});
