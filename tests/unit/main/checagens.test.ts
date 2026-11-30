import { spawn, type ChildProcess } from 'node:child_process';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, closeSync, writeSync, rmSync, statSync, truncateSync, utimesSync, writeFileSync,
} from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { criarBackup } from '../../../src/main/backup/backups';
import { abrirBanco } from '../../../src/main/db/abrir';
import { caminhoDaMidia, limparRegistro } from '../../../src/main/midia-registro';
import {
  classificarErroAbertura, conferirCadeia, conferirOrigem, conferirVideos, gravarInstalacao, lerInstalacao, MENSAGEM_CADEIA, MENSAGEM_NUVEM, MENSAGEM_ORIGEM, videoInstalado,
} from '../../../src/main/projeto/checagens';
import { instalarPacote } from '../../../src/main/projeto/pacote';
import { abrirProjeto, fecharProjeto, type ProjetoAberto } from '../../../src/main/projeto/projetos';
import { ARQUIVO_TRAVA, MENSAGEM_OUTRA_MAQUINA } from '../../../src/main/projeto/trava';
import { Manifesto } from '../../../src/origem/manifesto';
import { limparAjuda, pacoteFicticio } from './ajuda-pacote';

// Checagens ao abrir (contrato 1.8, v1.6), na ordem: manifesto, nuvem, trava, banco (ausente, não abre), user_version,
// quick_check, cadeia de hash, SHA-256 da origem, vídeos. Projeto fictício instalado por instalarPacote numa pasta
// temporária e copiado para cada teste.

const base = mkdtempSync(join(tmpdir(), 'sis-checagens-'));
const raiz = join(base, 'projetos');
let id = '';
const abertos: ProjetoAberto[] = [];
const filhos: ChildProcess[] = [];

beforeAll(async () => {
  const zip = await pacoteFicticio(join(base, 'pacote.zip'));
  const r = await instalarPacote(zip, raiz);
  if (!('idProjeto' in r)) throw new Error(r.detalhe);
  id = r.idProjeto;
}, 60_000);

afterEach(async () => {
  for (const p of abertos.splice(0)) {
    fecharProjeto(p);
    await p.conferenciaVideos;
  }
  for (const f of filhos.splice(0)) f.kill();
  limparRegistro();
});

afterAll(() => {
  rmSync(base, { recursive: true, force: true });
  limparAjuda();
});

/** Cópia do projeto instalado numa raiz nova (dentro de `sub`, para a pasta de nuvem). */
function copia(sub = ''): { raiz: string; dir: string } {
  const outra = join(mkdtempSync(join(base, 'copia-')), sub, 'projetos');
  const dir = join(outra, id);
  cpSync(join(raiz, id), dir, { recursive: true });
  // a cópia não guarda a data dos arquivos com a precisão do NTFS: instalacao.json volta a valer para a cópia, como
  // se ela tivesse sido instalada ali
  gravarInstalacao(dir, { formato: 1, videos: { L: videoInstalado(dir, 'L'), E: videoInstalado(dir, 'E') } });
  return { raiz: outra, dir };
}

function abrir(r: string): ProjetoAberto {
  const p = abrirProjeto(r, id);
  if ('erro' in p) throw new Error(`esperava abrir: ${p.erro}`);
  abertos.push(p);
  return p;
}

/** Tudo o que está na pasta: caminho relativo, tamanho e data (para provar que só leitura não grava nada). */
function retrato(dir: string): string[] {
  const linhas: string[] = [];
  const andar = (d: string) => {
    for (const n of readdirSync(d, { withFileTypes: true })) {
      const c = join(d, n.name);
      if (n.isDirectory()) andar(c);
      else {
        const s = statSync(c);
        linhas.push(`${relative(dir, c)}|${s.size}|${s.mtimeMs}`);
      }
    }
  };
  andar(dir);
  return linhas.sort();
}

function filhoVivo(): number {
  const f = spawn(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { stdio: 'ignore' });
  filhos.push(f);
  return f.pid!;
}

const manifesto = (dir: string) => Manifesto.parse(JSON.parse(readFileSync(join(dir, 'manifesto.json'), 'utf8')));
const travaDeOutraMaquina = () => ({ formato: 1, pid: 4242, maquina: 'outro-computador', criadaEm: new Date().toISOString(), renovadaEm: new Date().toISOString() });

