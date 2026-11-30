// Linha do tempo em barras: comentários por minuto do vídeo (uma série, a cor do vídeo) ou por dia (Laje e Eduardo
// empilhados). Eixo com números inteiros, rótulos do eixo de tempo espaçados para não se sobrepor, legenda com o nome
// de cada série. Cada barra com comentários é uma marca clicável (`aoEscolher(id)`); como pode haver centenas, só uma
// fica na ordem do Tab (tabindex móvel, setas esquerda e direita, Home e End).
import { useEffect, useRef, useState } from 'react';
import type { VideoId } from '../../compartilhado/tipos';
import { COR_VIDEO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { PontoData } from '../analise/tempo';
import { comentarios, escalaNice, milhar, num, proximoIndice, r2 } from './apoio';
import { GraficoSemDados, Marca, atributosSvg } from './Marca';
import { larguraEstimada, truncarParaLargura, umaLinha } from './texto';

export type PontoTempo = { id: string; rotulo: string; L: number; E: number };

export type PropsLinhaDoTempo = {
  titulo: string;
  pontos: readonly PontoTempo[];
  /** Séries desenhadas, de baixo para cima (padrão: Laje e Eduardo). */
  series?: readonly VideoId[];
  aoEscolher?: (id: string) => void;
  largura?: number;
};

/** `{minuto, n}[]` de `linhaDoTempoDoVideo` para os pontos do gráfico (uma série: o vídeo). */
export function pontosPorMinuto(linha: readonly { minuto: number; n: number }[], video: VideoId): PontoTempo[] {
  return linha.map((p) => ({ id: String(p.minuto), rotulo: `${p.minuto} min`, L: video === 'L' ? num(p.n) : 0, E: video === 'E' ? num(p.n) : 0 }));
}

/** `PontoData[]` de `porData` (início `AAAA-MM-DD`) para os pontos do gráfico; o rótulo é `dd/mm` (com o ano no título). */
export function pontosPorData(pontos: readonly PontoData[]): PontoTempo[] {
  return pontos.map((p) => {
    const [a = '', m = '', d = ''] = p.inicio.split('-');
    return { id: p.inicio, rotulo: `${d}/${m}/${a}`, L: num(p.L), E: num(p.E) };
  });
}

export type BarraTempo = {
  id: string;
  rotulo: string;
  x: number;
  total: number;
  segmentos: { video: VideoId; y: number; h: number; n: number }[];
  /** Aria-label e dica: o ponto por extenso. */
  descricao: string;
  /** Marca de eixo (o rótulo escrito embaixo), ou vazio. */
  textoEixo: string;
};

const MARGEM_E = 44;
const MARGEM_D = 12;
const TOPO = 34;
const ALTURA = 180;
const PASSO_MIN = 6;
const FONTE = 11;

/** Geometria (pura). A largura cresce com o número de pontos (passo mínimo de 6 px) e o contêiner rola. */
export function calcularLinhaDoTempo(
  pontos: readonly PontoTempo[],
  series: readonly VideoId[] = ['L', 'E'],
  largura = 640,
): { largura: number; altura: number; barras: BarraTempo[]; marcas: { valor: number; y: number }[]; passo: number; base: number; semDados: boolean } {
  const n = pontos.length;
  const total = (p: PontoTempo) => series.reduce((s, v) => s + num(p[v]), 0);
  const maximo = pontos.reduce((m, p) => Math.max(m, total(p)), 0);
  const { topo, marcas } = escalaNice(maximo);
  const passo = Math.max(PASSO_MIN, n > 0 ? (largura - MARGEM_E - MARGEM_D) / n : PASSO_MIN);
  const larguraTotal = Math.max(largura, MARGEM_E + n * passo + MARGEM_D);
  const base = TOPO + ALTURA;
  const maiorRotulo = pontos.reduce((m, p) => Math.max(m, larguraEstimada(umaLinha(p.rotulo), FONTE)), 0);
  const cada = Math.max(1, Math.ceil((maiorRotulo + 8) / passo));
  const barras = pontos.map((p, i): BarraTempo => {
    let acima = base;
    const segmentos: BarraTempo['segmentos'] = [];
    for (const v of series) {
      const q = num(p[v]);
      if (q <= 0) continue;
      const h = r2((q / topo) * ALTURA);
      acima -= h;
      segmentos.push({ video: v, y: r2(acima), h, n: q });
    }
    const rotulo = umaLinha(p.rotulo);
    const partes = series.length > 1 ? ` (${series.map((v) => `${ROTULO_VIDEO[v]} ${milhar(num(p[v]))}`).join(', ')})` : '';
    return {
      id: p.id,
      rotulo,
      x: r2(MARGEM_E + i * passo),
      total: total(p),
      segmentos,
      descricao: `${rotulo}: ${comentarios(total(p))}${partes}`,
      textoEixo: i % cada === 0 ? truncarParaLargura(rotulo, passo * cada - 4, FONTE) : '',
    };
  });
  return {
    largura: Math.ceil(larguraTotal),
    altura: base + 40,
    barras,
    marcas: marcas.map((valor) => ({ valor, y: r2(base - (valor / topo) * ALTURA) })),
    passo: r2(passo),
    base,
    semDados: maximo <= 0,
  };
}

export function LinhaDoTempo({ titulo, pontos, series = ['L', 'E'], aoEscolher, largura = 640 }: PropsLinhaDoTempo) {
  const g = calcularLinhaDoTempo(pontos, series, largura);
  const habilitadas = g.barras.map((b, i) => (b.total > 0 ? i : -1)).filter((i) => i >= 0);
  const [foco, setFoco] = useState(0);
  const moverFoco = useRef(false);
  const refs = useRef(new Map<number, SVGGElement>());
  const posFoco = Math.min(foco, Math.max(0, habilitadas.length - 1));

  useEffect(() => {
    if (!moverFoco.current) return;
    moverFoco.current = false;
    const i = habilitadas[posFoco];
    if (i !== undefined) refs.current.get(i)?.focus();
  });

  if (pontos.length === 0 || g.semDados) return <GraficoSemDados rotulo={titulo} />;
  const legendas = series.map((v, k) => ({ v, x: MARGEM_E + k * 100 }));
  return (
    <div className="g-rolagem g-tempo" role={aoEscolher ? undefined : 'region'} aria-label={aoEscolher ? undefined : titulo} tabIndex={aoEscolher ? undefined : 0}>
      <svg
        {...atributosSvg(Boolean(aoEscolher))}
        aria-label={`${titulo}: ${g.barras.length} ${g.barras.length === 1 ? 'ponto' : 'pontos'} no tempo (${series.map((v) => ROTULO_VIDEO[v]).join(' e ')})`}
        width={g.largura}
        height={g.altura}
        viewBox={`0 0 ${g.largura} ${g.altura}`}
      >
        {legendas.map(({ v, x }) => (
          <g key={v}>
            <rect x={x} y={8} width={12} height={12} rx={2} fill={COR_VIDEO[v]} />
            <text x={x + 17} y={18} fontSize={12} className="g-texto">
              {ROTULO_VIDEO[v]}
            </text>
          </g>
        ))}
        {g.marcas.map((m) => (
          <g key={m.valor}>
            <line x1={MARGEM_E} x2={g.largura - MARGEM_D} y1={m.y} y2={m.y} className="g-linha" strokeWidth={1} />
            <text x={MARGEM_E - 6} y={m.y + 4} textAnchor="end" fontSize={FONTE} className="g-suave">
              {milhar(m.valor)}
            </text>
          </g>
        ))}
        {g.barras.map((b, i) => {
          const pos = habilitadas.indexOf(i);
          const largBarra = Math.max(1, g.passo * 0.8);
          const xBarra = b.x + (g.passo - largBarra) / 2;
          return (
            <g key={`${i}-${b.id}`}>
              {b.total > 0 && (
                <Marca
                  rotulo={b.descricao}
                  aoEscolher={aoEscolher ? () => aoEscolher(b.id) : undefined}
                  tabIndex={pos === posFoco ? 0 : -1}
                  refMarca={(el) => {
                    if (el) refs.current.set(i, el);
                    else refs.current.delete(i);
                  }}
                  aoFocar={() => setFoco(pos)}
                  aoTeclar={(e) => {
                    const prox = proximoIndice(pos, e.key, habilitadas.length);
                    if (prox === null) return;
                    e.preventDefault();
                    moverFoco.current = true;
                    setFoco(prox);
                  }}
                >
                  <rect x={b.x} y={TOPO} width={g.passo} height={ALTURA} fill="transparent" />
                  {b.segmentos.map((s) => (
                    <rect key={s.video} className="g-realce" x={r2(xBarra)} y={s.y} width={r2(largBarra)} height={s.h} fill={COR_VIDEO[s.video]} />
                  ))}
                </Marca>
              )}
              {b.textoEixo !== '' && (
                <text x={r2(b.x + g.passo / 2)} y={g.base + 16} textAnchor="middle" fontSize={FONTE} className="g-suave">
                  {b.textoEixo}
                </text>
              )}
            </g>
          );
        })}
        <line x1={MARGEM_E} x2={g.largura - MARGEM_D} y1={g.base} y2={g.base} className="g-linha" strokeWidth={1} />
      </svg>
    </div>
  );
}
