// Janela Posição (desenho 8): em cada categoria, quantos comentários estão alinhados, contrários ou indeterminados em
// relação ao vídeo, com a ironia escrita na linha de baixo de cada barra ("ironia 3 (a favor 2, contra 1)"): a posição e
// a ironia nunca vão só por cor. Clicar num trecho da barra abre os comentários da categoria com aquela posição.
import { useCallback, useMemo } from 'react';
import type { Posicao as PosicaoId } from '../../compartilhado/tipos';
import type { Indice } from '../analise/indice';
import { chaveDoRecorte } from '../analise/useAnalise';
import { BarraEmpilhada } from '../graficos/BarraEmpilhada';
import { Quadro } from '../graficos/Quadro';
import { Janela, ListaAbaixo } from './Janela';
import { barrasDePosicao, listaDePosicao, tabelaDePosicao, type SelecaoPosicao } from './modelo';
import { useListaAberta } from './useListaAberta';

const INFO_JANELA =
  'Como os comentários de cada categoria se posicionam em relação ao vídeo: alinhado, contrário ou indeterminado. Cada barra é uma categoria, da que tem mais comentários para a que tem menos, e a base é o total de comentários da própria categoria. Embaixo de cada barra está escrito quantos comentários têm ironia, a favor ou contra. Clique num trecho da barra para ver os comentários.';

const INFO_QUADRO =
  'A porcentagem de cada posição é sobre os comentários da categoria no recorte. Um comentário conta uma vez por categoria. A ironia (a favor ou contra) é uma marca à parte da posição: aparece escrita embaixo da barra e na tabela exportada. Uma categoria sem comentários no recorte mostra "sem dados". Exporta em PNG, xlsx e csv, com o recorte no título e no rodapé do arquivo.';

function PosicaoPronta({ ix }: { ix: Indice }) {
  const barras = useMemo(() => barrasDePosicao(ix), [ix]);
  const { abrir, fechar, lista, alvos } = useListaAberta<SelecaoPosicao>(ix, listaDePosicao);
  const aoEscolher = useCallback((id: string, posicao: PosicaoId) => abrir({ id, posicao }), [abrir]);
  return (
    <>
      <Quadro
        titulo="Posição em cada categoria"
        info={INFO_QUADRO}
        nomeArquivo="Posicao - Categorias"
        tabela={() => tabelaDePosicao(ix)}
        recorte={ix.recorte}
        chaveErro={chaveDoRecorte(ix.recorte)}
      >
        <BarraEmpilhada titulo="Posição em cada categoria" barras={barras} aoEscolher={aoEscolher} largura={900} />
      </Quadro>
      {lista && alvos && <ListaAbaixo titulo={lista.titulo} alvos={alvos} aoFechar={fechar} />}
    </>
  );
}

export function Posicao() {
  return (
    <Janela titulo="Posição em relação ao vídeo" info={INFO_JANELA} testid="janela-posicao">
      {(a) => <PosicaoPronta ix={a.indice} />}
    </Janela>
  );
}