/** Um backup manual do projeto (aberto para escrita e fechado de novo). */
async function comBackup(r: string): Promise<string> {
  const p = abrirProjeto(r, id);
  if ('erro' in p) throw new Error(p.erro);
  try {
    return (await criarBackup(p.banco, p.pasta, 'manual')).info.id;
  } finally {
    fecharProjeto(p);
    await p.conferenciaVideos;
  }
}

const idsDosBackups = (r: ReturnType<typeof abrirProjeto>) => ('backups' in r && r.backups ? r.backups : []).map((b) => b.id);

const semConsole = <T>(fn: () => T): T => {
  const e = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    return fn();
  } finally {
    e.mockRestore();
  }
};

describe('abrir para escrita', { timeout: 60_000 }, () => {
  test('passa por tudo: escrita, trava com o nosso pid, vídeos conferidos pela data, sem nada em segundo plano; fechar solta a trava', async () => {
    // a instalação grava instalacao.json com o tamanho e a data dos vídeos instalados (contrato 1.6)
    const instalado = join(raiz, id);
    const s = (v: string) => statSync(join(instalado, 'midia', `video-${v}.mp4`));
    expect(lerInstalacao(instalado)).toEqual({ formato: 1, videos: { L: { bytes: s('L').size, mtimeMs: s('L').mtimeMs }, E: { bytes: s('E').size, mtimeMs: s('E').mtimeMs } } });
    const { raiz: r, dir } = copia();
    const p = abrir(r);
    expect(p.somenteLeitura).toBe(false);
    expect(p.motivo).toBeUndefined();
    expect(p.backups).toBeUndefined();
    expect(p.videoDisponivel).toEqual({ L: true, E: true });
    expect(p.trava).not.toBeNull();
    expect(JSON.parse(readFileSync(join(dir, ARQUIVO_TRAVA), 'utf8'))).toMatchObject({ formato: 1, pid: process.pid, maquina: hostname() });
    expect(await p.conferenciaVideos).toEqual([]);
    expect(p.banco.pragma('busy_timeout')).toBe(5000); // a espera menor é só durante as checagens
    p.banco.exec('CREATE TABLE prova_escrita (x)');
    fecharProjeto(p);
    expect(existsSync(join(dir, ARQUIVO_TRAVA))).toBe(false);
  });
});

describe('(a) manifesto', { timeout: 60_000 }, () => {
  test('ausente, ilegível, fora do esquema ou de outro projeto: manifesto-invalido, sem backups (restaurar não conserta o manifesto)', async () => {
    const { raiz: r, dir } = copia();
    await comBackup(r);
    const arq = join(dir, 'manifesto.json');
    const m = JSON.parse(readFileSync(arq, 'utf8')) as Record<string, unknown>;
    for (const ruim of ['{', JSON.stringify({ ...m, extra: 1 }), JSON.stringify({ ...m, idProjeto: 'outro-projeto-1' }), null]) {
      if (ruim === null) rmSync(arq);
      else writeFileSync(arq, ruim);
      const res = semConsole(() => abrirProjeto(r, id));
      expect(res).toEqual({ erro: 'manifesto-invalido', detalhe: expect.any(String) });
    }
    expect(existsSync(join(dir, ARQUIVO_TRAVA))).toBe(false);
  });

  test('manifesto que existe mas não se lê (erro diferente de ENOENT): sem-acesso, nunca manifesto-invalido', () => {
    const { raiz: r, dir } = copia();
    const arq = join(dir, 'manifesto.json');
    rmSync(arq);
    mkdirSync(arq); // ler uma pasta dá EISDIR: um erro de leitura que não é "arquivo ausente"
    const res = semConsole(() => abrirProjeto(r, id));
    expect(res).toMatchObject({ erro: 'sem-acesso' });
    expect(res).not.toHaveProperty('backups');
    expect(existsSync(join(dir, ARQUIVO_TRAVA))).toBe(false);
  });
});

