// Tabelas e gráficos: as análises densas do desenho 7.6. Um índice à esquerda e, à direita, o quadro da análise escolhida
// (tabela e, quando cabe, gráfico) com "i" e exportação em xlsx, csv e PNG, sempre com o recorte no título e no rodapé do
// arquivo. Clicar num número, numa linha, numa barra ou numa célula da matriz abre a lista dos comentários abaixo do quadro
// (`ListaComentarios`, com a fila da Ficha). Só uma análise é desenhada por vez: o que cada uma custa fica dentro de 1 s
// mesmo com o projeto grande. Os números vêm do núcleo de análise e do modelo `modeloTabelas.ts`; aqui só se desenha.
// Todo texto vindo dos dados (categoria, país, ator, origem) entra como nó de texto.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AtorInfo, Posicao, VideoId } from '../../compartilhado/tipos';
import { BarraRecorte } from '../analise/BarraRecorte';
import { matriz } from '../analise/coocorrencia';
import type { EixoColunas, EixoLinhas } from '../analise/cruzamentos';
import type { Indice } from '../analise/indice';
import { textoPct } from '../analise/bases';
import { chaveDoRecorte, useAnalise } from '../analise/useAnalise';
import { ListaComentarios } from '../componentes/ListaComentarios';
import { Voltar } from '../componentes/Voltar';
import { BarraEmpilhada, POSICOES } from './BarraEmpilhada';
import { BarrasDuplas } from './BarrasDuplas';
import { comentarios, milhar } from './apoio';
import { Matriz } from './Matriz';
import { Quadro } from './Quadro';
import {
  ANALISES,
  ANALISE_INICIAL,
  barrasPosicaoPorCategoria,
  colunaDoVideo,
  colunaVideoClicada,
  selecaoDaCelula,
  comoAlvos,
  linhasContagemDuplas,
  linhasDuplas,
  linhasOrigemDuplas,
  listaDaSelecao,
  tabelaAtoresPorPais,
  tabelaContagem,
  tabelaCruzada,
  tabelaDaMatriz,
  tabelaExportavel,
  tabelaExportavelAtores,
  tabelaOrigem,
  type DefAnalise,
  type IdAnalise,
  type Selecao,
  type TabelaAtoresVista,
  type TabelaVista,
} from './modeloTabelas';
import './tabelas-graficos.css';

const LARGURA_GRAFICO = 880;
const LARGURA_MATRIZ = 1000;

type AoSelecionar = (s: Selecao) => void;

// ---- tabelas ----

type PropsTabela = {
  nome: string;
  vista: TabelaVista;
  /** `coluna` é a posição na tabela; a linha inteira usa a última coluna (o total da linha). */
  aoEscolher: (idLinha: string, coluna: number) => void;
};

