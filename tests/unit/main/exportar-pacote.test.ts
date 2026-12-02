// Exportar o pacote do projeto (contrato 1.5, "Pacote com o trabalho", e 4, v1.9; D4 = A). `montarPacoteDoProjeto`
// direto (o que a thread roda) e os canais `projeto.exportarPacote` e `projeto.tamanhoPacote` registrados de verdade
// (`registrarCanais`) com um Electron de mentira e a thread dos trabalhos de verdade (o trabalhador do app, pelo tsx). As
// entradas saem na ordem do contrato, os vídeos sem compressão; o banco vai como a cópia instantânea (nunca o arquivo
// vivo), com o último evento da marca e a cadeia íntegra; o espaço livre é conferido antes de gravar; recusa, falha e
// cancelamento não deixam nada no destino.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Progresso } from '../../../src/compartilhado/tipos';
import { abrirBanco, copiaInstantanea } from '../../../src/main/db/abrir';
import { aplicarLote } from '../../../src/main/db/motor';
import { conferirCadeia } from '../../../src/main/projeto/checagens';
import { montarPacoteDoProjeto, recusaPorTamanho, trabalhoPacoteProjeto } from '../../../src/main/projeto/exportarPacote';
import { InfoPacoteZ, NOME_COPIA_PACOTE } from '../../../src/main/projeto/exportarPacote-entrada';
import { TETOS } from '../../../src/main/projeto/pacote-formato';
import { instalarPacote } from '../../../src/main/projeto/pacote';
import { ErroCancelado } from '../../../src/main/trabalho/erros';
import { configurarTrabalhos } from '../../../src/main/trabalho/fila';
import { PREFIXO_TRABALHO } from '../../../src/main/trabalho/temporarios';
import { lerMarca } from '../../../src/exportar/modelo';
import { lerZip, type EntradaLida } from '../../apoio/ler-zip';
import { limparTemporarias, temporaria } from '../../temporarias';
import { comEntrada, limparAjuda, montarZip, pacoteFicticio } from './ajuda-pacote';
import { bootDoTrabalhador } from './boot-trabalhador';
import { contexto, gravarTextosDificeis } from './projeto-teste';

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

const { registrarCanais, MENSAGEM_EXPORTAR } = await import('../../../src/main/ipc');
const { MENSAGEM_PACOTE_LEITURA } = await import('../../../src/main/projeto/exportarPacote-entrada');
const { mudarPreferencia } = await import('../../../src/main/preferencias');

const AQUI = dirname(fileURLToPath(import.meta.url));

/** Os arquivos de origem, na ordem da lista fechada do contrato 1.5. */
const ORIGEM = [
  'corpus_comentarios.csv', 'mestre.jsonl', 'mestre.csv', 'codigos.json', 'mapa-dos-videos.json', 'transcricao-L.json', 'transcricao-E.json',
  'momentos-nao-casados.json', 'grupos-verificar.json', 'livro-de-codigos.md',
].map((n) => `origem/${n}`);
const SEM_VIDEOS = ['manifesto.json', ...ORIGEM, 'trabalho/info.json', 'trabalho/projeto.sqlite'];
const COM_VIDEOS = ['manifesto.json', ...ORIGEM, 'midia/video-L.mp4', 'midia/video-E.mp4', 'trabalho/info.json', 'trabalho/projeto.sqlite'];
const L1 = { video: 'L' as const, id: 'C0001' };

let pacote = '';
/** Um projeto instalado do pacote fictício, com lotes depois da criação (o modelo de cada caso, copiado). */
let modelo = '';

beforeAll(async () => {
  const trabalhador = join(AQUI, '..', '..', '..', 'src', 'main', 'trabalho', 'trabalhador.ts');
  configurarTrabalhos({ script: bootDoTrabalhador(temporaria(join(tmpdir(), 'sis-pacote-exp-boot-')), trabalhador) });

  pacote = await pacoteFicticio(join(temporaria(join(tmpdir(), 'sis-pacote-exp-zip-')), 'pacote.zip'));
  const raiz = join(temporaria(join(tmpdir(), 'sis-pacote-exp-modelo-')), 'projetos');
  const r = (await instalarPacote(pacote, raiz)) as { idProjeto: string };
  modelo = join(raiz, r.idProjeto);
  const b = abrirBanco(join(modelo, 'projeto.sqlite'));
  try {
    aplicarLote(b, { descricao: 'Mudar estado', operacoes: [{ tipo: 'estado.mudar', alvo: L1, valor: 'analisar' }] }, contexto());
    gravarTextosDificeis(b);
  } finally {
    b.fechar();
  }
}, 120_000);

afterAll(() => {
  configurarTrabalhos({ script: null });
  limparAjuda();
  limparTemporarias();
});

// ---------------------------------------------------------------------------------------------------------------------
// montarPacoteDoProjeto (o trabalho, sem a thread)

type Caso = { pasta: string; copia: string; destino: string };

/** Uma cópia do projeto modelo, a cópia instantânea do banco dele (como o principal faz) e o `.parcial` de destino. */
function novoCaso(): Caso {
  const base = temporaria(join(tmpdir(), 'sis-pacote-exp-'));
  const pasta = join(base, 'projeto');
  cpSync(modelo, pasta, { recursive: true });
  const b = abrirBanco(join(pasta, 'projeto.sqlite'), { somenteLeitura: true });
  const copia = join(base, 'trabalho', NOME_COPIA_PACOTE);
  try {
    copiaInstantanea(b, copia);
  } finally {
    b.fechar();
  }
  mkdirSync(join(base, 'saida'));
  return { pasta, copia, destino: join(base, 'saida', 'pacote.zip.parcial') };
}

