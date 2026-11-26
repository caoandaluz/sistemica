import { useVirtualizer } from '@tanstack/react-virtual';
import { memo, useCallback, useEffect, useMemo, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { COR_VIDEO, ROTULO_ESTADO, ROTULO_POSICAO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import { chaveAlvo, type Alvo, type CodigoInfo, type ColunaId, type FiltroTabela, type LinhaTabela } from '../../compartilhado/tipos';
import { EditorTexto } from './EditorTexto';
import { IconeFicha, IconeFunil, IconeOlho } from './IconesTabela';
import { COLUNA_POR_ID, COLUNAS, nomeDoCodigo } from './colunas';
import { alternarSelecao, alternarSelecaoDaVista, linhaDoAlvo, marcarLinha } from './lojaTabela';
import type { Ordem } from './ordenar';

export const ALTURA_LINHA = 32;
export const ALTURA_CABECALHO = 38;
const LARG_NUMERO = 52;
const LARG_CAIXA = 40;
const LARG_ACOES = 84;

export type Ativa = { i: number; c: number } | null;

/** Colunas que se editam na célula (Tarefa 8). */
export const COLUNAS_EDITAVEIS: ReadonlySet<ColunaId> = new Set<ColunaId>(['codigos', 'posicao', 'estado', 'comentarioRapido']);

export type Edicao = { alvo: Alvo; coluna: ColunaId };

type ColunaGrade = { id: ColunaId; largura: number; esquerda: number | null };

/** ID sempre aparece e fica congelado; `congeladas` colunas visíveis depois dele também. */
export function montarColunas(visiveis: ColunaId[], congeladas: number): { colunas: ColunaGrade[]; larguraTotal: number; deslocamentoDados: number } {
  const outras = COLUNAS.filter((c) => c.id !== 'id' && visiveis.includes(c.id));
  const ordem = [COLUNA_POR_ID.id, ...outras];
  let x = LARG_NUMERO + LARG_CAIXA;
  const colunas = ordem.map((c, k) => {
    const congelada = k === 0 || k <= congeladas;
    const esquerda = congelada ? x : null;
    x += c.largura;
    return { id: c.id, largura: c.largura, esquerda };
  });
  return { colunas, larguraTotal: x + LARG_ACOES, deslocamentoDados: LARG_NUMERO + LARG_CAIXA };
}

function Etiquetas({ l, codigos }: { l: LinhaTabela; codigos: Map<string, CodigoInfo> }) {
  const vistos = new Set<string>();
  const itens = l.codigos.filter((c) => {
    const k = `${c.codigo}|${c.camada}`;
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
  return (
    <span className="cel-etiquetas">
      {itens.map((c) => (
        <span key={`${c.codigo}|${c.camada}`} className={c.camada === 'r17' ? 'etiqueta-codigo etiqueta-r17' : 'etiqueta-codigo'}>
          {nomeDoCodigo(c.codigo, codigos)}
          {c.camada === 'r17' && <em className="marca-video">vídeo</em>}
        </span>
      ))}
    </span>
  );
}

function conteudo(id: ColunaId, l: LinhaTabela, codigos: Map<string, CodigoInfo>) {
  switch (id) {
    case 'video':
      return (
        <span className="cel-video">
          <span className="ponto-video" style={{ background: COR_VIDEO[l.video] }} aria-hidden="true" />
          {ROTULO_VIDEO[l.video]}
        </span>
      );
    case 'codigos':
      return <Etiquetas l={l} codigos={codigos} />;
    case 'estado':
      return <span className={`pill pill-estado-${l.estado}`}>{ROTULO_ESTADO[l.estado]}</span>;
    case 'posicao':
      return <span className={`pill pill-posicao-${l.posicao}`}>{ROTULO_POSICAO[l.posicao]}</span>;
    case 'texto':
      return l.texto;
    default:
      return COLUNA_POR_ID[id].texto(l, codigos);
  }
}

type PropsLinha = {
  linha: LinhaTabela;
  i: number;
  topo: number;
  colunas: ColunaGrade[];
  larguraTotal: number;
  codigos: Map<string, CodigoInfo>;
  selecionada: boolean;
  colunaAtiva: number | null;
  colunasAchadas: ReadonlySet<ColunaId> | undefined;
  colunaAchadaAtual: ColunaId | null;
  /** Coluna em edição nesta linha; só o comentário rápido edita dentro da célula, as demais abrem um painel. */
  colunaEditando: ColunaId | null;
  aoClicarCelula: (i: number, c: number) => void;
  aoClicarParaEditar: (i: number, c: number, e: MouseEvent<HTMLElement>) => void;
  aoMarcar: (i: number, intervalo: boolean) => void;
  aoConfirmarTexto: (alvo: Alvo, texto: string, devolverFoco: boolean) => void;
  aoCancelarEdicao: (devolverFoco: boolean) => void;
  aoVerDetalhes: (a: Alvo) => void;
  aoAbrirFicha: (a: Alvo) => void;
};

const LinhaGrade = memo(function LinhaGrade(p: PropsLinha) {
  const { linha: l } = p;
  const alvo: Alvo = { video: l.video, id: l.id };
  return (
    <div
      role="row"
      aria-rowindex={p.i + 2}
      aria-selected={p.selecionada}
      data-testid="linha"
      data-id={l.id}
      data-video={l.video}
      className={p.selecionada ? 'grade-linha grade-linha-marcada' : 'grade-linha'}
      style={{ transform: `translateY(${p.topo}px)`, height: ALTURA_LINHA, width: p.larguraTotal }}
    >
      <div role="gridcell" className="grade-cel grade-cel-fixa cel-numero" style={{ left: 0, width: LARG_NUMERO }}>
        {p.i + 1}
      </div>
      <div role="gridcell" className="grade-cel grade-cel-fixa" style={{ left: LARG_NUMERO, width: LARG_CAIXA }}>
        <input
          type="checkbox"
          aria-label={`Selecionar ${l.id}`}
          checked={p.selecionada}
          readOnly
          onClick={(e) => p.aoMarcar(p.i, e.shiftKey)}
        />
      </div>
      {p.colunas.map((c, k) => {
        const achada = p.colunasAchadas?.has(c.id) ?? false;
        const classes = ['grade-cel', `cel-${c.id}`];
        if (c.esquerda !== null) classes.push('grade-cel-fixa');
        if (p.colunaAtiva === k) classes.push('cel-ativa');
        if (achada) classes.push(p.colunaAchadaAtual === c.id ? 'cel-achada cel-achada-atual' : 'cel-achada');
        const editando = p.colunaEditando === c.id;
        if (editando) classes.push('cel-editando');
        if (COLUNAS_EDITAVEIS.has(c.id)) classes.push('cel-editavel');
        return (
          <div
            key={c.id}
            role="gridcell"
            data-coluna={c.id}
            className={classes.join(' ')}
            style={{ width: c.largura, ...(c.esquerda !== null ? { left: c.esquerda } : {}) }}
            onMouseDown={(e) => {
              if (e.shiftKey) e.preventDefault(); // Shift+clique marca um intervalo, não seleciona texto
              p.aoClicarCelula(p.i, k);
            }}
            onClick={(e) => p.aoClicarParaEditar(p.i, k, e)}
          >
            {editando && c.id === 'comentarioRapido' ? (
              <EditorTexto
                valor={l.comentarioRapido}
                rotulo={`Comentário rápido de ${l.id}`}
                aoConfirmar={(t, foco) => p.aoConfirmarTexto(alvo, t, foco)}
                aoCancelar={p.aoCancelarEdicao}
              />
            ) : (
              conteudo(c.id, l, p.codigos)
            )}
          </div>
        );
      })}
      <div role="gridcell" className="grade-cel cel-acoes" style={{ width: LARG_ACOES }}>
        <button type="button" className="botao-celula" aria-label={`Ver detalhes de ${l.id}`} title="Detalhes" onClick={() => p.aoVerDetalhes(alvo)}>
          <IconeOlho />
        </button>
        <button type="button" className="botao-celula" aria-label={`Abrir a ficha de ${l.id}`} title="Abrir na ficha" onClick={() => p.aoAbrirFicha(alvo)}>
          <IconeFicha />
        </button>
      </div>
    </div>
  );
});

type Props = {
  linhas: LinhaTabela[];
  vista: Alvo[];
  colunasVisiveis: ColunaId[];
  congeladas: number;
  codigos: Map<string, CodigoInfo>;
  selecionados: Set<string>;
  filtro: FiltroTabela;
  ordem: Ordem;
  ativa: Ativa;
  /** Células achadas pela busca (`"indice:coluna"`) e a atual. */
  achados: ReadonlySet<string>;
  achadoAtual: { indice: number; coluna: ColunaId } | null;
  aoMudarAtiva: (a: Ativa) => void;
  aoAbrirFunil: (coluna: ColunaId, ancora: HTMLElement) => void;
  aoVerDetalhes: (a: Alvo) => void;
  aoAbrirFicha: (a: Alvo) => void;
  /** Coluna e linha em edição (ou nenhuma). */
  editando: Edicao | null;
  /** Clique ou Enter numa célula; `ancora` é a célula na tela (para prender o painel). */
  aoEditar: (a: Alvo, coluna: ColunaId, ancora: HTMLElement) => void;
  aoConfirmarTexto: (alvo: Alvo, texto: string, devolverFoco: boolean) => void;
  aoCancelarEdicao: (devolverFoco: boolean) => void;
  aoVisiveis?: (primeira: number, ultima: number) => void;
};

export function Grade(p: Props) {
  const rolagem = useRef<HTMLDivElement>(null);
  const { colunas, larguraTotal } = useMemo(() => montarColunas(p.colunasVisiveis, p.congeladas), [p.colunasVisiveis, p.congeladas]);

  // a vista guarda só alvos; a linha vem do índice da lista atual (editar troca a linha sem mexer na vista)
  const linhaDe = useCallback((i: number) => {
    const a = p.vista[i];
    return a ? linhaDoAlvo(p.linhas, a) : undefined;
  }, [p.vista, p.linhas]);

  const virt = useVirtualizer({
    count: p.vista.length,
    getScrollElement: () => rolagem.current,
    estimateSize: () => ALTURA_LINHA,
    overscan: 8,
    scrollPaddingStart: ALTURA_CABECALHO,
  });
  const itens = virt.getVirtualItems();
  // a faixa de fato visível, sem as linhas de reserva (overscan)
  const primeira = virt.range?.startIndex;
  const ultima = virt.range?.endIndex;
  const { aoVisiveis } = p;
  useEffect(() => {
    if (primeira !== undefined && ultima !== undefined) aoVisiveis?.(primeira, ultima);
  }, [primeira, ultima, aoVisiveis]);

  const achadosPorLinha = useMemo(() => {
    const m = new Map<number, Set<ColunaId>>();
    for (const k of p.achados) {
      const [i, col] = k.split(':') as [string, ColunaId];
      const n = Number(i);
      const s = m.get(n) ?? new Set<ColunaId>();
      s.add(col);
      m.set(n, s);
    }
    return m;
  }, [p.achados]);

  // leva a célula ativa à vista
  const ativaI = p.ativa?.i;
  const ativaC = p.ativa?.c;
  useEffect(() => {
    if (ativaI === undefined) return;
    virt.scrollToIndex(ativaI, { align: 'auto' });
    const q = requestAnimationFrame(() => {
      rolagem.current?.querySelector(`[data-testid="linha"][aria-rowindex="${ativaI + 2}"] .cel-ativa`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    return () => cancelAnimationFrame(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativaI, ativaC]);

  // a busca leva a primeira ocorrência à vista
  const achadoI = p.achadoAtual?.indice;
  useEffect(() => {
    if (achadoI !== undefined) virt.scrollToIndex(achadoI, { align: 'center' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [achadoI, p.achadoAtual?.coluna]);

  const { aoMudarAtiva } = p;
  const aoClicarCelula = useCallback((i: number, c: number) => aoMudarAtiva({ i, c }), [aoMudarAtiva]);

  // Shift+clique marca o intervalo, Ctrl+clique alterna a linha; clique simples edita a célula (se for editável)
  const { vista, aoEditar } = p;
  const aoClicarParaEditar = useCallback(
    (i: number, c: number, e: MouseEvent<HTMLElement>) => {
      if (e.target instanceof Element && e.target.closest('.editor-texto')) return;
      if (e.shiftKey) return marcarLinha(i, true);
      if (e.ctrlKey || e.metaKey) return marcarLinha(i, false);
      const a = vista[i];
      const col = colunas[c];
      if (a && col) aoEditar(a, col.id, e.currentTarget);
    },
    [vista, colunas, aoEditar],
  );
  const aoMarcar = useCallback((i: number, intervalo: boolean) => marcarLinha(i, intervalo), []);

  const aoTeclar = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target instanceof HTMLElement && e.target.closest('input, button, select, textarea')) return;
    const total = p.vista.length;
    if (total === 0) return;
    const atual = p.ativa ?? { i: 0, c: 0 };
    const mover = (di: number, dc: number) => {
      e.preventDefault();
      p.aoMudarAtiva({ i: Math.max(0, Math.min(total - 1, atual.i + di)), c: Math.max(0, Math.min(colunas.length - 1, atual.c + dc)) });
    };
    switch (e.key) {
      case 'ArrowDown': return mover(1, 0);
      case 'ArrowUp': return mover(-1, 0);
      case 'ArrowRight': return mover(0, 1);
      case 'ArrowLeft': return mover(0, -1);
      case 'PageDown': return mover(10, 0);
      case 'PageUp': return mover(-10, 0);
      case 'Home': return mover(-atual.i, 0);
      case 'End': return mover(total, 0);
      case ' ': {
        e.preventDefault();
        const a = p.vista[atual.i];
        if (a) alternarSelecao(a);
        return;
      }
      case 'Enter': {
        e.preventDefault();
        const a = p.vista[atual.i];
        const col = colunas[atual.c];
        const cel = rolagem.current?.querySelector<HTMLElement>(`[data-testid="linha"][aria-rowindex="${atual.i + 2}"] [data-coluna="${col?.id}"]`);
        if (a && col && cel) p.aoEditar(a, col.id, cel);
        return;
      }
    }
  };

  const classificacao = new Map(p.ordem.map((o, n) => [o.coluna, { sentido: o.sentido, nivel: n + 1 }]));
  const comFiltro = new Set(p.filtro.condicoes.map((c) => c.coluna));
  const todasMarcadas = p.vista.length > 0 && p.vista.every((a) => p.selecionados.has(chaveAlvo(a)));

  return (
    <div
      ref={rolagem}
      className="grade"
      role="grid"
      aria-label="Tabela mestre"
      aria-rowcount={p.vista.length + 1}
      tabIndex={0}
      onKeyDown={aoTeclar}
      data-testid="grade"
    >
      <div className="grade-interna" style={{ width: larguraTotal, height: virt.getTotalSize() + ALTURA_CABECALHO }}>
        <div role="row" className="grade-cab" style={{ width: larguraTotal, height: ALTURA_CABECALHO }}>
          <div role="columnheader" className="grade-cel grade-cel-fixa cel-numero" style={{ left: 0, width: LARG_NUMERO }}>
            #
          </div>
          <div role="columnheader" className="grade-cel grade-cel-fixa" style={{ left: LARG_NUMERO, width: LARG_CAIXA }}>
            <input type="checkbox" aria-label="Selecionar todas as linhas da vista" checked={todasMarcadas} onChange={alternarSelecaoDaVista} />
          </div>
          {colunas.map((c) => {
            const cl = classificacao.get(c.id);
            return (
              <div
                key={c.id}
                role="columnheader"
                data-coluna={c.id}
                aria-sort={cl ? (cl.sentido === 'asc' ? 'ascending' : 'descending') : 'none'}
                className={c.esquerda !== null ? 'grade-cel grade-cel-fixa' : 'grade-cel'}
                style={{ width: c.largura, ...(c.esquerda !== null ? { left: c.esquerda } : {}) }}
              >
                <span className="cab-titulo">{COLUNA_POR_ID[c.id].titulo}</span>
                {cl && (
                  <span className="cab-ordem" aria-hidden="true">
                    {cl.sentido === 'asc' ? '▲' : '▼'}
                    {p.ordem.length > 1 ? cl.nivel : ''}
                  </span>
                )}
                <button
                  type="button"
                  className={comFiltro.has(c.id) ? 'funil funil-ativo' : 'funil'}
                  aria-label={`Filtrar ${COLUNA_POR_ID[c.id].titulo}`}
                  aria-haspopup="dialog"
                  onClick={(e) => p.aoAbrirFunil(c.id, e.currentTarget)}
                >
                  <IconeFunil />
                </button>
              </div>
            );
          })}
          <div role="columnheader" className="grade-cel cel-acoes" style={{ width: LARG_ACOES }} aria-label="Ações" />
        </div>
        <div className="grade-corpo" style={{ height: virt.getTotalSize() }}>
          {itens.map((v) => {
            const l = linhaDe(v.index);
            if (!l) return null;
            const achadoNaLinha = achadosPorLinha.get(v.index);
            return (
              <LinhaGrade
                key={`${l.video}:${l.id}`}
                linha={l}
                i={v.index}
                topo={v.start}
                colunas={colunas}
                larguraTotal={larguraTotal}
                codigos={p.codigos}
                selecionada={p.selecionados.has(chaveAlvo(l))}
                colunaAtiva={p.ativa?.i === v.index ? p.ativa.c : null}
                colunasAchadas={achadoNaLinha}
                colunaAchadaAtual={p.achadoAtual?.indice === v.index ? p.achadoAtual.coluna : null}
                colunaEditando={p.editando && p.editando.alvo.video === l.video && p.editando.alvo.id === l.id ? p.editando.coluna : null}
                aoClicarCelula={aoClicarCelula}
                aoClicarParaEditar={aoClicarParaEditar}
                aoMarcar={aoMarcar}
                aoConfirmarTexto={p.aoConfirmarTexto}
                aoCancelarEdicao={p.aoCancelarEdicao}
                aoVerDetalhes={p.aoVerDetalhes}
                aoAbrirFicha={p.aoAbrirFicha}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
