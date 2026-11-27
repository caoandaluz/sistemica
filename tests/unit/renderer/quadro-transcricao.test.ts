import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QuadroTranscricao } from '../../../src/renderer/ficha/QuadroTranscricao';

const desenhar = (props: { segmentos: [] | null; falhou?: boolean }) =>
  renderToStaticMarkup(createElement(QuadroTranscricao, { ...props, videoRef: createRef<HTMLVideoElement>(), videoDisponivel: false, tempoInicial: 0 }));

describe('QuadroTranscricao', () => {
  it('leitura que falhou mostra erro, e não "sem transcrição"', () => {
    const html = desenhar({ segmentos: [], falhou: true });
    expect(html).toContain('Não foi possível ler a transcrição deste vídeo.');
    expect(html).not.toContain('não tem transcrição');
  });

  it('vídeo sem transcrição (lida, vazia) continua dizendo isso', () => {
    const html = desenhar({ segmentos: [] });
    expect(html).toContain('Este vídeo não tem transcrição no projeto.');
    expect(html).not.toContain('Não foi possível ler');
  });

  it('carregando', () => {
    expect(desenhar({ segmentos: null })).toContain('Carregando a transcrição');
  });
});
