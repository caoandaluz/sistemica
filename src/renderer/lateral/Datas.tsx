// Janela Datas (desenho 8): quando os comentários foram postados, por dia ou por semana (a chave "Por semana"), Laje e
// Eduardo empilhados. O dia é o do fuso do computador; a semana começa na segunda-feira. Clicar numa barra abre os
// comentários do dia ou da semana.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Indice } from '../analise/indice';
import { chaveDoRecorte } from '../analise/useAnalise';
import { LinhaDoTempo } from '../graficos/LinhaDoTempo';
import { Quadro } from '../graficos/Quadro';
import { Chave, Janela, ListaAbaixo } from './Janela';
import { listaDeDatas, notaDoFuso, pontosDeDatas, tabelaDeDatas, type PeriodoDatas, type SelecaoDatas } from './modelo';
import { useListaAberta } from './useListaAberta';

const INFO_JANELA =
  'Quando os comentários foram postados: uma barra por dia, com Laje e Eduardo empilhados, ou uma por semana (ligue a chave). O dia é o do fuso horário deste computador, e a semana começa na segunda-feira. Dias e semanas sem comentário aparecem vazios. Clique numa barra para ver os comentários daquele dia ou semana.';

const INFO_QUADRO =
  'Cada comentário conta no dia (ou na semana) em que foi postado, no fuso deste computador. Comentários cuja data não pôde ser lida ficam de fora e são contados à parte, abaixo do gráfico. Exporta em PNG, xlsx e csv, com o recorte no título e no rodapé do arquivo; o rodapé diz também o fuso deste computador.';

function DatasPronto({ ix, periodo }: { ix: Indice; periodo: PeriodoDatas }) {
  const { pontos, semData } = useMemo(() => pontosDeDatas(ix, periodo), [ix, periodo]);
  const { abrir, fechar, lista, alvos } = useListaAberta<SelecaoDatas>(ix, listaDeDatas);
  // trocar de dia para semana (ou o contrário) fecha a lista: o ponto clicado era do outro período
  useEffect(() => {
    fechar();
  }, [periodo, fechar]);
  const aoEscolher = useCallback((inicio: string) => abrir({ periodo, inicio }), [abrir, periodo]);
  const titulo = periodo === 'dia' ? 'Comentários por dia' : 'Comentários por semana';
  return (
    <>
      <Quadro
        titulo={titulo}
        info={INFO_QUADRO}
        nomeArquivo={`Datas - ${titulo}`}
        notaRodape={notaDoFuso()}
        tabela={() => tabelaDeDatas(pontos, periodo)}
        recorte={ix.recorte}
        chaveErro={`${chaveDoRecorte(ix.recorte)}|${periodo}`}
      >
        <LinhaDoTempo titulo={titulo} pontos={pontos} aoEscolher={aoEscolher} largura={900} />
        {semData > 0 && (
          <p className="suave" data-testid="datas-sem-data">
            {semData.toLocaleString('pt-BR')} {semData === 1 ? 'comentário' : 'comentários'} sem data legível ficam fora do gráfico.
          </p>
        )}
      </Quadro>
      {lista && alvos && <ListaAbaixo titulo={lista.titulo} alvos={alvos} aoFechar={fechar} />}
    </>
  );
}

export function Datas() {
  const [semana, setSemana] = useState(false);
  return (
    <Janela titulo="Datas dos comentários" info={INFO_JANELA} testid="janela-datas" controles={<Chave rotulo="Por semana" ligada={semana} aoMudar={setSemana} />}>
      {(a) => <DatasPronto ix={a.indice} periodo={semana ? 'semana' : 'dia'} />}
    </Janela>
  );
}
