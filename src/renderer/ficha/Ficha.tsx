import { useEffect, useMemo, useState } from 'react';
import { COR_VIDEO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import { chaveAlvo, type Alvo, type CodigoInfo, type Ficha as FichaDados } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { Voltar } from '../componentes/Voltar';
import { lojaApp, lojaAtualizacao } from '../estado/app';
import { useLoja } from '../estado/loja';
import { ir, lojaNavegacao } from '../estado/navegacao';
import { lojaTabela, substituirLinhas } from '../tabela/lojaTabela';
import { anotacoes, apiReal, registrarDescargaAoFechar } from './acoes';
import { FaixaCategorias } from './FaixaCategorias';
import { vizinhos } from './fila';
import { HistoricoFicha } from './HistoricoFicha';
import { QuadroAnotacoes } from './QuadroAnotacoes';
import { QuadroComentario } from './QuadroComentario';
import './ficha.css';

type Carga = { chave: string; ficha: FichaDados } | { chave: string; erro: true };

function dataBr(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** Lugar reservado, do tamanho final, para os quadros da Tarefa 10. */
function QuadroReservado({ titulo, classe, aviso, id }: { titulo: string; classe: string; aviso: string; id: string }) {
  return (
    <section className={`quadro quadro-reservado ${classe}`} aria-label={titulo} data-testid={id}>
      <header className="quadro-cab">
        <h2>{titulo}</h2>
      </header>
      <p className="suave">{aviso}</p>
    </section>
  );
}

/** Tela "Ficha do comentário": o comentário com as citações marcadas, as anotações e a faixa de categorias. */
export function Ficha() {
  const destino = useLoja(lojaNavegacao, (s) => s.atual.alvo);
  const chave = destino ? chaveAlvo(destino) : null;
  const alvo = useMemo<Alvo | null>(() => (destino ? { video: destino.video, id: destino.id } : null), [chave]); // eslint-disable-line react-hooks/exhaustive-deps
  const pilha = useLoja(lojaApp, (s) => s.pilha);
  const versao = useLoja(lojaAtualizacao, (s) => s.versao);
  const admin = useLoja(lojaApp, (s) => s.preferencias?.modoAdministrador ?? false);
  const somenteLeitura = useLoja(lojaApp, (s) => s.projeto?.somenteLeitura ?? false);
  const vista = useLoja(lojaTabela, (s) => s.vista);
  const [carga, setCarga] = useState<Carga | null>(null);
  const [livro, setLivro] = useState<CodigoInfo[]>([]);
  const [historicoAberto, setHistoricoAberto] = useState(false);

  useEffect(() => {
    registrarDescargaAoFechar();
    return () => {
      void anotacoes.descarregar();
    };
  }, []);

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
  const { anterior, proximo } = vizinhos(vista, alvo);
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
        <Info texto="A fila é a ordem em que a Tabela mestre está agora, com os filtros que estavam ligados. Se este comentário não está na fila, os botões ficam desligados." />
        <button type="button" className="botao" disabled={!anterior} onClick={() => anterior && void irPara(anterior)}>
          ‹ Anterior
        </button>
        <button type="button" className="botao" disabled={!proximo} onClick={() => proximo && void irPara(proximo)}>
          Próximo da fila ›
        </button>
      </header>

      <div className="ficha-quadros">
        <QuadroComentario ficha={ficha} codigos={codigos} />
        <QuadroReservado titulo="Vídeo" classe="quadro-video" id="quadro-video" aviso="O vídeo do comentário aparece aqui." />
        <QuadroAnotacoes key={chave} ficha={ficha} alvo={alvo} somenteLeitura={somenteLeitura} />
        <QuadroReservado titulo="Transcrição" classe="quadro-transcricao" id="quadro-transcricao" aviso="A transcrição, rolando com o vídeo, aparece aqui." />
      </div>

      {historicoAberto && <HistoricoFicha alvo={alvo} aoFechar={() => setHistoricoAberto(false)} />}

      <FaixaCategorias
        ficha={ficha}
        alvo={alvo}
        codigos={livro}
        admin={admin}
        somenteLeitura={somenteLeitura}
        historicoAberto={historicoAberto}
        aoAlternarHistorico={() => setHistoricoAberto((a) => !a)}
      />
    </div>
  );
}
