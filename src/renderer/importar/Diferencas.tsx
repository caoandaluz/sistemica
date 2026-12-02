// Tela de diferenças de uma importação (contrato 2.9 e 2.10, v1.9; Tarefa 11): o resumo em números (a única defesa contra
// uma planilha mexida de um jeito que espalha mudanças, como ordenar uma coluna só), o filtro, a lista comentário por
// comentário com o valor "na exportação", "no arquivo" e "agora", uma caixa por item ligada às dependências, os erros e
// avisos com aba, linha e coluna, e "Aplicar N mudanças" com a confirmação (backup antes; um passo de Ctrl+Z). A lista é
// desenhada só onde a rolagem está (com a linha ativa sempre desenhada), e o teclado anda nela com as setas (foco itinerante:
// só a linha ativa entra no Tab). Todo valor vindo do arquivo ou do projeto é nó de texto.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { COR_VIDEO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { Alvo, ItemImportacao, TipoItemImportacao } from '../../compartilhado/tipos';
import { api } from '../api';
import { DialogoConfirmar } from '../componentes/DialogoConfirmar';
import { Info } from '../componentes/Info';
import { lojaApp } from '../estado/app';
import { definirFila } from '../estado/fila';
import { useLoja } from '../estado/loja';
import { ir } from '../estado/navegacao';
import {
  alternar,
  analiseDesatualizada,
  aplicarEscolhidos,
  descricaoDoItem,

  descartarAnalise,
  desmarcarTodos,
  linhasDaLista,
  lojaImportacao,
  marcarSemConflito,
  motivoDaDesmarcacao,
  mudarAgrupada,
  mudarFiltro,
  resumoDaAnalise,
  TETO_OPERACOES,
  veioDesmarcada,
  type FiltroDiferencas,
  type LinhaLista,
} from './lojaImportacao';

export const ROTULO_TIPO_ITEM: Record<TipoItemImportacao, string> = {
  'codigo.adicionar': 'Código acrescentado',
  'codigo.remover': 'Código retirado',
  'posicao.mudar': 'Posição',
  'estado.mudar': 'Estado de revisão',
  'comentario_rapido.mudar': 'Comentário rápido',
  'anotacao.criar': 'Anotação nova',
  'codigo.criar': 'Código novo',
  'categoria.renomear': 'Categoria renomeada',
};

/** Acima disto, a tela lembra de conferir a planilha antes de aplicar. */
const MUITAS_MUDANCAS = 100;

const n = (x: number) => x.toLocaleString('pt-BR');
const plural = (x: number, um: string, varios: string) => `${n(x)} ${x === 1 ? um : varios}`;
const rotuloAlvo = (a: Alvo) => `${ROTULO_VIDEO[a.video]} ${a.id}`;

/** Os nomes dos códigos (id → nome), para os itens de código; id que o livro não tem (um código novo) sai como o id. */
function useNomesDeCodigos(): Map<string, string> {
  const [nomes, setNomes] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    let vivo = true;
    const obter = api()?.livro?.obter;
    if (!obter) return;
    obter()
      .then((l) => {
        if (vivo && Array.isArray(l)) setNomes(new Map(l.map((c) => [c.id, c.nome])));
      })
      .catch(() => undefined);
    return () => void (vivo = false);
  }, []);
  return nomes;
}

/** O chip do comentário: o vídeo por cor e por nome, e o número. */
function ChipComentario({ alvo }: { alvo: Alvo }) {
  return (
    <span className="dif-chip" style={{ background: COR_VIDEO[alvo.video] }}>
      <span className="dif-chip-video">{ROTULO_VIDEO[alvo.video]}</span>
      <span>{alvo.id}</span>
    </span>
  );
}

function Valor({ texto }: { texto: string }) {
  return texto === '' ? <span className="suave dif-vazio">(vazio)</span> : <span className="dif-texto">{texto}</span>;
}

// ---- lista desenhada aos poucos ----

const ALTURA_GRUPO = 52;
const ALTURA_ITEM = 150;
const FOLGA_PX = 700;

const chaveDaLinha = (l: LinhaLista) => (l.tipo === 'grupo' ? `g:${l.chave}` : `i:${l.item.id}`);
/** Linhas em que o teclado para: os itens e os cabeçalhos de comentário (com "Ver na ficha"); o dos códigos, não. */
const navegavel = (l: LinhaLista) => l.tipo === 'item' || l.alvo !== null;

