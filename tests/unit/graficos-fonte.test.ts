import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Amarras entre os componentes de gráfico e os arquivos de estilo/Quadro (os testes de renderer não leem arquivos).
const ler = (caminho: string) => readFileSync(caminho, 'utf8');

describe('gráficos: fonte', () => {
  it('o Quadro acha o SVG a exportar pela classe grafico-svg (role img e role group)', () => {
    const quadro = ler('src/renderer/graficos/Quadro.tsx');
    expect(quadro).toContain('querySelector<SVGSVGElement>(SELETOR_GRAFICO)');
    expect(quadro).not.toContain('svg[role=');
    expect(ler('src/renderer/graficos/Marca.tsx')).toContain("SELETOR_GRAFICO = 'svg.grafico-svg'");
  });

  it('os tokens do tema escuro usados no teste de contraste são os do estilo.css', () => {
    const css = ler('src/renderer/estilo.css');
    const tokens = (nome: string) => [...css.matchAll(new RegExp(`--${nome}: (#[0-9a-f]{6})`, 'g'))].map((m) => m[1]);
    expect(tokens('superficie')[1]).toBe('#1b2129');
    expect(tokens('texto')[1]).toBe('#e9edf2');
  });

  it('o contorno dos gráficos usa a cor do texto do tema', () => {
    expect(ler('src/renderer/graficos/graficos.css')).toMatch(/\.g-contorno\s*\{[^}]*stroke:\s*var\(--texto\)/);
  });
});