describe('(b) pasta em nuvem', { timeout: 60_000 }, () => {
  test('só leitura com a explicação; nada novo na pasta (nem trava, nem instalacao.json) e o banco não grava', async () => {
    const { raiz: r, dir } = copia('OneDrive');
    rmSync(join(dir, 'instalacao.json'));
    const antes = retrato(dir);
    const p = abrir(r);
    expect(p.somenteLeitura).toBe(true);
    expect(p.motivo).toBe(MENSAGEM_NUVEM);
    expect(p.trava).toBeNull();
    expect(p.videoDisponivel).toEqual({ L: true, E: true });
    expect(await p.conferenciaVideos).toEqual([]);
    expect(() => p.banco.exec("UPDATE comentario SET texto = texto WHERE id = 'C0001'")).toThrow();
    fecharProjeto(p);
    expect(retrato(dir)).toEqual(antes);
  });

  test('com sobra de restauração pendente: sem-acesso, sem mexer em nada (só leitura nunca resolve a sobra)', () => {
    const { raiz: r, dir } = copia('Dropbox');
    writeFileSync(join(dir, 'projeto.sqlite.restaurando'), 'x');
    const antes = retrato(dir);
    expect(semConsole(() => abrirProjeto(r, id))).toMatchObject({ erro: 'sem-acesso' });
    expect(retrato(dir)).toEqual(antes);
  });
});

describe('(c) trava', { timeout: 60_000 }, () => {
  test('trava viva desta máquina com o pid de um processo filho vivo: em-uso, e a recuperação de restauração não roda', () => {
    const { raiz: r, dir } = copia();
    const trava = { formato: 1, pid: filhoVivo(), maquina: hostname(), criadaEm: new Date().toISOString(), renovadaEm: new Date().toISOString() };
    writeFileSync(join(dir, ARQUIVO_TRAVA), JSON.stringify(trava));
    writeFileSync(join(dir, 'projeto.sqlite.restaurando'), 'x');
    const antes = retrato(dir);
    expect(semConsole(() => abrirProjeto(r, id))).toMatchObject({ erro: 'em-uso' });
    expect(retrato(dir)).toEqual(antes);
  });

  test('trava viva de outra máquina: só leitura, com o motivo, sem trocar a trava nem gravar nada', async () => {
    const { raiz: r, dir } = copia();
    writeFileSync(join(dir, ARQUIVO_TRAVA), JSON.stringify(travaDeOutraMaquina()));
    rmSync(join(dir, 'instalacao.json'));
    const antes = retrato(dir);
    const p = abrir(r);
    expect(p).toMatchObject({ somenteLeitura: true, motivo: MENSAGEM_OUTRA_MAQUINA, trava: null, videoDisponivel: { L: true, E: true } });
    expect(await p.conferenciaVideos).toEqual([]);
    fecharProjeto(p);
    expect(retrato(dir)).toEqual(antes);
  });

  test('trava velha (pid morto desta máquina) não impede: abre para escrita com a nossa', () => {
    const { raiz: r, dir } = copia();
    writeFileSync(join(dir, ARQUIVO_TRAVA), JSON.stringify({ formato: 1, pid: 999_999_999, maquina: hostname(), criadaEm: '2026-11-28T10:00:00.000Z', renovadaEm: new Date().toISOString() }));
    const p = abrir(r);
    expect(p.somenteLeitura).toBe(false);
    expect(JSON.parse(readFileSync(join(dir, ARQUIVO_TRAVA), 'utf8')).pid).toBe(process.pid);
  });
});

