// Janela Origem (desenho 8): os países que os comentaristas declararam, por vídeo. Os países reconhecidos vêm do mais
// citado ao menos; "Outros (como escrito)" (o que não foi reconhecido) e "Sem origem" são linhas separadas, nunca
// misturadas. Siglas de estado brasileiro contam em Brasil, menos na bandeira (a regra do núcleo de análise). Um comentário
// conta uma vez em cada país que declarou. Clicar numa barra ou num número abre os comentários. Todo texto vindo dos dados
// (país, origem escrita) entra como nó de texto.
import { useCallback, useMemo } from 'react';
import { ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { VideoId } from '../../compartilhado/tipos';
import { textoPct } from '../analise/bases';
import type { Indice } from '../analise/indice';
import { videosDoRecorte } from '../analise/recorte';
import { chaveDoRecorte } from '../analise/useAnalise';
import { BarrasDuplas } from '../graficos/BarrasDuplas';
import { comentarios, milhar } from '../graficos/apoio';
import { Quadro } from '../graficos/Quadro';
import '../graficos/tabelas-graficos.css';
import { Janela, ListaAbaixo } from './Janela';
import { barrasDeOrigem, linhasDeOrigem, listaDeOrigem, tabelaDeOrigem, type SelecaoOrigem } from './modelo';
import { useListaAberta } from './useListaAberta';

const INFO_JANELA =
  'Os países que os comentaristas declararam na origem, por vídeo. Os países reconhecidos vêm do mais citado ao menos citado; o que não foi reconhecido fica em "Outros (como escrito)" e quem não declarou nada fica em "Sem origem", cada um em sua linha. Siglas de estado brasileiro (como MG ou SP) contam em Brasil, menos quando vêm de uma bandeira. Clique numa barra ou num número para ver os comentários.';

const INFO_QUADRO =
  'As barras mostram quantos comentários declararam cada origem em cada vídeo (Laje para a esquerda, Eduardo para a direita). Um comentário que declarou dois países conta nos dois, por isso a soma das linhas pode passar do total de comentários. A porcentagem da tabela é sobre os comentários elegíveis do próprio vídeo. Exporta em PNG, xlsx e csv, com o recorte no título e no rodapé do arquivo.';

const LIMITE_PAISES = 15;

function OrigemPronta({ ix }: { ix: Indice }) {
  const linhas = useMemo(() => linhasDeOrigem(ix), [ix]);
  const barras = useMemo(() => barrasDeOrigem(ix, LIMITE_PAISES), [ix]);
  const { abrir, fechar, lista, alvos } = useListaAberta<SelecaoOrigem>(ix, listaDeOrigem);
  // o vídeo do número é guardado no clique (não a coluna): a lista segue valendo se o recorte mudar
  const aoEscolherBarra = useCallback((alvo: string, video: VideoId) => abrir({ alvo, video }), [abrir]);
  const videos = videosDoRecorte(ix.recorte);
  const colunas: { video: VideoId | null; rotulo: string }[] = [...videos.map((v) => ({ video: v, rotulo: ROTULO_VIDEO[v] })), ...(videos.length === 2 ? [{ video: null, rotulo: 'Os dois' }] : [])];
  const valor = (l: (typeof linhas)[number], video: VideoId | null) => (video === 'L' ? l.L : video === 'E' ? l.E : l.total);
  const porcento = (l: (typeof linhas)[number], video: VideoId | null) => (video === 'L' ? l.pctL : video === 'E' ? l.pctE : undefined);
  return (
    <>
      <Quadro
        titulo="Origem declarada, por vídeo"
        info={INFO_QUADRO}
        nomeArquivo="Origem - por video"
        tabela={() => tabelaDeOrigem(ix)}
        recorte={ix.recorte}
        chaveErro={chaveDoRecorte(ix.recorte)}
      >
        <div className="tg-rolagem" role="region" aria-label="Tabela: origem declarada" tabIndex={0}>
          <table className="tg-tabela" data-testid="origem-tabela">
            <thead>
              <tr>
                <th scope="col">Origem declarada</th>
                {colunas.map((c) => (
                  <th key={c.rotulo} scope="col" className="tg-num">
                    {c.rotulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.id} data-tipo={l.tipo}>
                  <th scope="row" className="tg-nome" title={l.rotulo}>
                    {l.rotulo}
                  </th>
                  {colunas.map((c) => {
                    const v = valor(l, c.video);
                    const p = porcento(l, c.video);
                    return (
                      <td key={c.rotulo} className="tg-num">
                        {v > 0 ? (
                          <button type="button" className="tg-celula" aria-label={`${l.rotulo}, ${c.rotulo}: ${comentarios(v)}`} onClick={() => abrir({ alvo: l.id, video: c.video })}>
                            {milhar(v)}
                          </button>
                        ) : (
                          <span className="tg-celula tg-celula-fixa">{milhar(v)}</span>
                        )}
                        {p !== undefined && <span className="suave tg-pct">{textoPct(p, 1)}</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <BarrasDuplas titulo="Países mais declarados" linhas={barras} modo="espelhado" metrica="n" aoEscolher={aoEscolherBarra} largura={900} />
      </Quadro>
      {lista && alvos && <ListaAbaixo titulo={lista.titulo} alvos={alvos} aoFechar={fechar} />}
    </>
  );
}

export function Origem() {
  return (
    <Janela titulo="Origem declarada" info={INFO_JANELA} testid="janela-origem">
      {(a) => <OrigemPronta ix={a.indice} />}
    </Janela>
  );
}
