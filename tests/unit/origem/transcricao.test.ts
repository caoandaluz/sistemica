import { writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { lerTranscricao } from '../../../src/origem/transcricao';
import { fixture } from './fixture';
import { limparTemporarias, temporaria } from '../../temporarias';

afterAll(limparTemporarias);

describe('lerTranscricao (fictício)', () => {
  const L = lerTranscricao(fixture('transcricoes/L.md'), 'L');
  test('só as linhas da seção Transcrição; ids sequenciais a partir de 0', () => {
    expect(L).toHaveLength(29);
    expect(L.map((s) => s.id)).toEqual(L.map((_, i) => i));
  });
  test('marcas e segundos', () => {
    expect(L[0]!.inicio).toBe(0);
    expect(L[0]!.fim).toBe(4);
    expect(L.some((x) => x.marcas.includes('recuperado'))).toBe(true);
    const rec = L.find((x) => x.marcas.includes('recuperado'))!;
    expect(rec.inicio).toBe(78);
    expect(rec.texto.startsWith('Y eso vale')).toBe(true);
  });
  test('etiqueta de língua vira marca e sai do texto', () => {
    const ing = L.find((x) => x.marcas.includes('lingua:inglês'))!;
    expect(ing.texto.startsWith('Yes, the engineers')).toBe(true);
  });
  test('a tabela de conferência não vira segmento', () => {
    expect(L.every((s) => !s.texto.includes('cobertura'))).toBe(true);
  });
  test('E também lê', () => {
    expect(lerTranscricao(fixture('transcricoes/E.md'), 'E').length).toBeGreaterThan(20);
  });
});

describe('lerTranscricao (sintético)', () => {
  const ler = (md: string) => {
    const arq = path.join(temporaria(path.join(os.tmpdir(), 'sis-tr-')), 't.md');
    writeFileSync(arq, md);
    return lerTranscricao(arq, 'E');
  };
  test('horas, marca só na legenda, língua e recuperado juntos, linha fora da seção ignorada', () => {
    const s = ler(
      [
        '# T',
        '[00:00:01–00:00:02] fora da seção',
        '## Transcrição',
        '',
        '[01:02:03–01:02:05] ⟦só na legenda do YouTube⟧ texto A',
        '[01:02:05–01:02:07] [francês] ⟦recuperado⟧ texto B',
        '## Conferência 1',
        '[01:02:09–01:02:10] depois da seção',
      ].join('\n'),
    );
    expect(s).toEqual([
      { id: 0, inicio: 3723, fim: 3725, texto: 'texto A', marcas: ['so-legenda'] },
      { id: 1, inicio: 3725, fim: 3727, texto: 'texto B', marcas: ['lingua:francês', 'recuperado'] },
    ]);
  });
  test('linha da seção fora do formato é erro', () => {
    expect(() => ler('## Transcrição\n\n[00:00:01-00:00:02] hífen no lugar do travessão\n')).toThrow(/linha/i);
  });
  test('arquivo sem a seção é erro', () => {
    expect(() => ler('# nada\n')).toThrow(/Transcrição/);
  });
});