const EXPORTADO_EM = '2026-11-30T15:04:05.000Z';
type Passos = [number, number | null][];
const ctxDe = (passos: Passos = [], cancelado: () => boolean = () => false) => ({ progresso: (f: number, t: number | null) => void passos.push([f, t]), cancelado });
const montar = (c: Caso, comVideos: boolean, ctx = ctxDe(), d?: Parameters<typeof montarPacoteDoProjeto>[2]) =>
  montarPacoteDoProjeto({ pastaProjeto: c.pasta, copiaBanco: c.copia, destinoParcial: c.destino, comVideos, versao: '0.4.0', exportadoEm: EXPORTADO_EM }, ctx, d);

const nomes = (es: EntradaLida[]) => es.map((e) => e.nome);
const dadosDe = (es: EntradaLida[], nome: string) => es.find((e) => e.nome === nome)!.dados;

/**
 * Descritores de arquivo abertos neste processo (Linux, por /proc/self/fd; `null` nos outros sistemas). A thread
 * terminada não fecha os descritores que abriu: numa falha ou num cancelamento, o trabalho tem de fechar o `.parcial` e
 * as leituras antes de responder. No Windows o `.parcial` aberto até sai da pasta (exclusão com semântica POSIX), então
 * a conferência só vale onde se contam os descritores (o CI roda a unidade no Linux).
 */
function descritores(): number | null {
  try {
    return readdirSync('/proc/self/fd').length;
  } catch {
    return null;
  }
}
const semDescritoresAbertos = (antes: number | null) => {
  if (antes !== null) expect(descritores()).toBe(antes);
};

