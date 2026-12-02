import { useState } from 'react';
import { exportarDiagnostico } from '../estado/salvamentos';
import { Sobre, TEXTO_CREDITO } from './Sobre';
import { Versao } from './Versao';

/**
 * Rodapé discreto da tela de abertura: crédito, versão, o link-botão "Sobre" e o pequeno "Exportar diagnóstico" (para
 * quando o projeto não abre; funciona sem projeto aberto). A janela "Sobre" fica fora do rodapé, ao lado dele: dentro,
 * herdaria a letra pequena e apagada do rodapé.
 */
export function Credito() {
  const [sobre, setSobre] = useState(false);
  const [exportando, setExportando] = useState(false);
  const diagnostico = async () => {
    setExportando(true);
    await exportarDiagnostico();
    setExportando(false);
  };
  return (
    <>
      <footer className="suave rodape">
        <p>{TEXTO_CREDITO}</p>
        <p>
          Versão <Versao />
          {' · '}
          <button type="button" className="botao-texto" onClick={() => setSobre(true)}>
            Sobre
          </button>
          {' · '}
          <button type="button" className="botao-texto" disabled={exportando} onClick={() => void diagnostico()}>
            Exportar diagnóstico
          </button>
        </p>
      </footer>
      {sobre && <Sobre aoFechar={() => setSobre(false)} />}
    </>
  );
}
