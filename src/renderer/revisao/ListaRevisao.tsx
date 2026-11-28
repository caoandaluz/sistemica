import { useVirtualizer } from '@tanstack/react-virtual';
import { memo, useMemo, useRef } from 'react';
import { COR_VIDEO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import { chaveAlvo, type Alvo, type CodigoInfo, type LinhaTabela } from '../../compartilhado/tipos';
import { useLoja } from '../estado/loja';
import { nomeDoCodigo } from '../tabela/colunas';
import { linhaDoAlvo, lojaTabela } from '../tabela/lojaTabela';
import { ehRevisado } from './filtroRevisao';
import { abrirFichaPelaRevisao, abrirRapida, alternarSelecaoDaVista, lojaRevisao, marcarLinha } from './lojaRevisao';

export const ALTURA_LINHA_REVISAO = 48;
const ALTURA_CABECALHO = 32;

type PropsLinha = {
  linha: LinhaTabela;
  i: number;
  topo: number;
  selecionada: boolean;
  codigos: Map<string, CodigoInfo>;
  titulos: Map<string, string>;
};

const LinhaRevisao = memo(function LinhaRevisao({ linha: l, i, topo, selecionada, codigos, titulos }: PropsLinha) {
  const alvo: Alvo = { video: l.video, id: l.id };
  const nomesCodigos = [...new Set(l.codigos.map((c) => nomeDoCodigo(c.codigo, codigos)))].join(', ');
  const nomesGrupos = l.grupos.map((g) => titulos.get(g) ?? g).join(' · ');
  const revisado = ehRevisado(l.estado);
  return (
    <div
      role="row"
      aria-rowindex={i + 2}
      aria-selected={selecionada}
      data-testid="linha-revisao"
      data-id={l.id}
      data-video={l.video}
      data-revisado={revisado}
      className={selecionada ? 'revisao-linha revisao-linha-marcada' : 'revisao-linha'}
      style={{ transform: `translateY(${topo}px)`, height: ALTURA_LINHA_REVISAO }}
    >
      <div role="gridcell" className="revisao-cel">
        <input type="checkbox" aria-label={`Selecionar ${l.id}`} checked={selecionada} readOnly onClick={(e) => marcarLinha(i, e.shiftKey)} />
      </div>
      <div role="gridcell" className="revisao-cel cel-video">
        <span className="ponto-video" style={{ background: COR_VIDEO[l.video] }} aria-hidden="true" />
        {ROTULO_VIDEO[l.video]}
      </div>
      <div role="gridcell" className="revisao-cel revisao-id">
        {l.id}
      </div>
      <div role="gridcell" className="revisao-cel revisao-texto" title={l.texto}>
        <span>{l.texto}</span>
      </div>
      <div role="gridcell" className="revisao-cel revisao-codigos" title={nomesCodigos}>
        <span>{nomesCodigos || <em className="suave">sem códigos</em>}</span>
      </div>
      <div role="gridcell" className="revisao-cel revisao-grupos" title={nomesGrupos}>
        <span>{nomesGrupos}</span>
      </div>
      <div role="gridcell" className="revisao-cel revisao-marca">
        {revisado && (
          <span className="pill pill-estado-confiavel" data-testid="marca-revisado">
            revisado
          </span>
        )}
      </div>
      <div role="gridcell" className="revisao-cel revisao-acoes">
        <button type="button" className="botao" aria-label={`Revisar ${l.id}`} onClick={() => abrirRapida(alvo)}>
          Revisar
        </button>
        <button type="button" className="botao" aria-label={`Abrir a ficha completa de ${l.id}`} onClick={() => abrirFichaPelaRevisao(alvo)}>
          Ficha completa
        </button>
      </div>
    </div>
  );
});

/** Lista virtualizada (linha de 48 px) na ordem da vista; as linhas vêm da Tabela mestre, a única cópia. */
export function ListaRevisao() {
  const linhas = useLoja(lojaTabela, (s) => s.linhas);
  const codigos = useLoja(lojaTabela, (s) => s.codigos);
  const vista = useLoja(lojaRevisao, (s) => s.vista);
  const selecionados = useLoja(lojaRevisao, (s) => s.selecionados);
  const grupos = useLoja(lojaRevisao, (s) => s.grupos);
  const rolagem = useRef<HTMLDivElement>(null);
  const titulos = useMemo(() => new Map(grupos.map((g) => [g.id, g.titulo])), [grupos]);

  const virt = useVirtualizer({
    count: vista.length,
    getScrollElement: () => rolagem.current,
    estimateSize: () => ALTURA_LINHA_REVISAO,
    overscan: 8,
  });
  const todasMarcadas = vista.length > 0 && vista.every((a) => selecionados.has(chaveAlvo(a)));

  return (
    <div ref={rolagem} className="revisao-lista" role="grid" aria-label="Comentários para revisar" aria-rowcount={vista.length + 1} data-testid="revisao-lista">
      <div className="revisao-lista-interna" style={{ height: virt.getTotalSize() + ALTURA_CABECALHO }}>
        <div role="row" className="revisao-cab" style={{ height: ALTURA_CABECALHO }}>
          <div role="columnheader" className="revisao-cel">
            <input type="checkbox" aria-label="Selecionar todas as linhas da lista" checked={todasMarcadas} onChange={alternarSelecaoDaVista} />
          </div>
          <div role="columnheader" className="revisao-cel">Vídeo</div>
          <div role="columnheader" className="revisao-cel">ID</div>
          <div role="columnheader" className="revisao-cel">Comentário</div>
          <div role="columnheader" className="revisao-cel">Códigos</div>
          <div role="columnheader" className="revisao-cel">Grupos</div>
          <div role="columnheader" className="revisao-cel" aria-label="Situação" />
          <div role="columnheader" className="revisao-cel" aria-label="Ações" />
        </div>
        <div className="revisao-corpo" style={{ height: virt.getTotalSize() }}>
          {virt.getVirtualItems().map((v) => {
            const alvo = vista[v.index];
            const l = alvo ? linhaDoAlvo(linhas, alvo) : undefined;
            if (!l) return null;
            return <LinhaRevisao key={chaveAlvo(l)} linha={l} i={v.index} topo={v.start} selecionada={selecionados.has(chaveAlvo(l))} codigos={codigos} titulos={titulos} />;
          })}
        </div>
      </div>
    </div>
  );
}
