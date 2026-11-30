import { podeVoltar, voltar, lojaNavegacao } from '../estado/navegacao';
import { useLoja } from '../estado/loja';
import { IconeSeta } from './Icones';

/** `aoVoltar` troca o Voltar global (uma janela com um nível dentro de si volta um nível antes de sair); ele vale sempre. */
export function Voltar({ aoVoltar }: { aoVoltar?: () => void } = {}) {
  const pode = useLoja(lojaNavegacao, () => podeVoltar());
  return (
    <button type="button" className="botao botao-leve" onClick={aoVoltar ?? voltar} disabled={aoVoltar ? false : !pode}>
      <IconeSeta />
      <span>Voltar</span>
    </button>
  );
}
