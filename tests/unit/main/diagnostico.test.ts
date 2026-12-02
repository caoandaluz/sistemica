// Diagnóstico (contrato 4, v1.10; E4): `montarDiagnostico` monta o zip com `diagnostico.json` (só números, versões e
// estados) e os registros do diário do projeto aberto; o canal `diagnostico.exportar` grava o zip pelo `.parcial`, com
// o diálogo de salvar do principal ou o gancho `SISTEMICA_EXPORTAR_PARA`, com e sem projeto aberto e em só leitura.
// O projeto fictício fica numa pasta com acento e espaço no nome, com um comentário e uma anotação trocados por um
// texto marcador: nenhum byte do zip (nem descompactado) pode levar o marcador, o nome do usuário, o caminho da pasta
// do projeto ou a pasta pessoal.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { homedir, release, tmpdir, userInfo } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { abrirBanco, type Banco } from '../../../src/main/db/abrir';
import { aplicarLote } from '../../../src/main/db/motor';
import { registrarNoDiario, TAMANHO_MAXIMO } from '../../../src/main/diario';
import { lerZip, type EntradaLida } from '../../apoio/ler-zip';
import { limparTemporarias, temporaria } from '../../temporarias';
import { limparAjuda, pacoteFicticio } from './ajuda-pacote';
import { contexto, limparProjetos, novoProjeto, refazerCadeia } from './projeto-teste';

const eletron = vi.hoisted(() => {
  const tratadores = new Map<string, (e: unknown, entrada: unknown) => Promise<unknown>>();
  const salvar: { defaultPath?: string; filters?: { name: string; extensions: string[] }[] }[] = [];
  return { tratadores, salvar };
});

vi.mock('electron', () => ({
  app: { getVersion: () => '1.0.0', getLocale: () => 'pt-BR', getPath: () => tmpdir() },
  ipcMain: {
    handle: (nome: string, fn: (e: unknown, entrada: unknown) => Promise<unknown>) => {
      eletron.tratadores.set(nome, fn);
    },
  },
  dialog: {
    showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
    showSaveDialog: async (_j: unknown, o: { defaultPath?: string; filters?: { name: string; extensions: string[] }[] }) => {
      eletron.salvar.push(o);
      return { canceled: true };
    },
    showMessageBox: async () => ({ response: 1 }),
  },
  nativeImage: { createFromBuffer: () => ({ isEmpty: () => true }) },
  shell: { openPath: async () => '' },
}));

const { montarDiagnostico, nomeSugeridoDiagnostico } = await import('../../../src/main/diagnostico');
const { registrarCanais } = await import('../../../src/main/ipc');
const { mudarPreferencia } = await import('../../../src/main/preferencias');
const { MENSAGEM_CADEIA } = await import('../../../src/main/projeto/checagens');

afterAll(() => {
  limparProjetos();
  limparAjuda();
  limparTemporarias();
});

const MARCADOR = 'MARCADOR-DIAG-7f3a';
const MARCADOR_ANOTACAO = 'MARCADOR-DIAG-7f3a-anotacao';
const AUTOR = 'Pesquisador Teste';
const AGORA = new Date('2026-12-01T15:30:00.000Z');

const CHAVES = [
  'arquitetura', 'electron', 'formato', 'geradoEm', 'idioma', 'memoriaGiB', 'programa', 'projeto', 'sistema', 'sqlite', 'ultimaFalhaAbertura', 'versaoSistema',
];
const CHAVES_PROJETO = [
  'aplicacoes', 'backups', 'cadeia', 'comentarios', 'espacoLivreMiB', 'idProjeto', 'leitura', 'lotes', 'motivoSomenteLeitura', 'quickCheck', 'somenteLeitura',
  'ultimoEvento', 'userVersion', 'videos',
];

/** Nomes, tamanhos, datas e SHA-256 dos arquivos da pasta (fora os arquivos temporários do SQLite). */
function retrato(pasta: string): string[] {
  return (readdirSync(pasta, { recursive: true }) as string[])
    .map((n) => join(pasta, n))
    .filter((c) => statSync(c).isFile() && !/-(wal|shm|journal)$/.test(c))
    .map((c) => {
      const s = statSync(c);
      return `${c}\t${s.size}\t${s.mtimeMs}\t${createHash('sha256').update(readFileSync(c)).digest('hex')}`;
    })
    .sort();
}

