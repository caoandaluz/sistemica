// Comparar dois esquemas (especificação 8.1; Tarefa 9b): o rascunho, o esquema ativo, os códigos originais (sem
// esquema) ou um esquema salvo, lado a lado, com o recorte do usuário (vídeo e R17): os números do Painel que o esquema
// muda, os grupos de cada um (comentários pela união) e as categorias que ficam em lugares diferentes. Só leitura: nada
// grava nem muda o rascunho. Nomes só como nó de texto.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CodigoLivro, Esquema } from '../../compartilhado/esquema';
import type { CodigoInfo, EsquemaSalvo, LinhaTabela, VideoId } from '../../compartilhado/tipos';
import type { Recorte } from '../analise/recorte';
import { indiceDe } from '../analise/useAnalise';
import { Info } from '../componentes/Info';
import { umaLinha } from '../graficos/texto';
import { conciliarComLivro } from './edicaoEsquema';
import { categoriasQueMudam, ladoComparado, type LadoComparado } from './modeloImpacto';
import { textoComentarios } from './modeloAgrupar';

const INFO =
  'Escolha dois esquemas para comparar: o rascunho, o esquema ativo, os códigos originais (sem esquema) ou um esquema salvo. Os números são os do Painel com cada esquema, no recorte desta janela (vídeo e R17); os grupos mostram quantos comentários cada um junta, sem contar duas vezes. "Categorias em lugares diferentes" lista as que estão num grupo em um esquema e em outro grupo (ou fora de grupo) no outro. Comparar não grava nada.';

type Props = {
  linhas: readonly LinhaTabela[];
  codigos: Map<string, CodigoInfo>;
  video: VideoId | 'ambos';
  comR17: boolean;
  livro: readonly CodigoLivro[];
  rascunho: Esquema;
  ativo: Esquema | null;
  salvos: readonly EsquemaSalvo[] | null;
  aoFechar: () => void;
};

type Opcao = { id: string; rotulo: string; esquema: Esquema | null };

const milhar = (n: number) => n.toLocaleString('pt-BR');

