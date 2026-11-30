// Janela L × E (desenho 8): barras espelhadas de cada categoria nas duas audiências, em % dos comentários de cada vídeo,
// com o número escrito ao lado de cada barra (Laje para a esquerda, Eduardo para a direita). Ordena por total (Laje +
// Eduardo) ou pela maior diferença entre as duas porcentagens. Clicar numa barra abre os comentários da categoria naquele
// vídeo. Os nomes de categoria só entram como nó de texto.
import { useCallback, useId, useMemo, useState } from 'react';
import type { VideoId } from '../../compartilhado/tipos';
import type { Indice } from '../analise/indice';
import { lojaRecorte } from '../analise/lojaRecorte';
import { chaveDoRecorte } from '../analise/useAnalise';
import { useLoja } from '../estado/loja';
import { BarrasDuplas } from '../graficos/BarrasDuplas';
import { Quadro } from '../graficos/Quadro';
import { Janela, ListaAbaixo } from './Janela';
import { linhasLxE, listaDeLxE, tabelaDeLxE, type OrdemLxE, type SelecaoLxE } from './modelo';
import { useListaAberta } from './useListaAberta';

const INFO_JANELA =
  'Cada categoria nas duas audiências: a barra de Laje vai para a esquerda e a de Eduardo para a direita, em porcentagem dos comentários elegíveis do próprio vídeo, então as duas se comparam. O número ao lado de cada barra é essa porcentagem. Ordene por total (Laje mais Eduardo) ou pela maior diferença entre as duas porcentagens. Clique numa barra para ver os comentários da categoria naquele vídeo.';

const INFO_QUADRO =
  'Porcentagem de cada vídeo: comentários da categoria divididos pelos comentários elegíveis do vídeo. Um comentário conta uma vez por categoria. A diferença é a distância, em pontos percentuais, entre a porcentagem de Laje e a de Eduardo. Com um vídeo só no recorte, a outra audiência fica "sem dados". Exporta em PNG, xlsx e csv, com o recorte no título e no rodapé do arquivo.';

const ORDENS: { valor: OrdemLxE; rotulo: string }[] = [
  { valor: 'total', rotulo: 'Total' },
  { valor: 'diferenca', rotulo: 'Diferença' },
];

function LxEPronto({ ix, ordem }: { ix: Indice; ordem: OrdemLxE }) {
  const linhas = useMemo(() => linhasLxE(ix, ordem), [ix, ordem]);
  const { abrir, fechar, lista, alvos } = useListaAberta<SelecaoLxE>(ix, listaDeLxE);
  // o vídeo da barra é guardado no clique, não a coluna: a lista segue valendo se o recorte mudar
  const aoEscolher = useCallback((id: string, video: VideoId) => abrir({ id, video }), [abrir]);
  return (
    <>
      <Quadro
        titulo="Categorias: Laje × Eduardo"
        info={INFO_QUADRO}
        nomeArquivo="L x E - Categorias"
        tabela={() => tabelaDeLxE(linhas)}
        recorte={ix.recorte}
        chaveErro={`${chaveDoRecorte(ix.recorte)}|${ordem}`}
      >
        <BarrasDuplas titulo="Categorias: Laje × Eduardo" linhas={linhas} modo="espelhado" metrica="pct" aoEscolher={aoEscolher} largura={900} />
      </Quadro>
      {lista && alvos && <ListaAbaixo titulo={lista.titulo} alvos={alvos} aoFechar={fechar} />}
    </>
  );
}

export function LxE() {
  const [escolhida, setOrdem] = useState<OrdemLxE>('total');
  const nome = useId();
  const motivo = useId();
  // a diferença compara as duas audiências: com um vídeo só no recorte não há o que comparar, e a ordem é a por total
  const doisVideos = useLoja(lojaRecorte, (s) => s.video) === 'ambos';
  const ordem: OrdemLxE = doisVideos ? escolhida : 'total';
  return (
    <Janela
      titulo="Laje × Eduardo"
      info={INFO_JANELA}
      testid="janela-lxe"
      controles={
        <fieldset className="janela-ordem" data-testid="lxe-ordem">
          <legend>Ordenar por</legend>
          {ORDENS.map((o) => (
            <label key={o.valor} className="barra-recorte-opcao">
              <input
                type="radio"
                name={nome}
                value={o.valor}
                checked={ordem === o.valor}
                disabled={o.valor === 'diferenca' && !doisVideos}
                aria-describedby={o.valor === 'diferenca' && !doisVideos ? motivo : undefined}
                onChange={() => setOrdem(o.valor)}
              />
              {o.rotulo}
            </label>
          ))}
          {!doisVideos && (
            <span id={motivo} className="suave" data-testid="lxe-motivo">
              A diferença compara Laje e Eduardo: escolha “Os dois vídeos”.
            </span>
          )}
        </fieldset>
      }
    >
      {(a) => <LxEPronto ix={a.indice} ordem={ordem} />}
    </Janela>
  );
}
