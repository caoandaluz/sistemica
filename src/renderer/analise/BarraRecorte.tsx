// Barra do recorte, no topo das telas de análise: vídeo (os dois, Laje, Eduardo), com ou sem R17, e o esquema em uso
// (o ativo, ou a simulação, com "Parar simulação"). Muda todas as contas da tela de uma vez.
import { useId } from 'react';
import { COR_VIDEO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { VideoId } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { useLoja } from '../estado/loja';
import { umaLinha } from '../graficos/texto';
import '../graficos/graficos.css';
import { lojaRecorte, mudarR17, mudarVideo, pararSimulacao } from './lojaRecorte';
import { lojaAnalise } from './useAnalise';

const OPCOES_VIDEO: { valor: VideoId | 'ambos'; rotulo: string }[] = [
  { valor: 'ambos', rotulo: 'Os dois vídeos' },
  { valor: 'L', rotulo: ROTULO_VIDEO.L },
  { valor: 'E', rotulo: ROTULO_VIDEO.E },
];

/**
 * `esquemaNaoSeAplica`: a tela conta nos códigos originais (Agrupar, que mede o rascunho de um esquema), então o esquema
 * ativo ou em simulação não muda as contas dela; a barra diz isso no lugar do nome do esquema.
 */
export function BarraRecorte({ esquemaNaoSeAplica = false }: { esquemaNaoSeAplica?: boolean } = {}) {
  const video = useLoja(lojaRecorte, (s) => s.video);
  const comR17 = useLoja(lojaRecorte, (s) => s.comR17);
  const simulacao = useLoja(lojaRecorte, (s) => s.simulacao);
  const ativo = useLoja(lojaAnalise, (s) => s.esquemaAtivo);
  const nome = useId();

  return (
    <div className="barra-recorte" role="group" aria-label="Recorte" data-testid="barra-recorte">
      <fieldset>
        <legend>Vídeo</legend>
        {OPCOES_VIDEO.map((o) => (
          <label key={o.valor} className="barra-recorte-opcao">
            <input type="radio" name={nome} value={o.valor} checked={video === o.valor} onChange={() => mudarVideo(o.valor)} />
            {o.valor !== 'ambos' && <span className="ponto-video" style={{ background: COR_VIDEO[o.valor] }} aria-hidden="true" />}
            {o.rotulo}
          </label>
        ))}
      </fieldset>
      <label className="barra-recorte-opcao">
        <input type="checkbox" checked={comR17} onChange={(e) => mudarR17(e.target.checked)} />
        Com R17
      </label>
      <span className="barra-recorte-esquema">
        {esquemaNaoSeAplica ? (
          <>
            <span data-testid="esquema-nao-se-aplica">Esquema: não se aplica aqui (códigos originais)</span>
            {/* a simulação vale nas outras telas; no Agrupar, pará-la fica na faixa do topo e na barra do esquema (revisão da 9b) */}
            {simulacao && (
              <>
                {' '}
                <span className="barra-recorte-simulacao" data-testid="marca-simulacao">
                  Simulação ligada nas outras telas
                </span>
              </>
            )}
          </>
        ) : simulacao ? (
          <>
            <span className="barra-recorte-simulacao" data-testid="marca-simulacao">
              Simulação: {umaLinha(simulacao.nome)}
            </span>{' '}
            <button type="button" className="botao botao-leve" onClick={pararSimulacao}>
              Parar simulação
            </button>
          </>
        ) : ativo ? (
          <>Esquema ativo: {umaLinha(ativo.nome)}</>
        ) : (
          <span className="suave">Sem esquema de agrupamento</span>
        )}
      </span>
      <Info
        texto={
          esquemaNaoSeAplica
            ? 'O recorte vale para todas as contas desta tela: os comentários de um vídeo ou dos dois; com R17 (as categorias marcadas pela regra 17) ou só as literais. O esquema de agrupamento (o ativo ou um em simulação) não se aplica aqui: esta tela conta nos códigos originais, porque é nela que se monta um esquema. Com uma simulação ligada, as outras telas mostram o rascunho; "Parar simulação", na faixa do topo ou na barra do esquema, a desliga. Laje e Eduardo são sempre contados sobre os elegíveis do próprio vídeo.'
            : 'O recorte vale para todas as contas desta tela: os comentários de um vídeo ou dos dois; com R17 (as categorias marcadas pela regra 17) ou só as literais; e o esquema de agrupamento em uso (o ativo, ou um em simulação, que não grava nada). Laje e Eduardo são sempre contados sobre os elegíveis do próprio vídeo. Todo arquivo exportado leva o recorte no título e no rodapé.'
        }
      />
    </div>
  );
}
