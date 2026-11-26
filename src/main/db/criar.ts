import { existsSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { CodigoOrigem } from '../../origem/codigos';
import { lerCorpus } from '../../origem/corpus';
import type { GrupoVerificar } from '../../origem/grupos';
import { lerCsv } from '../../origem/csv';
import { lerMestre } from '../../origem/mestre';
import { lerTempoMomento, resolverMomentos } from '../../origem/momentos';
import { numerarAplicacoes } from '../../origem/numerar';
import type { Segmento, VideoId } from '../../origem/tipos';
import { abrirBanco, sincronizarArquivo, sincronizarPasta } from './abrir';
import ESQUEMA from './esquema.sql?raw';
import { HASH_INICIAL, hashEvento } from './eventos';

type ManifestoLido = { formato: number; idProjeto: string; numeros: Record<string, unknown> };

const FONTE: Record<string, 'comentario' | 'video' | 'pai'> = { comentário: 'comentario', vídeo: 'video', pai: 'pai' };
const lerJson = <T>(arq: string): T => JSON.parse(readFileSync(arq, 'utf8')) as T;

export type ResultadoCriacao = { eventos: number; aplicacoes: number; comentarios: number; momentos: number };

/**
 * Cria `projeto.sqlite` a partir de `origem/` (contrato 2.1): tudo numa transação, sem normalizar a origem,
 * com o evento 1 `projeto.criar`. Recusa se o banco já existir.
 */
export function criarBancoDaOrigem(pastaProjeto: string, agora: string = new Date().toISOString()): ResultadoCriacao {
  const o = (arq: string) => join(pastaProjeto, 'origem', arq);
  const caminhoBanco = join(pastaProjeto, 'projeto.sqlite');
  if (existsSync(caminhoBanco)) throw new Error(`o banco já existe: ${caminhoBanco}`);

  const manifesto = lerJson<ManifestoLido>(join(pastaProjeto, 'manifesto.json'));
  const corpus = lerCorpus(o('corpus_comentarios.csv'));
  const registros = lerMestre(o('mestre.jsonl'));
  const codigos = lerJson<CodigoOrigem[]>(o('codigos.json'));
  const grupos = lerJson<GrupoVerificar[]>(o('grupos-verificar.json'));
  const segmentos: Record<VideoId, Segmento[]> = { L: lerJson(o('transcricao-L.json')), E: lerJson(o('transcricao-E.json')) };
  const linhasCsv = lerCsv(readFileSync(o('mestre.csv'), 'utf8').replace(/^﻿/, ''), ';');
  const cab = linhasCsv[0] ?? [];
  const iV = cab.indexOf('video'), iI = cab.indexOf('id'), iT = cab.indexOf('tempo_escrito_no_comentario');
  if (iV < 0 || iI < 0 || iT < 0) throw new Error('mestre.csv sem as colunas esperadas');
  const tempoEscrito = new Map(linhasCsv.slice(1).map((l) => [`${l[iV]}:${l[iI]}`, l[iT] ?? '']));
  const ids = numerarAplicacoes(registros);

  // monta em arquivo provisório e só dá o nome final no fim (revisão, achado 3): queda no meio não trava a próxima tentativa
  const provisorio = `${caminhoBanco}.criando`;
  for (const sobra of [provisorio, `${provisorio}-journal`]) rmSync(sobra, { force: true });
  // se abrir falhar, sobra no máximo o provisório, que a próxima tentativa apaga
  const b = abrirBanco(provisorio);
  try {
    let nAplic = 0, nMomentos = 0;
    b.transacao(() => {
      b.exec(ESQUEMA);
      b.exec('PRAGMA user_version = 1');

      const insCom = b.prepare(
        'INSERT INTO comentario (video,id,tipo,pai,autor,data,curtidas,texto,exclusao,coordenada,autores_mesmo_texto,amostra) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      );
      for (const c of corpus)
        insCom.run(c.video, c.id, c.tipo, c.pai, c.autor, c.data, c.curtidas, c.texto, c.exclusao, c.coordenada ? 1 : 0, c.autoresMesmoTexto, c.amostra);

      const insCod = b.prepare('INSERT INTO codigo (id,nome,supercategoria,ordem,definicao,inclui,nao_inclui) VALUES (?,?,?,?,?,?,?)');
      for (const c of codigos) insCod.run(c.id, c.nome, c.supercategoria, c.ordem, c.definicao, c.inclui, c.naoInclui);

      const insApl = b.prepare(
        'INSERT INTO aplicacao (id,video,comentario,codigo,citacao,fonte,regra,trecho_video,camada,proveniencia) VALUES (?,?,?,?,?,?,?,?,?,?)',
      );
      const insEst = b.prepare(
        'INSERT INTO comentario_estado (video,id,posicao,ironia,origem_declarada,regra_posicao,trecho_video_posicao,duvida,nota_codificador,origem_registro,n_correcoes_origem,tempo_escrito) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      );
      const insAtor = b.prepare('INSERT INTO ator_comentario (video,id,ordem,ator,regra) VALUES (?,?,?,?,?)');
      const insMom = b.prepare('INSERT INTO momento (video,id,ordem,inicio,fim,texto,base,segmentos) VALUES (?,?,?,?,?,?,?,?)');

      registros.forEach((r, i) => {
        const idsDoRegistro = ids[i]!;
        r.codigos.forEach((a, j) => {
          const fonte = FONTE[a.fonte];
          if (!fonte) throw new Error(`fonte desconhecida em ${r.video}:${r.id}: ${a.fonte}`);
          const camada = a.fonte === 'vídeo' && a.regra === 'R17' ? 'r17' : 'literal';
          insApl.run(idsDoRegistro[j]!, r.video, r.id, a.codigo, a.citacao, fonte, a.regra, a.trecho_video, camada, `origem:${r.origem_registro}`);
          nAplic++;
        });
        insEst.run(
          r.video, r.id, r.posicao, r.ironia, r.origem, r.regra_posicao, r.trecho_video_posicao, r.duvida, r.nota, r.origem_registro,
          r.historico.length, tempoEscrito.get(`${r.video}:${r.id}`) ?? '',
        );
        r.atores.forEach((ator, ordem) => insAtor.run(r.video, r.id, ordem, ator, r.atores_por_regra?.[ator] ?? ''));
        const resolvidos = resolverMomentos(r.momento_video, segmentos[r.video]);
        r.momento_video.forEach((m, ordem) => {
          const t = lerTempoMomento(m.tempo);
          if (!t) throw new Error(`momento sem tempo legível em ${r.video}:${r.id}`);
          insMom.run(r.video, r.id, ordem, t.inicio, t.fim, m.texto, m.base, JSON.stringify(resolvidos[ordem]?.segmentoIds ?? []));
          nMomentos++;
        });
      });

      const insGrupo = b.prepare('INSERT INTO grupo_verificar (id,titulo,explicacao,respostas,resposta_atual) VALUES (?,?,?,?,NULL)');
      const insMembro = b.prepare('INSERT INTO grupo_membro (grupo,video,id) VALUES (?,?,?)');
      for (const g of grupos) {
        insGrupo.run(g.id, g.titulo, g.explicacao, g.respostas === undefined ? null : JSON.stringify(g.respostas));
        for (const m of g.membros) insMembro.run(g.id, m.video, m.id);
      }

      // evento 1: projeto.criar (registro)
      const autor = 'programa';
      b.prepare('INSERT INTO lote (n,autor,criado_em,descricao,desfazivel,desfaz_lote) VALUES (1,?,?,?,0,NULL)').run(autor, agora, 'Projeto criado a partir da origem');
      const depois = JSON.stringify({ formato: manifesto.formato, numeros: manifesto.numeros });
      const campos = {
        n: 1, lote: 1, autor, criado_em: agora, desfaz_lote: null, classe: 'registro' as const, tipo: 'projeto.criar', versao: 1,
        alvo: manifesto.idProjeto, antes: '{}', depois, motivo: '',
      };
      b.prepare('INSERT INTO evento (n,lote,classe,tipo,versao,alvo,antes,depois,motivo,hash_anterior,hash) VALUES (1,1,?,?,1,?,?,?,?,?,?)').run(
        campos.classe, campos.tipo, campos.alvo, campos.antes, campos.depois, campos.motivo, HASH_INICIAL, hashEvento(HASH_INICIAL, campos),
      );
    });
    const fk = b.prepare('PRAGMA foreign_key_check').all();
    if (fk.length) throw new Error(`chaves estrangeiras violadas: ${fk.length}`);
    b.fechar();
    sincronizarArquivo(provisorio);
    if (existsSync(caminhoBanco)) throw new Error(`o banco já existe: ${caminhoBanco}`);
    renameSync(provisorio, caminhoBanco);
    sincronizarPasta(pastaProjeto);
    return { eventos: 1, aplicacoes: nAplic, comentarios: corpus.length, momentos: nMomentos };
  } catch (e) {
    try {
      b.fechar();
    } catch {
      /* já fechado */
    }
    try {
      rmSync(provisorio, { force: true }); // nada de banco pela metade
    } catch {
      /* arquivo preso (antivírus): a próxima tentativa apaga; o erro que importa é `e` */
    }
    throw e;
  }
}
