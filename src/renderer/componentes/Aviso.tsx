import { useEffect } from 'react';
import { abrirDestino, lojaApp, mostrarAviso } from '../estado/app';
import { useLoja } from '../estado/loja';

const DURACAO_MS = 6000;

/** Faixa temporária (6 s) no rodapé da janela. */
export function Aviso() {
  const aviso = useLoja(lojaApp, (s) => s.aviso);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => mostrarAviso(null), DURACAO_MS);
    return () => clearTimeout(t);
  }, [aviso]);
  if (!aviso) return null;
  const { acao } = aviso;
  return (
    <div className="aviso" role="status">
      <span>{aviso.texto}</span>
      {acao && (
        <button type="button" className="botao botao-leve" onClick={() => abrirDestino(acao.destino)}>
          {acao.rotulo}
        </button>
      )}
      <button type="button" className="botao botao-leve" aria-label="Fechar aviso" onClick={() => mostrarAviso(null)}>
        ×
      </button>
    </div>
  );
}
