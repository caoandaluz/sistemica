// Botão com menu de grupos ("Adicionar a ▾", "Juntar a ▾"): o caminho pelo teclado que substitui o arraste. Abre por
// clique, Enter, espaço ou seta; setas, Home e End andam pelos grupos; Enter ou espaço escolhe; Esc fecha e devolve o
// foco ao botão; Tab fecha. Nomes de grupo só como nó de texto.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { umaLinha } from '../graficos/texto';

export type OpcaoGrupo = { id: string; nome: string };

type Props = {
  rotulo: string;
  /** Nome do botão para o leitor de tela, quando o rótulo visível não basta (ex.: "Juntar o grupo X a outro grupo"). */
  rotuloAcessivel?: string;
  /** Nome do menu (leitor de tela). */
  titulo: string;
  opcoes: readonly OpcaoGrupo[];
  aoEscolher: (id: string) => void;
  /** Abre para cima (na barra de seleção, no pé da janela). */
  acima?: boolean;
  testid?: string;
};

export function MenuGrupos({ rotulo, rotuloAcessivel, titulo, opcoes, aoEscolher, acima = false, testid }: Props) {
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const raiz = useRef<HTMLSpanElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const itens = useRef<(HTMLButtonElement | null)[]>([]);
  const idMenu = useId();
  const n = opcoes.length;

  useEffect(() => {
    if (aberto) itens.current[ativo]?.focus();
  }, [aberto, ativo]);

  useEffect(() => {
    if (!aberto) return;
    const aoClicar = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener('mousedown', aoClicar);
    return () => document.removeEventListener('mousedown', aoClicar);
  }, [aberto]);

  // a lista de grupos mudou com o menu aberto (ficou sem nenhum): fecha
  useEffect(() => {
    if (aberto && n === 0) setAberto(false);
    else if (ativo >= n && n > 0) setAtivo(n - 1);
  }, [aberto, n, ativo]);

  const abrir = (i: number) => {
    if (n === 0) return;
    setAtivo(i);
    setAberto(true);
  };
  const fechar = () => {
    setAberto(false);
    botao.current?.focus();
  };

  // quem escolheu leva o foco aonde a ação terminou (no quadro seguinte); se ninguém levou (a escolha foi recusada), o
  // foco, que estava no item do menu fechado, volta ao botão em vez de cair no corpo da página
  const devolverFocoSePerdido = () => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const a = document.activeElement;
        if ((a === null || a === document.body) && botao.current?.isConnected) botao.current.focus();
      }),
    );
  };

  const teclaBotao = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      abrir(e.key === 'ArrowDown' ? 0 : n - 1);
    }
  };

  const teclaMenu = (e: KeyboardEvent<HTMLUListElement>) => {
    let novo: number | null = null;
    if (e.key === 'ArrowDown') novo = (ativo + 1) % n;
    else if (e.key === 'ArrowUp') novo = (ativo - 1 + n) % n;
    else if (e.key === 'Home') novo = 0;
    else if (e.key === 'End') novo = n - 1;
    else if (e.key === 'Escape') {
      // o Esc é do menu: a lista de comentários aberta não fecha junto
      e.preventDefault();
      e.stopPropagation();
      fechar();
      return;
    } else if (e.key === 'Tab') {
      setAberto(false);
      return;
    }
    if (novo !== null) {
      e.preventDefault();
      setAtivo(novo);
    }
  };

  return (
    <span className="menu-grupos" ref={raiz} data-testid={testid}>
      <button
        ref={botao}
        type="button"
        className="botao"
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={aberto ? idMenu : undefined}
        aria-label={rotuloAcessivel}
        disabled={n === 0}
        title={n === 0 ? 'Ainda não há grupo para escolher.' : undefined}
        onClick={() => (aberto ? setAberto(false) : abrir(0))}
        onKeyDown={teclaBotao}
      >
        {rotulo} <span aria-hidden="true">▾</span>
      </button>
      {aberto && (
        <ul id={idMenu} role="menu" aria-label={titulo} className="menu-grupos-lista" data-acima={acima} onKeyDown={teclaMenu}>
          {opcoes.map((o, i) => (
            <li key={o.id} role="none">
              <button
                ref={(el) => {
                  itens.current[i] = el;
                }}
                type="button"
                role="menuitem"
                tabIndex={i === ativo ? 0 : -1}
                onClick={() => {
                  setAberto(false);
                  aoEscolher(o.id);
                  devolverFocoSePerdido();
                }}
              >
                {umaLinha(o.nome)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}
