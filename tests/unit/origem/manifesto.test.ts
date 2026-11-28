import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { calcularManifesto, Manifesto } from '../../../src/origem/manifesto';
import { fixture, VIDEO_TESTE } from './fixture';
import { limparTemporarias, temporaria } from '../../temporarias';

afterAll(limparTemporarias);

const sha = (arq: string) => createHash('sha256').update(readFileSync(arq)).digest('hex');

// Review Focus 2: acento, apóstrofo, espaço, travessão e nome longo no caminho do projeto.
function montarProjeto(): string {
  const base = temporaria(path.join(os.tmpdir(), 'sis-man-'));
  const raiz = path.join(base, "João D'Ávila", 'Área de Trabalho', 'Projeto Sistemica – teste ' + 'longo '.repeat(8).trim());
  mkdirSync(path.join(raiz, 'origem'), { recursive: true });
  mkdirSync(path.join(raiz, 'midia'), { recursive: true });
  for (const f of ['corpus_comentarios.csv', 'mestre.jsonl', 'mapa-dos-videos.json']) {
    copyFileSync(fixture(f), path.join(raiz, 'origem', f));
  }
  const seg = (id: number) => ({ id, inicio: id, fim: id + 1, texto: 'a', marcas: [] });
  writeFileSync(path.join(raiz, 'origem', 'transcricao-L.json'), JSON.stringify([seg(0), seg(1)]));
  writeFileSync(path.join(raiz, 'origem', 'transcricao-E.json'), JSON.stringify([seg(0)]));
  copyFileSync(VIDEO_TESTE, path.join(raiz, 'midia', 'video-L.mp4'));
  copyFileSync(VIDEO_TESTE, path.join(raiz, 'midia', 'video-E.mp4'));
  return raiz;
}

describe('calcularManifesto', () => {
  const raiz = montarProjeto();
  const m = calcularManifesto(raiz);

  test('valida no esquema do contrato 1.1', () => expect(() => Manifesto.parse(m)).not.toThrow());
  test('SHA-256 e tamanho de cada arquivo de origem', () => {
    expect(Object.keys(m.origem).sort()).toEqual([
      'corpus_comentarios.csv',
      'mapa-dos-videos.json',
      'mestre.jsonl',
      'transcricao-E.json',
      'transcricao-L.json',
    ]);
    const arq = path.join(raiz, 'origem', 'mestre.jsonl');
    expect(m.origem['mestre.jsonl']).toEqual({ sha256: sha(arq), bytes: readFileSync(arq).length });
  });
  test('vídeos em midia', () => {
    expect(m.midia.L).toEqual({ arquivo: 'video-L.mp4', bytes: readFileSync(VIDEO_TESTE).length, sha256: sha(VIDEO_TESTE) });
    expect(m.midia.E.arquivo).toBe('video-E.mp4');
  });
  test('números vêm do mestre e das transcrições', () => {
    expect(m.numeros).toEqual({ comentarios: 48, aplicacoes: 66, paresDistintos: 65, segmentos: { L: 2, E: 1 } });
  });
  test('ids do YouTube fixos e id de projeto no formato do contrato', () => {
    expect(m.videos).toEqual({ L: { idYoutube: 'eQu9JgSWQkQ' }, E: { idYoutube: 'uZIhM5ARXNs' } });
    expect(m.idProjeto).toMatch(/^[a-z0-9-]{8,64}$/);
    expect(m.formato).toBe(1);
  });
  test('idProjeto e criadoEm podem ser fixados', () => {
    const id = randomUUID();
    const fixo = calcularManifesto(raiz, { idProjeto: id, criadoEm: '2026-11-26T12:00:00.000Z' });
    expect(fixo.idProjeto).toBe(id);
    expect(fixo.criadoEm).toBe('2026-11-26T12:00:00.000Z');
  });
  test('o esquema rejeita campo extra e SHA malformado', () => {
    expect(() => Manifesto.parse({ ...m, extra: 1 })).toThrow();
    expect(() => Manifesto.parse({ ...m, origem: { x: { sha256: 'zz', bytes: 1 } } })).toThrow();
  });
  test('vídeo ausente ou vazio é erro claro', () => {
    const outra = montarProjeto();
    writeFileSync(path.join(outra, 'midia', 'video-E.mp4'), '');
    expect(() => calcularManifesto(outra)).toThrow(/video-E\.mp4/);
  });
});