/** Tabela de números: cada número é um botão (menos o zero), e o nome da linha abre os comentários da linha inteira. */
function TabelaNumeros({ nome, vista, aoEscolher }: PropsTabela) {
  const total = vista.colunas.length - 1;
  const celula = (l: { id: string; rotulo: string }, c: { valor: number; pct: number | null }, k: number, clicavel: boolean) => {
    const rotulo = `${l.rotulo}, ${vista.colunas[k]!.rotulo}: ${comentarios(c.valor)}`;
    return (
      <td key={k} className="tg-num">
        {clicavel && c.valor > 0 ? (
          <button type="button" className="tg-celula" aria-label={rotulo} onClick={() => aoEscolher(l.id, k)}>
            {milhar(c.valor)}
          </button>
        ) : (
          <span className="tg-celula tg-celula-fixa">{milhar(c.valor)}</span>
        )}
        {vista.colunas[k]!.pct && <span className="suave tg-pct">{textoPct(c.pct, 1)}</span>}
      </td>
    );
  };
  return (
    <div className="tg-rolagem" role="region" aria-label={`Tabela: ${nome}`} tabIndex={0}>
      <table className="tg-tabela" data-testid="tg-tabela">
        <thead>
          <tr>
            <th scope="col">{vista.primeira}</th>
            {vista.colunas.map((c) => (
              <th key={c.rotulo} scope="col" className="tg-num">
                {c.rotulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {vista.linhas.map((l) => (
            <tr key={l.id}>
              <th scope="row" className="tg-nome">
                {l.celulas[total]!.valor > 0 ? (
                  <button type="button" className="tg-linha" title={l.rotulo} aria-label={`Ver os comentários de ${l.rotulo}`} onClick={() => aoEscolher(l.id, total)}>
                    {l.rotulo}
                  </button>
                ) : (
                  <span className="tg-linha tg-celula-fixa">{l.rotulo}</span>
                )}
              </th>
              {l.celulas.map((c, k) => celula(l, c, k, true))}
            </tr>
          ))}
        </tbody>
        {vista.rodape && (
          <tfoot>
            <tr data-testid="tg-rodape">
              <th scope="row" className="tg-nome">
                {vista.rodape.rotulo}
              </th>
              {vista.rodape.celulas.map((c, k) => celula(vista.rodape!, c, k, false))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/** Atores por país: o nome abre a linha inteira; cada número (menos o zero) abre os comentários daquele vídeo. */
function TabelaAtores({ vista, ix, aoSelecionar }: { vista: TabelaAtoresVista; ix: Indice; aoSelecionar: AoSelecionar }) {
  if (vista.linhas.length === 0) return <p className="suave">Nenhum ator citado neste recorte.</p>;
  return (
    <div className="tg-rolagem" role="region" aria-label="Tabela: Atores por país" tabIndex={0}>
      <table className="tg-tabela" data-testid="tg-tabela">
        <thead>
          <tr>
            <th scope="col">País e ator</th>
            <th scope="col">Tipo</th>
            {vista.colunas.map((c) => (
              <th key={c} scope="col" className="tg-num">
                {c}
              </th>
            ))}
            <th scope="col">Temas mais ligados</th>
          </tr>
        </thead>
        <tbody>
          {vista.linhas.map((l) => (
            <tr key={l.chave} className={l.nivel === 'pais' ? 'tg-pais' : 'tg-ator'} data-nivel={l.nivel}>
              <th scope="row" className="tg-nome">
                <button
                  type="button"
                  className="tg-linha"
                  title={l.rotulo}
                  aria-label={l.nivel === 'pais' ? `Ver os comentários do país ${l.rotulo}` : `Ver os comentários do ator ${l.rotulo}`}
                  onClick={() => aoSelecionar(l.nivel === 'pais' ? { tipo: 'pais', pais: l.pais, semPais: l.semPais } : { tipo: 'ator', ator: l.ator })}
                >
                  {l.rotulo}
                </button>
              </th>
              <td>{l.tipo}</td>
              {l.valores.map((v, k) => (
                <td key={k} className="tg-num">
                  {v > 0 ? (
                    <button
                      type="button"
                      className="tg-celula"
                      aria-label={`${l.rotulo}, ${vista.colunas[k]}: ${comentarios(v)}`}
                      onClick={() => {
                        const video = colunaVideoClicada(ix, k);
                        aoSelecionar(l.nivel === 'pais' ? { tipo: 'pais', pais: l.pais, semPais: l.semPais, video } : { tipo: 'ator', ator: l.ator, video });
                      }}
                    >
                      {milhar(v)}
                    </button>
                  ) : (
                    <span className="tg-celula tg-celula-fixa">{milhar(v)}</span>
                  )}
                </td>
              ))}
              <td className="tg-temas">{l.temas}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---- os quadros ----

type PropsQuadroAnalise = { def: DefAnalise; ix: Indice; atores: readonly AtorInfo[]; aoSelecionar: AoSelecionar };

type ConfigCruzada = { eixo: EixoLinhas; colunas: EixoColunas; grafico: 'duplas' | 'posicao' | null };
const CRUZADAS: Partial<Record<IdAnalise, ConfigCruzada>> = {
  'categoria-video': { eixo: 'categoria', colunas: 'video', grafico: 'duplas' },
  'categoria-posicao': { eixo: 'categoria', colunas: 'posicao', grafico: 'posicao' },
  'categoria-ironia': { eixo: 'categoria', colunas: 'ironia', grafico: null },
  'categoria-camada': { eixo: 'categoria', colunas: 'camada', grafico: null },
  'super-video': { eixo: 'supercategoria', colunas: 'video', grafico: 'duplas' },
};

function QuadroCruzado({ def, ix, aoSelecionar, config }: PropsQuadroAnalise & { config: ConfigCruzada }) {
  const { eixo, colunas, grafico } = config;
  const vista = useMemo(() => tabelaCruzada(ix, eixo, colunas), [ix, eixo, colunas]);
  const duplas = useMemo(() => (grafico === 'duplas' ? linhasDuplas(ix, eixo) : []), [ix, eixo, grafico]);
  const posicoes = useMemo(() => (grafico === 'posicao' ? barrasPosicaoPorCategoria(ix) : []), [ix, grafico]);
  const aoEscolherCelula = useCallback((id: string, coluna: number) => aoSelecionar(selecaoDaCelula(ix, eixo, colunas, id, coluna)), [aoSelecionar, ix, eixo, colunas]);
  const aoEscolherBarra = useCallback(
    (id: string, video: VideoId) => {
      const coluna = colunaDoVideo(ix, video);
      if (coluna !== null) aoEscolherCelula(id, coluna);
    },
    [ix, aoEscolherCelula],
  );
  const aoEscolherPosicao = useCallback((id: string, p: Posicao) => aoEscolherCelula(id, POSICOES.indexOf(p)), [aoEscolherCelula]);
  return (
    <Quadro
      titulo={def.titulo}
      info={def.info}
      nomeArquivo={`Tabelas e gráficos - ${def.titulo}`}
      png={grafico !== null}
      tabela={() => tabelaExportavel(vista)}
      recorte={ix.recorte}
      chaveErro={chaveDoRecorte(ix.recorte)}
    >
      <TabelaNumeros nome={def.titulo} vista={vista} aoEscolher={aoEscolherCelula} />
      {grafico === 'duplas' && <BarrasDuplas titulo={def.titulo} linhas={duplas} metrica="pct" aoEscolher={aoEscolherBarra} largura={LARGURA_GRAFICO} />}
      {grafico === 'posicao' && <BarraEmpilhada titulo={def.titulo} barras={posicoes} aoEscolher={aoEscolherPosicao} largura={LARGURA_GRAFICO} />}
    </Quadro>
  );
}

function QuadroCoocorrencia({ def, ix, aoSelecionar }: PropsQuadroAnalise) {
  // a matriz é refeita só quando o recorte muda; os arrays vão para o gráfico com a mesma identidade a cada desenho
  const m = useMemo(() => matriz(ix), [ix]);
  const aoEscolher = useCallback((a: string, b: string) => aoSelecionar({ tipo: 'coocorrencia', a, b }), [aoSelecionar]);
  return (
    <Quadro
      titulo={def.titulo}
      info={def.info}
      nomeArquivo={`Tabelas e gráficos - ${def.titulo}`}
      tabela={() => tabelaDaMatriz(m)}
      recorte={ix.recorte}
      chaveErro={chaveDoRecorte(ix.recorte)}
    >
      <Matriz titulo={def.titulo} ids={m.ids} nomes={m.nomes} valores={m.valores} aoEscolher={aoEscolher} larguraDisponivel={LARGURA_MATRIZ} />
    </Quadro>
  );
}

function QuadroAtores({ def, ix, atores, aoSelecionar }: PropsQuadroAnalise) {
  const vista = useMemo(() => tabelaAtoresPorPais(ix, atores), [ix, atores]);
  return (
    <Quadro
      titulo={def.titulo}
      info={def.info}
      nomeArquivo={`Tabelas e gráficos - ${def.titulo}`}
      png={false}
      tabela={() => tabelaExportavelAtores(vista)}
      recorte={ix.recorte}
      chaveErro={chaveDoRecorte(ix.recorte)}
    >
      <TabelaAtores vista={vista} ix={ix} aoSelecionar={aoSelecionar} />
    </Quadro>
  );
}

function QuadroOrigem({ def, ix, aoSelecionar }: PropsQuadroAnalise) {
  const vista = useMemo(() => tabelaOrigem(ix), [ix]);
  const barras = useMemo(() => linhasOrigemDuplas(ix), [ix]);
  const aoEscolherCelula = useCallback((alvo: string, coluna: number) => aoSelecionar({ tipo: 'origem', alvo, video: colunaVideoClicada(ix, coluna) }), [aoSelecionar, ix]);
  const aoEscolherBarra = useCallback(
    (alvo: string, video: VideoId) => {
      const coluna = colunaDoVideo(ix, video);
      if (coluna !== null) aoEscolherCelula(alvo, coluna);
    },
    [ix, aoEscolherCelula],
  );
  return (
    <Quadro
      titulo={def.titulo}
      info={def.info}
      nomeArquivo={`Tabelas e gráficos - ${def.titulo}`}
      tabela={() => tabelaExportavel(vista)}
      recorte={ix.recorte}
      chaveErro={chaveDoRecorte(ix.recorte)}
    >
      <TabelaNumeros nome={def.titulo} vista={vista} aoEscolher={aoEscolherCelula} />
      <BarrasDuplas titulo="Países mais declarados" linhas={barras} modo="espelhado" metrica="n" aoEscolher={aoEscolherBarra} largura={LARGURA_GRAFICO} />
    </Quadro>
  );
}

function QuadroContagem({ def, ix, aoSelecionar }: PropsQuadroAnalise) {
  const vista = useMemo(() => tabelaContagem(ix), [ix]);
  const barras = useMemo(() => linhasContagemDuplas(ix), [ix]);
  const aoEscolherCelula = useCallback((k: string, coluna: number) => aoSelecionar({ tipo: 'contagem', k: Number(k), video: colunaVideoClicada(ix, coluna) }), [aoSelecionar, ix]);
  const aoEscolherBarra = useCallback(
    (k: string, video: VideoId) => {
      const coluna = colunaDoVideo(ix, video);
      if (coluna !== null) aoEscolherCelula(k, coluna);
    },
    [ix, aoEscolherCelula],
  );
  return (
    <Quadro
      titulo={def.titulo}
      info={def.info}
      nomeArquivo={`Tabelas e gráficos - ${def.titulo}`}
      tabela={() => tabelaExportavel(vista)}
      recorte={ix.recorte}
      chaveErro={chaveDoRecorte(ix.recorte)}
    >
      <TabelaNumeros nome={def.titulo} vista={vista} aoEscolher={aoEscolherCelula} />
      <BarrasDuplas titulo="Categorias por comentário" linhas={barras} modo="espelhado" metrica="n" aoEscolher={aoEscolherBarra} largura={LARGURA_GRAFICO} />
    </Quadro>
  );
}

function QuadroDaAnalise(p: PropsQuadroAnalise) {
  const cruzada = CRUZADAS[p.def.id];
  if (cruzada) return <QuadroCruzado {...p} config={cruzada} />;
  switch (p.def.id) {
    case 'coocorrencia':
      return <QuadroCoocorrencia {...p} />;
    case 'atores-pais':
      return <QuadroAtores {...p} />;
    case 'origem-video':
      return <QuadroOrigem {...p} />;
    default:
      return <QuadroContagem {...p} />;
  }
}

// ---- a tela ----

function TelaPronta({ ix, atores }: { ix: Indice; atores: readonly AtorInfo[] }) {
  const [id, setId] = useState<IdAnalise>(ANALISE_INICIAL);
  const [sel, setSel] = useState<Selecao | null>(null);
  const def = ANALISES.find((a) => a.id === id) ?? ANALISES[0]!;
  const lista = useMemo(() => (sel ? listaDaSelecao(ix, atores, sel) : null), [ix, atores, sel]);
  const alvos = useMemo(() => (lista ? comoAlvos(lista.linhas) : null), [lista]);
  const secaoLista = useRef<HTMLDivElement>(null);

  // o que foi clicado não existe mais no recorte (esquema, R17 ou vídeo mudou): a lista fecha
  useEffect(() => {
    if (sel && lista === null) setSel(null);
  }, [sel, lista]);
  // a lista abre abaixo do quadro: traz para a vista
  useEffect(() => {
    if (alvos) secaoLista.current?.scrollIntoView?.({ block: 'nearest' });
  }, [alvos]);

  const escolher = useCallback((novo: IdAnalise) => {
    setId(novo);
    setSel(null);
  }, []);
  const fecharLista = useCallback(() => setSel(null), []);

  return (
    <div className="tg-corpo">
      <nav className="tg-indice" aria-label="Análises" data-testid="tg-indice">
        <ul>
          {ANALISES.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                className="tg-indice-item"
                data-testid={`indice-${a.id}`}
                aria-current={a.id === def.id ? 'true' : undefined}
                onClick={() => escolher(a.id)}
              >
                {a.titulo}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="tg-conteudo">
        <QuadroDaAnalise key={def.id} def={def} ix={ix} atores={atores} aoSelecionar={setSel} />
        {lista && alvos && (
          <div className="tg-lista" ref={secaoLista} data-testid="tg-lista">
            <ListaComentarios titulo={lista.titulo} alvos={alvos} aoFechar={fecharLista} />
          </div>
        )}
      </div>
    </div>
  );
}

export function TabelasGraficos() {
  const analise = useAnalise();
  return (
    <section className="tela-graficos" aria-labelledby="titulo-graficos" data-testid="tabelas-graficos">
      <div className="tg-cab">
        <Voltar />
        <h1 id="titulo-graficos">Tabelas e gráficos</h1>
        <BarraRecorte />
      </div>
      {analise.estado === 'carregando' && (
        <p className="suave" role="status">
          Carregando os números…
        </p>
      )}
      {analise.estado === 'falhou' && (
        <p role="alert">
          Não foi possível carregar as tabelas e os gráficos.{' '}
          <button type="button" className="botao" onClick={analise.tentarDeNovo}>
            Tentar de novo
          </button>
        </p>
      )}
      {analise.estado === 'pronto' && <TelaPronta ix={analise.indice} atores={analise.atores} />}
    </section>
  );
}
