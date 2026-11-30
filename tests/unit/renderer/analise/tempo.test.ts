import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { indexar } from '../../../../src/renderer/analise/indice';
import { chaveDia, linhaDoTempoDoVideo, linhasDoMinuto, linhasDoPeriodo, porData } from '../../../../src/renderer/analise/tempo';
import { linha } from '../linhas-teste';
import { LIVRO, linhasBase, recorte } from './apoio';

describe('linha do tempo do vídeo (momentosSeg)', () => {
  test('cada comentário conta uma vez por minuto que os seus momentos tocam; minutos sem buraco a partir de 0', () => {
    const x = indexar(linhasBase(), LIVRO, recorte());
    // L3: 30–70 s → minutos 0 e 1
    expect(linhaDoTempoDoVideo(x, 'L')).toEqual([{ minuto: 0, n: 1 }, { minuto: 1, n: 1 }]);
    // E4: 0–4 e 3–59 → minuto 0, uma vez
    expect(linhaDoTempoDoVideo(x, 'E')).toEqual([{ minuto: 0, n: 1 }]);
    expect(linhasDoMinuto(x, 'L', 1).map((l) => l.id)).toEqual(['L3']);
    expect(linhasDoMinuto(x, 'L', 5)).toEqual([]);
  });

  test('limites: fim exatamente no minuto não entra no minuto seguinte; momento pontual; minutos vazios no meio', () => {
    const linhas = [
      linha({ video: 'L', id: 'a', momentosSeg: [{ inicio: 60, fim: 120 }] }),
      linha({ video: 'L', id: 'b', momentosSeg: [{ inicio: 240, fim: 240 }] }),
      linha({ video: 'L', id: 'c', momentosSeg: [{ inicio: 119.5, fim: 121 }] }),
    ];
    expect(linhaDoTempoDoVideo(indexar(linhas, LIVRO, recorte()), 'L')).toEqual([
      { minuto: 0, n: 0 },
      { minuto: 1, n: 2 },
      { minuto: 2, n: 1 },
      { minuto: 3, n: 0 },
      { minuto: 4, n: 1 },
    ]);
  });

  test('vídeo fora do recorte ou sem momentos: vazio', () => {
    expect(linhaDoTempoDoVideo(indexar(linhasBase(), LIVRO, recorte({ video: 'E' })), 'L')).toEqual([]);
    expect(linhaDoTempoDoVideo(indexar([linha({ video: 'L', id: 'x' })], LIVRO, recorte()), 'L')).toEqual([]);
  });
});

describe('porData (dia no fuso do computador)', () => {
  // o fuso do processo muda com a variável TZ
  beforeAll(() => {
    vi.stubEnv('TZ', 'America/Sao_Paulo');
  });
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  const linhas = () => [
    linha({ video: 'L', id: 'a', data: '2026-03-01T08:00:00Z' }),
    linha({ video: 'E', id: 'b', data: '2026-03-02T01:00:00Z' }), // 1º de março, 22h em São Paulo
    linha({ video: 'L', id: 'c', data: '2026-03-04T12:00:00Z' }),
    linha({ video: 'E', id: 'd', data: 'sem data' }),
  ];

  test('dia local: o comentário de 01h UTC cai na véspera; dias vazios no meio; data ilegível contada à parte', () => {
    expect(chaveDia(new Date('2026-03-02T01:00:00Z'))).toBe('2026-03-01');
    expect(chaveDia(new Date(2026, 2, 1, 23, 59))).toBe('2026-03-01');
    expect(porData(indexar(linhas(), LIVRO, recorte()), 'dia')).toEqual({
      pontos: [
        { inicio: '2026-03-01', L: 1, E: 1, total: 2 },
        { inicio: '2026-03-02', L: 0, E: 0, total: 0 },
        { inicio: '2026-03-03', L: 0, E: 0, total: 0 },
        { inicio: '2026-03-04', L: 1, E: 0, total: 1 },
      ],
      semData: 1,
    });
  });

  test('semana começa na segunda-feira (01/03/2026 é domingo)', () => {
    expect(porData(indexar(linhas(), LIVRO, recorte()), 'semana').pontos).toEqual([
      { inicio: '2026-02-23', L: 1, E: 1, total: 2 },
      { inicio: '2026-03-02', L: 1, E: 0, total: 1 },
    ]);
  });

  test('recorte de um vídeo; nenhuma data', () => {
    expect(porData(indexar(linhas(), LIVRO, recorte({ video: 'E' })), 'dia')).toEqual({ pontos: [{ inicio: '2026-03-01', L: 0, E: 1, total: 1 }], semData: 1 });
    expect(porData(indexar([], LIVRO, recorte()), 'semana')).toEqual({ pontos: [], semData: 0 });
  });

  test('linhasDoPeriodo: os comentários do dia ou da semana, no fuso local, dentro do recorte', () => {
    const x = indexar(linhas(), LIVRO, recorte());
    expect(linhasDoPeriodo(x, 'dia', '2026-03-01').map((l) => l.id)).toEqual(['a', 'b']);
    expect(linhasDoPeriodo(x, 'dia', '2026-03-02')).toEqual([]);
    expect(linhasDoPeriodo(x, 'semana', '2026-02-23').map((l) => l.id)).toEqual(['a', 'b']);
    expect(linhasDoPeriodo(x, 'semana', '2026-03-02').map((l) => l.id)).toEqual(['c']);
    // o tamanho da lista é o número do ponto do gráfico
    for (const periodo of ['dia', 'semana'] as const) {
      for (const p of porData(x, periodo).pontos) expect(linhasDoPeriodo(x, periodo, p.inicio)).toHaveLength(p.total);
    }
    // o vídeo fora do recorte e a data ilegível nunca entram
    expect(linhasDoPeriodo(indexar(linhas(), LIVRO, recorte({ video: 'L' })), 'dia', '2026-03-01').map((l) => l.id)).toEqual(['a']);
    expect(linhasDoPeriodo(x, 'dia', 'sem data')).toEqual([]);
  });
});
