// Sugestões (desenho 7-agrupar; especificação 8.1; Tarefa 9b): os pares de categorias que mais aparecem juntas no
// mesmo comentário, no recorte e nos códigos originais, com o % do menor; "Ver" abre os comentários com as duas e
// "Criar grupo" faz um grupo com elas no rascunho. Um par que já está inteiro num grupo do rascunho não aparece.
import { useId, useMemo } from 'react';
import type { Esquema } from '../../compartilhado/esquema';
import type { Indice } from '../analise/indice';
import { Info } from '../componentes/Info';
import { umaLinha } from '../graficos/texto';
import { sugestoes, SUGESTOES_NA_JANELA } from './modeloImpacto';
import { textoComentarios, textoPorcentagem } from './modeloAgrupar';

const INFO = `Os ${SUGESTOES_NA_JANELA} pares de categorias que mais aparecem juntas no mesmo comentário (coocorrência), contados no recorte e nos códigos originais. A porcentagem é sobre a categoria menor do par: quantos dos comentários dela têm também a outra. Pares que já estão juntos num grupo do rascunho não aparecem. Ver abre os comentários com as duas; Criar grupo faz um grupo novo com elas (elas saem do grupo em que estavam).`;

type Props = {
  ix: Indice;
  rascunho: Esquema;
  aoVer: (a: string, b: string) => void;
  aoCriar: (a: string, b: string) => void;
};

export function Sugestoes({ ix, rascunho, aoVer, aoCriar }: Props) {
  const idTitulo = useId();
  const lista = useMemo(() => sugestoes(ix, rascunho), [ix, rascunho]);
  return (
    <section className="agrupar-painel" aria-labelledby={idTitulo} data-testid="sugestoes">
      <div className="agrupar-cab">
        <h2 id={idTitulo}>Sugestões</h2>
        <Info texto={INFO} />
      </div>
      {lista.length === 0 ? (
        <p className="suave">Nenhum par de categorias aparece junto no recorte (fora dos que já estão num mesmo grupo).</p>
      ) : (
        <ul className="agrupar-sugestoes">
          {lista.map((x) => {
            const par = `${umaLinha(x.nomeA)} e ${umaLinha(x.nomeB)}`;
            return (
              <li key={`${x.a}|${x.b}`} className="agrupar-sugestao" data-testid="sugestao" data-par={`${x.a}|${x.b}`}>
                <strong className="agrupar-sugestao-par">
                  {umaLinha(x.nomeA)} + {umaLinha(x.nomeB)}
                </strong>
                <span className="agrupar-sugestao-texto" data-testid="sugestao-texto">
                  Aparecem juntas em {textoComentarios(x.juntos)} ({textoPorcentagem(x.pctDoMenor)} de {umaLinha(x.nomeMenor)}).
                </span>
                <span className="agrupar-sugestao-acoes">
                  <button type="button" className="botao" onClick={() => aoVer(x.a, x.b)} aria-label={`Ver os comentários com ${par}`}>
                    Ver
                  </button>
                  <button type="button" className="botao" onClick={() => aoCriar(x.a, x.b)} aria-label={`Criar grupo com ${par}`}>
                    <span aria-hidden="true">+ </span>Criar grupo
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