describe('montarPacoteDoProjeto', { timeout: 60_000 }, () => {
  test('sem vídeos: exatamente manifesto.json, origem/* na ordem da lista, trabalho/info.json e trabalho/projeto.sqlite, com deflate; sem midia/', async () => {
    const c = novoCaso();
    const r = await montar(c, false);
    expect(r).toMatchObject({ ok: true });
    const es = await lerZip(c.destino);
    expect(nomes(es)).toEqual(SEM_VIDEOS);
    expect(es.every((e) => e.metodo === 8)).toBe(true);
    expect(nomes(es).some((n) => n.startsWith('midia'))).toBe(false);
    // os arquivos vão como estão na pasta do projeto
    expect(dadosDe(es, 'manifesto.json')).toEqual(readFileSync(join(c.pasta, 'manifesto.json')));
    for (const n of ORIGEM) expect(dadosDe(es, n)).toEqual(readFileSync(join(c.pasta, n)));
    expect((r as { bytes: number }).bytes).toBe(statSync(c.destino).size);
  });

  test('com vídeos: os dois vídeos depois da origem, sem compressão (store), iguais aos arquivos', async () => {
    const c = novoCaso();
    expect(await montar(c, true)).toMatchObject({ ok: true });
    const es = await lerZip(c.destino);
    expect(nomes(es)).toEqual(COM_VIDEOS);
    for (const e of es) expect([e.nome, e.metodo]).toEqual([e.nome, e.nome.startsWith('midia/') ? 0 : 8]);
    for (const v of ['L', 'E']) expect(dadosDe(es, `midia/video-${v}.mp4`)).toEqual(readFileSync(join(c.pasta, 'midia', `video-${v}.mp4`)));
  });

  test('trabalho/projeto.sqlite: a cópia instantânea byte a byte, integrity_check ok, cadeia íntegra e o último evento da marca; info.json no formato', async () => {
    const c = novoCaso();
    const r = await montar(c, false);
    const es = await lerZip(c.destino);
    const banco = dadosDe(es, 'trabalho/projeto.sqlite');
    expect(banco).toEqual(readFileSync(c.copia));
    const arq = join(dirname(c.destino), 'trazido.sqlite');
    writeFileSync(arq, banco);
    const b = abrirBanco(arq, { somenteLeitura: true });
    let marca;
    try {
      expect(b.prepare('PRAGMA integrity_check').all()).toEqual([{ integrity_check: 'ok' }]);
      expect(conferirCadeia(b)).toEqual({ ok: true });
      marca = lerMarca(b);
    } finally {
      b.fechar();
    }
    const vivo = abrirBanco(join(c.pasta, 'projeto.sqlite'), { somenteLeitura: true });
    try {
      expect(marca).toEqual(lerMarca(vivo));
    } finally {
      vivo.fechar();
    }
    expect(marca.ultimoEvento).toBeGreaterThan(1);
    expect(r).toEqual({ ok: true, bytes: statSync(c.destino).size, marca });
    const info = JSON.parse(dadosDe(es, 'trabalho/info.json').toString('utf8')) as unknown;
    expect(InfoPacoteZ.parse(info)).toEqual({
      formato: 1, versaoPrograma: '0.4.0', exportadoEm: EXPORTADO_EM, comVideos: false, idProjeto: marca.idProjeto, ultimoEvento: marca.ultimoEvento,
      hashUltimoEvento: marca.hashUltimoEvento,
    });
    // com vídeos, o info.json diz
    const c2 = novoCaso();
    await montar(c2, true);
    expect(InfoPacoteZ.parse(JSON.parse(dadosDe(await lerZip(c2.destino), 'trabalho/info.json').toString('utf8'))).comVideos).toBe(true);
  });

  test('o banco vivo nunca é lido como arquivo (A2): com projeto.sqlite da pasta trocado por lixo, ou sem ele, o pacote sai da cópia', async () => {
    const c = novoCaso();
    writeFileSync(join(c.pasta, 'projeto.sqlite'), Buffer.alloc(8192, 0x5a));
    expect(await montar(c, false)).toMatchObject({ ok: true });
    expect(dadosDe(await lerZip(c.destino), 'trabalho/projeto.sqlite')).toEqual(readFileSync(c.copia));
    const c2 = novoCaso();
    rmSync(join(c2.pasta, 'projeto.sqlite'));
    expect(await montar(c2, true)).toMatchObject({ ok: true });
    expect(dadosDe(await lerZip(c2.destino), 'trabalho/projeto.sqlite')).toEqual(readFileSync(c2.copia));
  });

  test('progresso: (0, null) depois de conferir a cópia e depois de conferir os arquivos (zera o prazo), então (0, total), crescente, o último igual ao total', async () => {
    const c = novoCaso();
    const passos: Passos = [];
    await montar(c, true, ctxDe(passos));
    const total = (await lerZip(c.destino)).reduce((s, e) => s + e.dados.length, 0);
    expect(passos.slice(0, 3)).toEqual([[0, null], [0, null], [0, total]]);
    expect(passos.at(-1)).toEqual([total, total]);
    const comTotal = passos.slice(2);
    for (let i = 1; i < comTotal.length; i++) expect(comTotal[i]![0]).toBeGreaterThanOrEqual(comTotal[i - 1]![0]);
    expect(comTotal.every(([, t]) => t === total)).toBe(true);
  });

  test('tetos por arquivo do pacote (64 MiB por arquivo de origem, 2 GiB por vídeo), pelo que o manifesto diz, antes de gravar', async () => {
    const c = novoCaso();
    const arq = join(c.pasta, 'manifesto.json');
    const original = readFileSync(arq);
    type M = { origem: Record<string, { bytes: number }>; midia: Record<string, { bytes: number }> };
    const m = JSON.parse(original.toString('utf8')) as M;
    m.origem['mestre.csv']!.bytes = TETOS.origem + 1;
    writeFileSync(arq, JSON.stringify(m));
    expect(await montar(c, false)).toEqual({ recusa: 'O arquivo origem/mestre.csv deste projeto passa do teto de 64 MiB do pacote. O pacote não foi gerado.' });
    const m2 = JSON.parse(original.toString('utf8')) as M;
    m2.midia.E!.bytes = TETOS.video + 1;
    writeFileSync(arq, JSON.stringify(m2));
    expect(await montar(c, true)).toEqual({ recusa: 'O vídeo Eduardo deste projeto passa do teto de 2 GiB do pacote. Exporte o pacote sem os vídeos.' });
    expect(existsSync(c.destino)).toBe(false);
    expect(await montar(c, false)).toMatchObject({ ok: true }); // sem os vídeos, o teto do vídeo não conta
  });

  test('erro ao ler um arquivo do projeto (manifesto, origem ou vídeo) sobe marcado como ELEITURA, sem descritores abertos', async () => {
    for (const rel of ['manifesto.json', join('origem', 'livro-de-codigos.md'), join('midia', 'video-E.mp4')]) {
      const c = novoCaso();
      const devolver = negarLeitura(join(c.pasta, rel));
      const antes = descritores();
      try {
        const erro = (await montar(c, true).then(
          () => null,
          (e: unknown) => e,
        )) as { name?: string; code?: string } | null;
        expect([rel, erro?.name, erro?.code]).toEqual([rel, 'ErroLeitura', 'ELEITURA']);
      } finally {
        devolver();
      }
      semDescritoresAbertos(antes);
    }
  });

  test('espaço livre conferido antes de gravar: sem espaço na pasta de destino, recusa sem criar o .parcial', async () => {
    const c = novoCaso();
    const pastas: string[] = [];
    const r = await montar(c, true, ctxDe(), {
      espacoLivre: async (p) => {
        pastas.push(p);
        return 1024;
      },
    });
    expect(r).toEqual({ recusa: expect.stringMatching(/^Falta espaço livre na pasta escolhida: o pacote precisa de cerca de \d+ MB\.$/) });
    expect(pastas).toEqual([dirname(c.destino)]);
    expect(existsSync(c.destino)).toBe(false);
    // com espaço bastante, grava
    expect(await montar(c, true, ctxDe(), { espacoLivre: async () => 10 * 1024 ** 3 })).toMatchObject({ ok: true });
  });

  test('cadeia quebrada na cópia: recusa (o pacote não reabriria), sem criar o .parcial', async () => {
    const c = novoCaso();
    const db = new DatabaseSync(c.copia);
    db.exec(`UPDATE evento SET hash = '${'a'.repeat(64)}' WHERE n = 2`);
    db.close();
    expect(await montar(c, false)).toEqual({ recusa: expect.stringMatching(/registro de mudanças deste projeto não confere/) });
    expect(existsSync(c.destino)).toBe(false);
  });

  test('cópia fora da estrutura do programa (índice a mais, versão desconhecida): recusa na exportação, sem gravar (revisão M5)', async () => {
    for (const [sql, esperado] of [
      ['CREATE INDEX extra_indice ON comentario (texto)', 'O banco do projeto não tem a estrutura do programa (um índice a mais). O pacote não foi gerado.'],
      ['PRAGMA user_version = 3', 'O banco do projeto é de uma versão que este programa não conhece (3). O pacote não foi gerado.'],
    ] as const) {
      const c = novoCaso();
      const db = new DatabaseSync(c.copia);
      db.exec(sql);
      db.close();
      expect(await montar(c, false)).toEqual({ recusa: esperado });
      expect(existsSync(c.destino)).toBe(false);
    }
  });

  test('banco acima de 512 MiB ou pacote acima de 3 GiB: recusa (conferido antes de gravar)', () => {
    expect(recusaPorTamanho({ banco: TETOS.banco, total: TETOS.banco + 1000 }, false)).toBeNull();
    expect(recusaPorTamanho({ banco: TETOS.banco + 1, total: TETOS.banco + 1000 }, false)).toBe(
      'O banco do projeto passa de 512 MiB, o teto do pacote. O pacote não foi gerado.',
    );
    expect(recusaPorTamanho({ banco: 1000, total: 3 * 1024 ** 3 }, true)).toBeNull();
    expect(recusaPorTamanho({ banco: 1000, total: 3 * 1024 ** 3 + 1 }, true)).toBe('O pacote passaria do teto de 3 GiB. Exporte o pacote sem os vídeos.');
    expect(recusaPorTamanho({ banco: 1000, total: 3 * 1024 ** 3 + 1 }, false)).toBe('O pacote passaria do teto de 3 GiB. O pacote não foi gerado.');
  });

  test('origem que não confere com o manifesto: tamanho diferente recusa antes de gravar; mesmo tamanho e outro conteúdo recusa no meio, com o .parcial fechado', async () => {
    const c = novoCaso();
    writeFileSync(join(c.pasta, 'origem', 'mestre.csv'), 'outro conteúdo');
    expect(await montar(c, false)).toEqual({ recusa: 'O arquivo origem/mestre.csv deste projeto não confere com o manifesto. O pacote não foi gerado.' });
    expect(existsSync(c.destino)).toBe(false);

    const c2 = novoCaso();
    const arq = join(c2.pasta, 'origem', 'livro-de-codigos.md');
    const b = readFileSync(arq);
    b[b.length - 1]! ^= 0x01;
    writeFileSync(arq, b);
    const antes = descritores();
    expect(await montar(c2, false)).toEqual({ recusa: 'O arquivo origem/livro-de-codigos.md deste projeto não confere com o manifesto. O pacote não foi gerado.' });
    expect(existsSync(c2.destino)).toBe(true); // a gravação tinha começado: o principal apaga o .parcial
    semDescritoresAbertos(antes);
  });

  test('com vídeos e um vídeo ausente, ou que não confere: recusa (sem vídeos, o mesmo projeto exporta)', async () => {
    const c = novoCaso();
    rmSync(join(c.pasta, 'midia', 'video-E.mp4'));
    expect(await montar(c, true)).toEqual({ recusa: 'O vídeo Eduardo não está disponível neste computador. Exporte o pacote sem os vídeos.' });
    expect(existsSync(c.destino)).toBe(false);
    expect(await montar(c, false)).toMatchObject({ ok: true });

    const c2 = novoCaso();
    const arq = join(c2.pasta, 'midia', 'video-L.mp4');
    const b = readFileSync(arq);
    b[1000]! ^= 0xff;
    writeFileSync(arq, b);
    const antes = descritores();
    expect(await montar(c2, true)).toEqual({ recusa: 'O vídeo Laje deste projeto não confere com o manifesto. Exporte o pacote sem os vídeos.' });
    expect(existsSync(c2.destino)).toBe(true);
    semDescritoresAbertos(antes);
  });

  test('manifesto ausente, ilegível ou de outro projeto: recusa sem gravar', async () => {
    const c = novoCaso();
    const m = JSON.parse(readFileSync(join(c.pasta, 'manifesto.json'), 'utf8')) as { idProjeto: string };
    writeFileSync(join(c.pasta, 'manifesto.json'), JSON.stringify({ ...m, idProjeto: 'outro-projeto-0001' }));
    const recusa = { recusa: 'O arquivo de descrição deste projeto (manifesto.json) está ausente ou foi alterado. O pacote não foi gerado.' };
    expect(await montar(c, false)).toEqual(recusa);
    writeFileSync(join(c.pasta, 'manifesto.json'), '{');
    expect(await montar(c, false)).toEqual(recusa);
    rmSync(join(c.pasta, 'manifesto.json'));
    expect(await montar(c, false)).toEqual(recusa);
    expect(existsSync(c.destino)).toBe(false);
  });

  test('cancelar no meio: ErroCancelado, com o .parcial e as leituras fechados', async () => {
    const c = novoCaso();
    let olhadas = 0;
    const antes = descritores();
    await expect(montar(c, true, ctxDe([], () => ++olhadas > 4))).rejects.toBeInstanceOf(ErroCancelado);
    expect(olhadas).toBeGreaterThan(4);
    expect(existsSync(c.destino)).toBe(true); // cancelado no meio da gravação
    semDescritoresAbertos(antes);
  });

  test('pasta de destino sem permissão: o erro do sistema sobe com o código, sem .parcial e sem descritores abertos', async () => {
    const c = novoCaso();
    const devolver = negarEscrita(dirname(c.destino));
    const antes = descritores();
    try {
      const erro = (await montar(c, true).then(
        () => null,
        (e: unknown) => e,
      )) as NodeJS.ErrnoException | null;
      expect(erro?.code).toMatch(/^(EPERM|EACCES)$/);
    } finally {
      devolver();
    }
    expect(existsSync(c.destino)).toBe(false);
    semDescritoresAbertos(antes);
  });

  test('o trabalho (trabalhoPacoteProjeto): entrada estrita; lê a cópia da pasta do trabalho', async () => {
    const c = novoCaso();
    const entrada = { pastaProjeto: c.pasta, destinoParcial: c.destino, comVideos: false, versao: '0.4.0', exportadoEm: EXPORTADO_EM };
    const ctx = { ...ctxDe(), pastaTemp: dirname(c.copia) };
    await expect(trabalhoPacoteProjeto({ ...entrada, extra: 1 }, ctx)).rejects.toThrow();
    await expect(trabalhoPacoteProjeto({ ...entrada, comVideos: 'sim' }, ctx)).rejects.toThrow();
    expect(await trabalhoPacoteProjeto(entrada, ctx)).toMatchObject({ ok: true });
    expect(nomes(await lerZip(c.destino))).toEqual(SEM_VIDEOS);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Os canais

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

/** Registra os canais; com `gancho`, `SISTEMICA_EXPORTAR_PARA` aponta para `saida`; `nuvem` põe a raiz numa pasta "OneDrive" (só leitura). */
function registrar(o: { gancho?: boolean; nuvem?: boolean; pacote?: string } = {}): void {
  eletron.tratadores.clear();
  const pasta = temporaria(join(tmpdir(), 'sis-pacote-canal-'));
  arquivoPreferencias = join(pasta, 'preferencias.json');
  raiz = o.nuvem ? join(pasta, 'OneDrive', 'projetos') : join(pasta, 'projetos');
  saida = join(pasta, 'saida');
  eletron.estado.documentos = join(pasta, 'Documentos');
  registrarCanais({ janela: () => janela as never, raiz, arquivoPreferencias, pacoteDeTeste: o.pacote ?? pacote, exportarPara: o.gancho === false ? undefined : saida });
}

/** Instala o pacote fictício e o abre; `antes` mexe na pasta instalada antes de abrir. */
async function abrirProjeto(o: { gancho?: boolean; nuvem?: boolean; antes?: (pasta: string) => void } = {}): Promise<string> {
  registrar(o);
  mudarPreferencia(arquivoPreferencias, 'nome', 'Pesquisador Teste');
  const { idProjeto } = (await chamar('projeto.abrirPacote')) as { idProjeto: string };
  o.antes?.(join(raiz, idProjeto));
  await chamar('projeto.abrir', { idProjeto });
  return idProjeto;
}

const progressos = () => eletron.enviados.filter(([c]) => c === 'tarefa.progresso').map(([, p]) => p as Progresso);
const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const pastasDeTrabalho = () => readdirSync(tmpdir()).filter((n) => n.startsWith(`${PREFIXO_TRABALHO}${process.pid}-`));
const ultimoEventoDe = (idProjeto: string) => {
  const db = new DatabaseSync(join(raiz, idProjeto, 'projeto.sqlite'), { readOnly: true });
  try {
    return Number((db.prepare('SELECT max(n) AS n FROM evento').get() as { n: number }).n);
  } finally {
    db.close();
  }
};
const arquivosDe = (pasta: string) => (existsSync(pasta) ? readdirSync(pasta) : []);

/** Troca os dois vídeos da pasta instalada por `mib` MiB de bytes fictícios e ajusta o manifesto (antes de abrir). */
function videosGrandes(pasta: string, mib: number): void {
  const arq = join(pasta, 'manifesto.json');
  const m = JSON.parse(readFileSync(arq, 'utf8')) as { midia: Record<string, { bytes: number; sha256: string }> };
  for (const v of ['L', 'E']) {
    const dados = Buffer.alloc(mib * 1024 * 1024, v === 'L' ? 0x4c : 0x45);
    writeFileSync(join(pasta, 'midia', `video-${v}.mp4`), dados);
    m.midia[v] = { ...m.midia[v]!, bytes: dados.length, sha256: createHash('sha256').update(dados).digest('hex') };
  }
  writeFileSync(arq, JSON.stringify(m, null, 2));
}

/** Tira a permissão de criar arquivos em `pasta` (icacls no Windows; chmod nos outros); devolve quem a devolve. */
/** Tira a permissão de ler o conteúdo de `arquivo` (icacls no Windows; chmod nos outros); devolve quem a devolve. */
function negarLeitura(arquivo: string): () => void {
  if (process.platform === 'win32') {
    execFileSync('icacls', [arquivo, '/deny', '*S-1-1-0:(RD)'], { stdio: 'ignore' });
    return () => execFileSync('icacls', [arquivo, '/remove:d', '*S-1-1-0'], { stdio: 'ignore' });
  }
  chmodSync(arquivo, 0o000);
  return () => chmodSync(arquivo, 0o644);
}

function negarEscrita(pasta: string): () => void {
  if (process.platform === 'win32') {
    execFileSync('icacls', [pasta, '/deny', '*S-1-1-0:(WD,AD)'], { stdio: 'ignore' }); // criar arquivo e subpasta; listar continua
    return () => execFileSync('icacls', [pasta, '/remove:d', '*S-1-1-0'], { stdio: 'ignore' });
  }
  chmodSync(pasta, 0o555);
  return () => chmodSync(pasta, 0o755);
}

beforeEach(() => {
  eletron.enviados.length = 0;
  eletron.salvar.length = 0;
  eletron.estado.destinoSalvar = null;
});

describe('projeto.exportarPacote', { timeout: 60_000 }, () => {
  test('sem projeto: SemProjeto; entrada fora da forma recusada', async () => {
    registrar();
    expect(await chamar('projeto.exportarPacote', { comVideos: false })).toEqual({ erro: 'sem-projeto' });
    await expect(chamar('projeto.exportarPacote')).rejects.toThrow('Pedido inválido.');
    await expect(chamar('projeto.exportarPacote', { comVideos: 1 })).rejects.toThrow('Pedido inválido.');
    await expect(chamar('projeto.exportarPacote', { comVideos: false, caminho: 'C:\\x.zip' })).rejects.toThrow('Pedido inválido.');
  });

  test('sem vídeos, pelo gancho: nome sugerido com o último evento, entradas, progresso do trabalho, sem .parcial e sem pasta de trabalho', async () => {
    const idProjeto = await abrirProjeto();
    expect(await chamar('lote.aplicar', { descricao: 'Mudar estado', operacoes: [{ tipo: 'estado.mudar', alvo: L1, valor: 'analisar' }] })).toMatchObject({ lote: expect.any(Number) });
    const n = ultimoEventoDe(idProjeto);
    expect(n).toBeGreaterThan(1);
    const antes = pastasDeTrabalho();
    expect(await chamar('projeto.exportarPacote', { comVideos: false })).toEqual({ ok: true });
    expect(arquivosDe(saida)).toEqual([`Sistemica - projeto - ${hoje()} - e${n}.zip`]);
    const es = await lerZip(join(saida, `Sistemica - projeto - ${hoje()} - e${n}.zip`));
    expect(nomes(es)).toEqual(SEM_VIDEOS);
    const info = InfoPacoteZ.parse(JSON.parse(dadosDe(es, 'trabalho/info.json').toString('utf8')));
    expect(info).toMatchObject({ formato: 1, versaoPrograma: '0.4.0', comVideos: false, idProjeto, ultimoEvento: n });
    const ps = progressos();
    expect(ps[0]).toMatchObject({ rotulo: 'Exportando o pacote do projeto', feito: 0, total: null });
    expect(ps.at(-1)!.feito).toBe(ps.at(-1)!.total);
    expect(new Set(ps.map((p) => p.id)).size).toBe(1);
    expect(pastasDeTrabalho()).toEqual(antes);
  });

  test('com vídeos: o nome leva " - com vídeos" e o zip, os dois vídeos', async () => {
    const idProjeto = await abrirProjeto();
    expect(await chamar('projeto.exportarPacote', { comVideos: true })).toEqual({ ok: true });
    const nome = `Sistemica - projeto - ${hoje()} - e${ultimoEventoDe(idProjeto)} - com vídeos.zip`;
    expect(arquivosDe(saida)).toEqual([nome]);
    expect(nomes(await lerZip(join(saida, nome)))).toEqual(COM_VIDEOS);
  });

  test('com vídeos e um vídeo indisponível neste computador: { erro } antes do diálogo, sem arquivo; sem vídeos, exporta', async () => {
    await abrirProjeto({ gancho: false, antes: (p) => rmSync(join(p, 'midia', 'video-L.mp4')) });
    eletron.estado.destinoSalvar = join(saida, 'escolhido.zip');
    expect(await chamar('projeto.exportarPacote', { comVideos: true })).toEqual({ erro: 'O vídeo Laje não está disponível neste computador. Exporte o pacote sem os vídeos.' });
    expect(eletron.salvar).toEqual([]);
    expect(arquivosDe(saida)).toEqual([]);
    expect(await chamar('projeto.exportarPacote', { comVideos: false })).toEqual({ ok: true });
    expect(arquivosDe(saida)).toEqual(['escolhido.zip']);
  });

  test('sem o gancho: o diálogo começa na pasta das exportações, com o nome sugerido e o filtro do pacote; fechado sem escolher → cancelado', async () => {
    await abrirProjeto({ gancho: false });
    expect(await chamar('projeto.exportarPacote', { comVideos: false })).toEqual({ erro: 'cancelado' });
    const o = eletron.salvar[0]!;
    expect(o.defaultPath!.startsWith(join(eletron.estado.documentos, 'Sistemica', `Sistemica - projeto - ${hoje()} - e`))).toBe(true);
    expect(o.defaultPath!.endsWith('.zip')).toBe(true);
    expect(o.filters).toEqual([{ name: 'Pacote do Sistemica', extensions: ['zip'] }]);
    // o caminho escolhido sem extensão a recebe
    eletron.estado.destinoSalvar = join(saida, 'meu pacote');
    expect(await chamar('projeto.exportarPacote', { comVideos: false })).toEqual({ ok: true });
    expect(arquivosDe(saida)).toEqual(['meu pacote.zip']);
  });

  test('destino sem permissão de escrita: { erro } e nada fica (nem .parcial, nem pasta de trabalho)', async () => {
    await abrirProjeto();
    mkdirSync(saida, { recursive: true });
    const antes = pastasDeTrabalho();
    const devolver = negarEscrita(saida);
    try {
      expect(await chamar('projeto.exportarPacote', { comVideos: true })).toEqual({ erro: MENSAGEM_EXPORTAR });
      expect(arquivosDe(saida)).toEqual([]);
    } finally {
      devolver();
    }
    expect(pastasDeTrabalho()).toEqual(antes);
  });

  test('tarefa.cancelar no meio: { erro: "cancelado" }, sem .parcial, o arquivo anterior intacto e sem pasta de trabalho', async () => {
    await abrirProjeto();
    const antes = pastasDeTrabalho();
    expect(await chamar('projeto.exportarPacote', { comVideos: true })).toEqual({ ok: true });
    const [nome] = arquivosDe(saida);
    const destino = join(saida, nome!);
    writeFileSync(destino, 'anterior');
    eletron.enviados.length = 0;
    const resposta = chamar('projeto.exportarPacote', { comVideos: true });
    let id: string | undefined;
    for (let i = 0; i < 2000 && !id; i++) {
      id = progressos()[0]?.id;
      if (!id) await new Promise((r) => setTimeout(r, 1));
    }
    expect(id).toBeDefined();
    expect(await chamar('tarefa.cancelar', { id })).toEqual({ ok: true });
    expect(await resposta).toEqual({ erro: 'cancelado' });
    expect(arquivosDe(saida)).toEqual([nome]);
    expect(readFileSync(destino, 'utf8')).toBe('anterior');
    expect(pastasDeTrabalho()).toEqual(antes);
  });

  test('cancelar no meio da gravação do zip (depois do primeiro progresso com total): { erro: "cancelado" }, nada no destino, sem pasta de trabalho', async () => {
    await abrirProjeto({ antes: (p) => videosGrandes(p, 48) });
    mkdirSync(saida, { recursive: true });
    const antes = pastasDeTrabalho();
    const resposta = chamar('projeto.exportarPacote', { comVideos: true });
    let p: Progresso | undefined;
    for (let i = 0; i < 20_000 && !p; i++) {
      p = progressos().find((x) => x.total !== null);
      if (!p) await new Promise((r) => setTimeout(r, 1));
    }
    expect(p).toBeDefined();
    expect(await chamar('tarefa.cancelar', { id: p!.id })).toEqual({ ok: true });
    expect(await resposta).toEqual({ erro: 'cancelado' });
    expect(arquivosDe(saida)).toEqual([]);
    expect(pastasDeTrabalho()).toEqual(antes);
  });

  test('um byte da origem mexido (mesmo tamanho) recusa no meio da gravação: { erro } com o arquivo, nada no destino, sem pasta de trabalho', async () => {
    await abrirProjeto({
      antes: (pasta) => {
        const arq = join(pasta, 'origem', 'livro-de-codigos.md');
        const b = readFileSync(arq);
        b[b.length - 1]! ^= 0x01;
        writeFileSync(arq, b);
      },
    });
    const antes = pastasDeTrabalho();
    expect(await chamar('projeto.exportarPacote', { comVideos: true })).toEqual({
      erro: 'O arquivo origem/livro-de-codigos.md deste projeto não confere com o manifesto. O pacote não foi gerado.',
    });
    expect(arquivosDe(saida)).toEqual([]);
    expect(pastasDeTrabalho()).toEqual(antes);
  });

  test('arquivo do projeto que não se lê: "Não foi possível ler os arquivos do projeto", não a mensagem do destino; nada no destino', async () => {
    const idProjeto = await abrirProjeto();
    const devolver = negarLeitura(join(raiz, idProjeto, 'origem', 'livro-de-codigos.md'));
    try {
      expect(await chamar('projeto.exportarPacote', { comVideos: false })).toEqual({ erro: MENSAGEM_PACOTE_LEITURA });
    } finally {
      devolver();
    }
    expect(arquivosDe(saida)).toEqual([]);
  });

  test('projeto aberto só para leitura (pasta em nuvem): exporta da cópia, sem gravar nada na pasta do projeto', async () => {
    const idProjeto = await abrirProjeto({ nuvem: true });
    const pasta = join(raiz, idProjeto);
    const retrato = () => readdirSync(pasta, { recursive: true }).map(String).sort().map((n) => `${n}:${statSync(join(pasta, n)).mtimeMs}`);
    const antes = retrato();
    expect(await chamar('projeto.exportarPacote', { comVideos: true })).toEqual({ ok: true });
    expect(arquivosDe(saida)).toHaveLength(1);
    expect(retrato()).toEqual(antes);
  });

  test('registro de mudanças quebrado (só leitura): { erro } dizendo que o pacote não reabriria, sem arquivo', async () => {
    await abrirProjeto({
      antes: (p) => {
        const db = new DatabaseSync(join(p, 'projeto.sqlite'));
        db.exec(`UPDATE evento SET hash = '${'a'.repeat(64)}' WHERE n = 1`);
        db.close();
      },
    });
    const r = (await chamar('projeto.exportarPacote', { comVideos: false })) as { erro: string };
    expect(r.erro).toMatch(/registro de mudanças deste projeto não confere/);
    expect(arquivosDe(saida)).toEqual([]);
  });
});

describe('projeto.abrirPacote com o trabalho (a volta, contrato 1.5, v1.9)', { timeout: 120_000 }, () => {
  test('exportar sem vídeos e abrir noutra pasta de dados: montado na thread, o mesmo estado e o mesmo último evento, sem vídeos; na mesma pasta, ja-instalado', async () => {
    const idProjeto = await abrirProjeto();
    await chamar('lote.aplicar', { descricao: 'Mudar', operacoes: [{ tipo: 'estado.mudar', alvo: L1, valor: 'analisar' }, { tipo: 'posicao.mudar', alvo: { video: 'E', id: 'C0003' }, valor: 'C' }] });
    const tabelaAntes = await chamar('tabela.obter');
    const ultimo = ultimoEventoDe(idProjeto);
    expect(await chamar('projeto.exportarPacote', { comVideos: false })).toEqual({ ok: true });
    const zip = join(saida, arquivosDe(saida)[0]!);

    // "outro computador": outra pasta de dados, o pacote pelo gancho do Abrir pacote
    registrar({ pacote: zip });
    mudarPreferencia(arquivoPreferencias, 'nome', 'Outra Pessoa');
    eletron.enviados.length = 0;
    expect(await chamar('projeto.abrirPacote')).toEqual({ idProjeto });
    // a conferência e a montagem rodaram na thread dos trabalhos
    expect(progressos().some((p) => p.rotulo === 'Conferindo o banco do pacote')).toBe(true);
    expect(arquivosDe(join(raiz, idProjeto))).not.toContain('trabalho');
    expect(await chamar('projeto.abrir', { idProjeto })).toMatchObject({ somenteLeitura: false, videoDisponivel: { L: false, E: false } });
    expect(await chamar('tabela.obter')).toEqual(tabelaAntes);
    expect(ultimoEventoDe(idProjeto)).toBeGreaterThanOrEqual(ultimo); // a abertura para escrita pode gravar os lotes automáticos
    // no mesmo computador, com o projeto instalado: ja-instalado, nada é restaurado
    expect(await chamar('projeto.abrirPacote')).toEqual({ erro: 'ja-instalado', detalhe: 'Este projeto já está instalado neste computador.', idProjeto });
  });

  test('cancelar a abertura do pacote (tarefa.cancelar na conferência): mensagem de cancelado, não a de espaço livre; nada fica', async () => {
    await abrirProjeto();
    expect(await chamar('projeto.exportarPacote', { comVideos: false })).toEqual({ ok: true });
    const zip = join(saida, arquivosDe(saida)[0]!);
    registrar({ pacote: zip });
    eletron.enviados.length = 0;
    const resposta = chamar('projeto.abrirPacote');
    let p: Progresso | undefined;
    for (let i = 0; i < 20_000 && !p; i++) {
      p = progressos().find((x) => x.rotulo === 'Conferindo o banco do pacote');
      if (!p) await new Promise((r) => setTimeout(r, 1));
    }
    expect(p).toBeDefined();
    expect(await chamar('tarefa.cancelar', { id: p!.id })).toEqual({ ok: true });
    expect(await resposta).toEqual({ erro: 'cancelado', detalhe: 'A abertura do pacote foi cancelada. Nada foi instalado.' });
    expect(arquivosDe(raiz)).toEqual([]);
  });

  test('pacote com o banco trazido mexido: invalido com o motivo em português, sem pasta na raiz', async () => {
    const idProjeto = await abrirProjeto();
    expect(await chamar('projeto.exportarPacote', { comVideos: false })).toEqual({ ok: true });
    const original = join(saida, arquivosDe(saida)[0]!);
    const es = (await lerZip(original)).map((e) => ({ nome: e.nome, dados: e.dados, comprimir: e.metodo === 8 }));
    const banco = join(temporaria(join(tmpdir(), 'sis-pacote-canal-mexido-')), 'trazido.sqlite');
    writeFileSync(banco, es.find((e) => e.nome === 'trabalho/projeto.sqlite')!.dados);
    const db = new DatabaseSync(banco);
    db.exec("UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0004'");
    db.close();
    const mexido = await montarZip(join(dirname(banco), 'mexido.zip'), comEntrada(es, { nome: 'trabalho/projeto.sqlite', dados: readFileSync(banco), comprimir: true }));
    registrar({ pacote: mexido });
    expect(await chamar('projeto.abrirPacote')).toEqual({
      erro: 'invalido',
      detalhe: 'O estado montado a partir da origem difere do banco de trabalho do pacote (1 diferença).',
    });
    expect(arquivosDe(raiz)).toEqual([]);
    void idProjeto;
  });
});

describe('projeto.tamanhoPacote', () => {
  test('sem projeto: SemProjeto; a soma de manifesto, origem e banco, e com vídeos mais os disponíveis', async () => {
    registrar();
    expect(await chamar('projeto.tamanhoPacote')).toEqual({ erro: 'sem-projeto' });
    await expect(chamar('projeto.tamanhoPacote', { comVideos: true })).rejects.toThrow('Pedido inválido.');
    const idProjeto = await abrirProjeto();
    const pasta = join(raiz, idProjeto);
    const tam = (rel: string) => statSync(join(pasta, rel)).size;
    const sem = tam('manifesto.json') + ORIGEM.reduce((s, n) => s + tam(n), 0) + tam('projeto.sqlite');
    expect(await chamar('projeto.tamanhoPacote')).toEqual({ semVideos: sem, comVideos: sem + tam('midia/video-L.mp4') + tam('midia/video-E.mp4') });

    // um vídeo indisponível não entra
    let semE = 0;
    const id2 = await abrirProjeto({ antes: (p) => rmSync(join(p, 'midia', 'video-E.mp4')) });
    const p2 = join(raiz, id2);
    semE = statSync(join(p2, 'manifesto.json')).size + ORIGEM.reduce((s, n) => s + statSync(join(p2, n)).size, 0) + statSync(join(p2, 'projeto.sqlite')).size;
    expect(await chamar('projeto.tamanhoPacote')).toEqual({ semVideos: semE, comVideos: semE + statSync(join(p2, 'midia', 'video-L.mp4')).size });
  });
});
