import { useState } from 'react';
import { Sobre, TEXTO_CREDITO } from './Sobre';
import { Versao } from './Versao';

/** Rodapé discreto da tela de abertura: crédito, versão e o link-botão "Sobre". */
export function Credito() {
  const [sobre, setSobre] = useState(false);
  return (
    <footer className="suave rodape">
      <p>{TEXTO_CREDITO}</p>
      <p>
        Versão <Versao />
        {' · '}
        <button type="button" className="botao-texto" onClick={() => setSobre(true)}>
          Sobre
        </button>
      </p>
      {sobre && <Sobre aoFechar={() => setSobre(false)} />}
    </footer>
  );
}
