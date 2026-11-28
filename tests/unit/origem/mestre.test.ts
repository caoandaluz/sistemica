import { writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { lerMestre } from '../../../src/origem/mestre';
import { fixture } from './fixture';
import { limparTemporarias, temporaria } from '../../temporarias';

afterAll(limparTemporarias);

describe('lerMestre', () => {
  const registros = lerMestre(fixture('mestre.jsonl'));
  test('48 registros no fictício', () => expect(registros).toHaveLength(48));
  test('registro do padrão-especialista sem momento_video', () =>
    expect(registros.find((r) => r.rodada)!.momento_video).toEqual([]));
  test('registro do padrão-especialista sem duvida vira string vazia', () =>
    expect(registros.find((r) => r.rodada)!.duvida).toBe(''));
  test('campos opcionais preservados quando existem', () => {
    const c18 = registros.find((r) => r.video === 'L' && r.id === 'C0018')!;
    expect(c18.atores_por_regra).toEqual({ 'Concejal Ejemplo': 'R10-H4' });
    expect(c18.codigos[0]!.citacao).toBe('gran plan ... nadie lo cuestiona');
    expect(registros.find((r) => r.video === 'L' && r.id === 'C0001')!.harmonizacao).toBe('sem mudança');
  });
  test('comentário sem aplicações fica com lista vazia', () =>
    expect(registros.find((r) => r.video === 'L' && r.id === 'C0020')!.codigos).toEqual([]));

  const gravar = (linha: string): string => {
    const arq = path.join(temporaria(path.join(os.tmpdir(), 'sis-mestre-')), 'm.jsonl');
    writeFileSync(arq, linha + '\n');
    return arq;
  };
  test('duvida nula e momento_video ausente são aceitos', () => {
    const r = lerMestre(gravar('{"video":"E","id":"C1","codigos":[],"duvida":null}'));
    expect(r[0]!.duvida).toBe('');
    expect(r[0]!.momento_video).toEqual([]);
    expect(r[0]!.atores).toEqual([]);
  });
  test('vídeo inválido é erro com a linha indicada', () => {
    expect(() => lerMestre(gravar('{"video":"X","id":"C1","codigos":[]}'))).toThrow(/linha 1/i);
  });
  test('JSON inválido é erro com a linha indicada', () => {
    expect(() => lerMestre(gravar('{oops'))).toThrow(/linha 1/i);
  });
});
