import { useEffect, useMemo, useRef, useState } from 'react';
import { COR_VIDEO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import { chaveAlvo, type Alvo, type CodigoInfo, type Ficha as FichaDados, type Segmento, type VideoId } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { Voltar } from '../componentes/Voltar';
import { carregarEsquemaAtivo, lojaAnalise } from '../analise/useAnalise';
import { lojaApp, lojaAtualizacao } from '../estado/app';
import { lojaFila } from '../estado/fila';
import { useLoja } from '../estado/loja';
import { ir, lojaNavegacao } from '../estado/navegacao';
import { lojaTabela, substituirLinhas } from '../tabela/lojaTabela';
import { anotacoes, apiReal } from './acoes';
import { FaixaCategorias } from './FaixaCategorias';
import { gruposDosCodigos } from './gruposDoEsquema';
import { vizinhos } from './fila';
import { HistoricoFicha } from './HistoricoFicha';
import { QuadroAnotacoes } from './QuadroAnotacoes';
import { QuadroComentario } from './QuadroComentario';
import { QuadroTranscricao } from './QuadroTranscricao';
import { QuadroVideo } from './QuadroVideo';
import { inicioDoMomento } from './sincronia';
import './ficha.css';

type Carga = { chave: string; ficha: FichaDados } | { chave: string; erro: true };

function dataBr(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** Transcrições já lidas: a do vídeo não muda enquanto o projeto está aberto. */
const transcricoes = new Map<string, Segmento[]>();

/** Tela "Ficha do comentário": o comentário com as citações marcadas, as anotações e a faixa de categorias. */
export function Ficha() {
  const destino = useLoja(lojaNavegacao, (s) => s.atual.alvo);
  const chave = destino ? chaveAlvo(destino) : null;
  const alvo = useMemo<Alvo | null>(() => (destino ? { video: destino.video, id: destino.id } : null), [chave]); // eslint-disable-line react-hooks/exhaustive-deps
  const pilha = useLoja(lojaApp, (s) => s.pilha);
  const versao = useLoja(lojaAtualizacao, (s) => s.versao);
  const admin = useLoja(lojaApp, (s) => s.preferencias?.modoAdministrador ?? false);
  const somenteLeitura = useLoja(lojaApp, (s) => s.projeto?.somenteLeitura ?? false);
  const vistaTabela = useLoja(lojaTabela, (s) => s.vista);
  const fila = useLoja(lojaFila, (s) => s.alvos);
  const origemFila = useLoja(lojaFila, (s) => s.origem);
  const [carga, setCarga] = useState<Carga | null>(null);
  const [livro, setLivro] = useState<CodigoInfo[]>([]);
  const [historicoAberto, setHistoricoAberto] = useState(false);
  const [segmentos, setSegmentos] = useState<{ video: VideoId; segs: Segmento[]; falhou?: true } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const idProjeto = useLoja(lojaApp, (s) => s.projeto?.idProjeto ?? '');
  const videoDisponivel = useLoja(lojaApp, (s) => s.projeto?.videoDisponivel);
  const videoDoAlvo = alvo?.video ?? null;
  // o esquema ativo (nunca a simulação, A14): lido uma vez por projeto e mantido em dia pelo `mudou` de cada lote
  const esquemaAtivo = useLoja(lojaAnalise, (s) => s.esquemaAtivo);
  // com a última leitura falhada o esquema pode estar velho: a Ficha não mostra nada
  const esquemaLido = useLoja(lojaAnalise, (s) => s.esquemaProjeto === idProjeto && !s.esquemaFalhou);

  // só o esquema ativo (sem os atores, que a Ficha não usa); "Atualizar" tenta de novo uma leitura que falhou
  useEffect(() => {
    if (idProjeto) void carregarEsquemaAtivo(idProjeto);
  }, [idProjeto, versao]);

  // transcrição do vídeo do comentário aberto (lida uma vez por vídeo)
  useEffect(() => {
    if (!videoDoAlvo) return;
    const guardada = transcricoes.get(`${idProjeto}:${videoDoAlvo}`);
    if (guardada) {
      setSegmentos({ video: videoDoAlvo, segs: guardada });
      return;
    }
    let vivo = true;
    const a = apiReal();
    if (!a?.transcricao) {
      setSegmentos({ video: videoDoAlvo, segs: [] });
      return;
    }
    // falha de leitura não é "sem transcrição": aparece como erro e não fica guardada (a próxima ficha tenta de novo)
    a.transcricao.obter({ video: videoDoAlvo }).then(
      (r) => {
        if (!vivo) return;
        if (!Array.isArray(r)) {
          setSegmentos({ video: videoDoAlvo, segs: [], falhou: true });
          return;
        }
        transcricoes.set(`${idProjeto}:${videoDoAlvo}`, r);
        setSegmentos({ video: videoDoAlvo, segs: r });
      },
      () => vivo && setSegmentos({ video: videoDoAlvo, segs: [], falhou: true }),
    );
    return () => {
      vivo = false;
    };
  }, [idProjeto, videoDoAlvo]);

  // ao sair da ficha, grava a anotação em digitação (a descarga ao fechar a janela é registrada na partida do app)
  useEffect(
    () => () => {
      void anotacoes.descarregar();
    },
    [],
  );

  // livro de códigos (nomes e editor)
  useEffect(() => {
    let vivo = true;
    const a = apiReal();
    if (!a?.livro) return;
    a.livro.obter().then(
      (r) => vivo && Array.isArray(r) && setLivro(r),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [versao]);

  // a ficha se recarrega ao chegar, a cada lote, desfazer e refazer (a pilha muda) e em "Atualizar"
  useEffect(() => {
    if (!alvo || !chave) return;
    let vivo = true;
    const a = apiReal();
    if (!a?.comentario) {
      setCarga({ chave, erro: true });
      return;
    }
    a.comentario.obter(alvo).then(
      (r) => {
        if (!vivo) return;
        if ('erro' in r) {
          setCarga({ chave, erro: true });
          return;
        }
        setCarga({ chave, ficha: r });
        substituirLinhas([r.linha]); // a Tabela mestre mostra o dado novo sem refiltrar (E2)
      },
      () => vivo && setCarga({ chave, erro: true }),
    );
    return () => {
      vivo = false;
    };
  }, [alvo, chave, pilha, versao]);

  const codigos = useMemo(() => new Map(livro.map((c) => [c.id, c])), [livro]);
  const grupos = useMemo(() => gruposDosCodigos(esquemaLido ? esquemaAtivo : null, livro), [esquemaLido, esquemaAtivo, livro]);

  if (!alvo || !chave) {
    return (
      <div className="tela-ficha" data-testid="ficha-vazia">
        <header className="ficha-cab">
          <Voltar />
          <h1 className="ficha-id">Ficha do comentário</h1>
        </header>
        <p className="suave">Nenhum comentário aberto. Escolha um na Tabela mestre.</p>
        <div>
          <button type="button" className="botao" onClick={() => ir({ aba: 'tabela' })}>
            Ir para a Tabela mestre
          </button>
        </div>
      </div>
    );
  }

  if (!carga || carga.chave !== chave) {
    return (
      <div className="tela-ficha" data-testid="ficha-carregando">
        <header className="ficha-cab">
          <Voltar />
        </header>
        <p className="suave">Abrindo a ficha…</p>
      </div>
    );
  }
  if ('erro' in carga) {
    return (
      <div className="tela-ficha" data-testid="ficha-erro">
        <header className="ficha-cab">
          <Voltar />
        </header>
        <p role="alert">Não foi possível abrir a ficha deste comentário. Volte e tente de novo.</p>
      </div>
    );
  }

  const { ficha } = carga;
  const { linha } = ficha;
  const segsDoVideo = segmentos?.video === linha.video ? segmentos.segs : null;
  // a fila é a de quem abriu a Ficha (Tabela mestre ou Revisão); aberta de outro jeito, vale a ordem da Tabela mestre
  const naFila = fila.some((a) => a.video === alvo.video && a.id === alvo.id);
  const daRevisao = naFila && origemFila === 'revisao';
  const doGrafico = naFila && origemFila === 'grafico';
  const doLivro = naFila && origemFila === 'livro';
  const daImportacao = naFila && origemFila === 'importacao';
  const { anterior, proximo } = vizinhos(naFila ? fila : vistaTabela, alvo);
  const irPara = async (a: Alvo) => {
    await anotacoes.descarregar(); // a anotação em digitação é gravada antes de trocar de comentário
    ir({ aba: 'ficha', alvo: a });
  };

  return (
    <div className="tela-ficha" data-testid="ficha" data-alvo={chave}>
      <header className="ficha-cab">
        <Voltar />
        <h1 className="ficha-id" data-testid="ficha-id">
          <span className="ponto-video" style={{ background: COR_VIDEO[linha.video] }} aria-hidden="true" />
          {ROTULO_VIDEO[linha.video]} · {linha.id}
        </h1>
        <span className="pill">{linha.tipo === 'resposta' ? 'resposta' : 'comentário de primeiro nível'}</span>
        <span className="pill" data-testid="ficha-autoria">
          {linha.autor} · {dataBr(linha.data)} · {linha.curtidas} {linha.curtidas === 1 ? 'curtida' : 'curtidas'}
        </span>
        <span className="faixa-espaco" />
        <Info
          texto={
            daImportacao
              ? 'A fila são os comentários da tela de diferenças da importação, na ordem da lista. Voltar leva de volta às diferenças, com a escolha como estava. Se este comentário não está na fila, os botões ficam desligados.'
              : doLivro
              ? 'A fila é a lista de comentários do código, aberta no Livro de códigos, na ordem em que ela estava ao abrir esta ficha. Se este comentário não está na fila, os botões ficam desligados.'
              : doGrafico
              ? 'A fila é a lista de comentários aberta de um gráfico ou quadro, na ordem em que ela estava ao abrir esta ficha. Se este comentário não está na fila, os botões ficam desligados.'
              : daRevisao
              ? 'A fila é a ordem da lista da Revisão de onde você abriu esta ficha, como ela estava naquele momento. Se este comentário não está na fila, os botões ficam desligados.'
              : 'A fila é a ordem em que a Tabela mestre estava ao abrir esta ficha, com os filtros que estavam ligados. Se este comentário não está na fila, os botões ficam desligados.'
          }
        />
        <button type="button" className="botao" disabled={!anterior} onClick={() => anterior && void irPara(anterior)}>
          ‹ Anterior
        </button>
        <button type="button" className="botao" disabled={!proximo} onClick={() => proximo && void irPara(proximo)}>
          Próximo da fila ›
        </button>
      </header>

      <div className="ficha-quadros">
        <QuadroComentario ficha={ficha} codigos={codigos} />
        <QuadroVideo
          video={linha.video}
          disponivel={videoDisponivel?.[linha.video] ?? false}
          chave={chave}
          momentos={ficha.momentos}
          segmentos={segsDoVideo}
          videoRef={videoRef}
        />
        <QuadroAnotacoes key={chave} ficha={ficha} alvo={alvo} somenteLeitura={somenteLeitura} />
        <QuadroTranscricao
          key={`${chave}:${segsDoVideo === null ? 'carregando' : 'pronta'}`}
          segmentos={segsDoVideo}
          falhou={segmentos?.video === linha.video && segmentos.falhou === true}
          videoRef={videoRef}
          videoDisponivel={videoDisponivel?.[linha.video] ?? false}
          tempoInicial={ficha.momentos[0] && segsDoVideo ? inicioDoMomento(ficha.momentos[0], segsDoVideo) : 0}
        />
      </div>

      {historicoAberto && <HistoricoFicha alvo={alvo} aoFechar={() => setHistoricoAberto(false)} />}

      <FaixaCategorias
        ficha={ficha}
        alvo={alvo}
        codigos={livro}
        esquemaAtivo={esquemaLido ? esquemaAtivo : null}
        grupos={grupos}
        admin={admin}
        somenteLeitura={somenteLeitura}
        historicoAberto={historicoAberto}
        aoAlternarHistorico={() => setHistoricoAberto((a) => !a)}
      />
    </div>
  );
}
