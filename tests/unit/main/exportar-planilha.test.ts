// Canais `exportar.planilha` e `exportar.escolherPasta` (contrato 2.4, 2.8, 4 e 4.1, v1.9), registrados de verdade
// (`registrarCanais`) com um Electron de mentira e a thread dos trabalhos de verdade (o trabalhador do app, carregado
// pelo tsx). A planilha sai da cópia instantânea, na thread, com progresso (`tarefa.progresso`), e o principal a grava
// pelo `.parcial`; funciona em só leitura; alvo da vista que não existe recusa sem criar arquivo; o diálogo de salvar
// começa na pasta das exportações (`pastaExportacao`, ou Documentos/Sistemica), que só `exportar.escolherPasta` grava.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Progresso } from '../../../src/compartilhado/tipos';
import { configurarTrabalhos } from '../../../src/main/trabalho/fila';
import { PREFIXO_TRABALHO } from '../../../src/main/trabalho/temporarios';
import { limparTemporarias, temporaria } from '../../temporarias';
import { lerPlanilha } from '../exportar/ler';
import { limparAjuda, pacoteFicticio } from './ajuda-pacote';
import { bootDoTrabalhador } from './boot-trabalhador';

const eletron = vi.hoisted(() => {
  const tratadores = new Map<string, (e: unknown, entrada: unknown) => Promise<unknown>>();
  const salvar: { defaultPath?: string; filters?: { name: string; extensions: string[] }[] }[] = [];
  const estado = { documentos: '', pastaEscolhida: null as string | null, destinoSalvar: null as string | null };
  const enviados: [string, unknown][] = [];
  return { tratadores, salvar, estado, enviados };
});

vi.mock('electron', () => ({
  app: { getVersion: () => '0.4.0', getPath: (n: string) => (n === 'documents' ? eletron.estado.documentos : tmpdir()) },
  ipcMain: {
    handle: (nome: string, fn: (e: unknown, entrada: unknown) => Promise<unknown>) => {
      eletron.tratadores.set(nome, fn);
    },
  },
  dialog: {
    showOpenDialog: async () =>
      eletron.estado.pastaEscolhida ? { canceled: false, filePaths: [eletron.estado.pastaEscolhida] } : { canceled: true, filePaths: [] },
    showSaveDialog: async (_j: unknown, o: { defaultPath?: string; filters?: { name: string; extensions: string[] }[] }) => {
      eletron.salvar.push(o);
      return eletron.estado.destinoSalvar ? { canceled: false, filePath: eletron.estado.destinoSalvar } : { canceled: true };
    },
    showMessageBox: async () => ({ response: 1 }),
  },
  nativeImage: { createFromBuffer: () => ({ isEmpty: () => true }) },
  shell: { openPath: async () => '' },
}));

const { registrarCanais } = await import('../../../src/main/ipc');
const { lerPreferencias, mudarPreferencia } = await import('../../../src/main/preferencias');

const AQUI = dirname(fileURLToPath(import.meta.url));

