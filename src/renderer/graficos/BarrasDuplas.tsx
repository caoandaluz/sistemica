// Barras duplas Laje × Eduardo por categoria: lado a lado (duas barras por linha) ou espelhadas (Laje para a esquerda,
// Eduardo para a direita, a partir de um eixo central). Laje `#2f6fb3` e Eduardo `#b3562f`, sempre por cor e por rótulo
// (a legenda e a inicial no valor de cada barra). Porcentagem com base 0 (`null`) mostra "sem dados", nunca NaN.
// Cada barra é uma marca clicável: `aoEscolher(id, video)`.
import type { VideoId } from '../../compartilhado/tipos';
import { COR_VIDEO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import { SEM_DADOS, textoPct } from '../analise/bases';
import { comentarios, milhar, num, r2 } from './apoio';
import { GraficoSemDados, Marca, atributosSvg } from './Marca';
import { truncarParaLargura, umaLinha } from './texto';

export type LinhaDupla = { id: string; nome: string; L: number; E: number; pctL: number | null; pctE: number | null };

export type ModoBarrasDuplas = 'lado' | 'espelhado';
export type MetricaBarrasDuplas = 'pct' | 'n';

export type PropsBarrasDuplas = {
  /** Nome do gráfico (vai no aria-label). */
  titulo: string;
  linhas: readonly LinhaDupla[];
  modo?: ModoBarrasDuplas;
  /** O que a barra mede: porcentagem sobre os elegíveis do vídeo (padrão) ou número de comentários. */
  metrica?: MetricaBarrasDuplas;
  /** Com ele, cada barra é um botão (Tab, Enter, espaço). */
  aoEscolher?: (id: string, video: VideoId) => void;
  largura?: number;
};

export type BarraCalculada = {
  video: VideoId;
  x: number;
  y: number;
  w: number;
  h: number;
  /** `null`: base 0, sem barra e com "sem dados". */
  valor: number | null;
  texto: string;
  xTexto: number;
  yTexto: number;
  ancora: 'start' | 'end';
  rotulo: string;
};

export type LinhaCalculada = { id: string; nome: string; nomeCurto: string; yRotulo: number; barras: BarraCalculada[] };

export const FONTE = 12;
const FONTE_VALOR = 11;
const MARGEM = 12;
const LARGURA_ROTULO = 176;
const LARGURA_VALOR = 84;
const TOPO = 30;
const ALTURA_BARRA = 14;
const ESPACO = 3;

function textoValor(video: VideoId, v: number | null, metrica: MetricaBarrasDuplas): string {
  const inicial = video === 'L' ? 'L' : 'E';
  if (v === null) return `${inicial} ${SEM_DADOS}`;
  return `${inicial} ${metrica === 'pct' ? textoPct(v, 1) : milhar(v)}`;
}

/** Geometria das barras (pura): o componente só desenha o que sai daqui. */
export function calcularBarrasDuplas(
  linhas: readonly LinhaDupla[],
  { modo = 'lado', metrica = 'pct', largura = 640 }: { modo?: ModoBarrasDuplas; metrica?: MetricaBarrasDuplas; largura?: number } = {},
): { largura: number; altura: number; linhas: LinhaCalculada[]; xEixo: number; maximo: number } {
  const valorDe = (l: LinhaDupla, v: VideoId): number | null => {
    if (metrica === 'n') return num(l[v]);
    const p = v === 'L' ? l.pctL : l.pctE;
    return p === null || !Number.isFinite(p) ? null : num(p);
  };
  let maximo = 0;
  for (const l of linhas) for (const v of ['L', 'E'] as const) maximo = Math.max(maximo, valorDe(l, v) ?? 0);

  const x0 = MARGEM + LARGURA_ROTULO + 8;
  const espelhado = modo === 'espelhado';
  const area = Math.max(40, largura - x0 - MARGEM - (espelhado ? 2 * LARGURA_VALOR : LARGURA_VALOR));
  const meia = area / 2;
  const xEixo = x0 + LARGURA_VALOR + meia;
  const altLinha = espelhado ? 28 : 2 * ALTURA_BARRA + ESPACO + 14;
  const altBarra = espelhado ? 16 : ALTURA_BARRA;

  const calculadas = linhas.map((l, i): LinhaCalculada => {
    const topo = TOPO + i * altLinha;
    const nomeLinha = umaLinha(l.nome);
    const barras = (['L', 'E'] as const).map((video): BarraCalculada => {
      const valor = valorDe(l, video);
      const comprimento = valor === null || maximo <= 0 ? 0 : (valor / maximo) * (espelhado ? meia : area);
      const w = r2(valor !== null && valor > 0 ? Math.max(comprimento, 2) : 0);
      const n = num(l[video]);
      const pctBruto = video === 'L' ? l.pctL : l.pctE;
      const pctOk = pctBruto !== null && Number.isFinite(pctBruto);
      const rotulo = `${nomeLinha}, ${ROTULO_VIDEO[video]}: ${pctOk ? textoPct(num(pctBruto), 1) : SEM_DADOS} (${comentarios(n)})`;
      let x: number;
      let y: number;
      let xTexto: number;
      let ancora: 'start' | 'end';
      if (espelhado) {
        y = topo + (altLinha - altBarra) / 2;
        if (video === 'L') {
          x = xEixo - w;
          xTexto = x - 4;
          ancora = 'end';
        } else {
          x = xEixo;
          xTexto = x + w + 4;
          ancora = 'start';
        }
      } else {
        y = topo + 7 + (video === 'L' ? 0 : ALTURA_BARRA + ESPACO);
        x = x0;
        xTexto = x + w + 4;
        ancora = 'start';
      }
      return { video, x: r2(x), y: r2(y), w, h: altBarra, valor, texto: textoValor(video, valor, metrica), xTexto: r2(xTexto), yTexto: r2(y + altBarra - 3), ancora, rotulo };
    });
    return { id: l.id, nome: l.nome, nomeCurto: truncarParaLargura(nomeLinha, LARGURA_ROTULO, FONTE), yRotulo: r2(topo + altLinha / 2 + 4), barras };
  });
  return { largura, altura: TOPO + linhas.length * altLinha + MARGEM, linhas: calculadas, xEixo: r2(xEixo), maximo };
}

export function BarrasDuplas({ titulo, linhas, modo = 'lado', metrica = 'pct', aoEscolher, largura = 640 }: PropsBarrasDuplas) {
  if (linhas.length === 0) return <GraficoSemDados rotulo={titulo} />;
  const g = calcularBarrasDuplas(linhas, { modo, metrica, largura });
  const espelhado = modo === 'espelhado';
  const xLegenda = MARGEM + LARGURA_ROTULO + 8;
  return (
    <svg
      {...atributosSvg(Boolean(aoEscolher))}
      aria-label={`${titulo}: ${ROTULO_VIDEO.L} e ${ROTULO_VIDEO.E} ${espelhado ? 'espelhados' : 'lado a lado'}, ${linhas.length} ${linhas.length === 1 ? 'item' : 'itens'}`}
      width={g.largura}
      height={g.altura}
      viewBox={`0 0 ${g.largura} ${g.altura}`}
    >
      {(['L', 'E'] as const).map((v, i) => (
        <g key={v}>
          <rect x={xLegenda + i * 90} y={8} width={12} height={12} rx={2} fill={COR_VIDEO[v]} />
          <text x={xLegenda + i * 90 + 17} y={18} fontSize={FONTE} className="g-texto">
            {ROTULO_VIDEO[v]}
          </text>
        </g>
      ))}
      {espelhado && <line x1={g.xEixo} x2={g.xEixo} y1={TOPO - 4} y2={g.altura - MARGEM + 4} className="g-linha" strokeWidth={1} />}
      {g.linhas.map((l, i) => (
        <g key={`${i}-${l.id}`}>
          <text x={MARGEM + LARGURA_ROTULO} y={l.yRotulo} textAnchor="end" fontSize={FONTE} className="g-texto">
            {l.nomeCurto}
            <title>{l.nome}</title>
          </text>
          {l.barras.map((b) => (
            <Marca key={b.video} rotulo={b.rotulo} aoEscolher={aoEscolher ? () => aoEscolher(l.id, b.video) : undefined}>
              {b.w > 0 && <rect className="g-realce" x={b.x} y={b.y} width={b.w} height={b.h} rx={2} fill={COR_VIDEO[b.video]} />}
              <text x={b.xTexto} y={b.yTexto} textAnchor={b.ancora} fontSize={FONTE_VALOR} className="g-texto">
                {b.texto}
              </text>
            </Marca>
          ))}
        </g>
      ))}
    </svg>
  );
}
