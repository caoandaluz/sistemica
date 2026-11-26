import { describe, expect, it } from 'vitest';
import type { AplicacaoFicha } from '../../../src/compartilhado/tipos';
import { fatiasDestacadas } from '../../../src/renderer/ficha/destaques';

function aplic(codigo: string, faixas: { inicio: number; fim: number }[], extra: Partial<AplicacaoFicha> = {}): AplicacaoFicha {
  return {
    aplicacaoId: 1, codigo, citacao: 'x', fonte: 'comentario', regra: '', trechoVideo: '', camada: 'literal', faixas, citacaoLocalizada: true, ...extra,
  };
}

const soma = (f: { texto: string }[]) => f.map((x) => x.texto).join('');

describe('fatiasDestacadas', () => {
  it('fatias somadas reproduzem o texto exato', () => {
    const texto = 'Gracias por el trabajo, excelente relato 🙏 y más';
    const f = fatiasDestacadas(texto, [aplic('A', [{ inicio: 0, fim: 7 }]), aplic('B', [{ inicio: 24, fim: 40 }])]);
    expect(soma(f)).toBe(texto);
    expect(f.filter((x) => x.codigos.length > 0).map((x) => [x.texto, x.codigos])).toEqual([
      ['Gracias', ['A']],
      [Array.from(texto).slice(24, 40).join(''), ['B']],
    ]);
  });

  it('sem aplicações o texto vem numa fatia só, sem códigos', () => {
    expect(fatiasDestacadas('olá', [])).toEqual([{ texto: 'olá', codigos: [] }]);
    expect(fatiasDestacadas('', [])).toEqual([]);
  });

  it('duas citações que se sobrepõem: a fatia comum leva os dois códigos', () => {
    const f = fatiasDestacadas('0123456789', [aplic('A', [{ inicio: 0, fim: 6 }]), aplic('B', [{ inicio: 4, fim: 9 }])]);
    expect(f).toEqual([
      { texto: '0123', codigos: ['A'] },
      { texto: '45', codigos: ['A', 'B'] },
      { texto: '678', codigos: ['B'] },
      { texto: '9', codigos: [] },
    ]);
  });

  it('o mesmo código aplicado duas vezes sobre a mesma faixa aparece uma vez', () => {
    const f = fatiasDestacadas('abcdef', [aplic('A', [{ inicio: 1, fim: 3 }]), aplic('A', [{ inicio: 1, fim: 3 }], { aplicacaoId: 2 })]);
    expect(f.find((x) => x.codigos.length > 0)).toEqual({ texto: 'bc', codigos: ['A'] });
  });

  it('borda no meio de uma bandeira é empurrada para fora: a bandeira fica inteira dentro do destaque', () => {
    const texto = 'a 🇧🇷 b'; // pontos de código: a, espaço, 🇧, 🇷, espaço, b
    // a faixa cai entre as duas letras regionais (pontos 2 e 3)
    const f = fatiasDestacadas(texto, [aplic('A', [{ inicio: 3, fim: 5 }])]);
    expect(soma(f)).toBe(texto);
    const marcado = f.find((x) => x.codigos.length > 0);
    expect(marcado?.texto).toBe('🇧🇷 ');
    // e o fim no meio da bandeira também vai para fora
    const g = fatiasDestacadas(texto, [aplic('A', [{ inicio: 0, fim: 3 }])]);
    expect(g.find((x) => x.codigos.length > 0)?.texto).toBe('a 🇧🇷');
  });

  it('citação não localizada não gera destaque', () => {
    const f = fatiasDestacadas('texto qualquer', [aplic('A', [], { citacaoLocalizada: false }), aplic('B', [{ inicio: 0, fim: 5 }], { citacaoLocalizada: false })]);
    expect(f).toEqual([{ texto: 'texto qualquer', codigos: [] }]);
  });

  it('tom de pele 👍🏽 nunca partido', () => {
    const texto = 'ótimo 👍🏽 mesmo';
    const pontos = Array.from(texto);
    const iDedo = pontos.indexOf('👍');
    for (const [inicio, fim] of [[iDedo + 1, iDedo + 2], [iDedo, iDedo + 1], [iDedo + 1, iDedo + 3]] as const) {
      const f = fatiasDestacadas(texto, [aplic('A', [{ inicio, fim }])]);
      expect(soma(f)).toBe(texto);
      for (const fatia of f) {
        expect(fatia.texto.includes('👍')).toBe(fatia.texto.includes('🏽'));
      }
    }
  });

  it('faixa fora do texto é cortada, faixa vazia é ignorada', () => {
    const f = fatiasDestacadas('abc', [aplic('A', [{ inicio: 2, fim: 99 }, { inicio: 1, fim: 1 }])]);
    expect(f).toEqual([{ texto: 'ab', codigos: [] }, { texto: 'c', codigos: ['A'] }]);
  });
});