describe('(d) banco ausente ou que não abre', { timeout: 60_000 }, () => {
  test('banco apagado com backups na pasta: banco-ausente com a lista', async () => {
    const { raiz: r, dir } = copia();
    const idBackup = await comBackup(r);
    rmSync(join(dir, 'projeto.sqlite'));
    const res = semConsole(() => abrirProjeto(r, id));
    expect(res).toMatchObject({ erro: 'banco-ausente' });
    expect(idsDosBackups(res)).toEqual([idBackup]);
    expect(existsSync(join(dir, ARQUIVO_TRAVA))).toBe(false);
  });

  test('banco aberto por outra conexão com BEGIN EXCLUSIVE, sem trava: em-uso em menos de 8 s', () => {
    const { raiz: r, dir } = copia();
    const outra = new DatabaseSync(join(dir, 'projeto.sqlite'));
    try {
      outra.exec('BEGIN EXCLUSIVE');
      const t0 = Date.now();
      expect(semConsole(() => abrirProjeto(r, id))).toMatchObject({ erro: 'em-uso' });
      // a espera pedida é 3 s, e no Windows ela passa ~1,5× disso (~4,8 s medidos): 8 s dá folga para a máquina carregada
      expect(Date.now() - t0).toBeLessThan(8000);
      outra.exec('ROLLBACK');
    } finally {
      outra.close();
    }
    expect(existsSync(join(dir, ARQUIVO_TRAVA))).toBe(false);
  });

  test('arquivo do banco truncado pela metade: banco-danificado com a lista de backups', async () => {
    const { raiz: r, dir } = copia();
    const idBackup = await comBackup(r);
    const arq = join(dir, 'projeto.sqlite');
    truncateSync(arq, Math.floor(statSync(arq).size / 2));
    const res = semConsole(() => abrirProjeto(r, id));
    expect(res).toMatchObject({ erro: 'banco-danificado' });
    expect(idsDosBackups(res)).toEqual([idBackup]);
    expect(existsSync(join(dir, ARQUIVO_TRAVA))).toBe(false);
  });

  test('arquivo que não é banco: banco-danificado', () => {
    const { raiz: r, dir } = copia();
    writeFileSync(join(dir, 'projeto.sqlite'), Buffer.alloc(8192, 7));
    expect(semConsole(() => abrirProjeto(r, id))).toMatchObject({ erro: 'banco-danificado', backups: [] });
  });
});

describe('classificarErroAbertura', () => {
  const sqlite = (errcode: number, message = 'x') => Object.assign(new Error(message), { code: 'ERR_SQLITE_ERROR', errcode });
  const comCodigo = (code: string) => Object.assign(new Error('x'), { code });
  test('códigos de sistema e do SQLite (pelo nome ou pelo número)', () => {
    expect(['SQLITE_CANTOPEN', 'SQLITE_IOERR', 'EACCES', 'EPERM', 'EBUSY'].map((c) => classificarErroAbertura(comCodigo(c)))).toEqual(Array(5).fill('sem-acesso'));
    expect([14, 10, 266, 3].map((c) => classificarErroAbertura(sqlite(c)))).toEqual(Array(4).fill('sem-acesso'));
    expect(['SQLITE_CORRUPT', 'SQLITE_NOTADB'].map((c) => classificarErroAbertura(comCodigo(c)))).toEqual(['banco-danificado', 'banco-danificado']);
    expect([11, 267, 26].map((c) => classificarErroAbertura(sqlite(c)))).toEqual(Array(3).fill('banco-danificado'));
    expect(['SQLITE_BUSY', 'SQLITE_LOCKED'].map((c) => classificarErroAbertura(comCodigo(c)))).toEqual(['em-uso', 'em-uso']);
    expect([5, 6, 517].map((c) => classificarErroAbertura(sqlite(c)))).toEqual(Array(3).fill('em-uso'));
    expect(classificarErroAbertura(new Error('database is locked'))).toBe('em-uso');
  });
  test('diário quente que a conexão só de leitura não desfaz (READONLY_ROLLBACK): em-uso, nunca danificado', () => {
    expect(classificarErroAbertura(sqlite(776))).toBe('em-uso');
  });
  test('o que não se sabe (disco cheio, erro sem código) nunca vira danificado: sem-acesso', () => {
    expect(classificarErroAbertura(sqlite(13))).toBe('sem-acesso');
    expect(classificarErroAbertura(new Error('x'))).toBe('sem-acesso');
    expect(classificarErroAbertura('texto')).toBe('sem-acesso');
  });
});

