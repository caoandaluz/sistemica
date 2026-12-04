import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { lerMarca } from '../../../src/exportar/modelo';
import { abrirBanco, copiaInstantanea } from '../../../src/main/db/abrir';
import { aplicarLote } from '../../../src/main/db/motor';
import { compararBancos } from '../../../src/main/db/reconstruir';
import { conferirCadeia } from '../../../src/main/projeto/checagens';
import { montarPacoteDoProjeto } from '../../../src/main/projeto/exportarPacote';
import { montarTrazidoNaThread } from '../../../src/main/projeto/bancoTrazido-na-thread';
import { instalarPacote, varrerInstalacoes } from '../../../src/main/projeto/pacote';
import { configurarTrabalhos } from '../../../src/main/trabalho/fila';
import { abrirProjeto, fecharProjeto } from '../../../src/main/projeto/projetos';
import { lerZip } from '../../apoio/ler-zip';
import {
  arvore, comEntrada, comManifesto, declararTamanho, entradasDoProjeto, limparAjuda, manifestoDe, montarZip, pacoteFicticio,
  projetoFicticio, trocarNome, type EntradaZip,
} from './ajuda-pacote';
import { bootDoTrabalhador } from './boot-trabalhador';
import { contexto, refazerCadeia } from './projeto-teste';

const AQUI = dirname(fileURLToPath(import.meta.url));

const MiB = 1024 * 1024;
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const temporarias: string[] = [];
const novaBase = (prefixo = 'sis-pacote-') => {
  const p = mkdtempSync(join(tmpdir(), prefixo));
  temporarias.push(p);
  return p;
};

let idFicticio = '';
let zipFicticio = '';

beforeAll(async () => {
  idFicticio = (JSON.parse(readFileSync(join(projetoFicticio(), 'manifesto.json'), 'utf8')) as { idProjeto: string }).idProjeto;
  zipFicticio = await pacoteFicticio(join(novaBase(), 'Sistemica-pacote.zip'));
}, 60_000);

afterAll(() => {
  for (const p of temporarias) rmSync(p, { recursive: true, force: true });
  limparAjuda();
});

const ORIGEM = [
  'codigos.json', 'corpus_comentarios.csv', 'grupos-verificar.json', 'livro-de-codigos.md', 'mapa-dos-videos.json', 'mestre.csv',
  'mestre.jsonl', 'momentos-nao-casados.json', 'transcricao-E.json', 'transcricao-L.json',
];

describe('instalarPacote', { timeout: 60_000 }, () => {
  test('instala o pacote fictício: pasta final, banco criado, evento 1', async () => {
    const base = novaBase();
    const raiz = join(base, 'projetos');
    const r = await instalarPacote(zipFicticio, raiz);
    expect(r).toEqual({ idProjeto: idFicticio });

    expect(readdirSync(raiz)).toEqual([idFicticio]);
    expect(arvore(join(raiz, idFicticio))).toEqual(
      ['instalacao.json', 'manifesto.json', 'midia', 'midia/video-E.mp4', 'midia/video-L.mp4', 'origem', ...ORIGEM.map((n) => `origem/${n}`), 'projeto.sqlite'].sort(),
    );
    // contrato 1.6 (v1.6): tamanho e data dos vídeos instalados
    const video = (v: string) => statSync(join(raiz, idFicticio, 'midia', `video-${v}.mp4`));
    expect(JSON.parse(readFileSync(join(raiz, idFicticio, 'instalacao.json'), 'utf8'))).toEqual({
      formato: 1, videos: { L: { bytes: video('L').size, mtimeMs: video('L').mtimeMs }, E: { bytes: video('E').size, mtimeMs: video('E').mtimeMs } },
    });
    for (const n of ORIGEM)
      expect(sha(readFileSync(join(raiz, idFicticio, 'origem', n)))).toBe(sha(readFileSync(join(projetoFicticio(), 'origem', n))));
    expect(readFileSync(join(raiz, idFicticio, 'manifesto.json'))).toEqual(readFileSync(join(projetoFicticio(), 'manifesto.json')));

    const b = abrirBanco(join(raiz, idFicticio, 'projeto.sqlite'), { somenteLeitura: true });
    try {
      expect(b.prepare('SELECT n, tipo, alvo FROM evento').all()).toEqual([{ n: 1, tipo: 'projeto.criar', alvo: idFicticio }]);
      expect((b.prepare('SELECT count(*) n FROM comentario').get() as { n: number }).n).toBe(50);
    } finally {
      b.fechar();
    }
  });

  test('mesmo idProjeto de novo: ja-instalado, nada muda', async () => {
    const raiz = join(novaBase(), 'projetos');
    expect(await instalarPacote(zipFicticio, raiz)).toEqual({ idProjeto: idFicticio });
    const banco = join(raiz, idFicticio, 'projeto.sqlite');
    const antes = { arvore: arvore(raiz), sha: sha(readFileSync(banco)), mtime: statSync(banco).mtimeMs };

    const r = await instalarPacote(zipFicticio, raiz);
    expect(r).toEqual({ erro: 'ja-instalado', detalhe: 'Este projeto já está instalado neste computador.', idProjeto: idFicticio });
    expect({ arvore: arvore(raiz), sha: sha(readFileSync(banco)), mtime: statSync(banco).mtimeMs }).toEqual(antes);
  });

  test('duas instalações ao mesmo tempo: uma instala, a outra é ja-instalado', async () => {
    const raiz = join(novaBase(), 'projetos');
    const rs = await Promise.all([instalarPacote(zipFicticio, raiz), instalarPacote(zipFicticio, raiz)]);
    expect(rs).toEqual([{ idProjeto: idFicticio }, expect.objectContaining({ erro: 'ja-instalado' })]);
    expect(readdirSync(raiz)).toEqual([idFicticio]);
  });

  test('caminho de destino com acento e apóstrofo', async () => {
    const base = novaBase();
    const zip = join(base, "Pacotes D'Ávila – ção", 'pacote com espaço.zip');
    await montarZip(zip, entradasDoProjeto());
    const raiz = join(base, "Dados D'Ávila – ção", 'projetos');
    expect(await instalarPacote(zip, raiz)).toEqual({ idProjeto: idFicticio });
    expect(existsSync(join(raiz, idFicticio, 'projeto.sqlite'))).toBe(true);
  });

  test('pacote sem os vídeos instala (o projeto abre sem vídeo)', async () => {
    const base = novaBase();
    const zip = await montarZip(join(base, 'p.zip'), entradasDoProjeto().filter((e) => !e.nome.startsWith('midia/')));
    const raiz = join(base, 'projetos');
    expect(await instalarPacote(zip, raiz)).toEqual({ idProjeto: idFicticio });
    expect(arvore(join(raiz, idFicticio, 'midia'))).toEqual([]);
  });
});

