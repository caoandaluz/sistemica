// Janela Juntos (desenho 8): as categorias que aparecem no mesmo comentário, só como matriz. Cada célula é o número de
// comentários do recorte com as duas categorias; na diagonal, os comentários da categoria. Clicar numa célula abre os
// comentários que têm as duas (a interseção). Nomes de categoria só entram como nó de texto.
import { useCallback, useMemo } from 'react';
import { matriz } from '../analise/coocorrencia';
import type { Indice } from '../analise/indice';
import { chaveDoRecorte } from '../analise/useAnalise';
import { Matriz } from '../graficos/Matriz';
import { Quadro } from '../graficos/Quadro';
import { Janela, ListaAbaixo } from './Janela';
import { listaDeJuntos, tabelaDeJuntos, type SelecaoJuntos } from './modelo';
import { useListaAberta } from './useListaAberta';

const INFO_JANELA =
  'Quais categorias aparecem juntas no mesmo comentário. Cada célula mostra quantos comentários do recorte têm as duas categorias (a cor é mais escura onde há mais); na diagonal, quantos comentários têm a categoria. Clique numa célula para ver os comentários que têm as duas. Um comentário conta uma vez em cada par.';

const INFO_QUADRO =
  'Matriz das categorias do recorte atual: fora da diagonal, comentários com as duas categorias; na diagonal, comentários com a categoria. A matriz é simétrica, então cada par aparece duas vezes. Com o recorte em um vídeo só, conta só os comentários dele. Exporta em PNG, xlsx e csv, com o recorte no título e no rodapé do arquivo.';

const LARGURA = 1000;

function JuntosPronto({ ix }: { ix: Indice }) {
  const m = useMemo(() => matriz(ix), [ix]);
  const { abrir, fechar, lista, alvos } = useListaAberta<SelecaoJuntos>(ix, listaDeJuntos);
  const aoEscolher = useCallback((a: string, b: string) => abrir({ a, b }), [abrir]);
  return (
    <>
      <Quadro
        titulo="Categorias que aparecem juntas"
        info={INFO_QUADRO}
        nomeArquivo="Juntos - matriz de categorias"
        tabela={() => tabelaDeJuntos(m)}
        recorte={ix.recorte}
        chaveErro={chaveDoRecorte(ix.recorte)}
      >
        <Matriz titulo="Categorias que aparecem juntas" ids={m.ids} nomes={m.nomes} valores={m.valores} aoEscolher={aoEscolher} larguraDisponivel={LARGURA} />
      </Quadro>
      {lista && alvos && <ListaAbaixo titulo={lista.titulo} alvos={alvos} aoFechar={fechar} />}
    </>
  );
}

export function Juntos() {
  return (
    <Janela titulo="Categorias juntas" info={INFO_JANELA} testid="janela-juntos">
      {(a) => <JuntosPronto ix={a.indice} />}
    </Janela>
  );
}
