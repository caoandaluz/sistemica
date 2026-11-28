import { writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { lerCorpus } from '../../../src/origem/corpus';
import { lerCsv } from '../../../src/origem/csv';
import { fixture } from './fixture';
import { limparTemporarias, temporaria } from '../../temporarias';

afterAll(limparTemporarias);

describe('lerCsv', () => {
  test('remove BOM, aspas com "" e quebra de linha dentro do campo', () => {
    const linhas = lerCsv('﻿a,b\r\n1,"x ""y""\nz"\r\n2,\r\n');
    expect(linhas).toEqual([
      ['a', 'b'],
      ['1', 'x "y"\nz'],
      ['2', ''],
    ]);
  });
  test('separador configurável e sem quebra final', () => {
    expect(lerCsv('"a";"b;c"\n"1";"2"', ';')).toEqual([
      ['a', 'b;c'],
      ['1', '2'],
    ]);
  });
  test('campo de 9.700 caracteres e emoji preservados', () => {
    const grande = 'ab🇧🇷'.repeat(2425);
    expect(lerCsv(`t\n"${grande}"`)[1]![0]).toBe(grande);
  });
});

describe('lerCorpus (fictício)', () => {
  const corpus = lerCorpus(fixture('corpus_comentarios.csv'));
  test('50 linhas, 28 de L e 22 de E, 2 excluídos', () => {
    expect(corpus).toHaveLength(50);
    expect(corpus.filter((c) => c.video === 'L')).toHaveLength(28);
    expect(corpus.filter((c) => c.video === 'E')).toHaveLength(22);
    expect(corpus.filter((c) => c.exclusao !== '').map((c) => `${c.video} ${c.id} ${c.exclusao}`)).toEqual([
      'L C0019 sem palavras',
      'E C0019 cumprimento sem conteudo',
    ]);
  });
  test('quebra de linha dentro do texto', () => {
    expect(corpus.find((c) => c.video === 'L' && c.id === 'C0008')!.texto).toContain('\n');
  });
  test('texto de 9.700 caracteres', () => {
    expect(corpus.find((c) => c.video === 'L' && c.id === 'C0009')!.texto.length).toBeGreaterThan(9000);
  });
  test('texto começando com = e @ e emoji intactos', () => {
    expect(corpus.find((c) => c.video === 'L' && c.id === 'C0005')!.texto.startsWith('=')).toBe(true);
    expect(corpus.find((c) => c.video === 'L' && c.id === 'C0005.R01')!.texto.startsWith('@')).toBe(true);
    expect(corpus.find((c) => c.video === 'L' && c.id === 'C0002')!.texto).toContain('🇦🇷');
  });
  test('resposta com pai, coordenada, números', () => {
    const resp = corpus.find((c) => c.video === 'L' && c.id === 'C0005.R01')!;
    expect(resp.tipo).toBe('resposta');
    expect(resp.pai).toBe('C0005');
    expect(corpus.find((c) => c.video === 'L' && c.id === 'C0005')!.pai).toBeNull();
    expect(corpus.find((c) => c.video === 'L' && c.id === 'C0027')!.coordenada).toBe(true);
    expect(corpus.find((c) => c.video === 'L' && c.id === 'C0002')!.curtidas).toBe(37);
  });
  test('id de vídeo desconhecido é erro', () => {
    const pasta = temporaria(path.join(os.tmpdir(), 'sis-corpus-'));
    const arq = path.join(pasta, 'c.csv');
    writeFileSync(arq, 'video,id,tipo,autor,data,curtidas,respostas,parte,arquivo,n_palavras,exclusao,possivel_acao_coordenada,autores_mesmo_texto,amostra,texto\nXXXX,C1,comentario,a,d,0,0,1,f,1,,,1,,t\n');
    expect(() => lerCorpus(arq)).toThrow(/vídeo/);
  });
});