/** Casos malformados: cada um monta o zip (e o ajusta nos bytes, quando o yazl não aceita o nome). */
const casos: Record<string, (zip: string) => Promise<void>> = {
  'entrada ../fora.txt': async (zip) => {
    await montarZip(zip, [...entradasDoProjeto(), { nome: 'xx/fora.txt', dados: Buffer.from('fora'), comprimir: false }]);
    trocarNome(zip, 'xx/fora.txt', '../fora.txt');
  },
  'entrada /abs.txt': async (zip) => {
    await montarZip(zip, [...entradasDoProjeto(), { nome: 'Xabs-sistemica.txt', dados: Buffer.from('abs'), comprimir: false }]);
    trocarNome(zip, 'Xabs-sistemica.txt', '/abs-sistemica.txt');
  },
  'entrada C:/x.txt': async (zip) => {
    await montarZip(zip, [...entradasDoProjeto(), { nome: 'CX/x-sistemica.txt', dados: Buffer.from('x'), comprimir: false }]);
    trocarNome(zip, 'CX/x-sistemica.txt', 'C:/x-sistemica.txt');
  },
  'entrada origem/desconhecido.json': async (zip) => {
    await montarZip(zip, [...entradasDoProjeto(), { nome: 'origem/desconhecido.json', dados: Buffer.from('{}') }]);
  },
  'midia/video-X.mp4': async (zip) => {
    await montarZip(zip, [...entradasDoProjeto(), { nome: 'midia/video-X.mp4', dados: Buffer.from('não é vídeo') }]);
  },
  '10.000 entradas': async (zip) => {
    const extras: EntradaZip[] = Array.from({ length: 10_000 }, (_, i) => ({ nome: `extra/${i}.txt`, dados: Buffer.from(String(i)) }));
    await montarZip(zip, [...entradasDoProjeto(), ...extras]);
  },
  'arquivo de origem com 65 MiB': async (zip) => {
    // o manifesto confere com o arquivo grande: só o teto de 64 MiB recusa
    const grande = Buffer.alloc(65 * MiB);
    const m = manifestoDe(entradasDoProjeto());
    m.origem['livro-de-codigos.md'] = { sha256: sha(grande), bytes: grande.length };
    await montarZip(zip, comEntrada(comManifesto(entradasDoProjeto(), m), { nome: 'origem/livro-de-codigos.md', dados: grande }));
  },
  'SHA-256 do mestre.jsonl divergente': async (zip) => {
    const m = manifestoDe(entradasDoProjeto());
    m.origem['mestre.jsonl'] = { ...m.origem['mestre.jsonl']!, sha256: '0'.repeat(64) };
    await montarZip(zip, comManifesto(entradasDoProjeto(), m));
  },
  'manifesto com campo a mais': async (zip) => {
    await montarZip(zip, comManifesto(entradasDoProjeto(), { ...manifestoDe(entradasDoProjeto()), titulo: 'a mais' }));
  },
  'sem manifesto': async (zip) => {
    await montarZip(zip, entradasDoProjeto().filter((e) => e.nome !== 'manifesto.json'));
  },
  // além da lista do plano (Review Focus 5 e lista fechada)
  'entrada maior que o declarado (65 MiB de zeros declarados com o tamanho do manifesto)': async (zip) => {
    const entradas = entradasDoProjeto();
    const declarado = manifestoDe(entradas).origem['livro-de-codigos.md']!.bytes;
    await montarZip(zip, comEntrada(entradas, { nome: 'origem/livro-de-codigos.md', dados: Buffer.alloc(65 * MiB) }));
    declararTamanho(zip, 'origem/livro-de-codigos.md', declarado);
  },
  'entrada com barra invertida': async (zip) => {
    await montarZip(zip, [...entradasDoProjeto(), { nome: 'origemXextra.txt', dados: Buffer.from('x'), comprimir: false }]);
    trocarNome(zip, 'origemXextra.txt', 'origem\\extra.txt');
  },
  'entrada repetida': async (zip) => {
    await montarZip(zip, [...entradasDoProjeto(), { nome: 'origem/mestre.csv', dados: Buffer.from('outra') }]);
  },
  // a regra comum da lista (zip-seguro.ts, [I7]): duas entradas iguais sem diferenciar maiúsculas
  'entradas iguais sem diferenciar maiúsculas': async (zip) => {
    await montarZip(zip, [...entradasDoProjeto(), { nome: 'origem/MESTRE.csv', dados: Buffer.from('outra') }]);
  },
  'pasta fora da lista': async (zip) => {
    await montarZip(zip, [...entradasDoProjeto(), { nome: 'backups/', pasta: true }]);
  },
  'arquivo de origem faltando': async (zip) => {
    await montarZip(zip, entradasDoProjeto().filter((e) => e.nome !== 'origem/grupos-verificar.json'));
  },
  'vídeo com SHA-256 divergente': async (zip) => {
    const e = entradasDoProjeto();
    const video = e.find((x) => x.nome === 'midia/video-E.mp4') as { dados: Buffer };
    const alterado = Buffer.from(video.dados);
    alterado.writeUInt8(alterado.readUInt8(alterado.length - 1) ^ 0xff, alterado.length - 1);
    await montarZip(zip, comEntrada(e, { nome: 'midia/video-E.mp4', dados: alterado, comprimir: false }));
  },
  'origem que não cria o banco (mestre.jsonl ilegível, manifesto conferindo)': async (zip) => {
    const ruim = Buffer.from('{ isto não é json\n');
    const m = manifestoDe(entradasDoProjeto());
    m.origem['mestre.jsonl'] = { sha256: sha(ruim), bytes: ruim.length };
    await montarZip(zip, comEntrada(comManifesto(entradasDoProjeto(), m), { nome: 'origem/mestre.jsonl', dados: ruim }));
  },
  'não é zip': async (zip) => {
    mkdirSync(dirname(zip), { recursive: true });
    writeFileSync(zip, 'isto não é um zip');
  },
};