/** A linha que estava ativa (de qual análise), para voltar a ela, com o foco, depois de "Ver na ficha" e Voltar. */
let ultimaAtiva: { idAnalise: string; chave: string } | null = null;

type PropsLista = {
  idAnalise: string;
  linhas: LinhaLista[];
  escolhidos: ReadonlySet<string>;
  agrupada: boolean;
  /** Enquanto aplica, as caixas ficam desligadas: o que foi enviado ao principal é o que vale. */
  desligada: boolean;
  /** A lista abre de volta (Voltar da ficha): o foco vai direto para a linha ativa. */
  focarAoAbrir: boolean;
  nomes: Map<string, string>;
  itens: ItemImportacao[];
  /** Os avisos da análise: o motivo de uma mudança que veio desmarcada sai deles. */
  avisos: readonly string[];
  aoVerFicha: (a: Alvo) => void;
};

function ListaDiferencas({ idAnalise, linhas, escolhidos, agrupada, desligada, focarAoAbrir, nomes, itens, avisos, aoVerFicha }: PropsLista) {
  const rolagem = useRef<HTMLDivElement>(null);
  const alturas = useRef(new Map<string, number>());
  const [versao, setVersao] = useState(0);
  const [janela, setJanela] = useState({ topo: 0, altura: 600 });
  const chaves = useMemo(() => linhas.map(chaveDaLinha), [linhas]);
  const primeiraNavegavel = useMemo(() => linhas.findIndex(navegavel), [linhas]);
  const [ativa, setAtiva] = useState<string | null>(() =>
    ultimaAtiva?.idAnalise === idAnalise && chaves.includes(ultimaAtiva.chave) ? ultimaAtiva.chave : (chaves[primeiraNavegavel] ?? null),
  );
  const focarAoDesenhar = useRef(focarAoAbrir);
  const porId = useMemo(() => new Map(itens.map((i) => [i.id, i])), [itens]);

  // a linha ativa sumiu (filtro, agrupar): volta para a primeira
  useEffect(() => {
    if (ativa === null || !chaves.includes(ativa)) setAtiva(chaves[primeiraNavegavel] ?? null);
  }, [chaves, ativa, primeiraNavegavel]);
  useEffect(() => {
    ultimaAtiva = ativa === null ? null : { idAnalise, chave: ativa };
  }, [ativa, idAnalise]);

  const inicios = useMemo(() => {
    const r = new Array<number>(linhas.length + 1);
    r[0] = 0;
    for (let i = 0; i < linhas.length; i++) r[i + 1] = r[i]! + (alturas.current.get(chaves[i]!) ?? (linhas[i]!.tipo === 'grupo' ? ALTURA_GRUPO : ALTURA_ITEM));
    return r;
    // `versao` sobe quando uma altura medida muda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhas, chaves, versao]);
  const total = inicios[linhas.length] ?? 0;

  // a primeira linha cujo fim passa do ponto (busca binária nos inícios)
  const indiceEm = useCallback(
    (y: number) => {
      let lo = 0;
      let hi = linhas.length - 1;
      while (lo < hi) {
        const meio = (lo + hi) >> 1;
        if (inicios[meio + 1]! <= y) lo = meio + 1;
        else hi = meio;
      }
      return Math.max(0, lo);
    },
    [inicios, linhas.length],
  );

  const primeira = indiceEm(Math.max(0, janela.topo - FOLGA_PX));
  const ultima = linhas.length === 0 ? -1 : indiceEm(janela.topo + janela.altura + FOLGA_PX);
  const indiceAtiva = ativa ? chaves.indexOf(ativa) : -1;
  const desenhar: number[] = [];
  for (let i = primeira; i <= ultima; i++) desenhar.push(i);
  if (indiceAtiva >= 0 && (indiceAtiva < primeira || indiceAtiva > ultima)) desenhar.push(indiceAtiva);

  // as alturas reais: medidas ao desenhar e quando o conteúdo muda de tamanho (largura da janela, fonte grande)
  const observador = useRef<ResizeObserver | null>(null);
  const quadro = useRef<number | null>(null);
  /** O observador nasce no primeiro desenho (as refs das linhas chegam antes dos efeitos). */
  const observar = useCallback((el: HTMLElement) => {
    if (typeof ResizeObserver === 'undefined') return;
    observador.current ??= new ResizeObserver((entradas) => {
      let mudou = false;
      for (const e of entradas) {
        const k = (e.target as HTMLElement).dataset.chave;
        const h = Math.ceil((e.target as HTMLElement).offsetHeight);
        if (k && h > 0 && alturas.current.get(k) !== h) {
          alturas.current.set(k, h);
          mudou = true;
        }
      }
      if (mudou && quadro.current === null) {
        quadro.current = requestAnimationFrame(() => {
          quadro.current = null;
          setVersao((v) => v + 1);
        });
      }
    });
    observador.current.observe(el);
  }, []);
  useEffect(
    () => () => {
      observador.current?.disconnect();
      observador.current = null;
      if (quadro.current !== null) cancelAnimationFrame(quadro.current);
    },
    [],
  );
  // React 19: a função devolvida pela ref roda quando a linha sai da tela
  const medir = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el) return;
      observar(el);
      return () => observador.current?.unobserve(el);
    },
    [observar],
  );

  useLayoutEffect(() => {
    const el = rolagem.current;
    if (!el) return;
    const ler = () => setJanela((j) => (j.topo === el.scrollTop && j.altura === el.clientHeight ? j : { topo: el.scrollTop, altura: el.clientHeight }));
    ler();
    el.addEventListener('scroll', ler, { passive: true });
    window.addEventListener('resize', ler);
    return () => {
      el.removeEventListener('scroll', ler);
      window.removeEventListener('resize', ler);
    };
  }, []);

  // voltar da ficha: a linha ativa à vista (o foco, logo abaixo, termina de trazê-la)
  useLayoutEffect(() => {
    const el = rolagem.current;
    if (!el || indiceAtiva < 0) return;
    if (inicios[indiceAtiva]! > el.clientHeight) el.scrollTop = Math.max(0, inicios[indiceAtiva]! - 40);
    // só ao montar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (!focarAoDesenhar.current || !ativa) return;
    focarAoDesenhar.current = false;
    const alvo = rolagem.current?.querySelector<HTMLElement>(`[data-chave="${CSS.escape(ativa)}"] [data-principal]`);
    alvo?.focus();
  });

  const irPara = (i: number) => {
    const el = rolagem.current;
    const k = chaves[i];
    if (!el || k === undefined) return;
    const topo = inicios[i]!;
    const fim = inicios[i + 1]!;
    if (topo < el.scrollTop) el.scrollTop = topo;
    else if (fim > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, fim - el.clientHeight);
    focarAoDesenhar.current = true;
    setAtiva(k);
    setJanela({ topo: el.scrollTop, altura: el.clientHeight });
  };

  const proximaNavegavel = (de: number, passo: 1 | -1, vezes = 1): number => {
    let i = de;
    let achada = de;
    for (let resta = vezes; resta > 0; ) {
      i += passo;
      if (i < 0 || i >= linhas.length) break;
      if (navegavel(linhas[i]!)) {
        achada = i;
        resta--;
      }
    }
    return achada;
  };

  const aoTeclar = (e: KeyboardEvent<HTMLDivElement>) => {
    if (indiceAtiva < 0) return;
    let destino: number | null = null;
    if (e.key === 'ArrowDown') destino = proximaNavegavel(indiceAtiva, 1);
    else if (e.key === 'ArrowUp') destino = proximaNavegavel(indiceAtiva, -1);
    else if (e.key === 'PageDown') destino = proximaNavegavel(indiceAtiva, 1, 10);
    else if (e.key === 'PageUp') destino = proximaNavegavel(indiceAtiva, -1, 10);
    else if (e.key === 'Home') destino = primeiraNavegavel;
    else if (e.key === 'End') destino = proximaNavegavel(linhas.length, -1);
    if (destino === null || destino < 0) return;
    e.preventDefault();
    irPara(destino);
  };

  return (
    <div
      ref={rolagem}
      className="dif-rolagem"
      role="list"
      aria-label="Mudanças propostas, comentário por comentário. Setas para cima e para baixo andam na lista; espaço marca ou desmarca."
      data-testid="lista-diferencas"
      onKeyDown={aoTeclar}
    >
      <div className="dif-miolo" style={{ height: total }}>
        {desenhar.map((i) => {
          const l = linhas[i]!;
          const k = chaves[i]!;
          const tab = k === ativa ? 0 : -1;
          return (
            <div
              key={k}
              ref={medir}
              data-chave={k}
              className={l.tipo === 'grupo' ? 'dif-linha dif-linha-grupo' : 'dif-linha'}
              style={{ top: inicios[i] }}
              role="listitem"
              aria-posinset={i + 1}
              aria-setsize={linhas.length}
              onFocus={() => k !== ativa && setAtiva(k)}
            >
              {l.tipo === 'grupo' ? (
                <Cabecalho linha={l} tab={tab} aoVerFicha={aoVerFicha} />
              ) : (
                <LinhaItem item={l.item} marcado={escolhidos.has(l.item.id)} tab={tab} agrupada={agrupada} desligada={desligada} nomes={nomes} porId={porId} avisos={avisos} aoVerFicha={aoVerFicha} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Cabecalho({ linha, tab, aoVerFicha }: { linha: Extract<LinhaLista, { tipo: 'grupo' }>; tab: number; aoVerFicha: (a: Alvo) => void }) {
  const alvo = linha.alvo;
  return (
    <div className="dif-grupo" data-testid="dif-grupo">
      {alvo ? <ChipComentario alvo={alvo} /> : <strong>Livro de códigos</strong>}
      <span className="suave">{plural(linha.n, 'mudança', 'mudanças')}</span>
      {alvo && (
        <button type="button" className="botao" tabIndex={tab} data-principal onClick={() => aoVerFicha(alvo)} aria-label={`Ver na ficha: ${rotuloAlvo(alvo)}`}>
          Ver na ficha
        </button>
      )}
    </div>
  );
}

/** "Vai junto com…": o que o item exige escolhido junto (o código novo, pelo nome que o arquivo dá). */
function descreverDependencias(item: ItemImportacao, porId: Map<string, ItemImportacao>): string {
  return item.dependeDe
    .map((d) => porId.get(d))
    .filter((d) => d !== undefined)
    .map((d) => (d.tipo === 'codigo.criar' ? `o código novo ${d.arquivo || d.codigo || ''}` : `${ROTULO_TIPO_ITEM[d.tipo].toLowerCase()}${d.alvo ? ` em ${rotuloAlvo(d.alvo)}` : ''}`))
    .join('; ');
}

type PropsItem = {
  item: ItemImportacao;
  marcado: boolean;
  tab: number;
  agrupada: boolean;
  desligada: boolean;
  nomes: Map<string, string>;
  porId: Map<string, ItemImportacao>;
  avisos: readonly string[];
  aoVerFicha: (a: Alvo) => void;
};

function LinhaItem({ item, marcado, tab, agrupada, desligada, nomes, porId, avisos, aoVerFicha }: PropsItem) {
  const idDescricao = useId();
  const idMotivo = useId();
  const conflito = item.situacao === 'conflito';
  // uma mudança que o principal mandou desmarcada de propósito: o selo, e o motivo quando um aviso o dá
  const desmarcada = veioDesmarcada(item);
  const motivo = desmarcada ? motivoDaDesmarcacao(item, avisos) : null;
  const codigo = item.codigo ? (item.tipo === 'codigo.criar' ? item.codigo : `${nomes.get(item.codigo) ?? item.codigo}`) : null;
  const dependencias = item.dependeDe.length > 0 ? descreverDependencias(item, porId) : '';

  const idCaixa = `dif-${item.id}`;
  return (
    <div className={conflito ? 'dif-item dif-conflito' : 'dif-item'} data-testid="dif-item" data-item={item.id} data-situacao={item.situacao}>
      <div className="dif-item-cab">
        <input
          id={idCaixa}
          type="checkbox"
          checked={marcado}
          disabled={desligada}
          tabIndex={tab}
          data-principal
          aria-label={`${ROTULO_TIPO_ITEM[item.tipo]}${codigo ? ` ${codigo}` : ''}, ${item.alvo ? rotuloAlvo(item.alvo) : 'livro de códigos'}`}
          aria-describedby={motivo ? `${idDescricao} ${idMotivo}` : idDescricao}

          onChange={() => alternar(item.id)}
        />
        <span id={idDescricao} className="so-leitor-de-tela">
          {descricaoDoItem(item)}
        </span>
        <label htmlFor={idCaixa} className="dif-item-titulo">
          <span>{ROTULO_TIPO_ITEM[item.tipo]}</span>
          {codigo && <span className="dif-codigo">{codigo}</span>}
        </label>
        {conflito && <span className="selo dif-selo-conflito">Conflito: o projeto também mudou</span>}
        {desmarcada && (
          <span className="selo dif-selo-desmarcada" data-testid="dif-selo-desmarcada">
            Veio desmarcada: confira
          </span>
        )}
        {!agrupada && item.alvo && (
          <>
            <ChipComentario alvo={item.alvo} />
            <button type="button" className="botao botao-leve" tabIndex={tab} onClick={() => aoVerFicha(item.alvo!)} aria-label={`Ver na ficha: ${rotuloAlvo(item.alvo)}`}>
              Ver na ficha
            </button>
          </>
        )}
      </div>
      {motivo && (
        <p id={idMotivo} className="dif-depende suave" data-testid="dif-motivo-desmarcada">
          Veio desmarcada: {motivo}
        </p>
      )}
      {dependencias && <p className="dif-depende suave">Vai junto com {dependencias}.</p>}
      <dl className="dif-valores">
        <div>
          <dt>Na exportação</dt>
          <dd>
            <Valor texto={item.base} />
          </dd>
        </div>
        <div className="dif-valor-arquivo">
          <dt>No arquivo</dt>
          <dd>
            <Valor texto={item.arquivo} />
          </dd>
        </div>
        <div className={conflito ? 'dif-valor-agora dif-valor-agora-conflito' : 'dif-valor-agora'}>
          <dt>Agora</dt>
          <dd>
            <Valor texto={item.atual} />
          </dd>
        </div>
      </dl>
    </div>
  );
}

function ListaDeMensagens({ titulo, mensagens, testid }: { titulo: string; mensagens: string[]; testid: string }) {
  if (mensagens.length === 0) return null;
  return (
    <section className="dif-mensagens" aria-label={titulo} data-testid={testid}>
      <h3>{titulo}</h3>
      <ul tabIndex={0} aria-label={titulo}>
        {mensagens.map((m, i) => (
          <li key={i}>{m}</li>
        ))}
      </ul>
    </section>
  );
}

const TEXTO_DIFERENCAS =
  'Cada mudança que o arquivo traz em relação à exportação, comentário por comentário: o valor na exportação, no arquivo e agora no projeto. Conflito é quando o projeto também mudou desde a exportação, para outro valor: começa desmarcado. Marque o que deve entrar e aplique; o resto fica como está.';
const TEXTO_RESUMO =
  'Confira os números antes de aplicar. Uma planilha ordenada só numa coluna (sem as outras), ou com células coladas no lugar errado, aparece aqui como muitas mudanças de uma vez: nesse caso, descarte e confira o arquivo.';
const TEXTO_APLICAR =
  'Antes de gravar, o programa faz um backup do projeto (aparece em Histórico, Salvamentos). As mudanças escolhidas entram como um passo só: Ctrl+Z desfaz a importação inteira.';

/** A tela de diferenças de uma análise guardada. */
export function Diferencas() {
  const estado = useLoja(lojaImportacao, (s) => s);
  const { analise, escolhidos, filtro, agrupada, fase, mensagem } = estado;
  const pilha = useLoja(lojaApp, (s) => s.pilha);
  const nomes = useNomesDeCodigos();
  const [confirmando, setConfirmando] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const botaoAplicar = useRef<HTMLButtonElement>(null);

  const linhas = useMemo(() => (analise ? linhasDaLista(analise, filtro, agrupada) : []), [analise, filtro, agrupada]);
  // de volta da ficha (a lista desta análise tinha uma linha ativa que ainda está nela): o foco vai para essa linha;
  // senão, a tela abre com o foco no título (a lista de antes sumiu)
  const [voltando] = useState(() => {
    const u = ultimaAtiva;
    return !!analise && u?.idAnalise === analise.idAnalise && filtro !== 'erros' && linhas.some((l) => chaveDaLinha(l) === u.chave);
  });
  useEffect(() => {
    if (!voltando) titulo.current?.focus();
  }, [voltando]);
  const alvos = useMemo(() => {
    const vistos = new Map<string, Alvo>();
    for (const i of analise?.itens ?? []) if (i.alvo) vistos.set(`${i.alvo.video}:${i.alvo.id}`, i.alvo);
    return [...vistos.values()];
  }, [analise]);
  if (!analise) return null;

  const r = resumoDaAnalise(analise, escolhidos);
  const desatualizada = analiseDesatualizada(estado, pilha);
  const conflitosEscolhidos = analise.itens.filter((i) => i.situacao === 'conflito' && escolhidos.has(i.id)).length;
  const aplicando = fase === 'aplicando';
  const podeAplicar = r.escolhidos > 0 && !r.passaDoTeto && !aplicando && !desatualizada;

  const verFicha = (alvo: Alvo) => {
    definirFila('importacao', alvos);
    ir({ aba: 'ficha', alvo });
  };

  const opcoesFiltro: { valor: FiltroDiferencas; rotulo: string }[] = [
    { valor: 'todos', rotulo: `Todas (${n(r.itens)})` },
    { valor: 'conflitos', rotulo: `Só conflitos (${n(r.conflitos)})` },
    { valor: 'erros', rotulo: `Erros e avisos (${n(r.erros + r.avisos)})` },
  ];

  return (
    <section className="diferencas-tela" aria-labelledby="titulo-diferencas" data-testid="diferencas">
      <div className="linha">
        <h2 id="titulo-diferencas" tabIndex={-1} ref={titulo}>
          Diferenças: <span className="dif-arquivo">{analise.arquivo}</span>
        </h2>
        <Info texto={TEXTO_DIFERENCAS} />
      </div>
      <p className="suave">
        {analise.formato === 'xlsx' ? 'Planilha exportada' : 'QDPX exportado'} no evento {n(analise.marca.ultimoEvento)}; o projeto estava no evento {n(analise.eventoAtual)} na análise.
      </p>

      <div className="dif-resumo cartao" data-testid="dif-resumo" aria-labelledby="titulo-resumo">
        <div className="linha">
          <h3 id="titulo-resumo">Resumo</h3>
          <Info texto={TEXTO_RESUMO} />
        </div>
        <dl className="dif-numeros">
          <div>
            <dt>Mudanças no arquivo</dt>
            <dd data-testid="resumo-itens">{n(r.itens)}</dd>
          </div>
          <div>
            <dt>Comentários</dt>
            <dd>{n(r.comentarios)}</dd>
          </div>
          {r.codigos > 0 && (
            <div>
              <dt>No livro de códigos</dt>
              <dd>{n(r.codigos)}</dd>
            </div>
          )}
          <div>
            <dt>Conflitos</dt>
            <dd data-testid="resumo-conflitos">{n(r.conflitos)}</dd>
          </div>
          <div>
            <dt>Escolhidas</dt>
            <dd data-testid="resumo-escolhidas">{n(r.escolhidos)}</dd>
          </div>
          <div>
            <dt>Erros</dt>
            <dd data-testid="resumo-erros">{n(r.erros)}</dd>
          </div>
          <div>
            <dt>Avisos</dt>
            <dd>{n(r.avisos)}</dd>
          </div>
        </dl>
        {r.itens === 0 && <p data-testid="dif-nada">O arquivo não traz nenhuma mudança em relação à exportação. Nada a aplicar.</p>}
        {r.itens >= MUITAS_MUDANCAS && (
          <p className="dif-alerta" role="note">
            São {n(r.itens)} mudanças de uma vez. Se a planilha foi ordenada só numa coluna, ou se células foram coladas fora do lugar, os valores trocaram de linha: descarte e confira o arquivo antes de aplicar.
          </p>
        )}
        {r.passaDoTeto && (
          <p className="dif-alerta" role="alert">
            Há {n(r.escolhidos)} mudanças escolhidas: escolha no máximo {n(TETO_OPERACOES)} por vez.
          </p>
        )}
        {desatualizada && (
          <p className="dif-alerta" role="alert" data-testid="dif-desatualizada">
            O projeto mudou depois da análise (uma edição, Desfazer ou Refazer). Descarte e analise o arquivo de novo para aplicar.
          </p>
        )}
      </div>

      <div className="linha dif-controles">
        <fieldset className="campo dif-filtro">
          <legend>Mostrar</legend>
          {opcoesFiltro.map((o) => (
            <label key={o.valor}>
              <input type="radio" name="filtro-diferencas" checked={filtro === o.valor} onChange={() => mudarFiltro(o.valor)} />
              {o.rotulo}
            </label>
          ))}
        </fieldset>
        <label className="dif-agrupar">
          <input type="checkbox" checked={agrupada} onChange={(e) => mudarAgrupada(e.target.checked)} disabled={filtro === 'erros'} />
          Agrupar por comentário
        </label>
      </div>
      <div className="linha dif-controles">
        <button type="button" className="botao" disabled={aplicando || r.muda === 0} onClick={marcarSemConflito}>
          Marcar todos os sem conflito
        </button>
        <button type="button" className="botao" disabled={aplicando || r.escolhidos === 0} onClick={desmarcarTodos}>
          Desmarcar todos
        </button>
        <Info texto="Marcar uma mudança que depende de outra (a aplicação de um código novo) marca as duas; desmarcar a de que outras dependem desmarca todas. Os conflitos e as mudanças com o selo “Veio desmarcada” (o programa as deixou desmarcadas de propósito; o motivo está na linha e em Erros e avisos) não são marcados por este botão: só entram se você os marcar um a um." />
      </div>

      {filtro === 'erros' ? (
        <div className="dif-erros">
          {r.erros + r.avisos === 0 && <p className="suave">Nenhum erro e nenhum aviso.</p>}
          <ListaDeMensagens titulo={`Erros (${n(r.erros)}): estas linhas ou células não foram importadas`} mensagens={analise.erros} testid="dif-lista-erros" />
          <ListaDeMensagens titulo={`Avisos (${n(r.avisos)})`} mensagens={analise.avisos} testid="dif-lista-avisos" />
        </div>
      ) : linhas.length === 0 ? (
        <p className="suave">{filtro === 'conflitos' ? 'Nenhum conflito.' : 'Nenhuma mudança.'}</p>
      ) : (
        <ListaDiferencas
          idAnalise={analise.idAnalise}
          linhas={linhas}
          escolhidos={escolhidos}
          agrupada={agrupada}
          desligada={aplicando}
          focarAoAbrir={voltando}
          nomes={nomes}
          itens={analise.itens}
          avisos={analise.avisos}
          aoVerFicha={verFicha}
        />
      )}
      {filtro !== 'erros' && r.erros + r.avisos > 0 && (
        <p className="suave">
          {plural(r.erros, 'erro', 'erros')} e {plural(r.avisos, 'aviso', 'avisos')}: veja em "Erros e avisos".
        </p>
      )}

      {mensagem && (
        <p role="alert" className="dif-alerta" data-testid="dif-mensagem">
          {mensagem}
        </p>
      )}
      <div className="linha dif-rodape">
        <button ref={botaoAplicar} type="button" className="botao botao-principal" disabled={!podeAplicar} onClick={() => setConfirmando(true)} data-testid="aplicar-importacao">
          {aplicando ? 'Aplicando…' : `Aplicar ${plural(r.escolhidos, 'mudança', 'mudanças')}`}
        </button>
        <Info texto={TEXTO_APLICAR} />
        <button type="button" className="botao" disabled={aplicando} onClick={() => void descartarAnalise()}>
          Descartar
        </button>
      </div>

      {confirmando && (
        <DialogoConfirmar
          titulo={`Aplicar ${plural(r.escolhidos, 'mudança', 'mudanças')}?`}
          confirmar="Aplicar"
          confirmarDesligado={!podeAplicar}
          testId="confirmar-importacao"
          aoCancelar={() => {
            setConfirmando(false);
            botaoAplicar.current?.focus();
          }}
          aoConfirmar={() => {
            setConfirmando(false);
            void aplicarEscolhidos();
          }}
        >
          <p>Antes de gravar, o programa faz um backup do projeto.</p>
          <p>
            As {plural(r.escolhidos, 'mudança escolhida entra', 'mudanças escolhidas entram')} como <strong>um passo só</strong>: Ctrl+Z (Desfazer) desfaz a importação inteira.
          </p>
          {conflitosEscolhidos > 0 && <p>{plural(conflitosEscolhidos, 'delas é um conflito: o valor de agora', 'delas são conflitos: os valores de agora')} dá lugar ao do arquivo.</p>}
        </DialogoConfirmar>
      )}
    </section>
  );
}
