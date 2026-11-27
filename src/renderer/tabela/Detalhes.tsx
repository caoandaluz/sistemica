import { useEffect, useRef, useState } from 'react';
import { COR_VIDEO, ROTULO_ESTADO, ROTULO_POSICAO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { CodigoInfo, Ficha, LinhaTabela } from '../../compartilhado/tipos';
import { api } from '../api';
import { Info } from '../componentes/Info';
import { nomeDoCodigo } from './colunas';

type Props = { linha: LinhaTabela; codigos: Map<string, CodigoInfo>; aoFechar: () => void };

/** Painel de leitura ao lado da grade: texto inteiro, códigos com citação e momentos. Fecha com Esc. */
export function Detalhes({ linha, codigos, aoFechar }: Props) {
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const botao = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    botao.current?.focus();
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') aoFechar();
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [aoFechar]);

  useEffect(() => {
    let vivo = true;
    setFicha(null);
    const obter = api()?.comentario?.obter;
    if (obter) {
      obter({ video: linha.video, id: linha.id }).then(
        (f) => vivo && !('erro' in f) && setFicha(f),
        () => undefined, // sem ficha, o painel mostra só o que a tabela já tem
      );
    }
    return () => {
      vivo = false;
    };
  }, [linha.video, linha.id]);

  const momentos = ficha && ficha.momentos.length > 0 ? ficha.momentos.map((m) => m.texto) : linha.momentos;

  return (
    <aside className="detalhes" role="complementary" aria-label={`Detalhes de ${linha.id}`} data-testid="detalhes">
      <div className="detalhes-cab">
        <strong>{linha.id}</strong>
        <span className="cel-video">
          <span className="ponto-video" style={{ background: COR_VIDEO[linha.video] }} aria-hidden="true" />
          {ROTULO_VIDEO[linha.video]}
        </span>
        <Info texto="Leitura rápida do comentário. Para editar, abra a ficha. Esc fecha este painel." />
        <button ref={botao} type="button" className="botao botao-leve detalhes-fechar" onClick={aoFechar}>
          Fechar
        </button>
      </div>
      <p className="suave">
        {ROTULO_ESTADO[linha.estado]} · posição {ROTULO_POSICAO[linha.posicao]} · {linha.curtidas} curtidas
      </p>
      <h2>Texto</h2>
      <p className="detalhes-texto" data-testid="detalhes-texto">
        {linha.texto}
      </p>
      <h2>Códigos</h2>
      {linha.codigos.length === 0 && <p className="suave">Nenhum código.</p>}
      <ul className="detalhes-codigos">
        {(ficha?.aplicacoes ?? linha.codigos.map((c) => ({ aplicacaoId: c.aplicacaoId, codigo: c.codigo, camada: c.camada, citacao: '' }))).map((a) => (
          <li key={a.aplicacaoId}>
            <strong>{nomeDoCodigo(a.codigo, codigos)}</strong>
            {a.camada === 'r17' && <em className="marca-video">vídeo</em>}
            {a.citacao !== '' && <blockquote>{a.citacao}</blockquote>}
          </li>
        ))}
      </ul>
      <h2>Momentos</h2>
      {momentos.length === 0 && <p className="suave">Nenhum momento do vídeo.</p>}
      <ul className="detalhes-momentos">
        {momentos.map((m, k) => (
          <li key={k}>{m}</li>
        ))}
      </ul>
    </aside>
  );
}
