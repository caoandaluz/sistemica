// Painel: a primeira aba, a visão geral do pesquisador (cartões e quadros). Os números vêm do índice do recorte
// (`useAnalise`) e do modelo `modelo.ts`; aqui só se desenha, se liga os cliques e se abre a lista de comentários de uma
// barra (`ListaComentarios`, com a fila da Ficha). Cada quadro é um `Quadro`: "i", exportar, limite de erro próprio.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { COR_VIDEO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { Posicao, VideoId } from '../../compartilhado/tipos';
import { BarraRecorte } from '../analise/BarraRecorte';
import type { Indice } from '../analise/indice';
import { chaveDoRecorte, useAnalise } from '../analise/useAnalise';
import { ListaComentarios } from '../componentes/ListaComentarios';
import { Voltar } from '../componentes/Voltar';
import { lojaApp } from '../estado/app';
import { useLoja } from '../estado/loja';
import { ir } from '../estado/navegacao';
import { BarraEmpilhada } from '../graficos/BarraEmpilhada';
import { BarrasDuplas } from '../graficos/BarrasDuplas';
import { Info } from '../componentes/Info';
import { Quadro } from '../graficos/Quadro';
import { carregarGrupos, lojaRevisao, mudarGrupo } from '../revisao/lojaRevisao';
import {
  ATORES_NO_PAINEL,
  atoresDoPainel,
  barrasPosicao,
  CATEGORIAS_NO_PAINEL,
  cartoesDoPainel,
  comoAlvos,
  estadoDosGrupos,
  itensVerificar,
  linhasCategorias,
  linhasEstado,
  linhasSupercategorias,
  listaDaSelecao,
  perguntasAbertas,
  tabelaAtores,
  tabelaDuplas,
  tabelaEstado,
  tabelaPosicao,
  textosDosCartoes,
  type Selecao,
} from './modelo';
import './painel.css';

const n = (x: number) => x.toLocaleString('pt-BR');

const abrirRevisao = () => ir({ aba: 'revisao' });
const abrirTodasAsCategorias = () => ir({ aba: 'graficos' });
// a janela Atores abre já no ator escolhido (`foco` do destino): rola até ele e o destaca
const abrirAtores = (ator: string) => ir({ aba: 'painel', lateral: 'atores', foco: ator });
/** Atalho de um grupo de Verificar: a Revisão abre com o grupo escolhido. */
function abrirGrupo(id: string): void {
  mudarGrupo(id);
  ir({ aba: 'revisao' });
}

/** "Tentar de novo" dos grupos de Verificar: volta a "carregando" e lê outra vez. */
function tentarGruposDeNovo(): void {
  lojaRevisao.definir({ gruposFalhou: false });
  void carregarGrupos();
}

/** Situação da leitura de `verificar.grupos` (guardada na loja da Revisão). */
function useEstadoDosGrupos() {
  const carregados = useLoja(lojaRevisao, (s) => s.gruposCarregados);
  const falhou = useLoja(lojaRevisao, (s) => s.gruposFalhou);
  return estadoDosGrupos(carregados, falhou);
}

const INFO = {
  supercategorias:
    'Em cada supercategoria, a porcentagem dos comentários de cada vídeo que têm ao menos uma das categorias dela. A base é o total de comentários elegíveis do próprio vídeo (Laje ou Eduardo), então as duas barras se comparam. Um comentário com várias categorias da mesma supercategoria conta uma vez. Clique numa barra para ver os comentários.',
  posicao:
    'Como os comentários de cada vídeo se posicionam em relação ao vídeo: alinhado, contrário ou indeterminado. A base é o total de comentários elegíveis do vídeo. Clique num trecho da barra para ver os comentários.',
  categorias: `As ${CATEGORIAS_NO_PAINEL} categorias com mais comentários (Laje e Eduardo somados), com o número de comentários de cada vídeo: Laje para a esquerda, Eduardo para a direita. Um comentário conta uma vez por categoria. “Ver todas” abre Tabelas e gráficos. Clique numa barra para ver os comentários.`,
  estado:
    'Quantos comentários do recorte estão em cada estado de revisão. “Ir para a revisão” abre a Revisão.',
  atores: `Os ${ATORES_NO_PAINEL} atores citados em mais comentários do recorte; um comentário conta uma vez por ator. Clique num ator para abrir a janela Atores.`,
  verificar:
    'Os grupos de comentários que alguém precisa conferir (dúvidas, regras, ampliações). O número é o de comentários do grupo no projeto todo, não só do recorte; um comentário pode estar em mais de um grupo. Clique num grupo para abrir a Revisão com ele escolhido. As perguntas de regra ainda aguardam a conferência do pesquisador.',
};

