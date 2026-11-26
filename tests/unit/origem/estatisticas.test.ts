import { describe, expect, test } from 'vitest';
import { estatisticas } from '../../../src/origem/estatisticas';
import { lerMestre } from '../../../src/origem/mestre';
import type { RegistroMestre } from '../../../src/origem/tipos';
import { fixture } from './fixture';

const reg = (id: string, codigos: [string, string?][], extra: Partial<RegistroMestre> = {}): RegistroMestre => ({
  video: 'L', id, codigos: codigos.map(([codigo, regra]) => ({ codigo, citacao: '', fonte: 'comentário', regra: regra ?? '', trecho_video: '' })),
  atores: [], posicao: 'A', ironia: '', origem: '', regra_posicao: '', trecho_video_posicao: '', nota: '',
  momento_video: [], duvida: '', historico: [], origem_registro: '', ...extra,
});

describe('estatisticas', () => {
  test('estatísticas do fictício', () => {
    expect(estatisticas(lerMestre(fixture('mestre.jsonl')))).toEqual({
      comentarios: 48, // 50 menos 2 excluídos (Tarefa 6b)
      porVideo: { L: 27, E: 21 },
      aplicacoes: 66,
      paresDistintos: 65, // L C0017 aplica o mesmo código duas vezes (literal e R17)
      comR17: 2,
      comDuvida: 3,
      comMomento: 4,
      seisOuMais: 1,
    });
  });
  test('SEM não conta para seis ou mais; repetição não conta duas vezes', () => {
    const cinco = reg('C1', [['A'], ['B'], ['C'], ['D'], ['E'], ['SEM']]);
    const seis = reg('C2', [['A'], ['B'], ['C'], ['D'], ['E'], ['F'], ['F', 'R17']]);
    const e = estatisticas([cinco, seis]);
    expect(e.seisOuMais).toBe(1);
    expect(e.aplicacoes).toBe(13);
    expect(e.paresDistintos).toBe(12);
    expect(e.comR17).toBe(1);
  });
  test('mesmo id em vídeos diferentes são pares diferentes', () => {
    const e = estatisticas([reg('C1', [['A']]), { ...reg('C1', [['A']]), video: 'E' }]);
    expect(e.paresDistintos).toBe(2);
    expect(e.porVideo).toEqual({ L: 1, E: 1 });
  });
});
