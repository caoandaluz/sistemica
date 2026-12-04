import type { RegraLivro } from '../../compartilhado/tipos';
import { limparMarcas, rotuloRegra } from './modelo';

/**
 * As regras (R1 a R20 do pacote, ou H1 a H9 embutidas) como uma lista de definições. O rótulo é só o id quando a regra
 * não tem título; o texto sai sem as marcas de negrito e de itálico. Tudo entra como nó de texto, nunca como HTML.
 */
export function ListaDeRegras({ itens, vazio }: { itens: RegraLivro[]; vazio: string }) {
  if (itens.length === 0) return <p className="suave livro-vazio">{vazio}</p>;
  return (
    <dl className="livro-regras">
      {itens.map((r) => (
        <div key={r.id} className="livro-regra" data-testid="livro-regra" data-regra={r.id}>
          <dt>{rotuloRegra(r)}</dt>
          <dd>{limparMarcas(r.texto)}</dd>
        </div>
      ))}
    </dl>
  );
}