function Cartoes({ ix }: { ix: Indice }) {
  const grupos = useLoja(lojaRevisao, (s) => s.grupos);
  const estadoGrupos = useEstadoDosGrupos();
  const dados = useMemo(() => cartoesDoPainel(ix, grupos, estadoGrupos), [ix, grupos, estadoGrupos]);
  const textos = useMemo(() => textosDosCartoes(dados), [dados]);
  return (
    <div className="painel-cartoes" role="list" aria-label="Números do recorte">
      {textos.map((t) => (
        <div key={t.id} className="painel-cartao" role="listitem" data-testid={`cartao-painel-${t.id}`}>
          <div className="painel-cartao-cab">
            <span className="suave">{t.titulo}</span>
            <Info texto={t.info} />
          </div>
          <strong className="painel-cartao-valor" data-testid="valor">
            {t.valor}
          </strong>
          {t.id === 'comentarios' ? (
            <span className="suave painel-cartao-legenda" data-testid="legenda">
              {(['L', 'E'] as const).map((v, i) => (
                <span key={v}>
                  {i > 0 && ' · '}
                  <span className="ponto-video" style={{ background: COR_VIDEO[v] }} aria-hidden="true" /> {ROTULO_VIDEO[v]} {n(dados.porVideo[v])}
                </span>
              ))}
            </span>
          ) : (
            <span className="suave painel-cartao-legenda" data-testid="legenda">
              {t.legenda}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

function PainelPronto({ ix }: { ix: Indice }) {
  const grupos = useLoja(lojaRevisao, (s) => s.grupos);
  const estadoGrupos = useEstadoDosGrupos();
  // dados dos quadros com identidade estável: o gráfico só refaz a geometria quando o recorte muda
  const supers = useMemo(() => linhasSupercategorias(ix), [ix]);
  const categorias = useMemo(() => linhasCategorias(ix), [ix]);
  const posicao = useMemo(() => barrasPosicao(ix), [ix]);
  const estados = useMemo(() => linhasEstado(ix), [ix]);
  const atores = useMemo(() => atoresDoPainel(ix), [ix]);
  const verificar = useMemo(() => itensVerificar(grupos), [grupos]);
  const abertas = useMemo(() => perguntasAbertas(grupos), [grupos]);
  const chaveErro = chaveDoRecorte(ix.recorte);

  const [sel, setSel] = useState<Selecao | null>(null);
  const lista = useMemo(() => (sel ? listaDaSelecao(ix, sel) : null), [ix, sel]);
  const alvos = useMemo(() => (lista ? comoAlvos(lista.linhas) : null), [lista]);
  const secaoLista = useRef<HTMLDivElement>(null);

  // a categoria ou supercategoria aberta não existe mais no recorte (esquema ou R17 mudou): a lista fecha
  useEffect(() => {
    if (sel && lista === null) setSel(null);
  }, [sel, lista]);
  // a lista abre abaixo dos quadros: traz para a vista
  useEffect(() => {
    if (alvos) secaoLista.current?.scrollIntoView?.({ block: 'nearest' });
  }, [alvos]);

  const aoEscolherSuper = useCallback((id: string, video: VideoId) => setSel({ tipo: 'supercategoria', id, video }), []);
  const aoEscolherCategoria = useCallback((id: string, video: VideoId) => setSel({ tipo: 'categoria', id, video }), []);
  const aoEscolherPosicao = useCallback((id: string, p: Posicao) => setSel({ tipo: 'posicao', video: id === 'L' ? 'L' : 'E', posicao: p }), []);
  const fecharLista = useCallback(() => setSel(null), []);

  return (
    <>
      <Cartoes ix={ix} />
      <div className="painel-grade">
        <div className="painel-coluna">
          <Quadro
            titulo="Supercategorias"
            info={INFO.supercategorias}
            nomeArquivo="Painel - Supercategorias"
            tabela={() => tabelaDuplas(supers, 'Supercategoria')}
            recorte={ix.recorte} chaveErro={chaveErro}
          >
            <BarrasDuplas titulo="Supercategorias" linhas={supers} metrica="pct" aoEscolher={aoEscolherSuper} largura={560} />
          </Quadro>
          <Quadro
            titulo="Posição em relação ao vídeo"
            info={INFO.posicao}
            nomeArquivo="Painel - Posição em relação ao vídeo"
            tabela={() => tabelaPosicao(posicao)}
            recorte={ix.recorte} chaveErro={chaveErro}
          >
            <BarraEmpilhada titulo="Posição em relação ao vídeo" barras={posicao} aoEscolher={aoEscolherPosicao} largura={560} />
          </Quadro>
        </div>
        <div className="painel-coluna">
          <Quadro
            titulo="Categorias com mais incidência"
            info={INFO.categorias}
            nomeArquivo="Painel - Categorias com mais incidência"
            tabela={() => tabelaDuplas(categorias, 'Categoria')}
            recorte={ix.recorte} chaveErro={chaveErro}
            acoes={
              <button type="button" className="botao botao-leve" onClick={abrirTodasAsCategorias}>
                Ver todas
              </button>
            }
          >
            <BarrasDuplas titulo="Categorias com mais incidência" linhas={categorias} modo="espelhado" metrica="n" aoEscolher={aoEscolherCategoria} largura={600} />
          </Quadro>
        </div>
        <div className="painel-coluna">
          <Quadro titulo="Estado da revisão" info={INFO.estado} png={false} tabela={() => tabelaEstado(estados)} recorte={ix.recorte} chaveErro={chaveErro}>
            <ul className="painel-estados" data-testid="painel-estados">
              {estados.map((e) => (
                <li key={e.estado}>
                  <span className={`painel-ponto painel-ponto-${e.estado}`} aria-hidden="true" />
                  <span className="painel-estado-nome">{e.rotulo}</span>
                  <span className="painel-estado-n">{n(e.n)}</span>
                </li>
              ))}
            </ul>
            <button type="button" className="botao" onClick={abrirRevisao}>
              Ir para a revisão
            </button>
          </Quadro>
          <Quadro titulo="Atores mais citados" info={INFO.atores} png={false} tabela={() => tabelaAtores(atores)} recorte={ix.recorte} chaveErro={chaveErro}>
            {atores.length === 0 ? (
              <p className="suave">Nenhum ator citado neste recorte.</p>
            ) : (
              <div className="painel-atores" data-testid="painel-atores">
                {atores.map((a) => (
                  <button key={a.ator} type="button" className="chip" title={a.ator} onClick={() => abrirAtores(a.ator)}>
                    <span className="painel-ator-nome">{a.ator}</span> <span className="chip-n">{n(a.n)}</span>
                  </button>
                ))}
              </div>
            )}
          </Quadro>
          <Quadro titulo="Verificar" info={INFO.verificar} png={false} recorte={ix.recorte} chaveErro={chaveErro}>
            {estadoGrupos === 'carregando' && (
              <p className="suave" role="status" data-testid="verificar-carregando">
                carregando…
              </p>
            )}
            {estadoGrupos === 'falhou' && (
              <p role="alert" data-testid="verificar-falhou">
                Não foi possível carregar os grupos de Verificar.{' '}
                <button type="button" className="botao" onClick={tentarGruposDeNovo}>
                  Tentar de novo
                </button>
              </p>
            )}
            {estadoGrupos === 'pronto' && (
              <>
                <ul className="painel-verificar-lista" data-testid="painel-verificar-lista">
                  {verificar.map((g) => (
                    <li key={g.id}>
                      <button type="button" className="painel-verificar-item" data-testid={`verificar-${g.id}`} onClick={() => abrirGrupo(g.id)}>
                        <span>{g.titulo}</span>
                        <span className="chip-n">
                          {n(g.membros)} <span aria-hidden="true">›</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="suave painel-perguntas">
                  {n(abertas)} {abertas === 1 ? 'pergunta de regra aguarda' : 'perguntas de regra aguardam'} conferência
                </p>
              </>
            )}
          </Quadro>
        </div>
      </div>
      {lista && alvos && (
        <div className="painel-lista" ref={secaoLista} data-testid="painel-lista">
          <ListaComentarios titulo={lista.titulo} alvos={alvos} aoFechar={fecharLista} />
        </div>
      )}
    </>
  );
}

export function Painel() {
  const analise = useAnalise();
  const idProjeto = useLoja(lojaApp, (s) => s.projeto?.idProjeto ?? '');

  // dúvidas e perguntas abertas dos cartões, e o Verificar, vêm de `verificar.grupos` (guardado na loja da Revisão)
  useEffect(() => {
    if (idProjeto) void carregarGrupos();
  }, [idProjeto]);

  return (
    <section className="tela-painel" aria-labelledby="titulo-painel" data-testid="painel">
      <div className="painel-cab">
        <Voltar />
        <h1 id="titulo-painel">Painel</h1>
        <BarraRecorte />
      </div>
      {analise.estado === 'carregando' && (
        <p className="suave" role="status">
          Carregando os números…
        </p>
      )}
      {analise.estado === 'falhou' && (
        <p role="alert">
          Não foi possível carregar os números do Painel.{' '}
          <button type="button" className="botao" onClick={analise.tentarDeNovo}>
            Tentar de novo
          </button>
        </p>
      )}
      {analise.estado === 'pronto' && <PainelPronto ix={analise.indice} />}
    </section>
  );
}
