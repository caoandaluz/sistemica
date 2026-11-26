import { useMemo } from 'react';
import type { CodigoInfo, Ficha } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { fatiasDestacadas } from './destaques';

/** Texto do comentário (e do pai, nas respostas). O texto é dado não confiável: só vira nós de texto e `<mark>`. */
export function QuadroComentario({ ficha, codigos }: { ficha: Ficha; codigos: Map<string, CodigoInfo> }) {
  const fatias = useMemo(() => fatiasDestacadas(ficha.linha.texto, ficha.aplicacoes), [ficha.linha.texto, ficha.aplicacoes]);
  const nome = (id: string) => codigos.get(id)?.nome ?? id;

  return (
    <section className="quadro quadro-comentario" aria-labelledby="ficha-titulo-comentario" data-testid="quadro-comentario">
      <header className="quadro-cab">
        <h2 id="ficha-titulo-comentario">Comentário</h2>
        <span className="suave">texto original</span>
      </header>
      {ficha.pai && (
        <blockquote className="comentario-pai" data-testid="comentario-pai">
          <span className="suave">
            Em resposta a {ficha.pai.autor} ({ficha.pai.id}):
          </span>
          <p>{ficha.pai.texto}</p>
        </blockquote>
      )}
      <p className="comentario-texto" data-testid="comentario-texto">
        {fatias.map((f, i) =>
          f.codigos.length > 0 ? (
            <mark key={i} className="destaque" title={f.codigos.map(nome).join(', ')} data-testid="destaque">
              {f.texto}
            </mark>
          ) : (
            <span key={i}>{f.texto}</span>
          ),
        )}
      </p>
      <p className="suave nota-destaque">
        Trechos marcados = citações que sustentam os códigos.{' '}
        <Info texto="Cada trecho marcado é a citação de um ou mais códigos. Passe o mouse sobre ele para ver quais. Códigos sem citação, ou cuja citação não foi achada no texto, não marcam nada." />
      </p>
    </section>
  );
}