beforeAll(() => {
  const trabalhador = join(AQUI, '..', '..', '..', 'src', 'main', 'trabalho', 'trabalhador.ts');
  configurarTrabalhos({ script: bootDoTrabalhador(temporaria(join(tmpdir(), 'sis-planilha-boot-')), trabalhador) });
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

const chamar = (nome: string, entrada?: unknown) => {
  const fn = eletron.tratadores.get(nome);
  if (!fn) throw new Error(`canal não registrado: ${nome}`);
  return fn(evento, entrada);
};

/** Registra os canais; com `gancho`, `SISTEMICA_EXPORTAR_PARA` aponta para `saida`. */
function registrar(gancho: boolean, pacoteDeTeste?: string): void {
  eletron.tratadores.clear();
  const pasta = temporaria(join(tmpdir(), 'sis-planilha-'));
  arquivoPreferencias = join(pasta, 'preferencias.json');
  raiz = join(pasta, 'projetos');
  saida = join(pasta, 'saida');
  eletron.estado.documentos = join(pasta, 'Documentos');
  registrarCanais({ janela: () => janela as never, raiz, arquivoPreferencias, pacoteDeTeste, exportarPara: gancho ? saida : undefined });
}

let pacote = '';
async function abrirProjeto(gancho = true): Promise<string> {
  pacote ||= await pacoteFicticio(join(temporaria(join(tmpdir(), 'sis-planilha-pacote-')), 'pacote.zip'));
  registrar(gancho, pacote);
  mudarPreferencia(arquivoPreferencias, 'nome', 'Pesquisador Teste');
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

beforeEach(() => {
  eletron.enviados.length = 0;
  eletron.salvar.length = 0;
  eletron.estado.pastaEscolhida = null;
  eletron.estado.destinoSalvar = null;
});

describe('exportar.planilha', () => {
  test('sem projeto: SemProjeto; entrada fora da forma recusada', async () => {
    registrar(true);
    expect(await chamar('exportar.planilha', { formato: 'xlsx' })).toEqual({ erro: 'sem-projeto' });
    await expect(chamar('exportar.planilha', { formato: 'xlsx', separador: ';' })).rejects.toThrow('Pedido inválido.');
    await expect(chamar('exportar.planilha', { formato: 'xlsx', caminho: 'C:\\x.xlsx' })).rejects.toThrow('Pedido inválido.');
  });

  test('xlsx pelo gancho: nome sugerido, progresso do trabalho, sem .parcial e sem pasta de trabalho', async () => {
    await abrirProjeto();
    const antes = pastasDeTrabalho();
    expect(await chamar('exportar.planilha', { formato: 'xlsx' })).toEqual({ ok: true });
    const arquivos = readdirSync(saida);
    expect(arquivos).toHaveLength(1);
    expect(arquivos[0]).toMatch(new RegExp(`^Sistemica - tabela mestre - ${hoje()} - e\\d+\\.xlsx$`));
    const p = lerPlanilha(join(saida, arquivos[0]!));
    expect(p.ocultas).toEqual(['_sistemica']);
    expect(p.linhas('_sistemica')[0]).toEqual(['formato', 2]);
    const ps = progressos();
    expect(ps[0]).toMatchObject({ rotulo: 'Exportando a tabela mestre', feito: 0, total: null });
    expect(ps.at(-1)!.feito).toBe(ps.at(-1)!.total);
    expect(new Set(ps.map((x) => x.id)).size).toBe(1);
    expect(pastasDeTrabalho()).toEqual(antes);
  });

  test('csv com "," e ods; nome com " - vista filtrada" na vista', async () => {
    await abrirProjeto();
    expect(await chamar('exportar.planilha', { formato: 'csv', separador: ',' })).toEqual({ ok: true });
    expect(await chamar('exportar.planilha', { formato: 'ods', vista: { alvos: [{ video: 'E', id: 'C0002' }, { video: 'L', id: 'C0001' }], descricao: 'Teste' } })).toEqual({ ok: true });
    const arquivos = readdirSync(saida).sort();
    expect(arquivos.map((a) => a.replace(/\d{4}-\d{2}-\d{2} - e\d+/, 'D'))).toEqual(['Sistemica - tabela mestre - D - vista filtrada.ods', 'Sistemica - tabela mestre - D.csv']);
    const ods = lerPlanilha(join(saida, arquivos.find((a) => a.endsWith('.ods'))!));
    expect(ods.linhas('Comentários').slice(1).map((l) => `${l[0]} ${l[1]}`)).toEqual(['Eduardo C0002', 'Laje C0001']);
  });

  test('alvo da vista que não existe: { erro } com o rótulo, sem arquivo e sem .parcial', async () => {
    await abrirProjeto();
    const r = await chamar('exportar.planilha', { formato: 'xlsx', vista: { alvos: [{ video: 'L', id: 'C0001' }, { video: 'E', id: 'C9999' }], descricao: '' } });
    expect(r).toEqual({ erro: 'A vista tem um comentário que não está na tabela mestre deste projeto (Eduardo C9999). Nada foi exportado.' });
    expect(existsSync(saida) ? readdirSync(saida) : []).toEqual([]);
  });

  test('tarefa.cancelar no meio: { erro: "cancelado" }, sem .parcial, o arquivo anterior intacto e sem pasta de trabalho', async () => {
    await abrirProjeto();
    const antes = pastasDeTrabalho();
    // o arquivo que já está no destino (o nome sugerido de agora)
    expect(await chamar('exportar.planilha', { formato: 'xlsx' })).toEqual({ ok: true });
    const [nome] = readdirSync(saida);
    const destino = join(saida, nome!);
    writeFileSync(destino, 'anterior');
    eletron.enviados.length = 0;
    const resposta = chamar('exportar.planilha', { formato: 'xlsx' });
    // o id vem no primeiro tarefa.progresso; cancelar assim que ele chega
    let id: string | undefined;
    for (let i = 0; i < 2000 && !id; i++) {
      id = progressos()[0]?.id;
      if (!id) await new Promise((r) => setTimeout(r, 1));
    }
    expect(id).toBeDefined();
    expect(await chamar('tarefa.cancelar', { id })).toEqual({ ok: true });
    expect(await resposta).toEqual({ erro: 'cancelado' });
    expect(readdirSync(saida)).toEqual([nome]);
    expect(readFileSync(destino, 'utf8')).toBe('anterior');
    expect(pastasDeTrabalho()).toEqual(antes);
    expect(await chamar('tarefa.cancelar', { id })).toEqual({ ok: false });
  });

  test('projeto aberto só para leitura (cadeia quebrada): exporta da cópia, sem gravar nada na pasta do projeto', async () => {
    pacote ||= await pacoteFicticio(join(temporaria(join(tmpdir(), 'sis-planilha-pacote-')), 'pacote.zip'));
    registrar(true, pacote);
    mudarPreferencia(arquivoPreferencias, 'nome', 'Pesquisador Teste');
    const { idProjeto } = (await chamar('projeto.abrirPacote')) as { idProjeto: string };
    // a cadeia quebrada por fora, antes de abrir: o projeto abre só para leitura
    const db = new DatabaseSync(join(raiz, idProjeto, 'projeto.sqlite'));
    db.exec(`UPDATE evento SET hash = '${'a'.repeat(64)}' WHERE n = 1`);
    db.close();
    expect(await chamar('projeto.abrir', { idProjeto })).toMatchObject({ somenteLeitura: true });
    const antes = readdirSync(join(raiz, idProjeto)).sort();
    expect(await chamar('exportar.planilha', { formato: 'xlsx' })).toEqual({ ok: true });
    expect(readdirSync(saida)).toHaveLength(1);
    expect(readdirSync(join(raiz, idProjeto)).sort()).toEqual(antes);
  });

  test('sem o gancho: o diálogo começa na pasta das exportações; fechado sem escolher → cancelado', async () => {
    await abrirProjeto(false);
    expect(await chamar('exportar.planilha', { formato: 'xlsx' })).toEqual({ erro: 'cancelado' });
    expect(eletron.salvar[0]!.defaultPath).toMatch(new RegExp(`^${eletron.estado.documentos.replace(/[\\.]/g, (c) => `\\${c}`)}[\\\\/]Sistemica[\\\\/]Sistemica - tabela mestre - `));
    const escolhida = temporaria(join(tmpdir(), 'sis-planilha-pasta-'));
    eletron.estado.pastaEscolhida = escolhida;
    expect(await chamar('exportar.escolherPasta')).toEqual({ pasta: escolhida });
    eletron.estado.destinoSalvar = join(escolhida, 'minha.xlsx');
    expect(await chamar('exportar.planilha', { formato: 'xlsx' })).toEqual({ ok: true });
    expect(eletron.salvar[1]!.defaultPath!.startsWith(join(escolhida, 'Sistemica - tabela mestre - '))).toBe(true);
    expect(existsSync(join(escolhida, 'minha.xlsx'))).toBe(true);
    // o filtro do diálogo diz o separador do csv
    eletron.estado.destinoSalvar = null;
    await chamar('exportar.planilha', { formato: 'csv' });
    await chamar('exportar.planilha', { formato: 'csv', separador: ',' });
    expect(eletron.salvar.slice(-2).map((o) => o.filters?.[0]?.name)).toEqual(['Texto separado por ponto e vírgula', 'Texto separado por vírgula']);
  });
});

describe('exportar.escolherPasta e a preferência pastaExportacao', () => {
  test('diálogo grava a pasta; { padrao: true } volta a null sem diálogo; fechado sem escolher → cancelado', async () => {
    registrar(true);
    expect(await chamar('exportar.escolherPasta')).toEqual({ erro: 'cancelado' });
    expect(lerPreferencias(arquivoPreferencias).pastaExportacao).toBeNull();
    const escolhida = temporaria(join(tmpdir(), 'sis-planilha-pasta-'));
    eletron.estado.pastaEscolhida = escolhida;
    expect(await chamar('exportar.escolherPasta')).toEqual({ pasta: escolhida });
    expect(lerPreferencias(arquivoPreferencias).pastaExportacao).toBe(escolhida);
    eletron.estado.pastaEscolhida = null;
    expect(await chamar('exportar.escolherPasta', { padrao: true })).toEqual({ pasta: null });
    expect(lerPreferencias(arquivoPreferencias).pastaExportacao).toBeNull();
    await expect(chamar('exportar.escolherPasta', { padrao: false })).rejects.toThrow('Pedido inválido.');
  });

  test('preferencias.mudar recusa pastaExportacao (a interface nunca manda caminho)', async () => {
    registrar(true);
    await expect(chamar('preferencias.mudar', { chave: 'pastaExportacao', valor: 'C:\\x' })).rejects.toThrow();
    expect(() => mudarPreferencia(arquivoPreferencias, 'pastaExportacao', 'C:\\x')).toThrow();
    expect(lerPreferencias(arquivoPreferencias).pastaExportacao).toBeNull();
  });

  test('arquivo de preferências sem o campo continua válido e vale null', () => {
    const arq = join(temporaria(join(tmpdir(), 'sis-planilha-pref-')), 'preferencias.json');
    writeFileSync(arq, JSON.stringify({ formato: 1, nome: 'x', modoAdministrador: false, tamanhoFonte: 'normal', tema: 'claro', ultimoProjeto: null, abertoEm: {}, filtrosSalvos: {} }));
    expect(lerPreferencias(arq).pastaExportacao).toBeNull();
    expect(existsSync(`${arq}.invalido`)).toBe(false);
  });
});
