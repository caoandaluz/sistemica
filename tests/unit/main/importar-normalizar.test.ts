// Normalizador único de célula da importação (contrato 2.9, v1.9, com os acréscimos da Tarefa 3) [C3]: o mesmo para a
// base, o arquivo e o atual, e para o valor gravado. `richText` e hiperlink viram o texto; CRLF e CR viram LF; os
// controles saem (menos tabulação e LF); surrogate solto vira U+FFFD; número vira texto; data, fórmula, booleano e erro
// não são valores; `trim` só nas pontas. O `_xHHHH_` já vem decodificado pelo leitor do ExcelJS: o normalizador não o
// decodifica de novo. Posição e estado pelos rótulos, sem maiúsculas nem acentos.
import { describe, expect, test } from 'vitest';
import { lerEstado, lerPosicao, normalizarCelula, normalizarTexto } from '../../../src/main/importar/normalizar';

describe('normalizarCelula [C3]', () => {
  test('texto: trim só nas pontas; espaços internos e a forma Unicode ficam', () => {
    expect(normalizarCelula('  a  b  ')).toEqual({ valor: 'a  b' });
    expect(normalizarCelula('\n\tcom tab\tdentro\n')).toEqual({ valor: 'com tab\tdentro' });
    // "é" decomposto (e + acento combinante) continua decomposto: nada de NFC
    const decomposto = 'café';
    expect(normalizarCelula(decomposto)).toEqual({ valor: decomposto });
  });

  test('vazio, nulo e ausente valem ""', () => {
    expect(normalizarCelula('')).toEqual({ valor: '' });
    expect(normalizarCelula('   ')).toEqual({ valor: '' });
    expect(normalizarCelula(null)).toEqual({ valor: '' });
    expect(normalizarCelula(undefined)).toEqual({ valor: '' });
  });

  test('richText vira o texto concatenado', () => {
    expect(normalizarCelula({ richText: [{ text: 'pri' }, { text: 'meiro', font: { bold: true } }, { text: ' fim ' }] })).toEqual({ valor: 'primeiro fim' });
    expect(normalizarCelula({ richText: [] })).toEqual({ valor: '' });
  });

  test('hiperlink vira o texto mostrado (também quando o texto é richText)', () => {
    expect(normalizarCelula({ text: ' mostrado ', hyperlink: 'https://exemplo.invalido/x' })).toEqual({ valor: 'mostrado' });
    expect(normalizarCelula({ text: { richText: [{ text: 'a' }, { text: 'b' }] }, hyperlink: 'https://exemplo.invalido/y' })).toEqual({ valor: 'ab' });
    expect(normalizarCelula({ hyperlink: 'https://exemplo.invalido/z' })).toEqual({ valor: '' });
  });

  test('CRLF e CR viram LF', () => {
    expect(normalizarCelula('a\r\nb\rc\nd')).toEqual({ valor: 'a\nb\nc\nd' });
    // o CR que o leitor do ExcelJS decodificou de um _x000D_ vira LF
    expect(normalizarCelula('linha 1\r\nlinha 2\r')).toEqual({ valor: 'linha 1\nlinha 2' });
  });

  test('_x000D_ literal (o leitor já decodificou o _x005F_) fica como está: nenhuma segunda decodificação', () => {
    expect(normalizarCelula('a_x000D_b')).toEqual({ valor: 'a_x000D_b' });
    expect(normalizarCelula('_x005F_x0041_')).toEqual({ valor: '_x005F_x0041_' });
  });

  test('controles U+0000 a U+001F (menos tabulação e LF) e U+007F saem; surrogate solto vira U+FFFD', () => {
    expect(normalizarCelula('a\u0000b\u0001c\u001Fd\u007Fe\tf\ng')).toEqual({ valor: 'abcde\tf\ng' });
    expect(normalizarCelula('x\uD800y')).toEqual({ valor: 'x�y' });
    expect(normalizarCelula('x\uDC00')).toEqual({ valor: 'x�' });
    // par válido (emoji) fica
    expect(normalizarCelula('ok 👍🏽')).toEqual({ valor: 'ok 👍🏽' });
  });

  test('número vira texto, sem notação científica', () => {
    expect(normalizarCelula(12)).toEqual({ valor: '12' });
    expect(normalizarCelula(1.5)).toEqual({ valor: '1.5' });
    expect(normalizarCelula(-3)).toEqual({ valor: '-3' });
    expect(normalizarCelula(1000000)).toEqual({ valor: '1000000' });
    expect(normalizarCelula(123456789012345)).toEqual({ valor: '123456789012345' });
    expect(normalizarCelula(0.0000001)).toEqual({ valor: '0.0000001' });
    expect(normalizarCelula(Number.NaN)).toEqual({ erro: 'tipo' });
    expect(normalizarCelula(Number.POSITIVE_INFINITY)).toEqual({ erro: 'tipo' });
  });

  test('data é erro (data)', () => {
    expect(normalizarCelula(new Date('2026-11-30T12:00:00Z'))).toEqual({ erro: 'data' });
  });

  test('fórmula, com ou sem resultado guardado, é erro (fórmula), sem ler o resultado', () => {
    const comResultado = {
      formula: 'HYPERLINK("x")',
      get result(): never {
        throw new Error('o resultado da fórmula foi lido');
      },
    };
    expect(normalizarCelula(comResultado)).toEqual({ erro: 'formula' });
    expect(normalizarCelula({ formula: '1+1' })).toEqual({ erro: 'formula' });
    const compartilhada = {
      sharedFormula: 'A1',
      get result(): never {
        throw new Error('o resultado da fórmula foi lido');
      },
    };
    expect(normalizarCelula(compartilhada)).toEqual({ erro: 'formula' });
  });

  test('booleano, célula de erro e objeto desconhecido são erro (tipo)', () => {
    expect(normalizarCelula(true)).toEqual({ erro: 'tipo' });
    expect(normalizarCelula(false)).toEqual({ erro: 'tipo' });
    expect(normalizarCelula({ error: '#N/A' })).toEqual({ erro: 'tipo' });
    expect(normalizarCelula({ qualquer: 1 })).toEqual({ erro: 'tipo' });
    expect(normalizarCelula(['a'])).toEqual({ erro: 'tipo' });
    expect(normalizarCelula(10n)).toEqual({ erro: 'tipo' });
  });

  test('normalizarTexto é a mesma regra (base e atual)', () => {
    for (const s of ['  a\r\nb ', 'x\u0001y', 'z\uD800', '\tq\t', '_x000D_'])
      expect(normalizarCelula(s)).toEqual({ valor: normalizarTexto(s) });
  });
});

describe('lerPosicao e lerEstado (rótulos, sem maiúsculas nem acentos)', () => {
  test('posição', () => {
    expect(lerPosicao(' Contrário ')).toBe('C');
    expect(lerPosicao('contrario')).toBe('C');
    expect(lerPosicao('ALINHADO')).toBe('A');
    expect(lerPosicao('Indeterminado')).toBe('I');
    expect(lerPosicao('talvez')).toBeNull();
    expect(lerPosicao('')).toBeNull();
    // só os rótulos (o que a planilha leva), não a letra
    expect(lerPosicao('C')).toBeNull();
  });

  test('estado', () => {
    expect(lerEstado('nao confiavel')).toBe('nao_confiavel');
    expect(lerEstado(' Não revisado ')).toBe('nao_revisado');
    expect(lerEstado('CONFIÁVEL')).toBe('confiavel');
    expect(lerEstado('analisar')).toBe('analisar');
    expect(lerEstado('Analisado')).toBe('analisado');
    expect(lerEstado('talvez')).toBeNull();
    expect(lerEstado('')).toBeNull();
    expect(lerEstado('nao_confiavel')).toBeNull();
  });
});
