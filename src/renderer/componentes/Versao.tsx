import { useEffect, useState } from 'react';

/** Versão do aplicativo, lida direto do principal (existe desde a Etapa 0). */
export function Versao() {
  const [versao, setVersao] = useState('');
  useEffect(() => {
    const ler = (window as { sistemica?: { versao?: () => Promise<string> } }).sistemica?.versao;
    if (typeof ler === 'function') void ler().then(setVersao);
  }, []);
  return <span data-testid="versao">{versao}</span>;
}
