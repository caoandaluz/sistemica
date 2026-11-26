import { Voltar } from '../componentes/Voltar';

/** Tela ainda não construída. `etapa` diz quando chega; sem `etapa`, está em obra nesta etapa. */
export function EmBreve({ titulo, etapa }: { titulo: string; etapa?: number }) {
  return (
    <section className="tela tela-vazia" aria-labelledby="titulo-embreve">
      <div className="tela-topo">
        <Voltar />
      </div>
      <h1 id="titulo-embreve">{titulo}</h1>
      <p className="suave">{etapa ? `Chega na etapa ${etapa}.` : 'Em construção nesta etapa.'}</p>
    </section>
  );
}
