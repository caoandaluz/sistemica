// Barra empilhada de posição (alinhado, contrário, indeterminado) em relação ao vídeo. Nunca só cor: a porcentagem
// escrita dentro de cada segmento (quando cabe), uma linha de texto embaixo de cada barra com os três valores e uma
// legenda com os rótulos. Base 0 mostra "sem dados". Cada segmento é uma marca clicável: `aoEscolher(id, posicao)`.
import type { Posicao, VideoId } from '../../compartilhado/tipos';
import { COR_VIDEO, ROTULO_POSICAO } from '../../compartilhado/rotulos';
import { SEM_DADOS, pct, textoPct } from '../analise/bases';
import { COR_POSICAO, comentarios, milhar, num, r2 } from './apoio';
import { GraficoSemDados, Marca, atributosSvg } from './Marca';
import { larguraEstimada, truncarParaLargura, umaLinha } from './texto';

export type BarraPosicao = {
  id: string;
  nome: string;
  A: number;
  C: number;
  I: number;
  /** Base das porcentagens; padrão A + C + I (a posição por categoria é sobre os comentários da categoria). */
  base?: number;
  /** Quando a barra é de um vídeo, a cor de Laje ou de Eduardo marca o rótulo (além do nome). */
  video?: VideoId;
  /** Texto a mais na linha de baixo da barra (por exemplo, a ironia): informação escrita, nunca só cor. */
  nota?: string;
};

export type PropsBarraEmpilhada = {
  titulo: string;
  barras: readonly BarraPosicao[];
  aoEscolher?: (id: string, posicao: Posicao) => void;
  largura?: number;
};

export const POSICOES: readonly Posicao[] = ['A', 'C', 'I'];

export type SegmentoCalculado = {
  posicao: Posicao;
  n: number;
  pct: number | null;
  x: number;
  w: number;
  /** Texto dentro do segmento; vazio quando não cabe (o valor segue na linha de baixo). */
  dentro: string;
  rotulo: string;
};

export type BarraCalculada = {
  id: string;
  nome: string;
  nomeCurto: string;
  video?: VideoId;
  total: number;
  semDados: boolean;
  top: number;
  segmentos: SegmentoCalculado[];
  legenda: string;
};

const FONTE = 12;
const FONTE_SEG = 11;
const MARGEM = 12;
const TOPO = 30;
const ALTURA_BARRA = 22;
const ALTURA_LINHA = 76;

/** Geometria (pura): larguras proporcionais ao número de comentários, sem passar da largura da barra. */
export function calcularBarraEmpilhada(barras: readonly BarraPosicao[], largura = 640): { largura: number; altura: number; barras: BarraCalculada[]; larguraBarra: number } {
  const larguraBarra = Math.max(60, largura - 2 * MARGEM);
  const calculadas = barras.map((b, i): BarraCalculada => {
    const n: Record<Posicao, number> = { A: num(b.A), C: num(b.C), I: num(b.I) };
    const soma = n.A + n.C + n.I;
    const total = b.base !== undefined && num(b.base) > 0 ? num(b.base) : soma;
    const nome = umaLinha(b.nome);
    let x = 0;
    const segmentos = POSICOES.map((p): SegmentoCalculado => {
      const pc = pct(n[p], total);
      const w = pc === null ? 0 : r2(Math.min(larguraBarra - x, (n[p] / total) * larguraBarra));
      const seg: SegmentoCalculado = {
        posicao: p,
        n: n[p],
        pct: pc,
        x: r2(MARGEM + x),
        w,
        dentro: '',
        rotulo: `${nome}, ${ROTULO_POSICAO[p]}: ${pc === null ? SEM_DADOS : `${textoPct(pc, 1)} (${comentarios(n[p])})`}`,
      };
      const longo = `${textoPct(pc, 1)} ${ROTULO_POSICAO[p]}`;
      if (pc !== null && w > 0) {
        if (larguraEstimada(longo, FONTE_SEG) + 10 <= w) seg.dentro = longo;
        else if (larguraEstimada(textoPct(pc, 1), FONTE_SEG) + 8 <= w) seg.dentro = textoPct(pc, 1);
      }
      x += w;
      return seg;
    });
    const nota = b.nota ? umaLinha(b.nota) : '';
    const legenda =
      total <= 0
        ? SEM_DADOS
        : [...POSICOES.map((p, k) => `${ROTULO_POSICAO[p]} ${textoPct(segmentos[k]!.pct, 1)} (${milhar(n[p])})`), ...(nota === '' ? [] : [nota])].join(' · ');
    return {
      id: b.id,
      nome: b.nome,
      nomeCurto: truncarParaLargura(nome, larguraBarra - 150, FONTE),
      video: b.video,
      total,
      semDados: total <= 0,
      top: TOPO + i * ALTURA_LINHA,
      segmentos,
      legenda: truncarParaLargura(legenda, larguraBarra, FONTE_SEG),
    };
  });
  return { largura, altura: TOPO + barras.length * ALTURA_LINHA + MARGEM - 8, barras: calculadas, larguraBarra };
}

