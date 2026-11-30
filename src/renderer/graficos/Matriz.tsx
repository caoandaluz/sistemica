// Matriz de coocorrência de categorias (mapa de calor com os números escritos em cada célula). Com 33 × 33 os números
// continuam legíveis: a célula tem tamanho mínimo (o contêiner rola) e a fonte do número escala para caber. Teclado:
// tabindex móvel (só uma célula na ordem do Tab; setas, Home/End e Ctrl+Home/End movem; Enter e espaço escolhem).
// Fora da diagonal, "comentários com as duas categorias"; na diagonal, "comentários com a categoria".
import { useEffect, useMemo, useRef, useState } from 'react';
import { COR_TEXTO_ESCURO, comentarios, corLegivel, misturar, milhar, num, proximaCelula, r2, type Celula } from './apoio';
import { GraficoSemDados, Marca, atributosSvg } from './Marca';
import { larguraEstimada, truncarParaLargura, umaLinha } from './texto';

export type PropsMatriz = {
  titulo: string;
  ids: readonly string[];
  nomes: readonly string[];
  /** `valores[i][j]`: comentários com as categorias i e j; a diagonal é a contagem da categoria. */
  valores: readonly (readonly number[])[];
  /** Com ele, cada célula é um botão: `aoEscolher(idLinha, idColuna)` (na diagonal os dois são iguais). */
  aoEscolher?: (a: string, b: string) => void;
  /** Largura em que a matriz tenta caber; abaixo do tamanho mínimo da célula, o contêiner rola. */
  larguraDisponivel?: number;
};

export const CELULA_MIN = 32;
export const CELULA_MAX = 44;
export const FONTE_MAX = 12;
export const FONTE_MIN = 9;
const MARGEM = 8;
const LARGURA_ROTULO_LINHA = 170;
const ALTURA_ROTULO_COLUNA = 128;
const COMPRIMENTO_ROTULO_COLUNA = 140;
const FONTE_ROTULO = 11;
const ANGULO = -55;
const BAIXO = '#f3f8f7';
const ALTO = '#0f5d57';
// duas faixas, sem os tons do meio (nenhum texto, branco ou escuro, chega a 4,5:1 sobre eles): claros com texto escuro,
// escuros com texto branco
const CLARO_FIM = '#6fb3aa';
const ESCURO_INI = '#2a7f77';

/** Cor de fundo da rampa de calor, de 0 (sem comentários juntos) a 1 (o maior valor fora da diagonal). */
export function corDaRampa(t: number): string {
  const k = Math.min(1, Math.max(0, t));
  return k < 0.5 ? misturar(BAIXO, CLARO_FIM, k / 0.5) : misturar(ESCURO_INI, ALTO, (k - 0.5) / 0.5);
}
const DIAGONAL = '#d9dee5';

/** O maior tamanho de fonte (de FONTE_MAX a FONTE_MIN) em que o texto cabe na célula, com folga de 4 px. */
export function fonteDaCelula(texto: string, celula: number): number {
  for (let f = FONTE_MAX; f > FONTE_MIN; f--) if (larguraEstimada(texto, f) <= celula - 4) return f;
  return FONTE_MIN;
}

export type CelulaCalculada = { l: number; c: number; x: number; y: number; valor: number; fundo: string; cor: string; texto: string; fonte: number; diagonal: boolean };

/** Geometria e cores (puras). Intensidade da cor: valor sobre o maior valor fora da diagonal. */
export function calcularMatriz(
  valores: readonly (readonly number[])[],
  n: number,
  larguraDisponivel = 800,
): { celula: number; largura: number; altura: number; x0: number; y0: number; celulas: CelulaCalculada[]; maximoFora: number } {
  const v = (i: number, j: number) => num(valores[i]?.[j]);
  let maiorTexto = '0';
  let maximoFora = 0;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const t = milhar(v(i, j));
      if (t.length > maiorTexto.length) maiorTexto = t;
      if (i !== j) maximoFora = Math.max(maximoFora, v(i, j));
    }
  const x0 = MARGEM + LARGURA_ROTULO_LINHA + 8;
  const y0 = ALTURA_ROTULO_COLUNA;
  const cabe = n > 0 ? Math.floor((larguraDisponivel - x0 - 90) / n) : CELULA_MAX;
  const minimaParaNumeros = Math.ceil(larguraEstimada(maiorTexto, FONTE_MIN) + 6);
  const celula = Math.max(CELULA_MIN, minimaParaNumeros, Math.min(CELULA_MAX, cabe));
  const celulas: CelulaCalculada[] = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const valor = v(i, j);
      const diagonal = i === j;
      const fundo = diagonal ? DIAGONAL : corDaRampa(maximoFora > 0 ? valor / maximoFora : 0);
      const texto = milhar(valor);
      celulas.push({
        l: i,
        c: j,
        x: x0 + j * celula,
        y: y0 + i * celula,
        valor,
        fundo,
        cor: diagonal ? COR_TEXTO_ESCURO : corLegivel(fundo),
        texto,
        fonte: fonteDaCelula(texto, celula),
        diagonal,
      });
    }
  return { celula, largura: Math.max(x0 + n * celula + 90, x0 + 360), altura: y0 + n * celula + 80, x0, y0, celulas, maximoFora };
}

