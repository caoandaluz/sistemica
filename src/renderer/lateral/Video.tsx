// Janela Vídeo (desenho 8): para cada vídeo do recorte, uma linha do tempo com quantos comentários se referem a cada minuto
// (um comentário conta uma vez em cada minuto que os seus momentos tocam). Clicar num minuto abre os comentários daquele
// minuto e um tocador pequeno parado ali, com o mesmo protocolo da Ficha (`sistemica://midia/video/...`). O vídeo nunca toca
// sozinho: sem reprodução automática, só abre parado no minuto. O eixo vai até a duração lida do próprio vídeo; enquanto ela
// não chega, até o último minuto com comentário. Vídeo que não está no projeto mostra um aviso no lugar do tocador.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { VideoId } from '../../compartilhado/tipos';
import type { Indice } from '../analise/indice';
import { videosDoRecorte } from '../analise/recorte';
import { chaveDoRecorte } from '../analise/useAnalise';
import { Info } from '../componentes/Info';
import { lojaApp } from '../estado/app';
import { useLoja } from '../estado/loja';
import { formatarTempo } from '../ficha/QuadroVideo';
import { LinhaDoTempo } from '../graficos/LinhaDoTempo';
import { Quadro } from '../graficos/Quadro';
import { milhar } from '../graficos/apoio';
import { Janela, ListaAbaixo } from './Janela';
import { listaDeVideo, pontosDoVideo, semMomentoNoVideo, tabelaDoVideo, type SelecaoVideo } from './modelo';
import { useListaAberta } from './useListaAberta';

const INFO_JANELA =
  'Para cada vídeo, quantos comentários se referem a cada minuto dele. Um comentário que cita um trecho de vários minutos conta uma vez em cada um. O eixo vai até a duração do vídeo. Clique numa barra para ver os comentários daquele minuto; o vídeo abre parado ali e só toca quando você aperta play.';

const INFO_QUADRO =
  'Cada barra é um minuto do vídeo; a altura é o número de comentários cujos momentos do vídeo tocam esse minuto, no recorte atual. Comentários que não citam nenhum momento ficam fora do gráfico (a contagem está abaixo). O eixo usa a duração lida do próprio vídeo; se o vídeo não está no projeto, vai até o último minuto citado. Exporta em PNG, xlsx e csv, com o recorte no título e no rodapé do arquivo.';

const INFO_TOCADOR =
  'O vídeo abre parado no início do minuto clicado e nunca toca sozinho: o som só começa quando você aperta play. Clicar de novo no mesmo minuto leva o vídeo de volta ao início dele.';

const SERIE: Record<VideoId, readonly VideoId[]> = { L: ['L'], E: ['E'] };

/**
 * A duração do vídeo, lida dos metadados por um elemento que não entra na tela (nunca toca, nem carrega mais que os
 * metadados). `null` até chegar, e sempre `null` se o vídeo não está no projeto ou não abre.
 */
function useDuracao(video: VideoId, disponivel: boolean): number | null {
  const [duracao, setDuracao] = useState<number | null>(null);
  useEffect(() => {
    setDuracao(null);
    if (!disponivel) return;
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    const aoLer = () => {
      if (Number.isFinite(v.duration) && v.duration > 0) setDuracao(v.duration);
    };
    v.addEventListener('loadedmetadata', aoLer);
    v.src = `sistemica://midia/video/${video}`;
    return () => {
      v.removeEventListener('loadedmetadata', aoLer);
      v.removeAttribute('src');
      v.load();
    };
  }, [video, disponivel]);
  return duracao;
}

type PropsQuadroDoVideo = { ix: Indice; video: VideoId; disponivel: boolean; aoAbrir: (s: SelecaoVideo) => void };

