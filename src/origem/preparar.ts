import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { lerCodigos } from './codigos';
import { lerCorpus } from './corpus';
import { gerarGrupos } from './grupos';
import { calcularManifesto, type Manifesto } from './manifesto';
import { lerMestre } from './mestre';
import { resolverMomentos } from './momentos';
import { estatisticas } from './estatisticas';
import { lerTranscricao } from './transcricao';
import { ID_YOUTUBE, type MomentoNaoCasado, type VideoId } from './tipos';

export type CaminhosOrigem = {
  corpus: string;
  mestre: string;
  mapa: string;
  mestreCsv: string;
  livro: string;
  divergencias: string;
  transcricao: Record<VideoId, string>;
  video: Record<VideoId, string>;
};

export type RelatorioPreparacao = {
  destino: string;
  comentarios: number;
  corpus: { total: number; excluidos: number };
  aplicacoes: number;
  paresDistintos: number;
  segmentos: Record<VideoId, number>;
  codigos: number;
  grupos: { id: string; membros: number }[];
  momentos: { total: number; naoCasados: MomentoNaoCasado[] };
  /** Quantos SHA-256 foram calculados (arquivos de origem e vídeos). */
  sha256: number;
  manifesto: Manifesto;
};

/** Caminhos padrão dentro da pasta da pesquisa real; `caminhos` sobrepõe (usado nos testes). */
export function caminhosDaPesquisa(pesquisa: string): CaminhosOrigem {
  return {
    corpus: path.join(pesquisa, 'analise', 'corpus_comentarios.csv'),
    mestre: path.join(pesquisa, 'analise', 'corpus', 'mestre.jsonl'),
    mapa: path.join(pesquisa, 'analise', 'mapa-dos-videos.json'),
    mestreCsv: path.join(pesquisa, 'analise', 'corpus', 'mestre.csv'),
    livro: path.join(pesquisa, 'analise', 'Livro de codigos v1.3.md'),
    divergencias: path.join(pesquisa, 'analise', 'corpus', 'divergencias-concordancia.json'),
    transcricao: {
      L: path.join(pesquisa, 'transcricoes', `${ID_YOUTUBE.L} - Laje - transcricao.md`),
      E: path.join(pesquisa, 'transcricoes', `${ID_YOUTUBE.E} - Eduardo Bolsonaro - transcricao.md`),
    },
    video: {
      L: path.join(pesquisa, 'videos', `${ID_YOUTUBE.L}_720p.mp4`),
      E: path.join(pesquisa, 'videos', `${ID_YOUTUBE.E}_720p.mp4`),
    },
  };
}

const gravarJson = (arquivo: string, dados: unknown) => writeFileSync(arquivo, JSON.stringify(dados, null, 2) + '\n', 'utf8');

/**
 * Monta uma pasta de projeto (contrato 1): copia a origem (inclusive mestre.csv e livro de códigos) para `destino/origem/`, os vídeos
 * para `destino/midia/`, grava codigos.json, grupos-verificar.json, as transcrições em JSON, os momentos sem segmento e o manifesto.
 * Só lê a origem; nunca a modifica.
 */
export function prepararProjeto(origem: { pesquisa: string; caminhos?: Partial<CaminhosOrigem> }, destino: string): RelatorioPreparacao {
  const c: CaminhosOrigem = { ...caminhosDaPesquisa(origem.pesquisa), ...origem.caminhos };
  const pastaOrigem = path.join(destino, 'origem');
  const pastaMidia = path.join(destino, 'midia');
  mkdirSync(pastaOrigem, { recursive: true });
  mkdirSync(pastaMidia, { recursive: true });

  const corpus = lerCorpus(c.corpus);
  const registros = lerMestre(c.mestre);
  const transcricao = { L: lerTranscricao(c.transcricao.L, 'L'), E: lerTranscricao(c.transcricao.E, 'E') };

  copyFileSync(c.corpus, path.join(pastaOrigem, 'corpus_comentarios.csv'));
  copyFileSync(c.mestre, path.join(pastaOrigem, 'mestre.jsonl'));
  copyFileSync(c.mapa, path.join(pastaOrigem, 'mapa-dos-videos.json'));
  copyFileSync(c.mestreCsv, path.join(pastaOrigem, 'mestre.csv'));
  copyFileSync(c.livro, path.join(pastaOrigem, 'livro-de-codigos.md'));
  const codigos = lerCodigos(readFileSync(c.livro, 'utf8'));
  gravarJson(path.join(pastaOrigem, 'codigos.json'), codigos);
  const divergencias = JSON.parse(readFileSync(c.divergencias, 'utf8')) as { video: VideoId; id: string }[];
  const grupos = gerarGrupos(registros, corpus, divergencias);
  gravarJson(path.join(pastaOrigem, 'grupos-verificar.json'), grupos);
  gravarJson(path.join(pastaOrigem, 'transcricao-L.json'), transcricao.L);
  gravarJson(path.join(pastaOrigem, 'transcricao-E.json'), transcricao.E);

  let totalMomentos = 0;
  const naoCasados: MomentoNaoCasado[] = [];
  for (const r of registros) {
    const resolvidos = resolverMomentos(r.momento_video, transcricao[r.video]);
    totalMomentos += resolvidos.length;
    resolvidos.forEach((x, ordem) => {
      if (x.casou) return;
      const m = r.momento_video[ordem]!;
      naoCasados.push({ video: r.video, id: r.id, ordem, tempo: m.tempo, base: m.base });
    });
  }
  gravarJson(path.join(pastaOrigem, 'momentos-nao-casados.json'), naoCasados);

  copyFileSync(c.video.L, path.join(pastaMidia, 'video-L.mp4'));
  copyFileSync(c.video.E, path.join(pastaMidia, 'video-E.mp4'));

  const manifesto = calcularManifesto(destino);
  gravarJson(path.join(destino, 'manifesto.json'), manifesto);

  const e = estatisticas(registros);
  return {
    destino,
    comentarios: e.comentarios,
    corpus: { total: corpus.length, excluidos: corpus.filter((x) => x.exclusao !== '').length },
    aplicacoes: e.aplicacoes,
    paresDistintos: e.paresDistintos,
    segmentos: { L: transcricao.L.length, E: transcricao.E.length },
    codigos: codigos.length,
    grupos: grupos.map((g) => ({ id: g.id, membros: g.membros.length })),
    momentos: { total: totalMomentos, naoCasados },
    sha256: Object.keys(manifesto.origem).length + Object.keys(manifesto.midia).length,
    manifesto,
  };
}