export function Matriz({ titulo, ids, nomes, valores, aoEscolher, larguraDisponivel = 800 }: PropsMatriz) {
  const n = ids.length;
  const [foco, setFoco] = useState<Celula>({ l: 0, c: 0 });
  const moverFoco = useRef(false);
  const refs = useRef(new Map<string, SVGGElement>());
  const atual = { l: Math.min(foco.l, Math.max(0, n - 1)), c: Math.min(foco.c, Math.max(0, n - 1)) };

  useEffect(() => {
    if (!moverFoco.current) return;
    moverFoco.current = false;
    refs.current.get(`${atual.l},${atual.c}`)?.focus();
  });

  // geometria, nomes e cortes dos rótulos (a parte cara: 33 × 33 células e 66 cortes por grafema) só mudam com os dados
  const { g, completos, curtosColuna, curtosLinha } = useMemo(() => {
    const g = calcularMatriz(valores, n, larguraDisponivel);
    const completos = Array.from({ length: n }, (_, i) => umaLinha(nomes[i] ?? ids[i] ?? ''));
    return {
      g,
      completos,
      curtosColuna: completos.map((x) => truncarParaLargura(x, COMPRIMENTO_ROTULO_COLUNA, FONTE_ROTULO)),
      curtosLinha: completos.map((x) => truncarParaLargura(x, LARGURA_ROTULO_LINHA, FONTE_ROTULO)),
    };
  }, [valores, nomes, ids, n, larguraDisponivel]);

  if (n === 0) return <GraficoSemDados rotulo={titulo} />;
  const nome = (i: number) => completos[i]!;
  const cols = completos.map((_, i) => i);
  const larguraRampa = 24;

  return (
    <div className="g-rolagem g-matriz" role={aoEscolher ? undefined : 'region'} aria-label={aoEscolher ? undefined : titulo} tabIndex={aoEscolher ? undefined : 0}>
      <svg
        {...atributosSvg(Boolean(aoEscolher))}
        aria-label={`${titulo}: ${n} ${n === 1 ? 'categoria' : 'categorias'}; em cada célula, o número de comentários com as duas categorias`}
        width={g.largura}
        height={g.altura}
        viewBox={`0 0 ${g.largura} ${g.altura}`}
      >
        {cols.map((i) => (
          <text key={`c${i}`} transform={`translate(${r2(g.x0 + i * g.celula + g.celula / 2)} ${g.y0 - 6}) rotate(${ANGULO})`} fontSize={FONTE_ROTULO} className="g-texto">
            {curtosColuna[i]}
            <title>{nome(i)}</title>
          </text>
        ))}
        {cols.map((i) => (
          <text key={`l${i}`} x={g.x0 - 6} y={r2(g.y0 + i * g.celula + g.celula / 2 + 4)} textAnchor="end" fontSize={FONTE_ROTULO} className="g-texto">
            {curtosLinha[i]}
            <title>{nome(i)}</title>
          </text>
        ))}
        {g.celulas.map((c) => {
          const rotulo = c.diagonal ? `${nome(c.l)}: ${comentarios(c.valor)}` : `${nome(c.l)} e ${nome(c.c)}: ${comentarios(c.valor)} com as duas`;
          const ativa = c.l === atual.l && c.c === atual.c;
          return (
            <Marca
              key={`${c.l}-${c.c}`}
              rotulo={rotulo}
              aoEscolher={aoEscolher ? () => aoEscolher(ids[c.l]!, ids[c.c]!) : undefined}
              tabIndex={ativa ? 0 : -1}
              refMarca={(el) => {
                if (el) refs.current.set(`${c.l},${c.c}`, el);
                else refs.current.delete(`${c.l},${c.c}`);
              }}
              aoFocar={() => setFoco((f) => (f.l === c.l && f.c === c.c ? f : { l: c.l, c: c.c }))}
              aoTeclar={(e) => {
                const prox = proximaCelula({ l: c.l, c: c.c }, e.key, n, e.ctrlKey);
                if (!prox) return;
                e.preventDefault();
                moverFoco.current = true;
                setFoco(prox);
              }}
            >
              <rect className="g-realce" x={c.x} y={c.y} width={g.celula - 1} height={g.celula - 1} fill={c.fundo} />
              <text x={r2(c.x + (g.celula - 1) / 2)} y={r2(c.y + (g.celula - 1) / 2 + c.fonte * 0.35)} textAnchor="middle" fontSize={c.fonte} fontWeight={c.diagonal ? 700 : 400} fill={c.cor}>
                {c.texto}
              </text>
            </Marca>
          );
        })}
        <g>
          <rect x={g.x0} y={g.y0 + n * g.celula + 14} width={larguraRampa} height={16} fill={DIAGONAL} />
          <text x={g.x0 + larguraRampa + 6} y={g.y0 + n * g.celula + 26} fontSize={FONTE_ROTULO} className="g-texto">
            Diagonal: comentários da categoria
          </text>
          {[0, 0.25, 0.5, 0.75, 1].map((t, k) => (
            <rect key={k} x={g.x0 + k * larguraRampa} y={g.y0 + n * g.celula + 38} width={larguraRampa} height={16} fill={corDaRampa(t)} stroke="#8c97a4" strokeWidth={0.5} />
          ))}
          <text x={g.x0 + 5 * larguraRampa + 6} y={g.y0 + n * g.celula + 50} fontSize={FONTE_ROTULO} className="g-texto">
            {g.maximoFora > 0 ? `0 a ${milhar(g.maximoFora)} comentários com as duas` : 'nenhum comentário com duas categorias'}
          </text>
        </g>
      </svg>
    </div>
  );
}
