// Livro de códigos: as definições dos códigos por supercategoria (definição, inclui, não inclui, "N comentários" com a
// lista e a fila `'livro'` da Ficha, até três citações de exemplo e "Renomear"), as regras de aplicação (R1 a R20 do
// pacote) e as decisões de harmonização (H1 a H9, embutidas, com o critério). Tudo vindo dos dados aparece só como nó de
// texto. O livro relê quando a versão de `atualizar` sobe (um renomear, desfazer ou refazer traz `mudou: 'livro'`).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { COR_VIDEO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { Alvo, CodigoInfo, ExemploCodigo, RegraLivro } from '../../compartilhado/tipos';
import { api } from '../api';
import { Info } from '../componentes/Info';
import { ListaComentarios } from '../componentes/ListaComentarios';
import { Voltar } from '../componentes/Voltar';
import { aoMudarAlvos, lojaApp, lojaAtualizacao } from '../estado/app';
import { definirFila } from '../estado/fila';
import { useLoja } from '../estado/loja';
import { ir, lojaNavegacao } from '../estado/navegacao';
import { carregarTabela, lojaTabela } from '../tabela/lojaTabela';
import { DialogoRenomear } from './DialogoRenomear';
import { ListaDeRegras } from './ListaDeRegras';
import { lojaLivro } from './lojaLivro';
import { agruparPorSupercategoria, alvosDoCodigo, filtrarCodigos, filtrarRegras, rotuloComentarios, type GrupoLivro } from './modelo';
import './livro.css';

const INFO_TELA =
  'O livro de códigos do projeto: o que cada código quer dizer, o que inclui e o que não inclui, quantos comentários o têm, as regras de aplicação (R1 a R20) e as decisões de harmonização (H1 a H9). A busca olha o id, o nome, as definições, as regras e as decisões, sem diferenciar acentos nem maiúsculas. “Renomear” pede o modo administrador.';
const INFO_CODIGOS =
  'Os códigos ativos, agrupados por supercategoria, na ordem do livro. “N comentários” conta os comentários que têm o código ativo, em qualquer camada (a do comentário ou a dos temas do vídeo, R17), e abre a lista deles; “Ficha” nessa lista anda pela fila desse código.';
const INFO_EXEMPLOS =
  'São citações de aplicações deste código, as primeiras pela ordem do programa; não são exemplos escolhidos pelo livro. As do comentário vêm antes das dos temas do vídeo (R17); no máximo três.';
const INFO_REGRAS =
  'As regras de aplicação do livro de códigos que veio no pacote do projeto (R1 a R20), como estão lá, sem as marcas de negrito e de itálico. Uma regra sem título aparece só pelo número.';
const INFO_HARMONIZACAO = 'Texto reescrito a partir das decisões de harmonização v1.4, sem trechos de comentários.';

const MOTIVO_ADMIN = 'Renomear pede o modo administrador. Ligue-o em Configurações.';
const MOTIVO_SO_LEITURA = 'O projeto está aberto só para leitura.';

type DadosRegras = { regras: RegraLivro[]; harmonizacao: RegraLivro[]; criterioHarmonizacao: string };

/** Quantos pedidos de exemplos andam ao mesmo tempo. */
const EM_PARALELO = 8;