describe('(e) e (f) versão e quick_check', { timeout: 60_000 }, () => {
  test('user_version = 3 (maior que a v2): versao-nova, sem trava', () => {
    const { raiz: r, dir } = copia();
    const db = new DatabaseSync(join(dir, 'projeto.sqlite'));
    db.exec('PRAGMA user_version = 3');
    db.close();
    expect(semConsole(() => abrirProjeto(r, id))).toMatchObject({ erro: 'versao-nova' });
    expect(existsSync(join(dir, ARQUIVO_TRAVA))).toBe(false);
  });

  test('página do índice estragada (quick_check diferente de ok): banco-danificado', () => {
    const { raiz: r, dir } = copia();
    const arq = join(dir, 'projeto.sqlite');
    const db = new DatabaseSync(arq);
    const { pg } = db.prepare("SELECT rootpage AS pg FROM sqlite_schema WHERE type = 'index' AND tbl_name = 'aplicacao' LIMIT 1").get() as { pg: number };
    const tamanho = Number((db.prepare('PRAGMA page_size').get() as { page_size: number }).page_size);
    db.close();
    // lixo no cabeçalho da página raiz de um índice: o cabeçalho do arquivo continua bom
    const fd = openSync(arq, 'r+');
    writeSync(fd, Buffer.alloc(16, 0xee), 0, 16, (pg - 1) * tamanho);
    closeSync(fd);
    expect(semConsole(() => abrirProjeto(r, id))).toMatchObject({ erro: 'banco-danificado', backups: [] });
  });
});

describe('(g) cadeia de hash', { timeout: 60_000 }, () => {
  test('conferirCadeia: ok no projeto novo; hash alterado, hash_anterior trocado e n com buraco apontam o evento', () => {
    const { dir } = copia();
    const arq = join(dir, 'projeto.sqlite');
    const b = abrirBanco(arq);
    try {
      expect(conferirCadeia(b)).toEqual({ ok: true });
      b.exec("INSERT INTO lote (n, autor, criado_em, descricao, desfazivel) VALUES (2, 'x', '2026-11-28T10:00:00.000Z', 'x', 0)");
      const h1 = (b.prepare('SELECT hash FROM evento WHERE n = 1').get() as { hash: string }).hash;
      b.prepare("INSERT INTO evento (n, lote, classe, tipo, versao, alvo, antes, depois, motivo, hash_anterior, hash) VALUES (3, 2, 'registro', 't', 1, '', '', '', '', ?, ?)").run(h1, 'f'.repeat(64));
      expect(conferirCadeia(b)).toEqual({ ok: false, evento: 3 });
    } finally {
      b.fechar();
    }
  });

  test('um evento.hash alterado por fora: só leitura com o motivo da cadeia e os backups; nada gravado na pasta', async () => {
    const { raiz: r, dir } = copia();
    const idBackup = await comBackup(r);
    const db = new DatabaseSync(join(dir, 'projeto.sqlite'));
    db.exec(`UPDATE evento SET hash = '${'a'.repeat(64)}' WHERE n = 1`);
    db.close();
    const antes = retrato(dir);
    const p = abrir(r);
    expect(p.somenteLeitura).toBe(true);
    expect(p.motivo).toBe(MENSAGEM_CADEIA);
    expect(p.trava).toBeNull();
    expect(p.backups?.map((x) => x.id)).toEqual([idBackup]);
    expect(() => p.banco.exec("UPDATE comentario SET texto = texto WHERE id = 'C0001'")).toThrow();
    await p.conferenciaVideos;
    fecharProjeto(p);
    expect(retrato(dir)).toEqual(antes);
  });
});

describe('(h) origem', { timeout: 60_000 }, () => {
  test('um byte mudado em origem/codigos.json: só leitura, e conferirOrigem aponta o arquivo', () => {
    const { raiz: r, dir } = copia();
    const arq = join(dir, 'origem', 'codigos.json');
    const bytes = readFileSync(arq);
    bytes[10] = bytes[10] === 0x20 ? 0x09 : 0x20;
    writeFileSync(arq, bytes);
    expect(conferirOrigem(dir, manifesto(dir))).toEqual(['codigos.json']);
    const p = abrir(r);
    expect(p).toMatchObject({ somenteLeitura: true, motivo: MENSAGEM_ORIGEM, trava: null });
    expect(p.backups).toBeUndefined();
    expect(existsSync(join(dir, ARQUIVO_TRAVA))).toBe(false);
  });

  test('arquivo de origem ausente também diverge; a origem intacta não', () => {
    const { dir } = copia();
    expect(conferirOrigem(dir, manifesto(dir))).toEqual([]);
    rmSync(join(dir, 'origem', 'livro-de-codigos.md'));
    expect(conferirOrigem(dir, manifesto(dir))).toEqual(['livro-de-codigos.md']);
  });
});

