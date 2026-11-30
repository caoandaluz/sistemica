import { lojaRecorte, pararSimulacao } from '../analise/lojaRecorte';
import { useLoja } from '../estado/loja';
import { umaLinha } from '../graficos/texto';
import { Info } from './Info';

/**
 * Aviso fixo no topo, acima de qualquer tela, enquanto um esquema está em simulação (Agrupar, Tarefa 9b): as telas de
 * análise contam com o rascunho, nada é gravado, e "Parar simulação" a desliga daqui, de qualquer tela.
 */
export function FaixaSimulacao() {
  const simulacao = useLoja(lojaRecorte, (s) => s.simulacao);
  if (!simulacao) return null;
  return (
    <div className="faixa-simulacao" role="region" aria-label="Simulação" data-testid="faixa-simulacao">
      <span role="status">
        Simulação do esquema <strong>{umaLinha(simulacao.nome)}</strong>: o Painel, Tabelas e gráficos e as janelas mostram este esquema. Nada foi gravado.
      </span>
      <button type="button" className="botao" onClick={pararSimulacao} aria-label="Parar simulação em todas as telas">
        Parar simulação
      </button>
      <Info texto={'Simular mostra como os números ficariam com o rascunho da janela Agrupar, sem gravar nada e sem aplicar o esquema. Enquanto a simulação está ligada, as telas de análise usam o rascunho (e acompanham as mudanças dele), e todo arquivo exportado leva "simulação" no título e no rodapé. A Tabela mestre, a Ficha e a Revisão continuam nos códigos originais. Aplicar o esquema de verdade é outra ação, na janela Agrupar.'} />
    </div>
  );
}