function useLivro(idProjeto: string, versao: number) {
  // desfazer e refazer (Ctrl+Z com o livro na tela) podem mover aplicações sem `mudou`: avisam por `aoMudarAlvos`
  const [tique, setTique] = useState(0);
  useEffect(() => aoMudarAlvos(() => setTique((t) => t + 1)), []);
  const [codigos, setCodigos] = useState<CodigoInfo[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [regras, setRegras] = useState<DadosRegras | null | 'falhou'>(null);
  const [exemplos, setExemplos] = useState<Map<string, ExemploCodigo[]>>(new Map());
  const pedido = useRef(0);

  // os códigos e as contagens: relê a cada versão (`mudou` do livro, restaurar ponto, Atualizar) e a cada desfazer ou refazer
  useEffect(() => {
    const n = ++pedido.current;
    const a = api();
    if (!a?.livro) {
      setFalhou(true);
      return;
    }
    void a.livro.obter().then(
      (r) => {
        if (n !== pedido.current) return;
        if (Array.isArray(r)) {
          setCodigos(r);
          setFalhou(false);
        } else setFalhou(true);
      },
      () => {
        if (n === pedido.current) setFalhou(true);
      },
    );
  }, [idProjeto, versao, tique]);

  // as regras e as decisões não mudam com os lotes: uma leitura por projeto
  useEffect(() => {
    let vale = true;
    setRegras(null);
    const a = api();
    if (!a?.livro?.regras) {
      setRegras('falhou');
      return;
    }
    void a.livro.regras().then(
      (r) => {
        if (vale) setRegras('regras' in r ? r : 'falhou');
      },
      () => {
        if (vale) setRegras('falhou');
      },
    );
    return () => {
      vale = false;
    };
  }, [idProjeto]);

  // outro projeto: as citações do anterior saem
  useEffect(() => setExemplos(new Map()), [idProjeto]);

  // as citações de cada código com comentários, depois do primeiro desenho, em pequenos grupos (não seguram a tela). Refaz a
  // cada leitura dos códigos (`codigos` é um objeto novo a cada uma): uma aplicação pode mudar sem mudar a contagem.
  useEffect(() => {
    let vale = true;
    const livro = api()?.livro;
    const ids = (codigos ?? []).filter((c) => c.ativo && c.comentarios > 0).map((c) => c.id);
    if (!livro?.exemplos || ids.length === 0) return;
    void (async () => {
      for (let i = 0; i < ids.length && vale; i += EM_PARALELO) {
        const lote = ids.slice(i, i + EM_PARALELO);
        const lidos = await Promise.all(
          lote.map((codigo) =>
            livro.exemplos({ codigo }).then(
              (r) => (Array.isArray(r) ? r : []),
              () => [] as ExemploCodigo[],
            ),
          ),
        );
        if (!vale) return;
        setExemplos((antes) => {
          const novo = new Map(antes);
          lote.forEach((codigo, j) => novo.set(codigo, lidos[j]!));
          return novo;
        });
      }
    })();
    return () => {
      vale = false;
    };
  }, [codigos, idProjeto]);

  return { codigos, falhou, regras, exemplos };
}

function Exemplos({ codigo, lista, aoAbrir }: { codigo: CodigoInfo; lista: ExemploCodigo[] | undefined; aoAbrir: (a: Alvo) => void }) {
  return (
    <div className="livro-exemplos" data-testid="livro-exemplos">
      <div className="livro-sub">
        <h5>Exemplos</h5>
        <Info texto={INFO_EXEMPLOS} />
      </div>
      {lista === undefined ? (
        <p className="suave livro-vazio">{codigo.comentarios === 0 ? 'Nenhum comentário tem este código.' : 'Carregando…'}</p>
      ) : lista.length === 0 ? (
        <p className="suave livro-vazio">{codigo.comentarios === 0 ? 'Nenhum comentário tem este código.' : 'Nenhuma citação para mostrar.'}</p>
      ) : (
        <ul>
          {lista.map((e, i) => (
            <li key={`${e.alvo.video}:${e.alvo.id}:${i}`} data-testid="livro-exemplo">
              <q>{e.citacao}</q>
              <span className="suave livro-exemplo-fonte">
                {' — '}
                <button type="button" className="livro-link" aria-label={`Abrir a ficha de ${ROTULO_VIDEO[e.alvo.video]} ${e.alvo.id}`} onClick={() => aoAbrir(e.alvo)}>
                  <span className="ponto-video" style={{ background: COR_VIDEO[e.alvo.video] }} aria-hidden="true" /> {ROTULO_VIDEO[e.alvo.video]} · {e.alvo.id}
                </button>
                {e.camada === 'r17' && ' · tema do vídeo (R17)'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type PropsCartao = {
  codigo: CodigoInfo;
  exemplos: ExemploCodigo[] | undefined;
  aberto: boolean;
  destacado: boolean;
  admin: boolean;
  somenteLeitura: boolean;
  /** A lista "N comentários" aberta deste código, desenhada dentro do cartão (o foco chega a ela e volta ao botão). */
  lista: ReactNode;
  aoPerderFoco: () => void;
  aoLista: (id: string) => void;
  aoRenomear: (c: CodigoInfo) => void;
  aoAbrirFicha: (c: CodigoInfo, a: Alvo) => void;
};

function Cartao({ codigo: c, exemplos, aberto, destacado, admin, somenteLeitura, lista, aoPerderFoco, aoLista, aoRenomear, aoAbrirFicha }: PropsCartao) {
  const motivo = !admin ? MOTIVO_ADMIN : somenteLeitura ? MOTIVO_SO_LEITURA : null;
  return (
    <article
      id={`codigo-${c.id}`}
      className={destacado ? 'livro-codigo livro-codigo-foco' : 'livro-codigo'}
      tabIndex={-1}
      aria-labelledby={`codigo-nome-${c.id}`}
      data-testid="livro-codigo"
      data-codigo={c.id}
      onBlur={(e) => {
        if (destacado && !e.currentTarget.contains(e.relatedTarget)) aoPerderFoco();
      }}
    >
      <header className="livro-codigo-cab">
        <h4 id={`codigo-nome-${c.id}`} data-testid="livro-codigo-nome">
          {c.nome}
        </h4>
        <code className="livro-id">{c.id}</code>
        <span className="livro-espaco" />
        <button
          type="button"
          className="botao"
          aria-expanded={aberto}
          aria-controls={aberto ? `livro-lista-${c.id}` : undefined}
          aria-label={`${rotuloComentarios(c.comentarios)} com o código ${c.nome}`}
          disabled={c.comentarios === 0}
          data-testid="livro-n-comentarios"
          onClick={() => aoLista(c.id)}
        >
          {rotuloComentarios(c.comentarios)}
        </button>
        {c.id === 'SEM' ? (
          <span className="suave livro-sem-renomear" data-testid="livro-sem-renomear">
            Este código não se renomeia.
          </span>
        ) : (
          <span className="botao-desligado">
            <button type="button" className="botao" aria-label={`Renomear a categoria ${c.nome}`} disabled={motivo !== null} title={motivo ?? undefined} onClick={() => aoRenomear(c)}>
              Renomear
            </button>
            {motivo && <Info texto={motivo} />}
          </span>
        )}
      </header>
      <dl className="livro-definicoes">
        {c.definicao !== '' && (
          <>
            <dt>Definição</dt>
            <dd>{c.definicao}</dd>
          </>
        )}
        {c.inclui !== '' && (
          <>
            <dt>Inclui</dt>
            <dd>{c.inclui}</dd>
          </>
        )}
        {c.naoInclui !== '' && (
          <>
            <dt>Não inclui</dt>
            <dd>{c.naoInclui}</dd>
          </>
        )}
      </dl>
      <Exemplos codigo={c} lista={exemplos} aoAbrir={(a) => aoAbrirFicha(c, a)} />
      {aberto && (
        <div id={`livro-lista-${c.id}`} className="livro-lista" role="region" aria-label={`Comentários com ${c.nome}`} tabIndex={-1} data-testid="livro-lista">
          {lista}
        </div>
      )}
    </article>
  );
}

/** Rola até a parte do livro e leva o foco a ela (o teclado continua dali, não de onde estava o botão). */
function irPara(id: string): void {
  const el = document.getElementById(id);
  el?.scrollIntoView({ block: 'start' });
  el?.focus({ preventScroll: true });
}

export function LivroDeCodigos() {
  const idProjeto = useLoja(lojaApp, (s) => s.projeto?.idProjeto ?? '');
  const somenteLeitura = useLoja(lojaApp, (s) => s.projeto?.somenteLeitura ?? false);
  const admin = useLoja(lojaApp, (s) => s.preferencias?.modoAdministrador ?? false);
  const versao = useLoja(lojaAtualizacao, (s) => s.versao);
  const foco = useLoja(lojaNavegacao, (s) => s.atual.foco);
  const busca = useLoja(lojaLivro, (s) => s.busca);
  const listaDe = useLoja(lojaLivro, (s) => s.listaDe);
  const linhas = useLoja(lojaTabela, (s) => s.linhas);
  const tabelaCarregada = useLoja(lojaTabela, (s) => s.carregado);
  const tabelaFalhou = useLoja(lojaTabela, (s) => s.falhou);
  const { codigos, falhou, regras, exemplos } = useLivro(idProjeto, versao);
  const [renomeando, setRenomeando] = useState<string | null>(null);
  const [destacado, setDestacado] = useState<string | null>(null);
  /** O código cuja lista acabou de ser aberta pelo usuário: o foco vai para ela assim que ela existe. */
  const focoPendente = useRef<string | null>(null);

  const grupos = useMemo(() => agruparPorSupercategoria(codigos ?? []), [codigos]);
  const visiveis = useMemo(() => filtrarCodigos(grupos, busca), [grupos, busca]);
  const total = useMemo(() => grupos.reduce((n, g) => n + g.codigos.length, 0), [grupos]);
  const achados = useMemo(() => visiveis.reduce((n, g) => n + g.codigos.length, 0), [visiveis]);
  const regrasVisiveis = useMemo(() => (regras && regras !== 'falhou' ? filtrarRegras(regras.regras, busca) : []), [regras, busca]);
  const harmonizacaoVisivel = useMemo(() => (regras && regras !== 'falhou' ? filtrarRegras(regras.harmonizacao, busca) : []), [regras, busca]);
  const procurando = busca.trim() !== '';
  const codigoDaLista = useMemo(() => (listaDe === null ? undefined : (codigos ?? []).find((c) => c.id === listaDe)), [codigos, listaDe]);
  const codigoRenomeando = useMemo(() => (renomeando === null ? undefined : (codigos ?? []).find((c) => c.id === renomeando)), [codigos, renomeando]);
  const alvosDaLista = useMemo(() => (codigoDaLista ? alvosDoCodigo(linhas, codigoDaLista.id) : []), [linhas, codigoDaLista]);

  // a lista "N comentários" usa as linhas da Tabela mestre (a única cópia): só carrega quando uma lista está aberta
  useEffect(() => {
    if (listaDe !== null) void carregarTabela(`${idProjeto}:${versao}`);
  }, [listaDe, idProjeto, versao]);

  // chegada pelo "Ver no livro de códigos" da Ficha: limpa a busca, rola até o código e o destaca. Vale uma vez por chegada
  // (o destino de navegação é o mesmo objeto ao voltar da Ficha, e então a tela fica como estava, com a lista aberta)
  useEffect(() => {
    const atual = lojaNavegacao.obter().atual;
    if (!foco || codigos === null || lojaLivro.obter().destinoTratado === atual) return;
    lojaLivro.definir({ destinoTratado: atual });
    if (lojaLivro.obter().busca !== '') lojaLivro.definir({ busca: '' });
    setDestacado(foco);
    const quadro = requestAnimationFrame(() => {
      const el = document.getElementById(`codigo-${foco}`);
      el?.scrollIntoView({ block: 'start' });
      el?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(quadro);
  }, [foco, codigos]);

  // a lista que o usuário abriu recebe o foco: a caixa de busca dela quando já há linhas, senão a própria região
  useEffect(() => {
    const id = focoPendente.current;
    if (id === null || id !== listaDe) return;
    const regiao = document.getElementById(`livro-lista-${id}`);
    if (!regiao) return;
    const busca = regiao.querySelector<HTMLElement>('.lista-comentarios-busca');
    (busca ?? regiao).focus();
    if (busca || tabelaFalhou) focoPendente.current = null;
  }, [listaDe, codigos, tabelaCarregada, tabelaFalhou]);

  const alternarLista = useCallback((id: string) => {
    const aberta = lojaLivro.obter().listaDe === id;
    focoPendente.current = aberta ? null : id;
    lojaLivro.definir({ listaDe: aberta ? null : id });
  }, []);

  // "Fechar lista": o foco volta ao botão "N comentários" do código, em vez de cair no corpo da página
  const fecharLista = useCallback((id: string) => {
    focoPendente.current = null;
    lojaLivro.definir({ listaDe: null });
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`#codigo-${CSS.escape(id)} [data-testid=livro-n-comentarios]`)?.focus());
  }, []);

  /** O que vai dentro da região da lista do código aberto: as linhas (ou o motivo de ainda não haver). */
  const conteudoDaLista = (c: CodigoInfo): ReactNode =>
    tabelaFalhou ? (
      <p role="alert">Não foi possível carregar os comentários. Abra a Tabela mestre e use “Atualizar”.</p>
    ) : !tabelaCarregada ? (
      <p className="suave">Carregando os comentários…</p>
    ) : (
      <ListaComentarios
        titulo={`Comentários com ${c.nome}`}
        alvos={alvosDaLista}
        origemFila="livro"
        info="Os comentários que têm este código. A busca olha o ID, o autor e o texto. “Ficha” abre a ficha, e “Anterior” e “Próximo da fila” andam por esta lista."
        aoFechar={() => fecharLista(c.id)}
      />
    );

  const abrirFicha = useCallback((c: CodigoInfo, alvo: Alvo) => {
    definirFila('livro', alvosDoCodigo(lojaTabela.obter().linhas, c.id));
    ir({ aba: 'ficha', alvo });
  }, []);

  return (
    <section className="tela-livro" aria-labelledby="titulo-livro" data-testid="livro">
      <div className="livro-cab">
        <Voltar />
        <h1 id="titulo-livro">Livro de códigos</h1>
        <Info texto={INFO_TELA} />
        <span className="livro-espaco" />
        <input
          type="search"
          className="livro-busca"
          aria-label="Buscar no livro de códigos"
          placeholder="Buscar no livro"
          value={busca}
          onChange={(e) => lojaLivro.definir({ busca: e.target.value })}
        />
      </div>
      <nav className="livro-nav" aria-label="Partes do livro">
        <button type="button" className="botao botao-leve" onClick={() => irPara('livro-codigos')}>
          Códigos
        </button>
        <button type="button" className="botao botao-leve" onClick={() => irPara('livro-regras')}>
          Regras de aplicação
        </button>
        <button type="button" className="botao botao-leve" onClick={() => irPara('livro-harmonizacao')}>
          Decisões de harmonização
        </button>
        <span className="suave" role="status" data-testid="livro-contagem">
          {codigos === null ? '' : procurando ? `${achados} de ${total} códigos` : `${total} códigos`}
        </span>
      </nav>

      <section id="livro-codigos" aria-labelledby="titulo-livro-codigos" tabIndex={-1} className="livro-parte">
        <div className="livro-sub">
          <h2 id="titulo-livro-codigos">Códigos</h2>
          <Info texto={INFO_CODIGOS} />
        </div>
        {falhou && codigos === null ? (
          <p role="alert">Não foi possível ler o livro de códigos. Volte e abra a tela de novo.</p>
        ) : codigos === null ? (
          <p className="suave">Carregando o livro…</p>
        ) : visiveis.length === 0 ? (
          <p className="suave livro-vazio">{procurando ? 'Nenhum código encontrado com essa busca.' : 'O livro não tem códigos.'}</p>
        ) : (
          visiveis.map((g: GrupoLivro) => (
            <section key={g.supercategoria} className="livro-super" aria-label={`Supercategoria ${g.supercategoria}`}>
              <h3>{g.supercategoria}</h3>
              {g.codigos.map((c) => (
                <Cartao
                  key={c.id}
                  codigo={c}
                  exemplos={c.comentarios === 0 ? [] : exemplos.get(c.id)}
                  aberto={listaDe === c.id}
                  destacado={destacado === c.id}
                  admin={admin}
                  somenteLeitura={somenteLeitura}
                  lista={c.id === listaDe ? conteudoDaLista(c) : null}
                  aoPerderFoco={() => setDestacado(null)}
                  aoLista={alternarLista}
                  aoRenomear={(x) => setRenomeando(x.id)}
                  aoAbrirFicha={abrirFicha}
                />
              ))}
            </section>
          ))
        )}
      </section>

      <section id="livro-regras" aria-labelledby="titulo-livro-regras" tabIndex={-1} className="livro-parte">
        <div className="livro-sub">
          <h2 id="titulo-livro-regras">Regras de aplicação</h2>
          <Info texto={INFO_REGRAS} />
        </div>
        {regras === null ? (
          <p className="suave">Carregando…</p>
        ) : regras === 'falhou' ? (
          <p role="alert">Não foi possível ler as regras do livro.</p>
        ) : (
          <ListaDeRegras itens={regrasVisiveis} vazio={procurando ? 'Nenhuma regra encontrada com essa busca.' : 'O livro deste projeto não traz a tabela de regras de aplicação.'} />
        )}
      </section>

      <section id="livro-harmonizacao" aria-labelledby="titulo-livro-harmonizacao" tabIndex={-1} className="livro-parte">
        <div className="livro-sub">
          <h2 id="titulo-livro-harmonizacao">Decisões de harmonização</h2>
          <Info texto={INFO_HARMONIZACAO} />
        </div>
        {regras === null ? (
          <p className="suave">Carregando…</p>
        ) : regras === 'falhou' ? (
          <p role="alert">Não foi possível ler as decisões de harmonização.</p>
        ) : (
          <>
            {regras.criterioHarmonizacao !== '' && !procurando && (
              <p className="livro-criterio" data-testid="livro-criterio">
                {regras.criterioHarmonizacao}
              </p>
            )}
            <ListaDeRegras itens={harmonizacaoVisivel} vazio="Nenhuma decisão encontrada com essa busca." />
          </>
        )}
      </section>

      {codigoRenomeando && <DialogoRenomear codigo={codigoRenomeando} aoFechar={() => setRenomeando(null)} />}
    </section>
  );
}
