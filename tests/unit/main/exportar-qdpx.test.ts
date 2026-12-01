// Canal `exportar.qdpx` (contrato 2.10, 4 e 4.1, v1.9), registrado de verdade (`registrarCanais`) com um Electron de
// mentira e a thread dos trabalhos de verdade (o trabalhador do app, carregado pelo tsx). O `.qdpx` sai da cópia
// instantânea, na thread, com progresso (`tarefa.progresso`) e cancelamento, e o principal o grava pelo `.parcial`;
// funciona em só leitura; o diálogo de salvar começa na pasta das exportações, com o nome sugerido
// `Sistemica - QDPX - AAAA-MM-DD - e<n>.qdpx`.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Progresso } from '../../../src/compartilhado/tipos';
import { configurarTrabalhos } from '../../../src/main/trabalho/fila';
import { TRABALHOS } from '../../../src/main/trabalho/registro';
import { PREFIXO_TRABALHO } from '../../../src/main/trabalho/temporarios';
import { lerZip } from '../../apoio/ler-zip';
import { limparTemporarias, temporaria } from '../../temporarias';
import { filho, filhos, lerQde, todos } from '../exportar/ler-qde';
import { limparAjuda, pacoteFicticio } from './ajuda-pacote';
import { bootDoTrabalhador } from './boot-trabalhador';

