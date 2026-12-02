import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import type { Preferencias } from '../../../src/compartilhado/tipos';
import { Pilha } from '../../../src/main/db/pilha';
import { caminhoDaMidia, limparRegistro } from '../../../src/main/midia-registro';
import { instalarPacote } from '../../../src/main/projeto/pacote';
import { abrirProjeto, fecharProjeto, listarProjetos, type ProjetoAberto } from '../../../src/main/projeto/projetos';
import { dadosAppDeTeste, raizProjetos } from '../../../src/main/projeto/raiz';
import { limparAjuda, pacoteFicticio } from './ajuda-pacote';

const base = mkdtempSync(join(tmpdir(), 'sis-projetos-'));
const raiz = join(base, 'projetos');
let id = '';
const abertos: ProjetoAberto[] = [];

const prefs = (abertoEm: Record<string, string> = {}): Preferencias => ({
  formato: 1, nome: 'Teste', modoAdministrador: false, tamanhoFonte: 'normal', tema: 'claro', ultimoProjeto: null, abertoEm, filtrosSalvos: {}, pastaCopias: null, pastaExportacao: null, intervaloBackup: 30,
});

/** Cópia do projeto instalado numa raiz nova, para estragar sem afetar os outros testes. */
function copiaDoProjeto(): string {
  const outra = join(mkdtempSync(join(base, 'copia-')), 'projetos');
  cpSync(join(raiz, id), join(outra, id), { recursive: true });
  return outra;
}

function abrir(r: string, idProjeto = id): ProjetoAberto {
  const p = abrirProjeto(r, idProjeto);
  if ('erro' in p) throw new Error(`esperava abrir: ${p.erro}`);
  abertos.push(p);
  return p;
}

beforeAll(async () => {
  const zip = await pacoteFicticio(join(base, 'pacote.zip'));
  const r = await instalarPacote(zip, raiz);
  if (!('idProjeto' in r)) throw new Error(r.detalhe);
  id = r.idProjeto;
}, 60_000);

afterEach(() => {
  for (const p of abertos.splice(0)) fecharProjeto(p);
  limparRegistro();
});

afterAll(() => {
  rmSync(base, { recursive: true, force: true });
  limparAjuda();
});

describe('listarProjetos', { timeout: 30_000 }, () => {
  test('lista o projeto instalado com o título do manifesto e a última abertura das preferências', () => {
    const { criadoEm } = JSON.parse(readFileSync(join(raiz, id, 'manifesto.json'), 'utf8')) as { criadoEm: string };
    const data = criadoEm.slice(0, 10).split('-').reverse().join('/');
    expect(listarProjetos(raiz, prefs())).toEqual([{ idProjeto: id, titulo: `Laje e Eduardo (preparado em ${data})`, ultimaAbertura: null }]);
    expect(listarProjetos(raiz, prefs({ [id]: '2026-11-26T15:00:00.000Z' }))[0]?.ultimaAbertura).toBe('2026-11-26T15:00:00.000Z');
  });

  test('ignora instalação pela metade, arquivo solto e pasta sem manifesto válido; raiz inexistente dá lista vazia', () => {
    const outra = copiaDoProjeto();
    mkdirSync(join(outra, 'abcdefgh-1234.instalando'));
    mkdirSync(join(outra, 'abcdefgh-1234'));
    writeFileSync(join(outra, 'abcdefgh-1234', 'manifesto.json'), '{');
    writeFileSync(join(outra, 'solto.txt'), 'x');
    expect(listarProjetos(outra, prefs()).map((p) => p.idProjeto)).toEqual([id]);
    expect(listarProjetos(join(base, 'nao-existe'), prefs())).toEqual([]);
  });

  test('mais recente primeiro; nunca aberto depois', () => {
    const outra = copiaDoProjeto();
    const id2 = 'zzzzzzzz-0000';
    cpSync(join(outra, id), join(outra, id2), { recursive: true });
    const m = JSON.parse(readFileSync(join(outra, id2, 'manifesto.json'), 'utf8')) as { idProjeto: string };
    writeFileSync(join(outra, id2, 'manifesto.json'), JSON.stringify({ ...m, idProjeto: id2 }));
    expect(listarProjetos(outra, prefs({ [id2]: '2026-11-26T15:00:00.000Z' })).map((p) => p.idProjeto)).toEqual([id2, id]);
    expect(listarProjetos(outra, prefs({ [id]: '2026-11-26T15:00:00.000Z', [id2]: '2026-11-26T16:00:00.000Z' })).map((p) => p.idProjeto)).toEqual([id2, id]);
  });
});

