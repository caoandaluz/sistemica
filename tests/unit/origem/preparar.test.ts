import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { Manifesto } from '../../../src/origem/manifesto';
import { prepararProjeto } from '../../../src/origem/preparar';
import { fixture, RAIZ_FICTICIO, VIDEO_TESTE } from './fixture';

const lerJson = (arq: string): any => JSON.parse(readFileSync(arq, 'utf8'));

describe('prepararProjeto (fictício)', () => {
  const destino = path.join(mkdtempSync(path.join(os.tmpdir(), 'sis-prep-')), "Área D'Ávila – projeto");
  const relatorio = prepararProjeto(
    {
      pesquisa: RAIZ_FICTICIO,
      caminhos: {
        corpus: fixture('corpus_comentarios.csv'),
        mestre: fixture('mestre.jsonl'),
        mapa: fixture('mapa-dos-videos.json'),
        transcricao: { L: fixture('transcricoes/L.md'), E: fixture('transcricoes/E.md') },
        video: { L: VIDEO_TESTE, E: VIDEO_TESTE },
      },
    },
    destino,
  );

  test('cria origem/ e midia/ com os arquivos esperados', () => {
    expect(readdirSync(path.join(destino, 'origem')).sort()).toEqual([
      'corpus_comentarios.csv',
      'mapa-dos-videos.json',
      'mestre.jsonl',
      'momentos-nao-casados.json',
      'transcricao-E.json',
      'transcricao-L.json',
    ]);
    expect(readdirSync(path.join(destino, 'midia')).sort()).toEqual(['video-E.mp4', 'video-L.mp4']);
    expect(existsSync(path.join(destino, 'manifesto.json'))).toBe(true);
  });
  test('cópias idênticas à origem', () => {
    const sha = (a: string) => createHash('sha256').update(readFileSync(a)).digest('hex');
    expect(sha(path.join(destino, 'origem', 'mestre.jsonl'))).toBe(sha(fixture('mestre.jsonl')));
    expect(sha(path.join(destino, 'midia', 'video-L.mp4'))).toBe(sha(VIDEO_TESTE));
  });
  test('manifesto.json valida no esquema e traz os números', () => {
    const m = Manifesto.parse(lerJson(path.join(destino, 'manifesto.json')));
    expect(m.numeros.comentarios).toBe(48);
    expect(m.numeros.segmentos).toEqual({ L: 29, E: 25 });
    expect(m.origem['transcricao-L.json']).toBeDefined();
  });
  test('transcrições em JSON', () => {
    const L = lerJson(path.join(destino, 'origem', 'transcricao-L.json'));
    expect(L).toHaveLength(29);
    expect(L[0]).toEqual({ id: 0, inicio: 0, fim: 4, texto: expect.any(String), marcas: [] });
  });
  test('momentos não casados: L C0014 e E C0014', () => {
    const lista = lerJson(path.join(destino, 'origem', 'momentos-nao-casados.json'));
    expect(lista.map((x: any) => `${x.video} ${x.id}`).sort()).toEqual(['E C0014', 'L C0014']);
    expect(relatorio.momentos.naoCasados).toHaveLength(2);
  });
  test('relatório', () => {
    expect(relatorio.comentarios).toBe(48);
    expect(relatorio.corpus).toEqual({ total: 50, excluidos: 2 });
    expect(relatorio.aplicacoes).toBe(66);
    expect(relatorio.paresDistintos).toBe(65);
    expect(relatorio.segmentos).toEqual({ L: 29, E: 25 });
    // arquivos de origem (6, com momentos-nao-casados) + 2 vídeos
    expect(relatorio.sha256).toBe(Object.keys(relatorio.manifesto.origem).length + 2);
    expect(relatorio.momentos.total).toBe(19);
  });
});
