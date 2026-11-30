// Categorias em bolhas: cada categoria é um círculo de área proporcional ao número de comentários, agrupado dentro do
// círculo da sua supercategoria (ou solto, sem supercategorias). `d3-hierarchy` só calcula (`hierarchy` e `pack`); o
// React desenha tudo. Nós de valor zero não entram no `pack`. O círculo da supercategoria é rotulado com a UNIÃO de
// comentários passada em `uniao` (um comentário em duas categorias conta uma vez), nunca com a soma dos filhos.
// Marcas clicáveis (Tab, Enter, espaço): `aoEscolher(id)` com o id da categoria ou da supercategoria.
import { hierarchy, pack } from 'd3-hierarchy';
import { useMemo } from 'react';
import { PALETA_GRUPOS, comentarios, milhar, num, r2 } from './apoio';
import { GraficoSemDados, Marca, atributosSvg } from './Marca';
import { larguraEstimada, truncarParaLargura, umaLinha } from './texto';

export type NoBolha = { id: string; nome: string; valor: number; L?: number; E?: number };
export type GrupoBolha = {
  id: string;
  nome: string;
  /** Comentários distintos do grupo (união): é o que o rótulo mostra. */
  uniao: number;
  /** Cor do grupo; sem ela, a da posição na paleta. Quem mostra um grupo só (entrou nele) passa a cor que ele tinha em todos. */
  cor?: string;
  filhos: readonly NoBolha[];
};

export type PropsBolhas = {
  titulo: string;
  grupos: readonly GrupoBolha[];
  /** `false`: só as categorias, sem os círculos das supercategorias. */
  mostrarGrupos?: boolean;
  /** Cores de grupo nas categorias (padrão: as de `mostrarGrupos`); `true` sem os círculos mantém a cor do grupo em que se entrou. */
  coresDeGrupo?: boolean;
  aoEscolher?: (id: string) => void;
  largura?: number;
  altura?: number;
};

export type CirculoBolha = {
  tipo: 'grupo' | 'categoria';
  id: string;
  nome: string;
  /** Categoria: seus comentários. Grupo: a união (do prop), não a soma. */
  valor: number;
  x: number;
  y: number;
  r: number;
  cor: string;
  grupoId: string;
  L?: number;
  E?: number;
};

const ESPACO_RODAPE = 44;
const FONTE = 11;

type Dado = { grupo?: GrupoBolha; no?: NoBolha; cor?: string; children?: Dado[] };

/** Só nós com valor finito e maior que zero; grupo sem filho válido sai. */
export function nosValidos(grupos: readonly GrupoBolha[]): { grupo: GrupoBolha; filhos: NoBolha[]; cor: string }[] {
  return grupos
    .map((g, i) => ({ grupo: g, filhos: g.filhos.filter((f) => Number.isFinite(f.valor) && f.valor > 0), cor: g.cor ?? PALETA_GRUPOS[i % PALETA_GRUPOS.length]! }))
    .filter((g) => g.filhos.length > 0);
}

/** Posições e raios (puros; é só o que o d3 calcula). Círculos de grupo vêm antes dos das suas categorias. */
export function calcularBolhas(
  grupos: readonly GrupoBolha[],
  { largura = 900, altura = 700, mostrarGrupos = true, coresDeGrupo = mostrarGrupos }: { largura?: number; altura?: number; mostrarGrupos?: boolean; coresDeGrupo?: boolean } = {},
): { circulos: CirculoBolha[]; largura: number; altura: number } {
  const validos = nosValidos(grupos);
  if (validos.length === 0) return { circulos: [], largura, altura };
  // sem os círculos de supercategoria, as cores de grupo não teriam legenda: tudo na mesma cor neutra
  const folha = (g: (typeof validos)[number], f: NoBolha): Dado => ({ grupo: g.grupo, no: f, cor: coresDeGrupo ? g.cor : PALETA_GRUPOS[5] });
  const dados: Dado = mostrarGrupos
    ? { children: validos.map((g) => ({ grupo: g.grupo, cor: g.cor, children: g.filhos.map((f) => folha(g, f)) })) }
    : { children: validos.flatMap((g) => g.filhos.map((f) => folha(g, f))) };
  const raiz = hierarchy<Dado>(dados)
    .sum((d) => (d.no ? d.no.valor : 0))
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  const area = Math.max(1, altura - (mostrarGrupos ? ESPACO_RODAPE : 8));
  // o espaço entre os círculos de supercategoria deixa lugar para o rótulo embaixo de cada um
  const circular = pack<Dado>()
    .size([largura, area])
    .padding((n) => (n.depth === 0 ? (mostrarGrupos ? 44 : 4) : 3))(raiz);
  const circulos: CirculoBolha[] = [];
  for (const n of circular.descendants()) {
    if (n.depth === 0) continue;
    const d = n.data;
    const grupoId = d.grupo!.id;
    if (d.no) {
      circulos.push({ tipo: 'categoria', id: d.no.id, nome: d.no.nome, valor: d.no.valor, x: r2(n.x!), y: r2(n.y!), r: r2(n.r!), cor: d.cor!, grupoId, L: d.no.L, E: d.no.E });
    } else {
      circulos.push({ tipo: 'grupo', id: d.grupo!.id, nome: d.grupo!.nome, valor: num(d.grupo!.uniao), x: r2(n.x!), y: r2(n.y!), r: r2(n.r!), cor: d.cor!, grupoId });
    }
  }
  return { circulos, largura, altura };
}