/** Por que cada caso é recusado (o detalhe precisa apontar o motivo certo, não um efeito colateral). */
const MOTIVO: Record<keyof typeof casos, RegExp> = {
  'entrada ../fora.txt': /\.\.\/fora\.txt/,
  'entrada /abs.txt': /\/abs-sistemica\.txt/,
  'entrada C:/x.txt': /C:\/x-sistemica\.txt/,
  'entrada origem/desconhecido.json': /fora da lista.*desconhecido\.json/,
  'midia/video-X.mp4': /fora da lista.*video-X\.mp4/,
  '10.000 entradas': /10013 entradas; o máximo é 64/,
  'arquivo de origem com 65 MiB': /livro-de-codigos\.md passa do teto de 64 MiB/,
  'SHA-256 do mestre.jsonl divergente': /mestre\.jsonl não confere com o manifesto/,
  'manifesto com campo a mais': /manifesto\.json fora do formato/,
  'sem manifesto': /não tem manifesto/,
  'entrada maior que o declarado (65 MiB de zeros declarados com o tamanho do manifesto)': /livro-de-codigos\.md (é maior|ilegível)/,
  'entrada com barra invertida': /origem\\extra\.txt/,
  'entrada repetida': /repetida.*mestre\.csv/,
  'entradas iguais sem diferenciar maiúsculas': /mesmo nome a menos de maiúsculas: "origem\/mestre\.csv" e "origem\/MESTRE\.csv"/,
  'pasta fora da lista': /Pasta fora da lista.*backups/,
  'arquivo de origem faltando': /Falta origem\/grupos-verificar\.json/,
  'vídeo com SHA-256 divergente': /video-E\.mp4 não confere com o manifesto/,
  'origem que não cria o banco (mestre.jsonl ilegível, manifesto conferindo)': /não cria o banco/,
  'não é zip': /não é um pacote \.zip/,
};

