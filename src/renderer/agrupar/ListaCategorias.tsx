// A lista de categorias da janela Agrupar (desenhos 7-agrupar e 8-agrupar-selecao): as categorias do livro por
// supercategoria, com a busca, o número de comentários do recorte e a seleção múltipla. As que já estão num grupo do
// rascunho ficam apagadas (cor suave e borda tracejada, com o nome do grupo no rótulo; nunca só a cor). É uma `listbox`
// com seleção múltipla e foco móvel (uma parada de Tab):
// - mouse: clique escolhe só ela (de novo, desmarca); Ctrl+clique marca ou desmarca; Shift+clique, a faixa desde a âncora;
// - teclado: setas, Home e End andam; espaço ou Enter marca ou desmarca; Shift com seta, Home ou End estende a faixa;
//   Ctrl+A marca todas as visíveis; Esc limpa a seleção.
// Arrastar uma categoria marcada leva a seleção inteira; uma não marcada vai sozinha. Soltar aqui uma categoria vinda de
// um grupo tira ela do grupo.
import { useEffect, useId, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import type { CodigoLivro, Esquema } from '../../compartilhado/esquema';
import type { Indice } from '../analise/indice';
import { Info } from '../componentes/Info';
import { truncarGrafemas, umaLinha } from '../graficos/texto';
import { ehArrasteDeGrupo, escreverArraste, lerArraste } from './arrastar';
import { faixaEntre, secoesDaLista, textoComentarios, type CategoriaLista } from './modeloAgrupar';

const INFO_LISTA =
  'As categorias do livro de códigos, por supercategoria, com o número de comentários do recorte. Clique para escolher uma; Ctrl+clique para escolher várias; Shift+clique para escolher uma faixa. Pelo teclado: setas para andar, espaço para marcar, Shift+seta para estender, Ctrl+A para todas, Esc para limpar. Arraste para um grupo ou para "Novo grupo", ou use a barra de seleção. As que já estão num grupo aparecem apagadas, com o nome do grupo; arrastar uma categoria de um grupo de volta para esta lista tira ela do grupo.';

const MAXIMO_NOME_VISIVEL = 60;

type Props = {
  ix: Indice;
  livro: readonly CodigoLivro[];
  rascunho: Esquema;
  selecao: readonly string[];
  ancora: string | null;
  aoSelecionar: (selecao: string[], ancora: string | null) => void;
  /** Categorias soltas aqui vindas de um grupo: saem do grupo. */
  aoTirar: (codigos: string[]) => void;
  /** Registra o elemento da lista, para a janela devolver o foco a ela. */
  registrar: (el: HTMLDivElement | null) => void;
};

function rotuloDe(c: CategoriaLista): string {
  const nome = umaLinha(c.nome);
  return `${nome}, ${textoComentarios(c.total)}${c.grupo ? `, no grupo ${umaLinha(c.grupo.nome)}` : ''}`;
}

export function ListaCategorias({ ix, livro, rascunho, selecao, ancora, aoSelecionar, aoTirar, registrar }: Props) {
  const [busca, setBusca] = useState('');
  const [ativo, setAtivo] = useState<string | null>(null);
  const [soltando, setSoltando] = useState(false);
  const opcoes = useRef(new Map<string, HTMLDivElement>());
  const idTitulo = useId();
  const secoes = useMemo(() => secoesDaLista(livro, ix, rascunho, busca), [livro, ix, rascunho, busca]);
  const ordem = useMemo(() => secoes.flatMap((s) => s.categorias.map((c) => c.codigo)), [secoes]);
  const marcadas = useMemo(() => new Set(selecao), [selecao]);
  // a categoria com o foco móvel: a escolhida, se ainda está visível; senão a primeira
  const atual = ativo !== null && ordem.includes(ativo) ? ativo : (ordem[0] ?? null);

  // o foco que estava numa categoria que a busca escondeu não se perde: vai para a primeira visível
  useEffect(() => {
    if (ativo !== null && !ordem.includes(ativo)) setAtivo(ordem[0] ?? null);
  }, [ativo, ordem]);

  const focar = (codigo: string) => {
    setAtivo(codigo);
    opcoes.current.get(codigo)?.focus();
    opcoes.current.get(codigo)?.scrollIntoView?.({ block: 'nearest' });
  };

  const alternar = (codigo: string) => {
    aoSelecionar(marcadas.has(codigo) ? selecao.filter((c) => c !== codigo) : [...selecao, codigo], codigo);
  };

  /** A faixa desde a âncora até `codigo`; com `somar`, junta à seleção que já existe. */
  const faixa = (codigo: string, somar: boolean) => {
    const de = ancora !== null && ordem.includes(ancora) ? ancora : (atual ?? codigo);
    const intervalo = faixaEntre(ordem, de, codigo);
    const nova = somar ? [...selecao, ...intervalo.filter((c) => !marcadas.has(c))] : intervalo;
    aoSelecionar(nova, de);
  };

  const aoClicar = (e: MouseEvent<HTMLDivElement>, codigo: string) => {
    setAtivo(codigo);
    if (e.shiftKey) faixa(codigo, e.ctrlKey || e.metaKey);
    else if (e.ctrlKey || e.metaKey) alternar(codigo);
    else if (selecao.length === 1 && selecao[0] === codigo) aoSelecionar([], codigo);
    else aoSelecionar([codigo], codigo);
  };

  const aoTeclar = (e: KeyboardEvent<HTMLDivElement>) => {
    if (atual === null) return;
    const i = ordem.indexOf(atual);
    let destino: string | null = null;
    if (e.key === 'ArrowDown') destino = ordem[Math.min(ordem.length - 1, i + 1)] ?? null;
    else if (e.key === 'ArrowUp') destino = ordem[Math.max(0, i - 1)] ?? null;
    else if (e.key === 'Home') destino = ordem[0] ?? null;
    else if (e.key === 'End') destino = ordem[ordem.length - 1] ?? null;
    if (destino !== null) {
      e.preventDefault();
      focar(destino);
      if (e.shiftKey) faixa(destino, false);
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) faixa(atual, true);
      else alternar(atual);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      aoSelecionar([...selecao, ...ordem.filter((c) => !marcadas.has(c))], atual);
    } else if (e.key === 'Escape' && selecao.length > 0) {
      // o Esc limpa a seleção; a lista de comentários aberta não fecha junto
      e.preventDefault();
      aoSelecionar([], null);
    }
  };

  const aoArrastar = (e: DragEvent<HTMLDivElement>, codigo: string) => {
    const codigos = marcadas.has(codigo) ? [...selecao] : [codigo];
    escreverArraste(e.dataTransfer, { codigos, de: null });
  };

  const aoPassar = (e: DragEvent<HTMLElement>) => {
    // só um arraste vindo de um grupo faz algo aqui (sai do grupo); da lista para a lista, nada acende
    if (!ehArrasteDeGrupo(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!soltando) setSoltando(true);
  };

  const aoSoltar = (e: DragEvent<HTMLElement>) => {
    setSoltando(false);
    const a = lerArraste(e.dataTransfer);
    if (!a) return;
    e.preventDefault();
    if (a.de !== null) aoTirar(a.codigos);
  };

  return (
    <section
      className="agrupar-categorias"
      aria-labelledby={idTitulo}
      data-testid="agrupar-lista"
      data-soltando={soltando}
      onDragOver={aoPassar}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSoltando(false);
      }}
      onDrop={aoSoltar}
    >
      <div className="agrupar-cab">
        <h2 id={idTitulo}>Categorias</h2>
        <Info texto={INFO_LISTA} />
        <span className="agrupar-dica suave">{selecao.length > 0 ? 'Ctrl ou Shift para várias' : 'arraste para um grupo'}</span>
      </div>
      <input
        type="search"
        className="agrupar-busca"
        placeholder="Procurar categoria"
        aria-label="Procurar categoria"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
      />
      {ordem.length === 0 ? (
        <p className="suave" role="status">
          Nenhuma categoria com esse nome.
        </p>
      ) : (
        <div
          ref={registrar}
          role="listbox"
          aria-multiselectable="true"
          aria-label="Categorias do livro"
          className="agrupar-listbox"
          onKeyDown={aoTeclar}
          data-testid="agrupar-listbox"
        >
          {secoes.map((s) => (
            <SecaoCategorias key={s.supercategoria} supercategoria={s.supercategoria}>
              {s.categorias.map((c) => (
                <div
                  key={c.codigo}
                  ref={(el) => {
                    if (el) opcoes.current.set(c.codigo, el);
                    else opcoes.current.delete(c.codigo);
                  }}
                  role="option"
                  aria-selected={marcadas.has(c.codigo)}
                  aria-label={rotuloDe(c)}
                  tabIndex={c.codigo === atual ? 0 : -1}
                  draggable
                  className="agrupar-cat"
                  data-usada={c.grupo !== null}
                  data-codigo={c.codigo}
                  data-testid="categoria-lista"
                  title={c.grupo ? `No grupo ${umaLinha(c.grupo.nome)}` : undefined}
                  onClick={(e) => aoClicar(e, c.codigo)}
                  onFocus={() => setAtivo(c.codigo)}
                  onDragStart={(e) => aoArrastar(e, c.codigo)}
                >
                  <span className="agrupar-cat-marca" aria-hidden="true">
                    {marcadas.has(c.codigo) ? '✓' : ''}
                  </span>
                  <span className="agrupar-cat-nome">{truncarGrafemas(umaLinha(c.nome), MAXIMO_NOME_VISIVEL)}</span>
                  <span className="agrupar-cat-n">{c.total.toLocaleString('pt-BR')}</span>
                </div>
              ))}
            </SecaoCategorias>
          ))}
        </div>
      )}
    </section>
  );
}

function SecaoCategorias({ supercategoria, children }: { supercategoria: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="agrupar-secao">
      <span id={id} className="agrupar-secao-nome">
        {umaLinha(supercategoria)}
      </span>
      <div className="agrupar-secao-itens">{children}</div>
    </div>
  );
}