type Diag = Record<string, unknown> & { projeto: null | (Record<string, unknown> & { videos: { L: boolean; E: boolean }; backups: unknown[] }) };

/**
 * O projeto fictício numa pasta com acento e espaço, com o marcador no texto do comentário L C0001, numa anotação, na
 * citação de uma aplicação, no nome de um código e no `motivo` do último evento (a cadeia refeita, para continuar ok).
 */
function projetoComMarcador(): { pasta: string; banco: Banco } {
  const modelo = novoProjeto();
  aplicarLote(modelo.banco, { descricao: 'Anotar', operacoes: [{ tipo: 'anotacao.criar', alvo: { video: 'L', id: 'C0001' }, texto: MARCADOR_ANOTACAO }] }, contexto());
  modelo.banco.prepare("UPDATE comentario SET texto = ? WHERE video = 'L' AND id = 'C0001'").run(`Texto ${MARCADOR} do comentário`);
  modelo.banco.prepare('UPDATE aplicacao SET citacao = ? WHERE id = (SELECT min(id) FROM aplicacao)').run(`${MARCADOR}-citacao`);
  modelo.banco.prepare('UPDATE codigo SET nome = ? WHERE id = (SELECT codigo FROM aplicacao WHERE id = (SELECT min(id) FROM aplicacao))').run(`${MARCADOR}-codigo`);
  modelo.banco.prepare('UPDATE evento SET motivo = ? WHERE n = (SELECT max(n) FROM evento)').run(`${MARCADOR}-motivo`);
  refazerCadeia(modelo.banco);
  const pasta = join(temporaria(join(tmpdir(), 'diag teste ação-')), 'projeto ação');
  cpSync(modelo.pasta, pasta, { recursive: true });
  return { pasta, banco: abrirBanco(join(pasta, 'projeto.sqlite')) };
}

/** As cadeias que não podem aparecer em nenhum byte do zip, como texto e escapadas para JSON. */
function proibidas(pasta: string, extras: string[]): string[] {
  const base = [MARCADOR, AUTOR, pasta, homedir(), ...extras];
  const usuario = userInfo().username;
  if (usuario.length >= 4) base.push(usuario);
  const todas = new Set<string>();
  for (const s of base) {
    todas.add(s);
    todas.add(JSON.stringify(s).slice(1, -1)); // a barra invertida escapada no JSON
    todas.add(s.replace(/\\/g, '/'));
  }
  return [...todas];
}

/** `extras`: os nomes das pastas do caminho que não podem aparecer (a do projeto instalado é o `idProjeto`, que vai). */
function semProibidas(zip: Buffer, entradas: EntradaLida[], pasta: string, extras = [basename(pasta), basename(dirname(pasta))]): void {
  for (const s of proibidas(pasta, extras)) {
    const b = Buffer.from(s, 'utf8');
    expect(zip.includes(b), `zip com "${s}"`).toBe(false);
    for (const e of entradas) {
      expect(e.nome.includes(s), `nome de entrada com "${s}"`).toBe(false);
      expect(e.dados.includes(b), `${e.nome} com "${s}"`).toBe(false);
    }
  }
}

async function ler(bytes: Uint8Array): Promise<{ zip: Buffer; entradas: EntradaLida[]; json: Diag }> {
  const arquivo = join(temporaria(join(tmpdir(), 'sis-diag-zip-')), 'd.zip');
  const zip = Buffer.from(bytes);
  writeFileSync(arquivo, zip);
  const entradas = await lerZip(arquivo);
  const j = entradas.find((e) => e.nome === 'diagnostico.json');
  if (!j) throw new Error('sem diagnostico.json');
  return { zip, entradas, json: JSON.parse(j.dados.toString('utf8')) as Diag };
}

const um = (b: Banco, sql: string) => Number(Object.values(b.prepare(sql).get() as Record<string, unknown>)[0]);

