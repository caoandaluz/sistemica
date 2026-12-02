// Lista de comentários aberta de um gráfico ou quadro (plano da Etapa 3: toda lista aberta de um gráfico usa este
// componente). Virtualizada; busca sem acento nem caixa no ID, no texto e no autor; o olho abre os Detalhes (o mesmo
// painel da Tabela mestre) e "Ficha" abre a ficha com a fila da lista (`definirFila('grafico', …)`), na ordem que está
// na tela. As linhas vêm da Tabela mestre (a única cópia); o texto do comentário só sai como nó de texto.
import { useVirtualizer } from '@tanstack/react-virtual';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { COR_VIDEO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import { chaveAlvo, type Alvo, type LinhaTabela } from '../../compartilhado/tipos';
import { definirFila, type OrigemFila } from '../estado/fila';
import { useLoja } from '../estado/loja';
import { ir } from '../estado/navegacao';
import '../graficos/graficos.css';
import { umaLinha } from '../graficos/texto';
import { normalizar } from '../tabela/colunas';
import { Detalhes } from '../tabela/Detalhes';
import { IconeFicha, IconeOlho } from '../tabela/IconesTabela';
import { linhaDoAlvo, lojaTabela } from '../tabela/lojaTabela';
import { Info } from './Info';

export const ALTURA_LINHA_LISTA = 44;

const buscaveis = new WeakMap<LinhaTabela, string>();
function textoBuscavel(l: LinhaTabela): string {
  let t = buscaveis.get(l);
  if (t === undefined) {
    t = `${normalizar(l.id)}\n${normalizar(l.autor)}\n${normalizar(l.texto)}`;
    buscaveis.set(l, t);
  }
  return t;
}

/** As linhas dos alvos (na ordem dos alvos) que passam pela busca (sem acento nem caixa: ID, autor e texto). */
export function filtrarLista(linhas: LinhaTabela[], alvos: readonly Alvo[], busca: string): LinhaTabela[] {
  const termo = normalizar(busca.trim());
  const r: LinhaTabela[] = [];
  for (const a of alvos) {
    const l = linhaDoAlvo(linhas, a);
    if (l && (termo === '' || textoBuscavel(l).includes(termo))) r.push(l);
  }
  return r;
}

type PropsLinha = { linha: LinhaTabela; topo: number; i: number; aberta: boolean; aoVer: (a: Alvo) => void; aoFicha: (a: Alvo) => void };

const LinhaLista = memo(function LinhaLista({ linha: l, topo, i, aberta, aoVer, aoFicha }: PropsLinha) {
  const alvo: Alvo = { video: l.video, id: l.id };
  return (
    <div
      role="row"
      aria-rowindex={i + 1}
      data-aberta={aberta}
      className="lista-comentarios-linha"
      data-testid="linha-lista-comentarios"
      data-id={l.id}
      data-video={l.video}
      style={{ transform: `translateY(${topo}px)`, height: ALTURA_LINHA_LISTA }}
    >
      <div role="cell" className="cel-video">
        <span className="ponto-video" style={{ background: COR_VIDEO[l.video] }} aria-hidden="true" />
        {ROTULO_VIDEO[l.video]}
      </div>
      <div role="cell">{l.id}</div>
      <div role="cell" className="lista-comentarios-texto" title={l.texto}>
        {umaLinha(l.texto)}
      </div>
      <div role="cell" className="lista-comentarios-acoes">
        <button type="button" className="botao-celula" aria-label={`Ver detalhes de ${l.id}`} title="Detalhes" onClick={() => aoVer(alvo)}>
          <IconeOlho />
        </button>
        <button type="button" className="botao botao-leve" aria-label={`Abrir a ficha de ${l.id}`} onClick={() => aoFicha(alvo)}>
          <IconeFicha /> Ficha
        </button>
      </div>
    </div>
  );
});

export type PropsListaComentarios = {
  titulo: string;
  /** Os comentários da lista, na ordem em que aparecem (e em que a Ficha anda). */
  alvos: readonly Alvo[];
  /** Texto do "i"; tem um padrão. */
  info?: string;
  /** De onde a fila da Ficha vem (`grafico` por padrão; o Livro de códigos usa `livro`). */
  origemFila?: Extract<OrigemFila, 'grafico' | 'livro'>;
  aoFechar?: () => void;
};

export function ListaComentarios({ titulo, alvos, info, origemFila = 'grafico', aoFechar }: PropsListaComentarios) {
  const linhas = useLoja(lojaTabela, (s) => s.linhas);
  const codigos = useLoja(lojaTabela, (s) => s.codigos);
  const [busca, setBusca] = useState('');
  const [detalhe, setDetalhe] = useState<Alvo | null>(null);
  const rolagem = useRef<HTMLDivElement>(null);
  const visiveis = useMemo(() => filtrarLista(linhas, alvos, busca), [linhas, alvos, busca]);

  // outra lista (outro gráfico, outra barra): a busca e os detalhes recomeçam
  useEffect(() => {
    setBusca('');
    setDetalhe(null);
    rolagem.current?.scrollTo({ top: 0 });
  }, [alvos]);

  const virt = useVirtualizer({
    count: visiveis.length,
    getScrollElement: () => rolagem.current,
    estimateSize: () => ALTURA_LINHA_LISTA,
    overscan: 8,
  });

  const abrirFicha = (a: Alvo) => {
    definirFila(origemFila, visiveis);
    ir({ aba: 'ficha', alvo: { video: a.video, id: a.id } });
  };
  const fecharDetalhe = useCallback(() => setDetalhe(null), []);
  const linhaDetalhe = detalhe ? linhaDoAlvo(linhas, detalhe) : undefined;
  const contagem = busca.trim() === '' ? `${alvos.length} ${alvos.length === 1 ? 'comentário' : 'comentários'}` : `${visiveis.length} de ${alvos.length}`;

  return (
    <div className="lista-comentarios" data-testid="lista-comentarios">
      <section className="lista-comentarios-principal" aria-label={titulo}>
        <header className="lista-comentarios-cab">
          <h2>{titulo}</h2>
          <span className="suave" data-testid="lista-comentarios-contagem">
            {contagem}
          </span>
          <Info
            texto={
              info ??
              'Os comentários desta parte do gráfico. A busca olha o ID, o autor e o texto, sem diferenciar acentos nem maiúsculas. O olho abre os detalhes ao lado; "Ficha" abre a ficha, e "Anterior" e "Próximo da fila" andam por esta lista, na ordem em que ela está.'
            }
          />
          <span className="grafico-quadro-espaco" />
          <input
            type="search"
            className="lista-comentarios-busca"
            aria-label="Buscar nesta lista"
            placeholder="Buscar nesta lista"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          {aoFechar && (
            <button type="button" className="botao botao-leve" onClick={aoFechar}>
              Fechar lista
            </button>
          )}
        </header>
        {/* tabela simples (sem navegação por setas): cada linha tem os seus botões, alcançáveis por Tab */}
        <div ref={rolagem} className="lista-comentarios-rolagem">
          {visiveis.length === 0 ? (
            <p className="lista-comentarios-vazia suave">{alvos.length === 0 ? 'Nenhum comentário.' : 'Nenhum comentário encontrado com essa busca.'}</p>
          ) : (
            <div role="table" aria-label={`Comentários: ${titulo}`} aria-rowcount={visiveis.length} style={{ height: virt.getTotalSize(), position: 'relative' }}>
              {virt.getVirtualItems().map((v) => {
                const l = visiveis[v.index];
                if (!l) return null;
                return (
                  <LinhaLista
                    key={chaveAlvo(l)}
                    linha={l}
                    i={v.index}
                    topo={v.start}
                    aberta={detalhe !== null && chaveAlvo(detalhe) === chaveAlvo(l)}
                    aoVer={setDetalhe}
                    aoFicha={abrirFicha}
                  />
                );
              })}
            </div>
          )}
        </div>
      </section>
      {linhaDetalhe && <Detalhes linha={linhaDetalhe} codigos={codigos} aoFechar={fecharDetalhe} />}
    </div>
  );
}
