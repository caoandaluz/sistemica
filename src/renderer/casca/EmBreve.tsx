import { Voltar } from '../componentes/Voltar';

/** Tela ainda não construída. O aviso não cita etapa: o número da etapa não diz nada a quem usa. */
export function EmBreve({ titulo }: { titulo: string }) {
  return (
    <section className="tela tela-vazia" aria-labelledby="titulo-embreve">
      <div className="tela-topo">
        <Voltar />
      </div>
      <h1 id="titulo-embreve">{titulo}</h1>
      <p className="suave">Esta parte ainda está em construção e chega numa próxima versão.</p>
    </section>
  );
}
