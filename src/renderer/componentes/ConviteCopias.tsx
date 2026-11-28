import { lojaApp } from '../estado/app';
import { useLoja } from '../estado/loja';
import { dispensarConvite, escolherPastaDeCopias, lojaConvite } from '../estado/salvamentos';
import { Info } from './Info';

/**
 * Convite da primeira abertura para escrita sem pasta de cópias de segurança (contrato 2.4). "Agora não" vale até o
 * fim desta sessão; a pasta também se escolhe depois, em Configurações.
 */
export function ConviteCopias() {
  const somenteLeitura = useLoja(lojaApp, (s) => s.projeto?.somenteLeitura ?? false);
  const aberto = useLoja(lojaApp, (s) => s.projeto !== null);
  const pasta = useLoja(lojaApp, (s) => s.preferencias?.pastaCopias);
  const dispensado = useLoja(lojaConvite, (s) => s.dispensado);
  // `pasta === undefined`: as preferências ainda não chegaram; `null`: nenhuma pasta escolhida
  if (!aberto || somenteLeitura || pasta !== null || dispensado) return null;
  return (
    <div className="faixa-convite" role="region" aria-label="Pasta de cópias de segurança" data-testid="convite-copias">
      <span>Escolha uma pasta para guardar cópias de segurança (pode ser no Google Drive ou no OneDrive).</span>
      <Info texto="O programa já guarda backups do projeto neste computador. A pasta escolhida recebe uma cópia extra de cada backup, para o caso de o computador falhar. Você pode escolher depois em Configurações." />
      <button type="button" className="botao botao-principal" onClick={() => void escolherPastaDeCopias()}>
        Escolher pasta
      </button>
      <button type="button" className="botao" onClick={dispensarConvite}>
        Agora não
      </button>
    </div>
  );
}
