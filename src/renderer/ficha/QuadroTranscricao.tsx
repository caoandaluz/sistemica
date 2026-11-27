import { memo, useEffect, useRef, useState, type RefObject } from 'react';
import type { Marca, Segmento } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { formatarTempo } from './QuadroVideo';
import { Seguidor, segmentoNoInstante } from './sincronia';

function rotuloMarca(m: Marca): string {
  if (m === 'recuperado') return 'recuperado';
  if (m === 'so-legenda') return 'só na legenda';
  return m.slice('lingua:'.length);
}

const Linha = memo(function Linha({ seg, atual, aoClicar }: { seg: Segmento; atual: boolean; aoClicar: (s: Segmento) => void }) {
  return (
    <li>
      <button
        type="button"
        className={atual ? 'segmento segmento-atual' : 'segmento'}
        data-testid="segmento"
        data-id={seg.id}
        aria-current={atual ? 'true' : undefined}
        onClick={() => aoClicar(seg)}
      >
        <span className="segmento-tempo">{formatarTempo(seg.inicio)}</span>
        <span className="segmento-texto">
          {seg.texto}
          {seg.marcas.map((m) => (
            <span key={m} className="etiqueta-marca">
              {rotuloMarca(m)}
            </span>
          ))}
        </span>
      </button>
    </li>
  );
});

type Props = {
  segmentos: Segmento[] | null;
  /** A leitura da transcrição falhou (diferente de o vídeo não ter transcrição). */
  falhou?: boolean;
  /** Vídeo do quadro ao lado; ausente quando o vídeo não está disponível. */
  videoRef: RefObject<HTMLVideoElement | null>;
  videoDisponivel: boolean;
  /** Instante mostrado enquanto o vídeo ainda não informa o seu (início do primeiro momento). */
  tempoInicial: number;
};

/**
 * Transcrição do vídeo, com o segmento do instante atual destacado e levado para o meio. Segue o vídeo (`timeupdate`,
 * `seeking`, `seeked`); clicar num segmento leva o vídeo ao início dele, sem dar play. Rolar a transcrição suspende o
 * seguimento (E3) e mostra "voltar a seguir". Montada com `key` do comentário: cada ficha começa seguindo.
 */
export function QuadroTranscricao({ segmentos, falhou = false, videoRef, videoDisponivel, tempoInicial }: Props) {
  const segs = segmentos ?? [];
  const [atual, setAtual] = useState<number | null>(() => segmentoNoInstante(segs, tempoInicial));
  const [seguindo, setSeguindo] = useState(true);
  const lista = useRef<HTMLOListElement>(null);
  const seguidor = useRef<Seguidor | null>(null);

  const levarAoMeio = (id: number | null) => {
    const ol = lista.current;
    if (!ol || id === null) return;
    const el = ol.querySelector<HTMLElement>(`[data-id="${id}"]`);
    if (!el) return;
    const topo = el.getBoundingClientRect().top - ol.getBoundingClientRect().top + ol.scrollTop;
    ol.scrollTop = Math.max(0, topo - (ol.clientHeight - el.offsetHeight) / 2);
  };
  const levarAoMeioAtual = useRef(levarAoMeio);
  levarAoMeioAtual.current = levarAoMeio;

  // o seguidor cuida só da rolagem; o destaque acompanha o vídeo mesmo quando o usuário suspendeu o seguimento
  useEffect(() => {
    const s = new Seguidor((id) => levarAoMeioAtual.current(id), segs);
    seguidor.current = s;
    setSeguindo(true);
    const v = videoDisponivel ? videoRef.current : null;
    const ler = () => {
      const t = v && v.readyState >= 1 ? v.currentTime : tempoInicial;
      setAtual(segmentoNoInstante(segs, t));
      s.tempo(t);
    };
    ler();
    if (!v) return;
    const eventos = ['loadedmetadata', 'timeupdate', 'seeking', 'seeked'] as const;
    for (const e of eventos) v.addEventListener(e, ler);
    return () => {
      for (const e of eventos) v.removeEventListener(e, ler);
      seguidor.current = null;
    };
    // `tempoInicial` só vale na montagem (a ficha é remontada por comentário)
  }, [segmentos, videoRef, videoDisponivel]); // eslint-disable-line react-hooks/exhaustive-deps

  const aoRolarPeloUsuario = () => {
    seguidor.current?.usuarioRolou();
    setSeguindo(false);
  };
  const voltarASeguir = () => {
    seguidor.current?.voltarASeguir();
    setSeguindo(true);
  };

  const aoClicar = useRef<(s: Segmento) => void>(() => undefined);
  aoClicar.current = (s: Segmento) => {
    const v = videoDisponivel ? videoRef.current : null;
    if (v) v.currentTime = s.inicio;
    setAtual(s.id);
    seguidor.current?.tempo(s.inicio);
    seguidor.current?.voltarASeguir();
    setSeguindo(true);
  };
  const clicar = useRef((s: Segmento) => aoClicar.current(s)).current;

  return (
    <section className="quadro quadro-transcricao" aria-label="Transcrição" data-testid="quadro-transcricao">
      <header className="quadro-cab">
        <h2>Transcrição</h2>
        <span className="quadro-cab-direita">
          {seguindo ? (
            <span className="suave" data-testid="rolando-com-video">
              rolando com o vídeo
            </span>
          ) : (
            <button type="button" className="botao" data-testid="voltar-a-seguir" onClick={voltarASeguir}>
              voltar a seguir
            </button>
          )}
          <Info texto="O trecho destacado é o que está no instante do vídeo; a lista rola sozinha com ele. Clique num trecho para levar o vídeo até lá, sem tocar. Se você rolar a lista, ela para de seguir o vídeo até você apertar 'voltar a seguir'." />
        </span>
      </header>
      {segmentos === null ? (
        <p className="suave">Carregando a transcrição…</p>
      ) : falhou ? (
        <p role="alert" data-testid="transcricao-falhou">
          Não foi possível ler a transcrição deste vídeo.
        </p>
      ) : segmentos.length === 0 ? (
        <p className="suave">Este vídeo não tem transcrição no projeto.</p>
      ) : (
        <ol
          className="lista-segmentos"
          ref={lista}
          data-testid="lista-segmentos"
          onWheel={aoRolarPeloUsuario}
          onTouchMove={aoRolarPeloUsuario}
          onPointerDown={(e) => {
            // o clique no próprio quadro (barra de rolagem) conta como rolagem; o clique num segmento não
            if (e.target === e.currentTarget) aoRolarPeloUsuario();
          }}
          onKeyDown={(e) => {
            if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) aoRolarPeloUsuario();
          }}
        >
          {segs.map((s) => (
            <Linha key={s.id} seg={s} atual={s.id === atual} aoClicar={clicar} />
          ))}
        </ol>
      )}
    </section>
  );
}