describe('(i) vídeos', { timeout: 60_000 }, () => {
  test('tamanho diferente do manifesto: indisponível e fora do registro de mídia', async () => {
    const { raiz: r, dir } = copia();
    writeFileSync(join(dir, 'midia', 'video-E.mp4'), 'curto');
    const p = abrir(r);
    expect(p.videoDisponivel).toEqual({ L: true, E: false });
    expect(caminhoDaMidia('E')).toBeUndefined();
    expect(await p.conferenciaVideos).toEqual([]);
  });

  test('só a data mudada (utimesSync): disponível, conferido em segundo plano, e instalacao.json fica com a data nova', async () => {
    const { raiz: r, dir } = copia();
    const video = join(dir, 'midia', 'video-L.mp4');
    utimesSync(video, new Date(2026, 0, 2), new Date(2026, 0, 2));
    expect(conferirVideos(dir, manifesto(dir), { escrever: false })).toEqual({ disponivel: { L: true, E: true }, conferirDepois: ['L'] });
    const p = abrir(r);
    expect(p.videoDisponivel).toEqual({ L: true, E: true });
    expect(caminhoDaMidia('L')).toBe(video);
    expect(await p.conferenciaVideos).toEqual([]);
    expect(lerInstalacao(dir)?.videos.L).toEqual({ bytes: statSync(video).size, mtimeMs: statSync(video).mtimeMs });
    expect(p.videoDisponivel.L).toBe(true);
  });

  test('mesmo tamanho, data e conteúdo mudados: o segundo plano desliga o vídeo, tira do registro e não grava instalacao.json', async () => {
    const { raiz: r, dir } = copia();
    const video = join(dir, 'midia', 'video-E.mp4');
    const bytes = readFileSync(video);
    bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 0xff;
    writeFileSync(video, bytes);
    const instalacaoAntes = readFileSync(join(dir, 'instalacao.json'), 'utf8');
    const p = abrir(r);
    expect(p.videoDisponivel).toEqual({ L: true, E: true });
    expect(await p.conferenciaVideos).toEqual(['E']);
    expect(p.videoDisponivel).toEqual({ L: true, E: false });
    expect(caminhoDaMidia('E')).toBeUndefined();
    expect(caminhoDaMidia('L')).toBeDefined();
    expect(readFileSync(join(dir, 'instalacao.json'), 'utf8')).toBe(instalacaoAntes);
  });

  test('projeto sem instalacao.json (instalado antes da v1.6): criado ao abrir para escrita, com os vídeos que conferem', async () => {
    const { raiz: r, dir } = copia();
    rmSync(join(dir, 'instalacao.json'));
    writeFileSync(join(dir, 'midia', 'video-E.mp4'), 'curto');
    const p = abrir(r);
    expect(existsSync(join(dir, 'instalacao.json'))).toBe(true);
    expect(p.videoDisponivel).toEqual({ L: true, E: false });
    expect(await p.conferenciaVideos).toEqual([]);
    const video = join(dir, 'midia', 'video-L.mp4');
    expect(lerInstalacao(dir)).toEqual({ formato: 1, videos: { L: { bytes: statSync(video).size, mtimeMs: statSync(video).mtimeMs }, E: null } });
  });

  test('instalacao.json ilegível vale como ausente; conferirVideos sem escrever não cria nada', () => {
    const { dir } = copia();
    writeFileSync(join(dir, 'instalacao.json'), '{');
    expect(lerInstalacao(dir)).toBeNull();
    expect(conferirVideos(dir, manifesto(dir), { escrever: false })).toEqual({ disponivel: { L: true, E: true }, conferirDepois: ['L', 'E'] });
    expect(readFileSync(join(dir, 'instalacao.json'), 'utf8')).toBe('{');
  });

  test('fechar o projeto no meio da conferência em segundo plano: não grava instalacao.json nem mexe no registro', async () => {
    const { raiz: r, dir } = copia();
    rmSync(join(dir, 'instalacao.json'));
    const p = abrirProjeto(r, id);
    if ('erro' in p) throw new Error(p.erro);
    const criado = readFileSync(join(dir, 'instalacao.json'), 'utf8');
    fecharProjeto(p);
    await p.conferenciaVideos;
    expect(readFileSync(join(dir, 'instalacao.json'), 'utf8')).toBe(criado);
    expect(caminhoDaMidia('L')).toBeUndefined();
  });
});
