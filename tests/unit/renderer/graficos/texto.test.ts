import { describe, expect, it } from 'vitest';
import { cortarEmUnidades, grafemas, larguraEstimada, quebrarEmLinhas, RETICENCIAS, truncarGrafemas, truncarParaLargura, umaLinha } from '../../../../src/renderer/graficos/texto';

const POLEGAR = '👍🏽'; // emoji com modificador de tom de pele: duas unidades de código, um grafema
const BANDEIRA = '🇧🇷'; // dois indicadores regionais, um grafema
const FAMILIA = '👨‍👩‍👧'; // sequência com ZWJ, um grafema
const ACENTO = 'é'; // "é" decomposto, um grafema

describe('grafemas', () => {
  it('conta emoji com modificador, bandeira, sequência ZWJ e acento combinado como um grafema cada', () => {
    expect(grafemas(`a${POLEGAR}${BANDEIRA}${FAMILIA}${ACENTO}`)).toEqual(['a', POLEGAR, BANDEIRA, FAMILIA, ACENTO]);
  });
});

describe('truncarGrafemas', () => {
  it('não corta o que cabe', () => {
    expect(truncarGrafemas('Apoio', 5)).toBe('Apoio');
    expect(truncarGrafemas('', 3)).toBe('');
  });

  it('corta com reticências, que contam no limite', () => {
    expect(truncarGrafemas('Eleição municipal', 8)).toBe(`Eleição${RETICENCIAS}`);
    expect(grafemas(truncarGrafemas('Eleição municipal', 8))).toHaveLength(8);
  });

  it('nunca parte um grafema: o emoji, a bandeira ou a família ficam inteiros ou saem inteiros', () => {
    for (const g of [POLEGAR, BANDEIRA, FAMILIA, ACENTO]) {
      const s = `ab${g}${g}${g}`;
      for (let n = 1; n <= 5; n++) {
        const t = truncarGrafemas(s, n);
        const partes = grafemas(t);
        expect(partes.length).toBeLessThanOrEqual(n);
        // cada grafema do resultado é um grafema do original (ou as reticências)
        for (const p of partes) expect(['a', 'b', g, RETICENCIAS]).toContain(p);
      }
    }
  });

  it('limite 0 dá vazio; limite 1 com texto maior dá só as reticências', () => {
    expect(truncarGrafemas('abc', 0)).toBe('');
    expect(truncarGrafemas('abc', 1)).toBe(RETICENCIAS);
  });

  it('texto perigoso volta como texto (sem nada interpretado)', () => {
    expect(truncarGrafemas('<img src=x onerror=alert(1)>', 100)).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('larguraEstimada', () => {
  it('é determinística, cresce com o texto e com a fonte', () => {
    expect(larguraEstimada('Apoio', 12)).toBe(larguraEstimada('Apoio', 12));
    expect(larguraEstimada('Apoio e ataque', 12)).toBeGreaterThan(larguraEstimada('Apoio', 12));
    expect(larguraEstimada('Apoio', 24)).toBeCloseTo(2 * larguraEstimada('Apoio', 12));
    expect(larguraEstimada('', 12)).toBe(0);
  });

  it('letras largas pesam mais que estreitas; um emoji pesa como um grafema largo, não como duas unidades', () => {
    expect(larguraEstimada('MMMM', 10)).toBeGreaterThan(larguraEstimada('iiii', 10));
    expect(larguraEstimada(FAMILIA, 10)).toBe(larguraEstimada(POLEGAR, 10));
    expect(larguraEstimada(BANDEIRA, 10)).toBeLessThanOrEqual(larguraEstimada('MM', 10));
  });
});

describe('truncarParaLargura', () => {
  it('não corta o que cabe e corta pela largura estimada, sem partir grafema', () => {
    expect(truncarParaLargura('Apoio', 200, 12)).toBe('Apoio');
    const longo = `Categoria ${POLEGAR}${BANDEIRA} `.repeat(20);
    const t = truncarParaLargura(longo, 120, 12);
    expect(t.endsWith(RETICENCIAS)).toBe(true);
    expect(larguraEstimada(t, 12)).toBeLessThanOrEqual(120);
    const semReticencias = t.slice(0, -RETICENCIAS.length);
    expect(longo.startsWith(semReticencias)).toBe(true);
    expect(grafemas(longo).slice(0, grafemas(semReticencias).length).join('')).toBe(semReticencias);
  });

  it('largura que não cabe nem as reticências dá vazio', () => {
    expect(truncarParaLargura('Apoio', 1, 12)).toBe('');
  });
});

describe('cortarEmUnidades', () => {
  it('respeita o limite em unidades de UTF-16 sem partir grafema', () => {
    expect(cortarEmUnidades('Apoio', 5)).toBe('Apoio');
    const s = FAMILIA.repeat(10); // 8 unidades cada
    const t = cortarEmUnidades(s, 20);
    expect(t.length).toBeLessThanOrEqual(20);
    expect(t).toBe(`${FAMILIA}${FAMILIA}${RETICENCIAS}`);
    expect(cortarEmUnidades('abc', 0)).toBe('');
  });
});

describe('umaLinha', () => {
  it('troca quebras e espaços repetidos por um espaço e apara as pontas', () => {
    expect(umaLinha('  a\n\tb  c \r\n')).toBe('a b c');
  });
});

describe('quebrarEmLinhas', () => {
  it('quebra entre palavras dentro da largura', () => {
    const linhas = quebrarEmLinhas('os dois vídeos, com R17, ativo: Proposta, evento 3, 29/11/2026', 160, 11, 4);
    expect(linhas.length).toBeGreaterThan(1);
    for (const l of linhas) expect(larguraEstimada(l, 11)).toBeLessThanOrEqual(160);
    expect(linhas.join(' ')).toBe('os dois vídeos, com R17, ativo: Proposta, evento 3, 29/11/2026');
  });

  it('palavra maior que a linha é cortada por grafema; passou do máximo de linhas, a última leva reticências', () => {
    const palavra = POLEGAR.repeat(60);
    const linhas = quebrarEmLinhas(`${palavra} fim`, 100, 12, 2);
    expect(linhas).toHaveLength(2);
    expect(linhas[1]!.endsWith(RETICENCIAS)).toBe(true);
    for (const l of linhas) {
      expect(larguraEstimada(l, 12)).toBeLessThanOrEqual(100);
      for (const g of grafemas(l)) expect([POLEGAR, RETICENCIAS, ' ', 'f', 'i', 'm']).toContain(g);
    }
  });

  it('texto vazio dá nenhuma linha', () => {
    expect(quebrarEmLinhas('   ', 100, 12, 3)).toEqual([]);
  });
});
