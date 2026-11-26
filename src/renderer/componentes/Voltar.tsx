import { podeVoltar, voltar, lojaNavegacao } from '../estado/navegacao';
import { useLoja } from '../estado/loja';
import { IconeSeta } from './Icones';

export function Voltar() {
  const pode = useLoja(lojaNavegacao, () => podeVoltar());
  return (
    <button type="button" className="botao botao-leve" onClick={voltar} disabled={!pode}>
      <IconeSeta />
      <span>Voltar</span>
    </button>
  );
}