export function Comparar({ linhas, codigos, video, comR17, livro, rascunho, ativo, salvos, aoFechar }: Props) {
  const idTitulo = useId();
  const idA = useId();
  const idB = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const opcoes = useMemo<Opcao[]>(
    () => [
      { id: 'rascunho', rotulo: `Rascunho: ${umaLinha(rascunho.nome)}`, esquema: rascunho },
      ...(ativo ? [{ id: 'ativo', rotulo: `Esquema ativo: ${umaLinha(ativo.nome)}`, esquema: ativo }] : []),
      { id: 'original', rotulo: 'Códigos originais (sem esquema)', esquema: null },
      ...(salvos ?? []).map((s) => ({ id: `salvo:${s.id}`, rotulo: `Salvo: ${umaLinha(s.nome)}`, esquema: s.conteudo })),
    ],
    [rascunho, ativo, salvos],
  );
  const [a, setA] = useState(ativo ? 'ativo' : 'original');
  const [b, setB] = useState('rascunho');
  // uma opção que sumiu (esquema apagado, ativo tirado) volta ao padrão
  const opA = opcoes.find((o) => o.id === a) ?? opcoes.find((o) => o.id === 'original')!;
  const opB = opcoes.find((o) => o.id === b) ?? opcoes[0]!;

  useEffect(() => {
    titulo.current?.focus();
  }, []);

  // um esquema salvo velho (o livro mudou) entra conferido com o livro, como no rascunho
  const eA = useMemo(() => (opA.esquema ? conciliarComLivro(opA.esquema, livro).esquema : null), [opA.esquema, livro]);
  const eB = useMemo(() => (opB.esquema ? conciliarComLivro(opB.esquema, livro).esquema : null), [opB.esquema, livro]);

  const lados = useMemo(() => {
    const r = (esquema: Esquema | null): Recorte => ({ video, comR17, esquema, simulacao: false });
    const original = indiceDe(linhas, codigos, r(null));
    return [ladoComparado(indiceDe(linhas, codigos, r(eA)), original, eA, livro), ladoComparado(indiceDe(linhas, codigos, r(eB)), original, eB, livro)] as const;
  }, [linhas, codigos, video, comR17, eA, eB, livro]);
  const mudam = useMemo(() => categoriasQueMudam(eA, eB, livro), [eA, eB, livro]);

  return (
    <section className="agrupar-comparar" aria-labelledby={idTitulo} data-testid="comparar">
      <div className="agrupar-cab">
        <h2 id={idTitulo} ref={titulo} tabIndex={-1}>
          Comparar esquemas
        </h2>
        <Info texto={INFO} />
        <button type="button" className="botao botao-leve agrupar-dica" onClick={aoFechar}>
          Fechar comparação
        </button>
      </div>
      <div className="agrupar-comparar-escolha">
        <label htmlFor={idA}>Esquema A</label>
        <select id={idA} value={opA.id} onChange={(e) => setA(e.target.value)} data-testid="comparar-a">
          {opcoes.map((o) => (
            <option key={o.id} value={o.id}>
              {o.rotulo}
            </option>
          ))}
        </select>
        <label htmlFor={idB}>Esquema B</label>
        <select id={idB} value={opB.id} onChange={(e) => setB(e.target.value)} data-testid="comparar-b">
          {opcoes.map((o) => (
            <option key={o.id} value={o.id}>
              {o.rotulo}
            </option>
          ))}
        </select>
      </div>
      <table className="agrupar-tabela" data-testid="comparar-resumo">
        <caption className="agrupar-oculto">Números do Painel com cada esquema</caption>
        <thead>
          <tr>
            <th scope="col">Número</th>
            <th scope="col">A: {opA.rotulo}</th>
            <th scope="col">B: {opB.rotulo}</th>
          </tr>
        </thead>
        <tbody>
          <LinhaNumero id="grupos" rotulo="Grupos (Agrupar / Fundir)" valor={(l) => `${milhar(l.resumo.agrupar + l.resumo.fundir)} (${l.resumo.agrupar} / ${l.resumo.fundir})`} lados={lados} />
          <LinhaNumero id="supercategorias" rotulo="Supercategorias" valor={(l) => milhar(l.numeros.supercategorias)} lados={lados} />
          <LinhaNumero id="categorias" rotulo="Categorias" valor={(l) => milhar(l.numeros.categorias)} lados={lados} />
          <LinhaNumero id="fora" rotulo="Categorias fora de grupo" valor={(l) => milhar(l.resumo.foraDeGrupo)} lados={lados} />
          <LinhaNumero id="duas" rotulo="Temas nas duas audiências" valor={(l) => `${milhar(l.numeros.temasNasDuas.n)} de ${milhar(l.numeros.temasNasDuas.de)}`} lados={lados} />
        </tbody>
      </table>
      <div className="agrupar-comparar-grupos">
        {(['A', 'B'] as const).map((lado, i) => (
          <div key={lado} data-testid={`comparar-grupos-${lado}`}>
            <h3>Grupos de {lado}</h3>
            {lados[i]!.grupos.length === 0 ? (
              <p className="suave">Nenhum grupo.</p>
            ) : (
              <ul className="agrupar-comparar-lista">
                {lados[i]!.grupos.map((g, k) => (
                  <li key={k}>
                    <strong>{umaLinha(g.nome)}</strong> ({g.modo === 'fundir' ? 'Fundir' : 'Agrupar'}): {g.categorias} {g.categorias === 1 ? 'categoria' : 'categorias'}, {textoComentarios(g.comentarios)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      <h3>Categorias em lugares diferentes</h3>
      {mudam.length === 0 ? (
        <p className="suave" data-testid="comparar-mudam-vazio">
          Nenhuma: as categorias estão nos mesmos lugares nos dois esquemas.
        </p>
      ) : (
        <table className="agrupar-tabela" data-testid="comparar-mudam">
          <caption className="agrupar-oculto">Categorias em lugares diferentes</caption>
          <thead>
            <tr>
              <th scope="col">Categoria</th>
              <th scope="col">Em A</th>
              <th scope="col">Em B</th>
            </tr>
          </thead>
          <tbody>
            {mudam.map((m) => (
              <tr key={m.codigo}>
                <th scope="row">{umaLinha(m.nome)}</th>
                <td>{umaLinha(m.a)}</td>
                <td>{umaLinha(m.b)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function LinhaNumero({ id, rotulo, valor, lados }: { id: string; rotulo: string; valor: (l: LadoComparado) => string; lados: readonly [LadoComparado, LadoComparado] }) {
  return (
    <tr data-testid={`comparar-${id}`}>
      <th scope="row">{rotulo}</th>
      <td>{valor(lados[0])}</td>
      <td>{valor(lados[1])}</td>
    </tr>
  );
}
