import { useEffect, useMemo, useRef, useState } from 'react';
import type { CodigoInfo, ColunaId, Condicao, FiltroTabela, LinhaTabela } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { COLUNA_POR_ID, normalizar, rotuloDoValor } from './colunas';
import { contarValores } from './filtros';
import { mudarFiltro, mudarOrdem } from './lojaTabela';

const LIMITE_LISTA = 300;

type Props = {
  coluna: ColunaId;
  linhas: LinhaTabela[];
  codigos: Map<string, CodigoInfo>;
  filtro: FiltroTabela;
  ancora: HTMLElement;
  aoFechar: () => void;
};

/** Funil de uma coluna: classificar, limpar, procurar e marcar valores (com contagem de comentários). */
export function FiltroColuna({ coluna, linhas, codigos, filtro, ancora, aoFechar }: Props) {
  const titulo = COLUNA_POR_ID[coluna].titulo;
  const todos = useMemo(() => contarValores(linhas, coluna, codigos), [linhas, coluna, codigos]);
  const existente = filtro.condicoes.find((c): c is Extract<Condicao, { tipo: 'valores' }> => c.coluna === coluna && c.tipo === 'valores');
  const temCondicao = filtro.condicoes.some((c) => c.coluna === coluna);
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set(existente ? existente.valores : todos.map((v) => v.valor)));
  const [procura, setProcura] = useState('');
  const raiz = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);

  const termo = normalizar(procura.trim());
  const filtrados = useMemo(
    () => (termo === '' ? todos : todos.filter((v) => normalizar(rotuloDoValor(coluna, v.valor, codigos)).includes(termo))),
    [todos, termo, coluna],
  );
  const mostrados = filtrados.slice(0, LIMITE_LISTA);
  const todosMostradosMarcados = mostrados.length > 0 && mostrados.every((v) => marcados.has(v.valor));

  useEffect(() => {
    campo.current?.focus();
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        aoFechar();
        ancora.focus();
      }
    };
    const aoClicar = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (raiz.current && !raiz.current.contains(alvo) && !ancora.contains(alvo)) aoFechar();
    };
    document.addEventListener('keydown', aoTeclar);
    document.addEventListener('mousedown', aoClicar);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      document.removeEventListener('mousedown', aoClicar);
    };
  }, [aoFechar, ancora]);

  const r = ancora.getBoundingClientRect();
  const esquerda = Math.max(8, Math.min(r.left, window.innerWidth - 308));
  const topo = Math.min(r.bottom + 4, Math.max(8, window.innerHeight - 440));

  const alternarTodos = () => {
    const n = new Set(marcados);
    for (const v of mostrados) {
      if (todosMostradosMarcados) n.delete(v.valor);
      else n.add(v.valor);
    }
    setMarcados(n);
  };
  const alternar = (valor: string) => {
    const n = new Set(marcados);
    if (!n.delete(valor)) n.add(valor);
    setMarcados(n);
  };

  const classificar = (sentido: 'asc' | 'desc') => {
    mudarOrdem([{ coluna, sentido }]);
    aoFechar();
  };
  const limpar = () => {
    mudarFiltro({ ...filtro, condicoes: filtro.condicoes.filter((c) => c.coluna !== coluna) });
    aoFechar();
  };
  const ok = () => {
    const resto = filtro.condicoes.filter((c) => c.coluna !== coluna);
    const tudo = todos.every((v) => marcados.has(v.valor));
    const mantidasContem = filtro.condicoes.filter((c) => c.coluna === coluna && c.tipo === 'contem');
    const nova: Condicao[] = tudo ? [] : [{ coluna, tipo: 'valores', valores: todos.map((v) => v.valor).filter((v) => marcados.has(v)) }];
    mudarFiltro({ ...filtro, condicoes: [...resto, ...mantidasContem, ...nova] });
    aoFechar();
  };

  return (
    <div ref={raiz} className="popover funil-popover" role="dialog" aria-label={`Filtro de ${titulo}`} style={{ position: 'fixed', left: esquerda, top: topo }}>
      <div className="popover-cab">
        <strong>{titulo}</strong>
        <Info texto="Marque os valores que devem aparecer. O número ao lado é a quantidade de comentários com aquele valor. Vale só para esta coluna; use as etiquetas acima da tabela para tirar o filtro." />
      </div>
      <button type="button" className="popover-item" onClick={() => classificar('asc')}>
        Classificar de A a Z
      </button>
      <button type="button" className="popover-item" onClick={() => classificar('desc')}>
        Classificar de Z a A
      </button>
      <button type="button" className="popover-item" onClick={limpar} disabled={!temCondicao}>
        Limpar filtro desta coluna
      </button>
      <input
        ref={campo}
        type="text"
        className="popover-procura"
        placeholder="Procurar"
        aria-label={`Procurar valor em ${titulo}`}
        value={procura}
        onChange={(e) => setProcura(e.target.value)}
      />
      <div className="funil-lista" role="group" aria-label="Valores">
        <label className="funil-valor">
          <input type="checkbox" checked={todosMostradosMarcados} onChange={alternarTodos} />
          <span>(selecionar tudo)</span>
        </label>
        {mostrados.map((v) => (
          <label key={v.valor} className="funil-valor">
            <input type="checkbox" checked={marcados.has(v.valor)} onChange={() => alternar(v.valor)} />
            <span className="funil-rotulo">{rotuloDoValor(coluna, v.valor, codigos)}</span>
            <span className="funil-n">{v.n.toLocaleString('pt-BR')}</span>
          </label>
        ))}
        {filtrados.length > mostrados.length && (
          <p className="suave funil-nota">
            Mostrando {mostrados.length.toLocaleString('pt-BR')} de {filtrados.length.toLocaleString('pt-BR')}. Procure para ver os demais.
          </p>
        )}
        {filtrados.length === 0 && <p className="suave funil-nota">Nenhum valor encontrado.</p>}
      </div>
      <div className="popover-rodape">
        <button type="button" className="botao" onClick={aoFechar}>
          Cancelar
        </button>
        <button type="button" className="botao botao-principal" onClick={ok} disabled={marcados.size === 0}>
          OK
        </button>
      </div>
    </div>
  );
}
