// Entrada da prova do PNG (tests/e2e/exportar-png.spec.ts): o próprio código da interface (`exportarGrafico.ts`),
// empacotado pelo vite no teste e rodado dentro da janela real do app, com a CSP, o preload e o canal de verdade.
// Desenha com React um SVG com os rótulos perigosos do Review Focus 4 (só nós de texto) e o exporta.
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { prepararApi } from '../../../src/renderer/api';
import { lojaRecorte, molduraDaExportacao, recorteDe } from '../../../src/renderer/analise/lojaRecorte';
import { exportarGrafico, montarSvgExportado } from '../../../src/renderer/graficos/exportarGrafico';
import { Quadro } from '../../../src/renderer/graficos/Quadro';

export const ROTULOS = {
  comprido: 'Categoria com um nome muito comprido que não cabe na barra e precisa ser cortada sem partir nada '.repeat(3).trim(),
  emoji: 'Apoio 👍🏽 com tom de pele',
  bandeira: 'Brasil 🇧🇷 e família 👨‍👩‍👧',
  perigoso: '<img src=x onerror=alert(1)>',
};

function Grafico({ papel = 'img' }: { papel?: 'img' | 'group' }) {
  const linhas = Object.values(ROTULOS);
  return (
    <svg role={papel} aria-label="Prova do PNG" width={480} height={40 + linhas.length * 36} viewBox={`0 0 480 ${40 + linhas.length * 36}`} className="prova-png grafico-svg">
      {linhas.map((r, i) => (
        <g key={i} transform={`translate(0 ${30 + i * 36})`}>
          <rect x={0} y={-14} width={60 + i * 80} height={20} fill={i % 2 ? '#b3562f' : '#2f6fb3'} />
          <text x={8} y={0} style={{ fill: 'var(--texto)', fontSize: 13 }}>
            {r}
          </text>
        </g>
      ))}
    </svg>
  );
}

let raiz: HTMLDivElement | null = null;

/** Desenha o gráfico num canto da janela do app e devolve o SVG. */
export function desenhar(): SVGSVGElement {
  if (!raiz) {
    raiz = document.createElement('div');
    raiz.setAttribute('data-prova-png', '');
    document.body.appendChild(raiz);
    flushSync(() => createRoot(raiz!).render(<Grafico />));
    // o mesmo gráfico dentro de um Quadro: o botão "PNG" faz o caminho inteiro, com o recorte lido do projeto aberto
    const quadro = document.createElement('div');
    quadro.setAttribute('data-prova-quadro', '');
    document.body.appendChild(quadro);
    flushSync(() =>
      createRoot(quadro).render(
        <Quadro titulo="Prova do quadro" info="Quadro da prova do PNG.">
          <Grafico />
        </Quadro>,
      ),
    );
    // e com marcas clicáveis (role="group"): o Quadro acha o SVG pela classe, não pelo papel
    const quadroGrupo = document.createElement('div');
    quadroGrupo.setAttribute('data-prova-quadro-grupo', '');
    document.body.appendChild(quadroGrupo);
    flushSync(() =>
      createRoot(quadroGrupo).render(
        <Quadro titulo="Prova do quadro interativo" info="Quadro da prova do PNG, com role group.">
          <Grafico papel="group" />
        </Quadro>,
      ),
    );
  }
  return raiz.querySelector('svg')!;
}

/** A moldura (título e rodapé) que o Quadro manda, com o recorte padrão e o último evento do projeto aberto. */
export async function moldura(titulo: string) {
  await prepararApi();
  return molduraDaExportacao(titulo, recorteDe(lojaRecorte.obter(), null));
}

export async function exportar(nome: string, titulo: string, rodape: string) {
  await prepararApi();
  return exportarGrafico(desenhar(), { nome, titulo, rodape });
}

/** O SVG que vira PNG, serializado (para conferir que os rótulos saem como texto escapado). */
export function svgExportado(titulo: string, rodape: string): string {
  return montarSvgExportado(desenhar(), { titulo, rodape }).xml;
}