export function BarraEmpilhada({ titulo, barras, aoEscolher, largura = 640 }: PropsBarraEmpilhada) {
  if (barras.length === 0) return <GraficoSemDados rotulo={titulo} />;
  const g = calcularBarraEmpilhada(barras, largura);
  let xLeg = MARGEM;
  const legendas = POSICOES.map((p) => {
    const x = xLeg;
    xLeg += larguraEstimada(ROTULO_POSICAO[p], FONTE) + 40;
    return { p, x };
  });
  return (
    <svg
      {...atributosSvg(Boolean(aoEscolher))}
      aria-label={`${titulo}: posição em relação ao vídeo (${POSICOES.map((p) => ROTULO_POSICAO[p]).join(', ')}), ${barras.length} ${barras.length === 1 ? 'barra' : 'barras'}`}
      width={g.largura}
      height={g.altura}
      viewBox={`0 0 ${g.largura} ${g.altura}`}
    >
      {legendas.map(({ p, x }) => (
        <g key={p}>
          <rect className="g-contorno" x={x} y={8} width={12} height={12} rx={2} fill={COR_POSICAO[p]} />
          <text x={x + 17} y={18} fontSize={FONTE} className="g-texto">
            {ROTULO_POSICAO[p]}
          </text>
        </g>
      ))}
      {g.barras.map((b, i) => (
        <g key={`${i}-${b.id}`}>
          {b.video && <rect x={MARGEM} y={b.top + 4} width={10} height={10} rx={2} fill={COR_VIDEO[b.video]} />}
          <text x={MARGEM + (b.video ? 16 : 0)} y={b.top + 13} fontSize={FONTE} fontWeight={600} className="g-texto">
            {b.nomeCurto}
            <title>{b.nome}</title>
          </text>
          <text x={largura - MARGEM} y={b.top + 13} textAnchor="end" fontSize={FONTE_SEG} className="g-suave">
            {b.semDados ? SEM_DADOS : comentarios(b.total)}
          </text>
          {b.semDados ? (
            <rect x={MARGEM} y={b.top + 20} width={g.larguraBarra} height={ALTURA_BARRA} rx={3} fill="none" stroke="#8c97a4" strokeDasharray="4 3" />
          ) : (
            b.segmentos.map((s) => {
              if (s.w <= 0) return null;
              const corpo = (
                <>
                  <rect className="g-realce g-contorno" x={s.x} y={b.top + 20} width={s.w} height={ALTURA_BARRA} fill={COR_POSICAO[s.posicao]} />
                  {s.dentro !== '' && (
                    <text x={s.x + s.w / 2} y={b.top + 20 + ALTURA_BARRA / 2 + 4} textAnchor="middle" fontSize={FONTE_SEG} fontWeight={600} fill="#ffffff">
                      {s.dentro}
                    </text>
                  )}
                </>
              );
              return (
                <Marca key={s.posicao} rotulo={s.rotulo} aoEscolher={aoEscolher ? () => aoEscolher(b.id, s.posicao) : undefined}>
                  {corpo}
                </Marca>
              );
            })
          )}
          <text x={MARGEM} y={b.top + 20 + ALTURA_BARRA + 16} fontSize={FONTE_SEG} className="g-suave">
            {b.legenda}
          </text>
        </g>
      ))}
    </svg>
  );
}