describe('abrirProjeto', { timeout: 30_000 }, () => {
  test('abre em escrita e registra as mídias L e E com os caminhos do projeto', () => {
    const p = abrir(raiz);
    expect(p.idProjeto).toBe(id);
    expect(p.pasta).toBe(join(raiz, id));
    expect(p.somenteLeitura).toBe(false);
    expect(p.videoDisponivel).toEqual({ L: true, E: true });
    expect(p.pilha).toBeInstanceOf(Pilha);
    expect(caminhoDaMidia('L')).toBe(join(raiz, id, 'midia', 'video-L.mp4'));
    expect(caminhoDaMidia('E')).toBe(join(raiz, id, 'midia', 'video-E.mp4'));
    expect((p.banco.prepare('SELECT count(*) n FROM comentario').get() as { n: number }).n).toBe(50);
    p.banco.exec('CREATE TEMP TABLE prova_escrita (x)'); // conexão de escrita
  });

  test('fecharProjeto fecha o banco e limpa o registro de mídia', () => {
    const p = abrirProjeto(raiz, id);
    if ('erro' in p) throw new Error(p.erro);
    fecharProjeto(p);
    expect(caminhoDaMidia('L')).toBeUndefined();
    expect(() => p.banco.prepare('SELECT 1')).toThrow();
    // reabre depois de fechar
    abrir(raiz);
  });

  test('vídeo ausente: videoDisponivel.L false, abre em escrita mesmo assim', () => {
    const outra = copiaDoProjeto();
    rmSync(join(outra, id, 'midia', 'video-L.mp4'));
    const p = abrir(outra);
    expect(p.videoDisponivel).toEqual({ L: false, E: true });
    expect(p.somenteLeitura).toBe(false);
    expect(caminhoDaMidia('L')).toBeUndefined();
    expect(caminhoDaMidia('E')).toBe(join(outra, id, 'midia', 'video-E.mp4'));
  });

  test('vídeo com tamanho diferente do manifesto não conta como disponível', () => {
    const outra = copiaDoProjeto();
    writeFileSync(join(outra, id, 'midia', 'video-E.mp4'), 'curto');
    expect(abrir(outra).videoDisponivel).toEqual({ L: true, E: false });
  });

  test('abrir outro projeto troca o registro de mídia', () => {
    const outra = copiaDoProjeto();
    abrir(raiz);
    abrir(outra);
    expect(caminhoDaMidia('L')).toBe(join(outra, id, 'midia', 'video-L.mp4'));
  });

  test('banco ausente: erro banco-ausente', () => {
    const outra = copiaDoProjeto();
    rmSync(join(outra, id, 'projeto.sqlite'));
    expect(abrirProjeto(outra, id)).toMatchObject({ erro: 'banco-ausente', backups: [] });
  });

  // contrato 1.8 (a), v1.7: manifesto ausente ou inválido dá manifesto-invalido, sem backups
  test('manifesto ilegível, fora do esquema ou de outro projeto: erro manifesto-invalido', () => {
    const outra = copiaDoProjeto();
    const arq = join(outra, id, 'manifesto.json');
    const m = JSON.parse(readFileSync(arq, 'utf8')) as Record<string, unknown>;
    writeFileSync(arq, '{');
    expect(abrirProjeto(outra, id)).toEqual({ erro: 'manifesto-invalido', detalhe: expect.any(String) });
    writeFileSync(arq, JSON.stringify({ ...m, extra: 1 }));
    expect(abrirProjeto(outra, id)).toEqual({ erro: 'manifesto-invalido', detalhe: expect.any(String) });
    writeFileSync(arq, JSON.stringify({ ...m, idProjeto: 'outro-projeto-1' }));
    expect(abrirProjeto(outra, id)).toEqual({ erro: 'manifesto-invalido', detalhe: expect.any(String) });
    rmSync(arq);
    expect(abrirProjeto(outra, id)).toEqual({ erro: 'manifesto-invalido', detalhe: expect.any(String) });
  });

  test('idProjeto fora do formato é recusado sem tocar o disco', () => {
    for (const ruim of ['../fora', 'C:/x', 'ABCDEFGH', `${id}/..`, 'curto']) expect(() => abrirProjeto(raiz, ruim)).toThrow(/idProjeto/);
  });
});

describe('raizProjetos', () => {
  test('Windows: %LOCALAPPDATA%\\Sistemica\\projetos', () => {
    expect(raizProjetos({ plataforma: 'win32', localAppData: 'C:\\Users\\x\\AppData\\Local' })).toBe('C:\\Users\\x\\AppData\\Local\\Sistemica\\projetos');
  });
  test('macOS: appData/Sistemica/projetos', () => {
    expect(raizProjetos({ plataforma: 'darwin', appData: '/Users/x/Library/Application Support' })).toBe(
      '/Users/x/Library/Application Support/Sistemica/projetos',
    );
  });
  test('gancho de teste troca a raiz', () => {
    expect(raizProjetos({ plataforma: 'win32', localAppData: 'C:\\L', dadosAppTeste: join(base, 'dados') })).toBe(join(base, 'dados', 'projetos'));
  });
  test('sem a pasta do sistema: erro', () => {
    expect(() => raizProjetos({ plataforma: 'win32', localAppData: '' })).toThrow();
    expect(() => raizProjetos({ plataforma: 'darwin' })).toThrow();
  });
  test('dadosAppDeTeste: só com SISTEMICA_TESTE=1, fora do instalador e caminho absoluto', () => {
    const dados = join(base, 'dados');
    expect(dadosAppDeTeste({ SISTEMICA_TESTE: '1', SISTEMICA_DADOS_APP: dados }, false)).toBe(dados);
    expect(dadosAppDeTeste({ SISTEMICA_TESTE: '1', SISTEMICA_DADOS_APP: dados }, true)).toBeUndefined();
    expect(dadosAppDeTeste({ SISTEMICA_DADOS_APP: dados }, false)).toBeUndefined();
    expect(dadosAppDeTeste({ SISTEMICA_TESTE: '1' }, false)).toBeUndefined();
    expect(() => dadosAppDeTeste({ SISTEMICA_TESTE: '1', SISTEMICA_DADOS_APP: 'relativo' }, false)).toThrow();
  });
});