function QuadroDoVideo({ ix, video, disponivel, aoAbrir }: PropsQuadroDoVideo) {
  const duracao = useDuracao(video, disponivel);
  const pontos = useMemo(() => pontosDoVideo(ix, video, duracao), [ix, video, duracao]);
  const { sem, total } = useMemo(() => semMomentoNoVideo(ix, video), [ix, video]);
  const aoEscolher = useCallback((id: string) => aoAbrir({ video, minuto: Number(id) }), [aoAbrir, video]);
  const titulo = `Comentários por minuto: ${ROTULO_VIDEO[video]}`;
  return (
    <Quadro
      titulo={titulo}
      info={INFO_QUADRO}
      nomeArquivo={`Video - ${ROTULO_VIDEO[video]} por minuto`}
      tabela={() => tabelaDoVideo(pontos, video)}
      recorte={ix.recorte}
      chaveErro={`${chaveDoRecorte(ix.recorte)}|${video}`}
    >
      <div data-testid={`video-quadro-${video}`}>
        <LinhaDoTempo titulo={titulo} pontos={pontos} series={SERIE[video]} aoEscolher={aoEscolher} largura={900} />
      </div>
      <p className="suave" data-testid={`video-sem-momento-${video}`}>
        {sem === 0
          ? `Todos os ${milhar(total)} comentários de ${ROTULO_VIDEO[video]} citam um momento do vídeo.`
          : `${milhar(sem)} de ${milhar(total)} comentários de ${ROTULO_VIDEO[video]} não citam nenhum momento do vídeo e ficam fora do gráfico.`}
        {duracao !== null && ` Duração do vídeo: ${formatarTempo(duracao)}.`}
      </p>
    </Quadro>
  );
}

/** O vídeo pequeno, parado no minuto clicado (ou o aviso, se o vídeo não está no projeto). */
function Tocador({ sel, disponivel }: { sel: SelecaoVideo; disponivel: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [falhou, setFalhou] = useState(false);
  const instante = sel.minuto * 60;
  useEffect(() => setFalhou(false), [sel.video, disponivel]);

  // a cada clique (mesmo no mesmo minuto) o vídeo é parado e posto no início do minuto
  useEffect(() => {
    const v = ref.current;
    if (!v || !disponivel) return;
    const ir = () => {
      v.pause();
      if (Math.abs(v.currentTime - instante) > 0.01) v.currentTime = instante;
    };
    if (v.readyState >= 1) {
      ir();
      return;
    }
    v.addEventListener('loadedmetadata', ir, { once: true });
    return () => v.removeEventListener('loadedmetadata', ir);
  }, [sel, instante, disponivel, falhou]);

  return (
    <section className="video-tocador" aria-label="Vídeo no minuto" data-testid="video-tocador">
      <header className="video-tocador-cab">
        <h2>
          {ROTULO_VIDEO[sel.video]}, minuto {sel.minuto}
        </h2>
        <Info texto={INFO_TOCADOR} />
      </header>
      {disponivel && !falhou ? (
        <video
          key={sel.video}
          ref={ref}
          className="video-minuto"
          data-testid="video-minuto"
          src={`sistemica://midia/video/${sel.video}`}
          preload="metadata"
          controls
          onError={() => setFalhou(true)}
        />
      ) : (
        <p className="video-aviso" role="status" data-testid="video-minuto-indisponivel">
          Vídeo não encontrado no projeto; a lista de comentários continua disponível.
        </p>
      )}
      <p className="suave video-tocador-nota">Parado em {formatarTempo(instante)}. O som só toca quando você aperta play.</p>
    </section>
  );
}

function VideoPronto({ ix }: { ix: Indice }) {
  const disponivel = useLoja(lojaApp, (s) => s.projeto?.videoDisponivel);
  const { sel, abrir, fechar, lista, alvos } = useListaAberta<SelecaoVideo>(ix, listaDeVideo);
  const videos = videosDoRecorte(ix.recorte);
  return (
    <>
      {videos.map((v) => (
        <QuadroDoVideo key={v} ix={ix} video={v} disponivel={disponivel?.[v] ?? false} aoAbrir={abrir} />
      ))}
      {lista && alvos && sel && (
        <div className="video-aberto" data-testid="video-aberto">
          <ListaAbaixo titulo={lista.titulo} alvos={alvos} aoFechar={fechar} />
          <Tocador sel={sel} disponivel={disponivel?.[sel.video] ?? false} />
        </div>
      )}
    </>
  );
}

export function Video() {
  return (
    <Janela titulo="Comentários por minuto do vídeo" info={INFO_JANELA} testid="janela-video">
      {(a) => <VideoPronto ix={a.indice} />}
    </Janela>
  );
}