function descricao(c: CirculoBolha): string {
  const nome = umaLinha(c.nome);
  if (c.tipo === 'grupo') return `Supercategoria ${nome}: ${comentarios(c.valor)}`;
  const partes = c.L !== undefined && c.E !== undefined ? ` (Laje ${milhar(num(c.L))}, Eduardo ${milhar(num(c.E))})` : '';
  return `Categoria ${nome}: ${comentarios(c.valor)}${partes}`;
}

export function Bolhas({ titulo, grupos, mostrarGrupos = true, coresDeGrupo = mostrarGrupos, aoEscolher, largura = 900, altura = 700 }: PropsBolhas) {
  const g = useMemo(() => calcularBolhas(grupos, { largura, altura, mostrarGrupos, coresDeGrupo }), [grupos, largura, altura, mostrarGrupos, coresDeGrupo]);
  if (g.circulos.length === 0) return <GraficoSemDados rotulo={titulo} />;
  const folhas = g.circulos.filter((c) => c.tipo === 'categoria').length;
  const chamar = (id: string) => (aoEscolher ? () => aoEscolher(id) : undefined);
  return (
    <svg
      {...atributosSvg(Boolean(aoEscolher))}
      aria-label={`${titulo}: ${folhas} ${folhas === 1 ? 'categoria' : 'categorias'} em bolhas; o tamanho da bolha é o número de comentários`}
      width={g.largura}
      height={g.altura}
      viewBox={`0 0 ${g.largura} ${g.altura}`}
    >
      {g.circulos.map((c, i) => {
        if (c.tipo === 'grupo') {
          return (
            <Marca key={`${i}-${c.id}`} rotulo={descricao(c)} aoEscolher={chamar(c.id)}>
              <circle className="g-realce" cx={c.x} cy={c.y} r={c.r} fill={c.cor} fillOpacity={0.12} stroke={c.cor} strokeWidth={1.5} />
            </Marca>
          );
        }
        const nome = c.r * 1.7 >= 28 ? truncarParaLargura(umaLinha(c.nome), c.r * 1.7, FONTE) : '';
        const mostrarNumero = nome !== '' && c.r >= 18;
        return (
          <Marca key={`${i}-${c.id}`} rotulo={descricao(c)} aoEscolher={chamar(c.id)}>
            <circle className="g-realce g-contorno" cx={c.x} cy={c.y} r={c.r} fill={c.cor} />
            {nome !== '' && (
              <text x={c.x} y={r2(c.y + (mostrarNumero ? -1 : 4))} textAnchor="middle" fontSize={FONTE} fontWeight={600} fill="#ffffff">
                {nome}
              </text>
            )}
            {mostrarNumero && (
              <text x={c.x} y={r2(c.y + 12)} textAnchor="middle" fontSize={FONTE} fill="#ffffff">
                {milhar(c.valor)}
              </text>
            )}
          </Marca>
        );
      })}
      {/* rótulos das supercategorias por último: nenhum círculo vizinho os cobre. O nome inteiro e a união já estão no
          aria-label da marca do círculo. */}
      <g aria-hidden="true" pointerEvents="none">
        {g.circulos.map((c, i) => {
          if (c.tipo !== 'grupo') return null;
          const contagem = ` · ${milhar(c.valor)}`;
          const larguraRotulo = Math.max(2 * c.r, 160);
          const nome = truncarParaLargura(umaLinha(c.nome), larguraRotulo - larguraEstimada(contagem, FONTE + 1), FONTE + 1);
          return (
            <text key={`r${i}-${c.id}`} x={c.x} y={r2(c.y + c.r + 14)} textAnchor="middle" fontSize={FONTE + 1} fontWeight={600} className="g-halo">
              {`${nome}${contagem}`}
            </text>
          );
        })}
      </g>
    </svg>
  );
}