describe('instalarPacote recusa pacote malformado', { timeout: 60_000 }, () => {
  for (const [caso, montar] of Object.entries(casos))
    test(`recusa: ${caso}`, async () => {
      const base = novaBase();
      const zip = join(base, 'zip', 'pacote.zip');
      const raiz = join(base, 'dados', 'projetos');
      await montar(zip);

      const r = await instalarPacote(zip, raiz);
      expect(r).toMatchObject({ erro: 'invalido', detalhe: expect.stringMatching(MOTIVO[caso]!) });
      // o detalhe vai para a tela: português, sem mensagem do yauzl ou do Node emendada
      expect((r as { detalhe: string }).detalhe).not.toMatch(/\b(invalid|absolute|relative|signature|unexpected|not found|error|ENOENT)\b/i);
      // nada fora da provisória, provisória apagada, nada na pasta final
      for (const p of arvore(base)) expect(['zip', 'zip/pacote.zip', 'dados', 'dados/projetos']).toContain(p);
      expect(existsSync(join(raiz, `${idFicticio}.instalando`))).toBe(false);
      expect(existsSync(join(raiz, idFicticio))).toBe(false);
    });

  test('o teto de 64 MiB aparece no detalhe', async () => {
    const zip = join(novaBase(), 'pacote.zip');
    await casos['arquivo de origem com 65 MiB']!(zip);
    const r = await instalarPacote(zip, join(novaBase(), 'projetos'));
    expect(r).toMatchObject({ erro: 'invalido', detalhe: expect.stringMatching(/64 MiB/) });
  });

  test('depois de uma recusa, o pacote certo instala na mesma raiz', async () => {
    const base = novaBase();
    const ruim = join(base, 'ruim.zip');
    await casos['SHA-256 do mestre.jsonl divergente']!(ruim);
    const raiz = join(base, 'projetos');
    expect(await instalarPacote(ruim, raiz)).toMatchObject({ erro: 'invalido' });
    expect(await instalarPacote(zipFicticio, raiz)).toEqual({ idProjeto: idFicticio });
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Pacote com o trabalho (contrato 1.5, v1.9, e 4.3; D4 = A, Fable I11): o banco trazido nunca vira o projeto.sqlite. Ele
// é conferido e o banco do projeto é montado pela origem da `.instalando`, sem confiança; a pasta `trabalho/` sai antes do
// nome final. Os pacotes saem da exportação de verdade (`montarPacoteDoProjeto`) de um projeto fictício com lotes; os
// hostis trocam o banco ou o `info.json` dentro do zip.

let modeloTrabalho = '';

beforeAll(() => {
  const trabalhador = join(AQUI, '..', '..', '..', 'src', 'main', 'trabalho', 'trabalhador.ts');
  configurarTrabalhos({ script: bootDoTrabalhador(novaBase('sis-pacote-boot-'), trabalhador) });
});
afterAll(() => configurarTrabalhos({ script: null }));
/** Os zips limpos (sem e com vídeos), feitos uma vez. */
const limpos = new Map<boolean, string>();

beforeAll(async () => {
  const raiz = join(novaBase('sis-pacote-trabalho-'), 'projetos');
  const r = (await instalarPacote(zipFicticio, raiz)) as { idProjeto: string };
  modeloTrabalho = join(raiz, r.idProjeto);
  const b = abrirBanco(join(modeloTrabalho, 'projeto.sqlite'));
  try {
    aplicarLote(b, { descricao: 'Mudar', operacoes: [{ tipo: 'estado.mudar', alvo: { video: 'L', id: 'C0001' }, valor: 'analisar' }, { tipo: 'posicao.mudar', alvo: { video: 'E', id: 'C0002' }, valor: 'C' }] }, contexto());
    aplicarLote(b, { descricao: 'Anotar', operacoes: [{ tipo: 'anotacao.criar', alvo: { video: 'L', id: 'C0003' }, texto: 'nota fictícia' }] }, contexto());
  } finally {
    b.fechar();
  }
}, 120_000);

/** O pacote limpo exportado do modelo (uma vez por `comVideos`). */
async function pacoteLimpo(comVideos: boolean): Promise<string> {
  const pronto = limpos.get(comVideos);
  if (pronto) return pronto;
  const base = novaBase('sis-pacote-limpo-');
  const copia = join(base, 'copia.sqlite');
  const b = abrirBanco(join(modeloTrabalho, 'projeto.sqlite'), { somenteLeitura: true });
  try {
    copiaInstantanea(b, copia);
  } finally {
    b.fechar();
  }
  const destino = join(base, 'pacote.zip');
  const r = await montarPacoteDoProjeto(
    { pastaProjeto: modeloTrabalho, copiaBanco: copia, destinoParcial: destino, comVideos, versao: '0.4.0', exportadoEm: '2026-11-30T12:00:00.000Z' },
    { progresso: () => undefined, cancelado: () => false },
  );
  if (!('ok' in r)) throw new Error('o pacote limpo não saiu');
  limpos.set(comVideos, destino);
  return destino;
}

type Mexidas = {
  comVideos?: boolean;
  /** Mexe no banco trazido (e, com `refazer`, refaz a cadeia); o info.json passa a descrever o banco mexido. */
  banco?: (db: DatabaseSync) => void;
  refazer?: boolean;
  info?: (i: Record<string, unknown>) => unknown;
  entradas?: (es: EntradaZip[]) => EntradaZip[];
};

/** Um pacote com o trabalho, do limpo, com as mexidas pedidas (o zip é montado de novo, na mesma ordem). */
async function pacoteComTrabalho(o: Mexidas = {}): Promise<string> {
  const base = novaBase('sis-pacote-trabalho-');
  let es: EntradaZip[] = (await lerZip(await pacoteLimpo(o.comVideos ?? false))).map((e) => ({ nome: e.nome, dados: e.dados, comprimir: e.metodo === 8 }));
  const dadosDe = (nome: string) => (es.find((e) => e.nome === nome) as { dados: Buffer }).dados;
  let info = JSON.parse(dadosDe('trabalho/info.json').toString('utf8')) as Record<string, unknown>;
  if (o.banco) {
    const arq = join(base, 'trazido.sqlite');
    writeFileSync(arq, dadosDe('trabalho/projeto.sqlite'));
    const db = new DatabaseSync(arq);
    try {
      o.banco(db);
      if (o.refazer) refazerCadeia(db);
      const u = db.prepare('SELECT n, hash FROM evento ORDER BY n DESC LIMIT 1').get() as { n: number; hash: string } | undefined;
      if (u) info = { ...info, ultimoEvento: Number(u.n), hashUltimoEvento: u.hash };
    } finally {
      db.close();
    }
    es = comEntrada(es, { nome: 'trabalho/projeto.sqlite', dados: readFileSync(arq), comprimir: true });
  }
  if (o.info) info = o.info(info) as Record<string, unknown>;
  es = comEntrada(es, { nome: 'trabalho/info.json', dados: Buffer.from(JSON.stringify(info)), comprimir: true });
  if (o.entradas) es = o.entradas(es);
  return montarZip(join(base, 'pacote.zip'), es);
}

const bancoDoZip = async (zip: string, base: string) => {
  const arq = join(base, 'do-zip.sqlite');
  writeFileSync(arq, (await lerZip(zip)).find((e) => e.nome === 'trabalho/projeto.sqlite')!.dados);
  return arq;
};

/** Tira a permissão de criar arquivos em `pasta` (icacls no Windows; chmod nos outros); devolve quem a devolve. */
function negarEscrita(pasta: string): () => void {
  if (process.platform === 'win32') {
    execFileSync('icacls', [pasta, '/deny', '*S-1-1-0:(WD,AD)'], { stdio: 'ignore' });
    return () => {
      try {
        execFileSync('icacls', [pasta, '/remove:d', '*S-1-1-0'], { stdio: 'ignore' });
      } catch {
        /* a pasta já saiu */
      }
    };
  }
  chmodSync(pasta, 0o555);
  return () => {
    try {
      chmodSync(pasta, 0o755);
    } catch {
      /* a pasta já saiu */
    }
  };
}

describe('volta do pacote: falhas de disco, padrão na thread e sobras (revisão dos Steps 4 a 6)', { timeout: 120_000 }, () => {
  test('o padrão de montarTrazido é a thread dos trabalhos: sem trabalhador, a instalação falha (não recusa) e nada fica', async () => {
    const raiz = join(novaBase(), 'projetos');
    const zip = await pacoteComTrabalho();
    configurarTrabalhos({ script: null });
    try {
      await expect(instalarPacote(zip, raiz)).rejects.toMatchObject({ code: 'ETRABALHADOR', iniciou: false });
    } finally {
      configurarTrabalhos({ script: bootDoTrabalhador(novaBase('sis-pacote-boot-'), join(AQUI, '..', '..', '..', 'src', 'main', 'trabalho', 'trabalhador.ts')) });
    }
    expect(existsSync(raiz) ? readdirSync(raiz) : []).toEqual([]);
  });

  test('erro de disco do SQLite vindo da thread (só o errcode, sem code de sistema) é falha, não invalido', async () => {
    const raiz = join(novaBase(), 'projetos');
    const zip = await pacoteComTrabalho();
    for (const errcode of [13, 10, 14, 5]) {
      const r = instalarPacote(zip, raiz, { montarTrazido: async () => Promise.reject(Object.assign(new Error('O trabalho falhou.'), { code: 'ERR_SQLITE_ERROR', errcode })) });
      await expect(r).rejects.toMatchObject({ errcode });
    }
    expect(existsSync(raiz) ? readdirSync(raiz) : []).toEqual([]);
  });

  test('pela thread de verdade, a pasta da instalação sem permissão de escrita na montagem: falha com código de sistema, nunca invalido', async () => {
    const raiz = join(novaBase(), 'projetos');
    const zip = await pacoteComTrabalho();
    let devolver: () => void = () => undefined;
    try {
      const r = instalarPacote(zip, raiz, {
        montarTrazido: (e) => {
          devolver = negarEscrita(e.pastaProjeto);
          return montarTrazidoNaThread(e);
        },
      });
      await expect(r).rejects.toMatchObject({ code: expect.stringMatching(/^(EIO|EACCES)$/) });
    } finally {
      devolver();
    }
    expect(existsSync(join(raiz, idFicticio))).toBe(false);
    rmSync(raiz, { recursive: true, force: true });
  });

  test('a origem do pacote com o trabalho que não cria o banco dá a mensagem da origem (Fable M2)', async () => {
    const ruim = Buffer.from('{ isto não é json\n');
    const zip = await pacoteComTrabalho({
      entradas: (es) => {
        const m = manifestoDe(es);
        m.origem['mestre.jsonl'] = { sha256: sha(ruim), bytes: ruim.length };
        return comEntrada(comManifesto(es, m), { nome: 'origem/mestre.jsonl', dados: ruim });
      },
    });
    const raiz = join(novaBase(), 'projetos');
    expect(await instalarPacote(zip, raiz)).toEqual({ erro: 'invalido', detalhe: 'A origem do pacote não cria o banco do projeto. Peça um pacote novo a quem o enviou.' });
  });

  test('varrerInstalacoes (na partida): apaga as pastas .instalando que sobraram, menos a da instalação em andamento', async () => {
    const raiz = join(novaBase(), 'projetos');
    mkdirSync(join(raiz, 'sobra-antiga-0001.instalando', 'trabalho'), { recursive: true });
    writeFileSync(join(raiz, 'sobra-antiga-0001.instalando', 'trabalho', 'projeto.sqlite'), 'banco trazido de uma queda');
    mkdirSync(join(raiz, 'projeto-instalado-0001'));
    writeFileSync(join(raiz, 'arquivo.instalando'), 'não é pasta');
    // uma instalação em andamento, parada na montagem
    let soltar!: () => void;
    const parada = new Promise<void>((r) => (soltar = r));
    let chegou!: () => void;
    const naMontagem = new Promise<void>((r) => (chegou = r));
    const instalando = instalarPacote(await pacoteComTrabalho(), raiz, {
      montarTrazido: async () => {
        chegou();
        await parada;
        return { recusa: 'parada de teste' };
      },
    });
    await naMontagem;
    try {
      expect(varrerInstalacoes(raiz)).toBe(1);
      expect(readdirSync(raiz).sort()).toEqual(['arquivo.instalando', `${idFicticio}.instalando`, 'projeto-instalado-0001'].sort());
    } finally {
      soltar(); // as instalações correm uma depois da outra: a parada não pode segurar as dos outros testes
    }
    expect(await instalando).toEqual({ erro: 'invalido', detalhe: 'parada de teste' });
    expect(varrerInstalacoes(join(novaBase(), 'nao-existe'))).toBe(0);
  });
});

describe('instalarPacote com trabalho/ (pacote do projeto)', { timeout: 120_000 }, () => {
  test('instala montado pela origem: mesmo último evento, mesma cadeia e mesmo estado; n = 1 do trazido; sem trabalho/; o projeto abre sem vídeos', async () => {
    const base = novaBase();
    const zip = await pacoteComTrabalho();
    const raiz = join(base, 'projetos');
    expect(await instalarPacote(zip, raiz)).toEqual({ idProjeto: idFicticio });
    const final = join(raiz, idFicticio);
    expect(arvore(final).filter((n) => !n.startsWith('origem/'))).toEqual(['instalacao.json', 'manifesto.json', 'midia', 'origem', 'projeto.sqlite']);
    expect(JSON.parse(readFileSync(join(final, 'instalacao.json'), 'utf8'))).toEqual({ formato: 1, videos: { L: null, E: null } });
    const trazidoArq = await bancoDoZip(zip, base);
    // montado, não adotado: outro arquivo, igual tabela a tabela, com o registro do trazido (inclusive o n = 1)
    expect(readFileSync(join(final, 'projeto.sqlite')).equals(readFileSync(trazidoArq))).toBe(false);
    const trazido = abrirBanco(trazidoArq, { somenteLeitura: true });
    const instalado = abrirBanco(join(final, 'projeto.sqlite'), { somenteLeitura: true });
    try {
      expect(compararBancos(trazido, instalado).diferencas).toEqual([]);
      expect(lerMarca(instalado)).toEqual(lerMarca(trazido));
      expect(conferirCadeia(instalado)).toEqual({ ok: true });
      for (const sql of ['SELECT * FROM lote WHERE n = 1', 'SELECT * FROM evento WHERE n = 1']) expect(instalado.prepare(sql).get()).toEqual(trazido.prepare(sql).get());
    } finally {
      trazido.fechar();
      instalado.fechar();
    }
    // sem vídeos: o projeto abre com os dois vídeos indisponíveis (o aviso)
    const p = abrirProjeto(raiz, idFicticio);
    if ('erro' in p) throw new Error(p.erro);
    try {
      expect(p.videoDisponivel).toEqual({ L: false, E: false });
      expect(p.somenteLeitura).toBe(false);
    } finally {
      fecharProjeto(p);
    }
  });

  test('com os vídeos: instala os dois e o instalacao.json', async () => {
    const raiz = join(novaBase(), 'projetos');
    expect(await instalarPacote(await pacoteComTrabalho({ comVideos: true }), raiz)).toEqual({ idProjeto: idFicticio });
    const final = join(raiz, idFicticio);
    expect(arvore(join(final, 'midia'))).toEqual(['video-E.mp4', 'video-L.mp4']);
    expect(JSON.parse(readFileSync(join(final, 'instalacao.json'), 'utf8')).videos.L).toMatchObject({ bytes: statSync(join(final, 'midia', 'video-L.mp4')).size });
    expect(existsSync(join(final, 'trabalho'))).toBe(false);
  });

  test('projeto já instalado: ja-instalado, sem conferir nem montar nada', async () => {
    const raiz = join(novaBase(), 'projetos');
    const zip = await pacoteComTrabalho();
    expect(await instalarPacote(zip, raiz)).toEqual({ idProjeto: idFicticio });
    const antes = arvore(raiz);
    const chamadas: unknown[] = [];
    const r = await instalarPacote(zip, raiz, { montarTrazido: async (e) => (chamadas.push(e), { ok: true }) });
    expect(r).toEqual({ erro: 'ja-instalado', detalhe: 'Este projeto já está instalado neste computador.', idProjeto: idFicticio });
    expect(chamadas).toEqual([]);
    expect(arvore(raiz)).toEqual(antes);
  });

  test('a montagem roda pela opção montarTrazido (no app, a thread): recusa vira invalido com o motivo; erro de disco vira falha', async () => {
    const base = novaBase();
    const raiz = join(base, 'projetos');
    const zip = await pacoteComTrabalho();
    const vistas: { trazido: string; destino: string; pastaProjeto: string }[] = [];
    const r = await instalarPacote(zip, raiz, { montarTrazido: async (e) => (vistas.push(e), { recusa: 'Motivo de teste.' }) });
    expect(r).toEqual({ erro: 'invalido', detalhe: 'Motivo de teste.' });
    expect(vistas).toHaveLength(1);
    expect(vistas[0]).toMatchObject({ pastaProjeto: join(raiz, `${idFicticio}.instalando`), destino: join(raiz, `${idFicticio}.instalando`, 'projeto.sqlite') });
    expect(vistas[0]!.trazido).toBe(join(raiz, `${idFicticio}.instalando`, 'trabalho', 'projeto.sqlite'));
    expect(readdirSync(raiz)).toEqual([]);
    await expect(instalarPacote(zip, raiz, { montarTrazido: async () => Promise.reject(Object.assign(new Error('disco'), { code: 'ENOSPC' })) })).rejects.toThrow('disco');
    expect(readdirSync(raiz)).toEqual([]);
  });
});

const ESQUEMA_RUIM = `INSERT INTO esquema_agrupamento (nome, modo, conteudo, situacao, atualizado_em) VALUES ('X', 'agrupar', '{"formato":2}', 'rascunho', '')`;

/** Pacotes com o trabalho que recusam (detalhe em português, a pasta da instalação apagada). */
const casosTrabalho: Record<string, [() => Promise<string>, RegExp]> = {
  'trabalho/projeto.sqlite acima de 512 MiB (declarado no zip)': [
    async () => {
      const zip = await pacoteComTrabalho();
      declararTamanho(zip, 'trabalho/projeto.sqlite', 512 * MiB + 1);
      return zip;
    },
    /trabalho\/projeto\.sqlite passa do teto de 512 MiB/,
  ],
  'banco danificado (páginas estragadas)': [
    () =>
      pacoteComTrabalho({
        entradas: (es) => {
          const e = es.find((x) => x.nome === 'trabalho/projeto.sqlite') as { dados: Buffer };
          const b = Buffer.from(e.dados);
          for (let i = 3 * 4096 + 100; i < b.length - 4096; i += 4096) b.fill(0x5a, i, i + 200);
          return comEntrada(es, { nome: 'trabalho/projeto.sqlite', dados: b, comprimir: true });
        },
      }),
    /O banco de trabalho do pacote (não passou na conferência de integridade|não se lê|não tem a estrutura do programa)/,
  ],
  'sqlite_master com uma tabela a mais': [() => pacoteComTrabalho({ banco: (db) => db.exec('CREATE TABLE extra (a)') }), /não tem a estrutura do programa \(uma tabela a mais\)/],
  'sqlite_master com um índice a mais': [() => pacoteComTrabalho({ banco: (db) => db.exec('CREATE INDEX extra_i ON comentario (texto)') }), /\(um índice a mais\)/],
  'sqlite_master com um gatilho a mais': [() => pacoteComTrabalho({ banco: (db) => db.exec('CREATE TRIGGER extra_g AFTER INSERT ON lote BEGIN SELECT 1; END') }), /\(um gatilho a mais\)/],
  'sqlite_master com uma visão a mais': [() => pacoteComTrabalho({ banco: (db) => db.exec('CREATE VIEW extra_v AS SELECT 1 AS x') }), /\(uma visão a mais\)/],
  'user_version 3': [() => pacoteComTrabalho({ banco: (db) => db.exec('PRAGMA user_version = 3') }), /é de uma versão que este programa não conhece \(3\)/],
  'idProjeto do info.json diferente do manifesto': [() => pacoteComTrabalho({ info: (i) => ({ ...i, idProjeto: 'outro-projeto-0001' }) }), /trabalho\/info\.json é de outro projeto/],
  'info.json fora do formato (campo a mais)': [() => pacoteComTrabalho({ info: (i) => ({ ...i, extra: 1 }) }), /trabalho\/info\.json fora do formato/],
  'info.json com último evento que não é o do banco': [() => pacoteComTrabalho({ info: (i) => ({ ...i, ultimoEvento: 1 }) }), /não é o descrito em trabalho\/info\.json/],
  'cadeia quebrada': [() => pacoteComTrabalho({ banco: (db) => db.exec(`UPDATE evento SET hash = '${'a'.repeat(64)}' WHERE n = 2`) }), /registro de mudanças do banco de trabalho do pacote não confere \(evento 2\)/],
  'evento que não se aplica (cadeia refeita)': [
    () => pacoteComTrabalho({ banco: (db) => db.exec(`UPDATE evento SET depois = '"estado-que-nao-existe"' WHERE tipo = 'estado.mudar'`), refazer: true }),
    /não se monta a partir da origem: o evento \d+ \(estado\.mudar\) não se aplica\.$/,
  ],
  'estado mexido sem evento (montado diferente do trazido)': [
    () => pacoteComTrabalho({ banco: (db) => db.exec("UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0004'") }),
    /O estado montado a partir da origem difere do banco de trabalho do pacote \(1 diferença\)/,
  ],
  'esquema salvo fora do EsquemaZ': [() => pacoteComTrabalho({ banco: (db) => db.exec(ESQUEMA_RUIM) }), /esquema salvo fora do formato/],
  'evento de tipo desconhecido (cadeia refeita)': [
    () => pacoteComTrabalho({ banco: (db) => db.exec("UPDATE evento SET tipo = 'codigo.inventado' WHERE n = 2"), refazer: true }),
    /evento de um tipo que o programa não conhece/,
  ],
  'entrada trabalho/x': [() => pacoteComTrabalho({ entradas: (es) => [...es, { nome: 'trabalho/x', dados: Buffer.from('x') }] }), /Entrada fora da lista do pacote: "trabalho\/x"/],
  'só o info.json, sem o banco': [() => pacoteComTrabalho({ entradas: (es) => es.filter((e) => e.nome !== 'trabalho/projeto.sqlite') }), /só uma das duas entradas de trabalho\//],
  'só o banco, sem o info.json': [() => pacoteComTrabalho({ entradas: (es) => es.filter((e) => e.nome !== 'trabalho/info.json') }), /só uma das duas entradas de trabalho\//],
  'sem os vídeos no info.json, mas com um vídeo em midia/': [
    () => pacoteComTrabalho({ entradas: (es) => [...es, { nome: 'midia/video-L.mp4', dados: readFileSync(join(projetoFicticio(), 'midia', 'video-L.mp4')), comprimir: false }] }),
    /diz que não traz os vídeos, mas tem entradas em midia\//,
  ],
  'com os vídeos no info.json, mas sem um deles': [
    () => pacoteComTrabalho({ comVideos: true, entradas: (es) => es.filter((e) => e.nome !== 'midia/video-E.mp4') }),
    /diz que traz os vídeos, mas falta midia\/video-E\.mp4/,
  ],
};

describe('instalarPacote recusa pacote com trabalho/ hostil ou que não confere', { timeout: 120_000 }, () => {
  for (const [caso, [montar, motivo]] of Object.entries(casosTrabalho))
    test(`recusa: ${caso}`, async () => {
      const zip = await montar();
      const raiz = join(novaBase(), 'dados', 'projetos');
      const r = await instalarPacote(zip, raiz);
      expect(r).toMatchObject({ erro: 'invalido', detalhe: expect.stringMatching(motivo) });
      // português, sem mensagem do SQLite ou do Node emendada, sem texto de comentário (o "projeto.sqlite" do nome da entrada vale)
      expect((r as { detalhe: string }).detalhe).not.toMatch(/\b(invalid|error|ENOENT)\b|SQLITE_|nota fictícia/i);
      expect(existsSync(raiz) ? readdirSync(raiz) : []).toEqual([]);
    });
});
