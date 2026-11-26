import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Ficha, Segmento, VideoId } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { inicioDoMomento } from './sincronia';

/** Tempo como mm:ss (h:mm:ss a partir de uma hora). */
export function formatarTempo(s: number): string {
  const total = Math.max(0, Math.floor(s));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const seg = total % 60;
  const dois = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${dois(m)}:${dois(seg)}` : `${dois(m)}:${dois(seg)}`;
}

type Props = {
  video: VideoId;
  disponivel: boolean;
  /** Chave do comentário aberto: ao mudar, o vídeo volta a ser posicionado. */
  chave: string;
  momentos: Ficha['momentos'];
  /** Segmentos do vídeo; nulo enquanto carregam (o posicionamento espera por eles). */
  segmentos: Segmento[] | null;
  videoRef: RefObject<HTMLVideoElement | null>;
};

/**
 * Vídeo do comentário: um só `<video>`, parado no início do primeiro momento, nunca com reprodução automática.
 * Os botões dos momentos levam o vídeo ao instante (sem dar play).
 */
export function QuadroVideo({ video, disponivel, chave, momentos, segmentos, videoRef }: Props) {
  const [falhou, setFalhou] = useState(false);
  const momentosAtuais = useRef(momentos);
  momentosAtuais.current = momentos;

  useEffect(() => setFalhou(false), [video, disponivel]);

  // ao abrir (e a cada troca de comentário), posiciona o vídeo, parado, no início do primeiro momento
  useEffect(() => {
    const v = videoRef.current;
    if (!v || segmentos === null || !disponivel) return;
    const primeiro = momentosAtuais.current[0];
    const destino = primeiro ? inicioDoMomento(primeiro, segmentos) : 0;
    const ir = () => {
      if (Math.abs(v.currentTime - destino) > 0.01) v.currentTime = destino;
    };
    if (v.readyState >= 1) {
      ir();
      return;
    }
    v.addEventListener('loadedmetadata', ir, { once: true });
    return () => v.removeEventListener('loadedmetadata', ir);
  }, [chave, segmentos, disponivel, video, videoRef]);

  const irAo = (t: number) => {
    const v = videoRef.current;
    if (v) v.currentTime = t;
  };

  return (
    <section className="quadro quadro-video" aria-label="Vídeo" data-testid="quadro-video">
      <header className="quadro-cab">
        <h2>Vídeo</h2>
        <Info texto="O vídeo abre parado no trecho a que o comentário se refere. Clicar num momento, ou num trecho da transcrição, leva o vídeo àquele instante sem tocar; mover o vídeo destaca o trecho certo da transcrição. O som só toca quando você aperta play." />
      </header>
      {disponivel && !falhou ? (
        <video
          key={video}
          ref={videoRef}
          className="video-ficha"
          data-testid="video-ficha"
          src={`sistemica://midia/video/${video}`}
          preload="metadata"
          controls
          onError={() => setFalhou(true)}
        />
      ) : (
        <p className="aviso-video" role="status" data-testid="video-indisponivel">
          Vídeo não encontrado no projeto; a transcrição continua disponível
        </p>
      )}
      {momentos.length > 0 && (
        <ul className="lista-momentos" data-testid="lista-momentos" aria-label="Momentos do comentário">
          {momentos.map((m) => (
            <li key={m.ordem}>
              <button
                type="button"
                className="botao botao-momento"
                disabled={!disponivel || falhou}
                data-testid="momento"
                onClick={() => irAo(segmentos ? inicioDoMomento(m, segmentos) : m.inicio)}
              >
                <span className="momento-tempo">{formatarTempo(m.inicio)}</span>
                {m.texto !== '' && <span className="momento-texto">{m.texto}</span>}
                {m.segmentos.length === 0 && <span className="momento-sem suave">sem trecho correspondente na transcrição</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
