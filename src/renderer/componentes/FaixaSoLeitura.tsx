import { MOTIVO_CADEIA_QUEBRADA } from '../../compartilhado/rotulos';
import { lojaApp } from '../estado/app';
import { useLoja } from '../estado/loja';
import { Info } from './Info';

/** Faixa amarela acima do conteúdo quando o projeto abriu só para leitura. */
export function FaixaSoLeitura() {
  const projeto = useLoja(lojaApp, (s) => s.projeto);
  if (!projeto?.somenteLeitura) return null;
  return (
    <div className="faixa-so-leitura" role="status" data-testid="faixa-so-leitura">
      <span>{projeto.motivo ? `Aberto só para leitura: ${projeto.motivo}` : 'Aberto só para leitura.'}</span>
      <Info texto={`Nada é gravado neste projeto enquanto ele estiver só para leitura: os botões que gravam ficam desligados. Feche o projeto e abra de novo depois de resolver o motivo.${projeto.motivo === MOTIVO_CADEIA_QUEBRADA ? ' Ao abrir de novo, o Início oferece restaurar uma cópia de segurança.' : ''}`} />
    </div>
  );
}
