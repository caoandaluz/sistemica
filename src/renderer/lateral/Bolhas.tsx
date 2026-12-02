// Janela Bolhas (desenho 8, tela 5-bolhas): as categorias em bolhas, de área proporcional ao número de comentários, cada
// uma dentro da bolha da sua supercategoria. Clicar numa supercategoria entra nela; a chave "Mostrar supercategorias" tira
// os círculos das supercategorias; o filtro de vídeo é o recorte (Os dois vídeos, Laje, Eduardo); clicar numa categoria
// abre os comentários dela na lateral direita. Ao lado das bolhas, a mesma coisa em lista, com os nomes inteiros e as
// contagens, para o teclado e o leitor de tela. O rótulo da supercategoria é a união calculada pelo núcleo.
// Nomes de categoria e de supercategoria só entram como nó de texto.
import { memo, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { COR_VIDEO } from '../../compartilhado/rotulos';
import type { Indice } from '../analise/indice';
import { chaveDoRecorte } from '../analise/useAnalise';
import { ListaComentarios } from '../componentes/ListaComentarios';
import { comentarios, milhar } from '../graficos/apoio';
import { Bolhas as GraficoBolhas } from '../graficos/Bolhas';
import { Quadro } from '../graficos/Quadro';
import { Chave, Janela } from './Janela';
import { entradaDeBolhas, gruposDeBolhas, itensDeBolhas, listaDeBolhas, resumoDaCategoria, tabelaDeBolhas, type SuperLista } from './modelo';
import { useListaAberta } from './useListaAberta';

const INFO_JANELA =
  'As categorias em bolhas: quanto maior a bolha, mais comentários. Cada categoria fica dentro da bolha da sua supercategoria, que mostra quantos comentários distintos ela tem (um comentário com duas categorias da mesma supercategoria conta uma vez). Clique numa supercategoria para entrar nela e clique numa categoria para ver os comentários dela ao lado. A chave tira os círculos das supercategorias. O filtro de vídeo (Os dois vídeos, Laje, Eduardo) é o recorte e vale para toda a janela.';

const INFO_QUADRO =
  'O tamanho da bolha é o número de comentários da categoria no recorte. O número no círculo da supercategoria é a união: cada comentário conta uma vez, mesmo que tenha várias categorias dela, por isso pode ser menor que a soma das bolhas de dentro. A lista ao lado traz os mesmos números com os nomes inteiros. Exporta em PNG, xlsx e csv, com o recorte no título e no rodapé do arquivo.';

const LARGURA = 760;
const ALTURA = 720;

type PropsLista = { itens: readonly SuperLista[]; /** Só com as supercategorias à mostra e fora de uma delas dá para entrar por aqui. */ podeEntrar: boolean; aberta: string | null; aoEntrar: (id: string) => void; aoAbrir: (id: string) => void };

/** Os mesmos números das bolhas em lista: nomes inteiros, contagens e botões (Tab, Enter, espaço). */
const ListaDeNomes = memo(function ListaDeNomes({ itens, podeEntrar, aberta, aoEntrar, aoAbrir }: PropsLista) {
  if (itens.length === 0) return null;
  return (
    <nav className="bolhas-lista" aria-label="Categorias em lista" data-testid="bolhas-lista">
      <ul>
        {itens.map((s) => (
          <li key={s.id}>
            {podeEntrar ? (
              <button type="button" className="bolhas-lista-super" title={s.nome} aria-label={`Entrar na supercategoria ${s.nome}: ${comentarios(s.total)}`} onClick={() => aoEntrar(s.id)}>
                <span className="bolhas-lista-nome">{s.nome}</span>
                <span className="bolhas-lista-n">{milhar(s.total)}</span>
              </button>
            ) : (
              <p className="bolhas-lista-super bolhas-lista-titulo">
                <span className="bolhas-lista-nome">{s.nome}</span>
                <span className="bolhas-lista-n">{milhar(s.total)}</span>
              </p>
            )}
            <ul>
              {s.categorias.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className="bolhas-lista-cat"
                    title={c.nome}
                    aria-label={`${c.nome}: ${comentarios(c.total)}`}
                    aria-current={aberta === c.id ? 'true' : undefined}
                    onClick={() => aoAbrir(c.id)}
                  >
                    <span className="bolhas-lista-nome">{c.nome}</span>
                    <span className="bolhas-lista-n">{milhar(c.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </nav>
  );
});

type PropsPronto = {
  ix: Indice;
  mostrarGrupos: boolean;
  entrada: string | null;
  /** Entrar ou sair por uma ação do usuário (pede o foco na trilha). */
  aoMudarEntrada: (id: string | null) => void;
  /** Sair porque o recorte tirou a supercategoria: o foco fica onde está (salvo se ele caiu no corpo da página). */
  aoForcarSaida: () => void;
  foco: MutableRefObject<boolean>;
  /** A última mudança de entrada foi uma saída forçada pelo recorte. */
  forcada: MutableRefObject<boolean>;
};

function BolhasPronto({ ix, mostrarGrupos, entrada, aoMudarEntrada, aoForcarSaida, foco, forcada }: PropsPronto) {
  const dentro = useMemo(() => entradaDeBolhas(ix, entrada), [ix, entrada]);
  // a supercategoria em que se entrou deixou o recorte (esquema, vídeo ou R17 mudou): volta para todas
  useEffect(() => {
    if (entrada !== null && dentro === null) aoForcarSaida();
  }, [entrada, dentro, aoForcarSaida]);

  // dados com identidade estável: o gráfico só refaz a geometria quando o recorte ou a entrada mudam
  const grupos = useMemo(() => gruposDeBolhas(ix, dentro), [ix, dentro]);
  const itens = useMemo(() => itensDeBolhas(ix, dentro), [ix, dentro]);
  const idsDeSuper = useMemo(() => new Set(grupos.map((g) => g.id)), [grupos]);
  const { sel, abrir, fechar, lista, alvos } = useListaAberta(ix, listaDeBolhas);
  const resumo = useMemo(() => (sel === null ? null : resumoDaCategoria(ix, sel)), [ix, sel]);
  const nomeEntrada = grupos[0]?.nome ?? '';
  const comGrupos = mostrarGrupos && dentro === null;

  const escolher = useCallback(
    (id: string) => {
      if (!idsDeSuper.has(id)) abrir(id);
      else if (id !== dentro) aoMudarEntrada(id);
    },
    [idsDeSuper, dentro, aoMudarEntrada, abrir],
  );
  const sair = useCallback(() => aoMudarEntrada(null), [aoMudarEntrada]);

  // quando o usuário entra ou sai, o foco vai para a trilha (o que ele clicou deixou a tela); uma saída forçada pelo recorte
  // não mexe no foco, salvo se ele estava no que saiu da tela e caiu no corpo da página, onde Ctrl+Z agiria por trás
  // (revisão da Etapa 3): então vai para a trilha também
  const trilha = useRef<HTMLElement>(null);
  useEffect(() => {
    const pedido = foco.current;
    const saiuForcado = forcada.current;
    foco.current = false;
    forcada.current = false;
    const perdido = !document.activeElement || document.activeElement === document.body;
    if (pedido || (saiuForcado && perdido)) trilha.current?.focus();
  }, [dentro, foco, forcada]);

  const titulo = dentro === null ? 'Todas as supercategorias' : nomeEntrada;
  return (
    <div className="bolhas-corpo" data-lista={lista !== null}>
      <div className="bolhas-centro">
        <nav className="bolhas-trilha" aria-label="Onde você está" tabIndex={-1} ref={trilha} data-testid="bolhas-trilha">
          {dentro !== null && (
            <>
              <button type="button" className="botao botao-leve" onClick={sair}>
                Todas as supercategorias
              </button>
              <span aria-hidden="true">›</span>
            </>
          )}
          <strong>{dentro === null ? 'Todas as supercategorias' : nomeEntrada}</strong>
        </nav>
        <p className="suave bolhas-dica">
          Tamanho da bolha = número de comentários.{' '}
          {comGrupos ? 'Clique numa supercategoria para entrar; clique numa categoria para ver os comentários.' : 'Clique numa categoria para ver os comentários.'}
        </p>
        <div className="bolhas-area">
          <Quadro
            titulo={`Bolhas: ${titulo}`}
            info={INFO_QUADRO}
            nomeArquivo={`Bolhas - ${titulo}`}
            tabela={() => tabelaDeBolhas(itens)}
            recorte={ix.recorte}
            chaveErro={`${chaveDoRecorte(ix.recorte)}|${dentro ?? ''}|${comGrupos}`}
            className="bolhas-quadro"
          >
            {grupos.length === 0 ? (
              <p className="suave" data-testid="bolhas-vazio">
                Nenhuma categoria tem comentários neste recorte.
              </p>
            ) : (
              <GraficoBolhas titulo={`Bolhas: ${titulo}`} grupos={grupos} mostrarGrupos={comGrupos} coresDeGrupo={comGrupos || dentro !== null} aoEscolher={escolher} largura={LARGURA} altura={ALTURA} />
            )}
          </Quadro>
          <ListaDeNomes itens={itens} podeEntrar={comGrupos} aberta={sel} aoEntrar={aoMudarEntrada} aoAbrir={abrir} />
        </div>
      </div>
      {lista && alvos && resumo && (
        <aside className="bolhas-painel" aria-label={`Comentários de ${lista.titulo}`} data-testid="bolhas-painel">
          <p className="bolhas-resumo" data-testid="bolhas-resumo">
            <strong>{resumo.nome}</strong>
            <span className="suave">
              <span className="ponto-video" style={{ background: COR_VIDEO.L }} aria-hidden="true" /> Laje {milhar(resumo.L)} ·{' '}
              <span className="ponto-video" style={{ background: COR_VIDEO.E }} aria-hidden="true" /> Eduardo {milhar(resumo.E)}
            </span>
          </p>
          <ListaComentarios titulo={lista.titulo} alvos={alvos} aoFechar={fechar} />
        </aside>
      )}
    </div>
  );
}

export function Bolhas() {
  const [mostrarGrupos, setMostrarGrupos] = useState(true);
  const [entrada, setEntrada] = useState<string | null>(null);
  const foco = useRef(false);
  const mudarEntrada = useCallback((id: string | null) => {
    foco.current = true;
    setEntrada(id);
  }, []);
  const forcada = useRef(false);
  // saída forçada: o pedido de foco de uma entrada que não chegou a valer cai (o foco não pula depois, sem motivo)
  const forcarSaida = useCallback(() => {
    foco.current = false;
    forcada.current = true;
    setEntrada(null);
  }, []);
  const voltarUmNivel = useCallback(() => mudarEntrada(null), [mudarEntrada]);
  return (
    <Janela
      titulo="Categorias em bolhas"
      info={INFO_JANELA}
      testid="janela-bolhas"
      // dentro de uma supercategoria a chave não faz sentido e some; o Voltar sai dela antes de sair da janela
      controles={entrada === null ? <Chave rotulo="Mostrar supercategorias" ligada={mostrarGrupos} aoMudar={setMostrarGrupos} /> : null}
      aoVoltar={entrada !== null ? voltarUmNivel : undefined}
    >
      {(a) => <BolhasPronto ix={a.indice} mostrarGrupos={mostrarGrupos} entrada={entrada} aoMudarEntrada={mudarEntrada} aoForcarSaida={forcarSaida} foco={foco} forcada={forcada} />}
    </Janela>
  );
}