const eletron = vi.hoisted(() => {
  const tratadores = new Map<string, (e: unknown, entrada: unknown) => Promise<unknown>>();
  const salvar: { defaultPath?: string; filters?: { name: string; extensions: string[] }[] }[] = [];
  const estado = { documentos: '', destinoSalvar: null as string | null };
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
    showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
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
const { mudarPreferencia } = await import('../../../src/main/preferencias');

const AQUI = dirname(fileURLToPath(import.meta.url));

beforeAll(() => {
  const trabalhador = join(AQUI, '..', '..', '..', 'src', 'main', 'trabalho', 'trabalhador.ts');
  configurarTrabalhos({ script: bootDoTrabalhador(temporaria(join(tmpdir(), 'sis-qdpx-boot-')), trabalhador) });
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
  const pasta = temporaria(join(tmpdir(), 'sis-qdpx-'));
  arquivoPreferencias = join(pasta, 'preferencias.json');
  raiz = join(pasta, 'projetos');
  saida = join(pasta, 'saida');
  eletron.estado.documentos = join(pasta, 'Documentos');
  registrarCanais({ janela: () => janela as never, raiz, arquivoPreferencias, pacoteDeTeste, exportarPara: gancho ? saida : undefined });
}

let pacote = '';
async function abrirProjeto(gancho = true): Promise<string> {
  pacote ||= await pacoteFicticio(join(temporaria(join(tmpdir(), 'sis-qdpx-pacote-')), 'pacote.zip'));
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
  eletron.estado.destinoSalvar = null;
});

describe('exportar.qdpx', () => {
  test('o trabalho está no registro da thread do app', () => {
    expect(typeof TRABALHOS['exportar-qdpx']).toBe('function');
  });

  test('sem projeto: SemProjeto; qualquer entrada é recusada (o canal não recebe nada)', async () => {
    registrar(true);
    expect(await chamar('exportar.qdpx')).toEqual({ erro: 'sem-projeto' });
    await expect(chamar('exportar.qdpx', { caminho: 'C:\\x.qdpx' })).rejects.toThrow('Pedido inválido.');
    await expect(chamar('exportar.qdpx', {})).rejects.toThrow('Pedido inválido.');
  });

  test('pelo gancho: nome sugerido, o zip com a marca do último evento, progresso do trabalho, sem .parcial e sem pasta de trabalho', async () => {
    const idProjeto = await abrirProjeto();
    const antes = pastasDeTrabalho();
    expect(await chamar('exportar.qdpx')).toEqual({ ok: true });
    const arquivos = readdirSync(saida);
    expect(arquivos).toHaveLength(1);
    expect(arquivos[0]).toMatch(new RegExp(`^Sistemica - QDPX - ${hoje()} - e\\d+\\.qdpx$`));
    const entradas = await lerZip(join(saida, arquivos[0]!));
    expect(entradas[0]!.nome).toBe('project.qde');
    expect(entradas.slice(1).every((e) => /^sources\/[0-9A-F-]{36}\.txt$/.test(e.nome))).toBe(true);
    expect(entradas).toHaveLength(1 + 48);
    const raizQde = lerQde(entradas[0]!.dados.toString('utf8'));
    expect(todos(raizQde, 'TextSource')).toHaveLength(48);
    const marca = JSON.parse(filho(filhos(filho(raizQde, 'Notes'), 'Note')[0]!, 'PlainTextContent').texto) as { idProjeto: string; ultimoEvento: number; hashUltimoEvento: string };
    const db = new DatabaseSync(join(raiz, idProjeto, 'projeto.sqlite'), { readOnly: true });
    const ultimo = db.prepare('SELECT n, hash FROM evento ORDER BY n DESC LIMIT 1').get() as { n: number; hash: string };
    db.close();
    expect(marca).toEqual({ v: 1, idProjeto, ultimoEvento: Number(ultimo.n), hashUltimoEvento: ultimo.hash });
    expect(arquivos[0]).toContain(` - e${marca.ultimoEvento}.qdpx`);
    const ps = progressos();
    expect(ps[0]).toMatchObject({ rotulo: 'Exportando o QDPX', feito: 0, total: null });
    expect(ps.at(-1)).toMatchObject({ feito: 48, total: 48 });
    expect(new Set(ps.map((x) => x.id)).size).toBe(1);
    expect(pastasDeTrabalho()).toEqual(antes);
  });

  test('tarefa.cancelar no meio: { erro: "cancelado" }, sem .parcial, o arquivo anterior intacto e sem pasta de trabalho', async () => {
    await abrirProjeto();
    const antes = pastasDeTrabalho();
    expect(await chamar('exportar.qdpx')).toEqual({ ok: true });
    const [nome] = readdirSync(saida);
    const destino = join(saida, nome!);
    writeFileSync(destino, 'anterior');
    eletron.enviados.length = 0;
    const resposta = chamar('exportar.qdpx');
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
  });

  test('recusa da exportação (dois códigos com o mesmo nome no ATLAS.ti): { erro } com as chaves, sem arquivo e sem .parcial', async () => {
    const idProjeto = await abrirProjeto();
    const db = new DatabaseSync(join(raiz, idProjeto, 'projeto.sqlite'), { readOnly: true });
    const { nome } = db.prepare("SELECT nome FROM codigo WHERE id = 'DECRETO'").get() as { nome: string };
    db.close();
    // uma supercategoria nova com o nome de um código: o pai e o código teriam o mesmo nome
    mudarPreferencia(arquivoPreferencias, 'modoAdministrador', true);
    const operacoes = [{ tipo: 'codigo.criar', id: 'NOVO-X', nome: 'Um nome único de teste', supercategoria: nome.toUpperCase() }];
    expect(await chamar('lote.aplicar', { descricao: 'teste', operacoes })).toMatchObject({ lote: expect.any(Number) });
    const resposta = (await chamar('exportar.qdpx')) as { erro?: string };
    expect(resposta.erro).toContain('Dois códigos teriam o mesmo nome no ATLAS.ti');
    expect(resposta.erro).toContain('DECRETO');
    expect(existsSync(saida) ? readdirSync(saida) : []).toEqual([]);
  });

  test('projeto aberto só para leitura (cadeia quebrada): exporta da cópia, sem gravar nada na pasta do projeto', async () => {
    pacote ||= await pacoteFicticio(join(temporaria(join(tmpdir(), 'sis-qdpx-pacote-')), 'pacote.zip'));
    registrar(true, pacote);
    mudarPreferencia(arquivoPreferencias, 'nome', 'Pesquisador Teste');
    const { idProjeto } = (await chamar('projeto.abrirPacote')) as { idProjeto: string };
    const db = new DatabaseSync(join(raiz, idProjeto, 'projeto.sqlite'));
    db.exec(`UPDATE evento SET hash = '${'a'.repeat(64)}' WHERE n = 1`);
    db.close();
    expect(await chamar('projeto.abrir', { idProjeto })).toMatchObject({ somenteLeitura: true });
    const antes = readdirSync(join(raiz, idProjeto)).sort();
    expect(await chamar('exportar.qdpx')).toEqual({ ok: true });
    expect(readdirSync(saida)).toHaveLength(1);
    expect(readdirSync(join(raiz, idProjeto)).sort()).toEqual(antes);
  });

  test('sem o gancho: o diálogo começa em Documentos/Sistemica com o nome sugerido e o filtro .qdpx; a extensão é forçada; fechado sem escolher → cancelado', async () => {
    await abrirProjeto(false);
    expect(await chamar('exportar.qdpx')).toEqual({ erro: 'cancelado' });
    const o = eletron.salvar[0]!;
    expect(o.defaultPath).toMatch(new RegExp(`^${eletron.estado.documentos.replace(/[\\.]/g, (c) => `\\${c}`)}[\\\\/]Sistemica[\\\\/]Sistemica - QDPX - ${hoje()} - e\\d+\\.qdpx$`));
    expect(o.filters).toEqual([{ name: 'Projeto do ATLAS.ti (QDPX)', extensions: ['qdpx'] }]);
    const pasta = temporaria(join(tmpdir(), 'sis-qdpx-destino-'));
    eletron.estado.destinoSalvar = join(pasta, 'para o atlas');
    expect(await chamar('exportar.qdpx')).toEqual({ ok: true });
    expect(existsSync(join(pasta, 'para o atlas.qdpx'))).toBe(true);
  });
});
