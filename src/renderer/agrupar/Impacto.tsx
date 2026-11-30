// Impacto (desenho 7-agrupar, à direita; especificação 8.1; Tarefa 9b): do grupo em foco (`lojaAgrupar.foco`), o total
// pela união, as marcações somadas contra os comentários, o peso de cada categoria (com aviso acima de 60%), Laje e
// Eduardo e a concentração por audiência; do rascunho inteiro, o antes e depois dos números do Painel. Nomes só como nó
// de texto.
import { useId, useMemo } from 'react';
import type { CodigoLivro, Esquema } from '../../compartilhado/esquema';
import { ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { Indice } from '../analise/indice';
import { Info } from '../componentes/Info';
import { umaLinha } from '../graficos/texto';
import { PesoVideo } from './Grupos';
import { impactoDoGrupo, LIMIAR_DOMINANTE, numerosDoPainel, resumoDoEsquema, type ImpactoGrupo } from './modeloImpacto';
import { larguraBarra, textoComentarios, textoPorcentagem } from './modeloAgrupar';

const INFO_IMPACTO = `O impacto do grupo escolhido (clique num grupo ou entre nele pelo Tab): quantos comentários ele junta, sem contar duas vezes; quantas marcações as categorias dele somam (um comentário com duas categorias do grupo soma duas marcações e conta um comentário); o peso de cada categoria, em comentários e em porcentagem do grupo, com um aviso quando uma passa de ${LIMIAR_DOMINANTE}% (o grupo vai se comportar quase como ela); e Laje e Eduardo, cada um sobre os elegíveis do próprio vídeo. Conta nos códigos originais, com o vídeo e o R17 do recorte.`;

const INFO_ANTES_DEPOIS =
  'Os números do Painel agora (com o esquema ativo, ou sem esquema) e como ficariam com o rascunho: supercategorias, categorias e temas presentes nas duas audiências (categorias com 2% ou mais dos elegíveis em cada vídeo). Para ver todas as telas com o rascunho, use Simular. Os códigos originais continuam por baixo: a Tabela mestre e a Ficha não mudam.';

const milhar = (n: number) => n.toLocaleString('pt-BR');
const marcacoes = (n: number) => `${milhar(n)} ${n === 1 ? 'marcação' : 'marcações'}`;

type Props = {
  /** Índice do recorte sem esquema (códigos originais). */
  ix: Indice;
  /** Índices do recorte com o esquema ativo e com o rascunho. */
  ixAntes: Indice;
  ixDepois: Indice;
  livro: readonly CodigoLivro[];
  rascunho: Esquema;
  ativo: Esquema | null;
  foco: string | null;
  aoVer: (grupo: string) => void;
};

export function Impacto({ ix, ixAntes, ixDepois, livro, rascunho, ativo, foco, aoVer }: Props) {
  const idTitulo = useId();
  const grupo = rascunho.grupos.find((g) => g.id === foco) ?? null;
  const impacto = useMemo(() => (grupo ? impactoDoGrupo(ix, livro, grupo) : null), [ix, livro, grupo]);
  return (
    <section className="agrupar-painel" aria-labelledby={idTitulo} data-testid="impacto">
      <div className="agrupar-cab">
        <h2 id={idTitulo}>Impacto do grupo</h2>
        <Info texto={INFO_IMPACTO} />
      </div>
      {impacto ? <ImpactoDoGrupo i={impacto} aoVer={aoVer} /> : <p className="suave" data-testid="impacto-vazio">{rascunho.grupos.length === 0 ? 'O rascunho ainda não tem grupos.' : 'Escolha um grupo (clique nele) para ver o impacto dele.'}</p>}
      <AntesEDepois ixAntes={ixAntes} ixDepois={ixDepois} livro={livro} rascunho={rascunho} ativo={ativo} />
    </section>
  );
}

function ImpactoDoGrupo({ i, aoVer }: { i: ImpactoGrupo; aoVer: (grupo: string) => void }) {
  const u = i.uniao;
  const nome = umaLinha(i.nome);
  return (
    <div className="agrupar-impacto" data-testid="impacto-grupo" data-grupo={i.id}>
      <h3 className="agrupar-impacto-nome">{nome}</h3>
      <p className="agrupar-impacto-total">
        <strong data-testid="impacto-total">{milhar(u.comentarios)}</strong> {u.comentarios === 1 ? 'comentário' : 'comentários'}
      </p>
      <p className="agrupar-impacto-nota" data-testid="impacto-marcacoes">
        {u.comMaisDeUma > 0
          ? `${marcacoes(u.marcacoes)} somadas, mas ${textoComentarios(u.comMaisDeUma)} ${u.comMaisDeUma === 1 ? 'tem' : 'têm'} mais de uma; por isso o grupo conta ${milhar(u.comentarios)}, não ${milhar(u.marcacoes)}.`
          : `${marcacoes(u.marcacoes)}: nenhum comentário tem mais de uma destas categorias.`}
      </p>
      <h4>Peso de cada categoria</h4>
      <ul className="agrupar-pesos" data-testid="impacto-pesos">
        {i.pesos.map((p) => (
          <li key={p.codigo} className="agrupar-peso" data-codigo={p.codigo}>
            <span className="agrupar-peso-nome">{umaLinha(p.nome)}</span>
            <span className="agrupar-trilho" aria-hidden="true">
              <span className="agrupar-barra" style={{ width: `${larguraBarra(p.pctDoGrupo)}%`, background: 'var(--acento)' }} />
            </span>
            <span className="agrupar-peso-n">
              {milhar(p.total)} ({textoPorcentagem(p.pctDoGrupo)} do grupo)
            </span>
          </li>
        ))}
      </ul>
      {i.dominante && (
        <p className="agrupar-aviso-dominante" role="note" data-testid="impacto-dominante">
          <span aria-hidden="true">⚠ </span>
          {`${umaLinha(i.dominante.nome)} responde por ${textoPorcentagem(i.dominante.pctDoGrupo)} do grupo: ele vai se comportar quase como "${umaLinha(i.dominante.nome)}".`}
        </p>
      )}
      <h4>Laje × Eduardo</h4>
      <div className="agrupar-videos">
        <PesoVideo video="L" p={u.pctL} testid="impacto-pct" />
        <PesoVideo video="E" p={u.pctE} testid="impacto-pct" />
      </div>
      <p className="agrupar-impacto-nota" data-testid="impacto-concentracao">
        {i.concentracao.tipo === 'um-video'
          ? 'O recorte tem um vídeo só: escolha os dois vídeos para comparar as audiências.'
          : i.concentracao.tipo === 'sem-dados'
            ? 'Sem comentários deste grupo no recorte.'
            : i.concentracao.tipo === 'concentrado'
              ? `Tema concentrado na audiência do ${ROTULO_VIDEO[i.concentracao.video]} (pelo menos o dobro da porcentagem do outro vídeo).`
              : 'Presente nas duas audiências em proporções parecidas.'}
      </p>
      <button type="button" className="botao" onClick={() => aoVer(i.id)} aria-label={`Ver comentários do grupo ${nome} (impacto)`}>
        Ver comentários
      </button>
    </div>
  );
}

function AntesEDepois({ ixAntes, ixDepois, livro, rascunho, ativo }: { ixAntes: Indice; ixDepois: Indice; livro: readonly CodigoLivro[]; rascunho: Esquema; ativo: Esquema | null }) {
  const antes = useMemo(() => numerosDoPainel(ixAntes), [ixAntes]);
  const depois = useMemo(() => numerosDoPainel(ixDepois), [ixDepois]);
  const r = useMemo(() => resumoDoEsquema(rascunho, livro), [rascunho, livro]);
  const idTitulo = useId();
  const linhas: { rotulo: string; a: string; d: string; id: string }[] = [
    { id: 'supercategorias', rotulo: 'Supercategorias', a: milhar(antes.supercategorias), d: milhar(depois.supercategorias) },
    { id: 'categorias', rotulo: 'Categorias', a: milhar(antes.categorias), d: milhar(depois.categorias) },
    { id: 'duas', rotulo: 'Temas nas duas audiências', a: `${milhar(antes.temasNasDuas.n)} de ${milhar(antes.temasNasDuas.de)}`, d: `${milhar(depois.temasNasDuas.n)} de ${milhar(depois.temasNasDuas.de)}` },
  ];
  return (
    <div className="agrupar-antes-depois" data-testid="antes-depois">
      <div className="agrupar-cab">
        <h3 id={idTitulo}>Antes e depois, no painel</h3>
        <Info texto={INFO_ANTES_DEPOIS} />
      </div>
      <table className="agrupar-tabela" aria-labelledby={idTitulo}>
        <thead>
          <tr>
            <th scope="col">Número</th>
            <th scope="col">Agora{ativo ? ` (${umaLinha(ativo.nome)})` : ' (sem esquema)'}</th>
            <th scope="col">Com o rascunho</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.id} data-testid={`antes-depois-${l.id}`}>
              <th scope="row">{l.rotulo}</th>
              <td>{l.a}</td>
              <td>{l.d}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="agrupar-impacto-nota" data-testid="antes-depois-resumo">
        {r.agrupar + r.fundir === 0
          ? 'O rascunho não tem grupos: o painel ficaria sem esquema.'
          : `${r.agrupar} ${r.agrupar === 1 ? 'grupo' : 'grupos'} no modo Agrupar, ${r.fundir} no modo Fundir; ${r.foraDeGrupo} ${r.foraDeGrupo === 1 ? 'categoria fica' : 'categorias ficam'} fora de grupo.`}{' '}
        Os códigos originais continuam por baixo: a Tabela mestre e a Ficha não mudam.
      </p>
    </div>
  );
}
