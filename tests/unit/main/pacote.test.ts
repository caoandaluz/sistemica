import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { abrirBanco } from '../../../src/main/db/abrir';
import { instalarPacote } from '../../../src/main/projeto/pacote';
import {
  arvore, comEntrada, comManifesto, declararTamanho, entradasDoProjeto, limparAjuda, manifestoDe, montarZip, pacoteFicticio,
  projetoFicticio, trocarNome, type EntradaZip,
} from './ajuda-pacote';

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