describe('montarDiagnostico', () => {
  test('sem projeto: só diagnostico.json, com as versões, o sistema e projeto null', async () => {
    const { entradas, json } = await ler(await montarDiagnostico({ projeto: null, agora: AGORA }));
    expect(entradas.map((e) => e.nome)).toEqual(['diagnostico.json']);
    expect(Object.keys(json).sort()).toEqual(CHAVES);
    expect(json).toMatchObject({
      formato: 1, geradoEm: AGORA.toISOString(), programa: '1.0.0', electron: process.versions.electron ?? null, sistema: process.platform,
      arquitetura: process.arch, versaoSistema: release(), idioma: 'pt-BR', projeto: null,
    });
    expect(json.sqlite).toMatch(/^\d+\.\d+\.\d+$/);
    expect(json.memoriaGiB).toBeGreaterThan(0);
  });

  test('com projeto: contagens, último evento, cadeia e quick_check batem com o banco; nada de comentário, anotação, nome ou caminho', async () => {
    const { pasta, banco } = projetoComMarcador();
    try {
      registrarNoDiario(pasta, 'exportar.planilha', new TypeError('falhou'));
      writeFileSync(join(pasta, 'diario', 'restauracoes.log'), `2026-11-30T12:00:00.000Z\t${AUTOR}\t20261130-120000-e1-manual\t20261130-120001-e1-antes-restauracao\n`);
      const antes = retrato(pasta);
      const base = temporaria(join(tmpdir(), 'sis-diag-copia-'));
      const { zip, entradas, json } = await ler(await montarDiagnostico({ projeto: { pasta, banco, somenteLeitura: false }, agora: AGORA, pastaTemporaria: base }));
      // a pasta da cópia instantânea some; a pasta do projeto aberto para escrita fica igual, byte a byte
      expect(readdirSync(base)).toEqual([]);
      expect(retrato(pasta)).toEqual(antes);
      expect(json.ultimaFalhaAbertura).toBeNull();
      expect(entradas.map((e) => e.nome)).toEqual(['diagnostico.json', 'diario/erros.log', 'diario/restauracoes.log']);
      expect(entradas[1]!.dados).toEqual(readFileSync(join(pasta, 'diario', 'erros.log')));
      // a linha da restauração vai sem o nome de quem restaurou
      expect(entradas[2]!.dados.toString('utf8')).toBe('2026-11-30T12:00:00.000Z\t-\t20261130-120000-e1-manual\t20261130-120001-e1-antes-restauracao\n');
      const p = json.projeto!;
      expect(Object.keys(p).sort()).toEqual(CHAVES_PROJETO);
      const manifesto = JSON.parse(readFileSync(join(pasta, 'manifesto.json'), 'utf8')) as { idProjeto: string };
      expect(p).toMatchObject({
        idProjeto: manifesto.idProjeto,
        userVersion: um(banco, 'PRAGMA user_version'),
        somenteLeitura: false,
        motivoSomenteLeitura: null,
        comentarios: um(banco, 'SELECT count(*) FROM comentario'),
        aplicacoes: um(banco, 'SELECT count(*) FROM aplicacao WHERE ativa = 1'),
        lotes: um(banco, 'SELECT count(*) FROM lote'),
        ultimoEvento: um(banco, 'SELECT max(n) FROM evento'),
        cadeia: 'ok',
        quickCheck: 'ok',
        leitura: 'ok',
        videos: { L: false, E: false },
        backups: [],
      });
      expect(p.comentarios).toBeGreaterThan(0);
      expect(p.ultimoEvento).toBeGreaterThan(0);
      expect(p.espacoLivreMiB).toBeGreaterThan(0);
      semProibidas(zip, entradas, pasta);
      // e o marcador está mesmo no banco (o teste não passa por o marcador ter sumido)
      expect(um(banco, `SELECT count(*) FROM comentario WHERE texto LIKE '%${MARCADOR}%'`)).toBe(1);
      expect(um(banco, `SELECT count(*) FROM anotacao WHERE texto = '${MARCADOR_ANOTACAO}'`)).toBe(1);
      expect(um(banco, `SELECT count(*) FROM aplicacao WHERE citacao = '${MARCADOR}-citacao'`)).toBe(1);
      expect(um(banco, `SELECT count(*) FROM codigo WHERE nome = '${MARCADOR}-codigo'`)).toBe(1);
      expect(um(banco, `SELECT count(*) FROM evento WHERE motivo = '${MARCADOR}-motivo'`)).toBe(1);
    } finally {
      banco.fechar();
    }
  });

  test('ler os números falha (tabela que sumiu): o zip sai assim mesmo, com os números nulos e leitura falhou; a pasta da cópia some', async () => {
    const { pasta, banco } = projetoComMarcador();
    try {
      registrarNoDiario(pasta, 'exportar.planilha', new TypeError('falhou'));
      banco.exec('PRAGMA foreign_keys=OFF; DROP TABLE lote;');
      const base = temporaria(join(tmpdir(), 'sis-diag-copia-'));
      const { zip, entradas, json } = await ler(await montarDiagnostico({ projeto: { pasta, banco, somenteLeitura: false }, agora: AGORA, pastaTemporaria: base }));
      expect(readdirSync(base)).toEqual([]);
      expect(entradas.map((e) => e.nome)).toEqual(['diagnostico.json', 'diario/erros.log']);
      expect(Object.keys(json.projeto!).sort()).toEqual(CHAVES_PROJETO);
      expect(json.projeto).toMatchObject({ comentarios: null, aplicacoes: null, lotes: null, ultimoEvento: null, cadeia: null, quickCheck: null, leitura: 'falhou' });
      semProibidas(zip, entradas, pasta);
    } finally {
      banco.fechar();
    }
  });

  test('sem projeto aberto e com a última abertura que falhou: o código da falha e o diário daquele projeto, sem o nome', async () => {
    const { pasta, banco } = projetoComMarcador();
    banco.fechar();
    registrarNoDiario(pasta, 'projeto.abrir', new TypeError('x'));
    writeFileSync(join(pasta, 'diario', 'restauracoes.log'), `2026-11-30T12:00:00.000Z\t${AUTOR}\t20261130-120000-e1-manual\t20261130-120001-e1-antes-restauracao\n`);
    const falha = { idProjeto: 'abcdef12-3456', erro: 'banco-danificado', pasta };
    const { zip, entradas, json } = await ler(await montarDiagnostico({ projeto: null, agora: AGORA, ultimaFalhaAbertura: falha }));
    expect(json.ultimaFalhaAbertura).toEqual({ idProjeto: 'abcdef12-3456', erro: 'banco-danificado' });
    expect(json.projeto).toBeNull();
    expect(entradas.map((e) => e.nome)).toEqual(['diagnostico.json', 'diario/erros.log', 'diario/restauracoes.log']);
    expect(entradas[1]!.dados).toEqual(readFileSync(join(pasta, 'diario', 'erros.log')));
    expect(entradas[2]!.dados.toString('utf8')).toBe('2026-11-30T12:00:00.000Z\t-\t20261130-120000-e1-manual\t20261130-120001-e1-antes-restauracao\n');
    semProibidas(zip, entradas, pasta);
  });

  test('com projeto aberto e uma falha de abertura antes: a falha vai na raiz, e o diário é só o do projeto aberto', async () => {
    const outro = projetoComMarcador();
    outro.banco.fechar();
    registrarNoDiario(outro.pasta, 'projeto.abrir', new TypeError('x'));
    const { pasta, banco } = projetoComMarcador();
    try {
      const falha = { idProjeto: 'abcdef12-3456', erro: 'em-uso', pasta: outro.pasta };
      const { entradas, json } = await ler(await montarDiagnostico({ projeto: { pasta, banco, somenteLeitura: false }, agora: AGORA, ultimaFalhaAbertura: falha }));
      expect(json.ultimaFalhaAbertura).toEqual({ idProjeto: 'abcdef12-3456', erro: 'em-uso' });
      expect(entradas.map((e) => e.nome)).toEqual(['diagnostico.json']);
    } finally {
      banco.fechar();
    }
  });

  test('só leitura: somenteLeitura e o motivo; a leitura não grava nada na pasta do projeto', async () => {
    const { pasta, banco } = projetoComMarcador();
    banco.fechar();
    const leitura = abrirBanco(join(pasta, 'projeto.sqlite'), { somenteLeitura: true });
    try {
      mkdirSync(join(pasta, 'midia'), { recursive: true });
      writeFileSync(join(pasta, 'midia', 'video-L.mp4'), 'x');
      const antes = retrato(pasta);
      const { zip, entradas, json } = await ler(
        await montarDiagnostico({ projeto: { pasta, banco: leitura, somenteLeitura: true, motivo: MENSAGEM_CADEIA }, agora: AGORA }),
      );
      expect(json.projeto).toMatchObject({ somenteLeitura: true, motivoSomenteLeitura: MENSAGEM_CADEIA, quickCheck: 'ok', cadeia: 'ok', leitura: 'ok', videos: { L: true, E: false } });
      expect(retrato(pasta)).toEqual(antes);
      semProibidas(zip, entradas, pasta);
    } finally {
      leitura.fechar();
    }
  });

  test('cadeia quebrada por um UPDATE por fora num evento', async () => {
    const { pasta, banco } = projetoComMarcador();
    try {
      banco.exec(`UPDATE evento SET motivo = 'mexido' WHERE n = 1`);
      const { json } = await ler(await montarDiagnostico({ projeto: { pasta, banco, somenteLeitura: false }, agora: AGORA }));
      expect(json.projeto).toMatchObject({ cadeia: 'quebrada', quickCheck: 'ok' });
    } finally {
      banco.fechar();
    }
  });

  test('erros.log que passou do tamanho e rodou: leva também o erros.log.1, como estão', async () => {
    const { pasta, banco } = projetoComMarcador();
    try {
      mkdirSync(join(pasta, 'diario'), { recursive: true });
      const linha = `${AGORA.toISOString()}\tbackup\tError (EBUSY)\n`;
      writeFileSync(join(pasta, 'diario', 'erros.log'), linha.repeat(Math.ceil((300 * 1024) / linha.length)));
      expect(readFileSync(join(pasta, 'diario', 'erros.log')).length).toBeGreaterThan(TAMANHO_MAXIMO);
      registrarNoDiario(pasta, 'exportar.qdpx', new RangeError('x'));
      expect(existsSync(join(pasta, 'diario', 'erros.log.1'))).toBe(true);
      const { entradas } = await ler(await montarDiagnostico({ projeto: { pasta, banco, somenteLeitura: false }, agora: AGORA }));
      expect(entradas.map((e) => e.nome)).toEqual(['diagnostico.json', 'diario/erros.log', 'diario/erros.log.1']);
      expect(entradas[1]!.dados).toEqual(readFileSync(join(pasta, 'diario', 'erros.log')));
      expect(entradas[2]!.dados).toEqual(readFileSync(join(pasta, 'diario', 'erros.log.1')));
    } finally {
      banco.fechar();
    }
  });

  test('backups: só motivo, evento e bytes de cada um', async () => {
    const { pasta, banco } = projetoComMarcador();
    try {
      const { criarBackup } = await import('../../../src/main/backup/backups');
      await criarBackup(banco, pasta, 'manual');
      const { json } = await ler(await montarDiagnostico({ projeto: { pasta, banco, somenteLeitura: false }, agora: AGORA }));
      expect(json.projeto!.backups).toEqual([{ motivo: 'manual', evento: um(banco, 'SELECT max(n) FROM evento'), bytes: expect.any(Number) }]);
    } finally {
      banco.fechar();
    }
  });

  test('nome sugerido: Sistemica - diagnostico - AAAA-MM-DD, no fuso local', () => {
    const d = new Date(2026, 11, 1, 23, 59);
    expect(nomeSugeridoDiagnostico(d)).toBe('Sistemica - diagnostico - 2026-12-01');
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// O canal

const quadro = { url: 'sistemica://app/index.html' };
const conteudo = { mainFrame: quadro, isCrashed: () => false, send: () => undefined };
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

function registrar(gancho: boolean, pacoteDeTeste?: string): void {
  eletron.tratadores.clear();
  const pasta = temporaria(join(tmpdir(), 'diag teste ação-canal-'));
  arquivoPreferencias = join(pasta, 'preferencias.json');
  raiz = join(pasta, 'projetos');
  saida = join(pasta, 'saida');
  registrarCanais({ janela: () => janela as never, raiz, arquivoPreferencias, pacoteDeTeste, exportarPara: gancho ? saida : undefined });
}

const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function lerSaida(): Promise<{ zip: Buffer; entradas: EntradaLida[]; json: Diag }> {
  const arquivos = readdirSync(saida);
  expect(arquivos).toEqual([`Sistemica - diagnostico - ${hoje()}.zip`]);
  return ler(readFileSync(join(saida, arquivos[0]!)));
}

let pacote = '';
async function instalar(gancho = true): Promise<string> {
  pacote ||= await pacoteFicticio(join(temporaria(join(tmpdir(), 'sis-diag-pacote-')), 'pacote.zip'));
  registrar(gancho, pacote);
  mudarPreferencia(arquivoPreferencias, 'nome', AUTOR);
  const { idProjeto } = (await chamar('projeto.abrirPacote')) as { idProjeto: string };
  return idProjeto;
}

beforeEach(() => {
  eletron.salvar.length = 0;
});

describe('diagnostico.exportar', () => {
  test('sem projeto, pelo gancho: grava o zip com o nome sugerido, projeto null, sem .parcial', async () => {
    registrar(true);
    expect(await chamar('diagnostico.exportar')).toEqual({ ok: true });
    const { entradas, json } = await lerSaida();
    expect(entradas.map((e) => e.nome)).toEqual(['diagnostico.json']);
    expect(json).toMatchObject({ formato: 1, programa: '1.0.0', projeto: null });
  });

  test('o canal não recebe nada', async () => {
    registrar(true);
    await expect(chamar('diagnostico.exportar', {})).rejects.toThrow('Pedido inválido.');
    await expect(chamar('diagnostico.exportar', { caminho: 'C:\\x.zip' })).rejects.toThrow('Pedido inválido.');
  });

  test('sem o gancho: o diálogo de salvar com o nome sugerido e o filtro .zip; fechar o diálogo é cancelado', async () => {
    registrar(false);
    expect(await chamar('diagnostico.exportar')).toEqual({ erro: 'cancelado' });
    expect(eletron.salvar).toHaveLength(1);
    expect(basename(eletron.salvar[0]!.defaultPath!)).toBe(`Sistemica - diagnostico - ${hoje()}.zip`);
    expect(eletron.salvar[0]!.filters).toEqual([{ name: 'Diagnóstico do Sistemica', extensions: ['zip'] }]);
  });

  test('com o projeto aberto para escrita: o idProjeto e os vídeos do projeto aberto; nada do nome nem da pasta', async () => {
    const idProjeto = await instalar();
    expect(await chamar('projeto.abrir', { idProjeto })).toMatchObject({ somenteLeitura: false });
    expect(await chamar('diagnostico.exportar')).toEqual({ ok: true });
    const { zip, entradas, json } = await lerSaida();
    expect(json.projeto).toMatchObject({ idProjeto, somenteLeitura: false, motivoSomenteLeitura: null, cadeia: 'ok', quickCheck: 'ok', videos: { L: true, E: true } });
    semProibidas(zip, entradas, join(raiz, idProjeto), [basename(dirname(raiz))]);
  });

  test('com o projeto aberto só para leitura (cadeia quebrada por fora): funciona, com o motivo', async () => {
    const idProjeto = await instalar();
    expect(await chamar('projeto.abrir', { idProjeto })).toMatchObject({ somenteLeitura: false });
    const db = new DatabaseSync(join(raiz, idProjeto, 'projeto.sqlite'));
    db.exec(`UPDATE evento SET hash = '${'a'.repeat(64)}' WHERE n = 1`);
    db.close();
    expect(await chamar('projeto.abrir', { idProjeto })).toMatchObject({ somenteLeitura: true });
    expect(await chamar('diagnostico.exportar')).toEqual({ ok: true });
    const { zip, entradas, json } = await lerSaida();
    expect(json.projeto).toMatchObject({ idProjeto, somenteLeitura: true, motivoSomenteLeitura: MENSAGEM_CADEIA, cadeia: 'quebrada' });
    semProibidas(zip, entradas, join(raiz, idProjeto), [basename(dirname(raiz))]);
  });

  test('projeto que não abre (banco truncado): sem projeto aberto, o zip traz ultimaFalhaAbertura com o código e o diário dele', async () => {
    const idProjeto = await instalar();
    const pasta = join(raiz, idProjeto);
    const arquivo = join(pasta, 'projeto.sqlite');
    truncateSync(arquivo, Math.floor(statSync(arquivo).size / 2));
    registrarNoDiario(pasta, 'backup', new TypeError('x'));
    expect(await chamar('projeto.abrir', { idProjeto })).toMatchObject({ erro: 'banco-danificado' });
    expect(await chamar('diagnostico.exportar')).toEqual({ ok: true });
    const { zip, entradas, json } = await lerSaida();
    expect(json.projeto).toBeNull();
    expect(json.ultimaFalhaAbertura).toEqual({ idProjeto, erro: 'banco-danificado' });
    expect(entradas.map((e) => e.nome)).toEqual(['diagnostico.json', 'diario/erros.log']);
    semProibidas(zip, entradas, pasta, [basename(dirname(raiz))]);
  });
});
