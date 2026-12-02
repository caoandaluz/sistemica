import { memo, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { COR_VIDEO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { EventoResumo, FiltroHistorico } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { lojaApp, lojaAtualizacao, mostrarAviso } from '../estado/app';
import {
  abrirFichaDoComentario,
  carregarAutores,
  carregarHistorico,
  carregarMais,
  chaveDaPilha,
  exportarRegistro,
  lojaHistorico,
  verMaisEventos,
} from '../estado/historico';
import { cancelarTarefa, lojaTarefa } from '../estado/historicoTarefa';
import { useLoja } from '../estado/loja';
import { apiReal } from '../ficha/acoes';
import { alvoDeComentario, descreverEvento, type LivroPorId } from './descreverEvento';
import { FiltrosHistorico } from './FiltrosHistorico';
import { dataHora } from './formatos';
import { agruparLotes, eventoCorresponde, eventosDoItem, filtroOlhaEventos, loteSemEventoDoFiltro, proximoLimiteDesenhado, rotuloDoQueDesfaz, type ItemLinha } from './modeloHistorico';
import './historico.css';

const TEXTO_EXPORTAR =
  'Grava num arquivo (xlsx ou csv) o registro das mudanças com os filtros de agora: uma linha por evento, com número, lote, data e hora, pessoa, tipo, comentário ou alvo, valor antes e depois, motivo, descrição do lote, o lote que ele desfaz e o código de conferência (hash). A tela mostra o lote inteiro; o arquivo traz só os eventos que passam nos filtros de Tipo de mudança e de Comentário (pessoa e datas valem para o lote inteiro). Sem filtro, o registro todo.';

/** O alvo de um comentário como botão que abre a Ficha: o vídeo vai na cor e no nome, o id ao lado. */
function BotaoComentario({ alvo }: { alvo: { video: 'L' | 'E'; id: string } }) {
  return (
    <button
      type="button"
      className="alvo-comentario"
      style={{ ['--cor-video' as string]: COR_VIDEO[alvo.video] }}
      aria-label={`Abrir a ficha de ${ROTULO_VIDEO[alvo.video]} ${alvo.id}`}
      data-testid="evento-comentario"
      onClick={() => abrirFichaDoComentario(alvo)}
    >
      <span className="alvo-rotulo">{ROTULO_VIDEO[alvo.video]}</span>
      <span>{alvo.id}</span>
    </button>
  );
}

/** O que o alvo que não é comentário é, em uma palavra (a frase do evento diz o resto). */
const ROTULO_ALVO: Record<string, string> = {
  codigo: 'Código', grupo: 'Grupo', ator: 'Ator', projeto: 'Projeto', ponto: 'Ponto', arquivo: 'Arquivo', qdpx: 'ATLAS.ti',
};

const Evento = memo(function Evento({ e, livro, destaque }: { e: EventoResumo; livro: LivroPorId; destaque: boolean }) {
  const comentario = alvoDeComentario(e.alvo);
  return (
    <li className={destaque ? 'evento evento-do-filtro' : 'evento'} data-testid="evento" data-tipo={e.tipo} data-do-filtro={destaque ? 'sim' : undefined}>
      {comentario ? <BotaoComentario alvo={comentario} /> : <span className="alvo-outro suave">{ROTULO_ALVO[e.alvo.split(':')[0] ?? ''] ?? 'Projeto'}</span>}
      <span className="evento-frase">{descreverEvento(e, livro)}</span>
      {destaque && <span className="selo selo-pequeno">no filtro</span>}
    </li>
  );
});

function rotuloDosLotes(item: ItemLinha): string {
  const ns = item.lotes.map((l) => l.n);
  return ns.length === 1 ? `Lote ${ns[0]}` : `Lotes ${Math.min(...ns)} a ${Math.max(...ns)}`;
}

/** "Ver mais eventos": quando o último chega, o botão some e o foco vai para o lote (não cai no corpo da página). */
async function verMais(n: number): Promise<void> {
  await verMaisEventos(n);
  const l = lojaHistorico.obter().lotes.find((x) => x.n === n);
  if (l && l.eventos.length >= l.totalEventos) document.querySelector<HTMLElement>(`[data-lote="${n}"]`)?.focus();
}

/**
 * Os eventos de um lote são desenhados quando o lote chega perto da janela ou, antes disso, na sua vez no preenchimento
 * aos poucos (`liberado`), e ficam desenhados: uma página de 50 lotes com 200 eventos cada seriam 10.000 linhas de uma vez,
 * e a primeira tela não pode esperar por elas. O cabeçalho do lote sempre está lá; enquanto isso, o espaço dos
 * eventos fica reservado, para a barra de rolagem não pular.
 */
function useQuandoPerto<T extends HTMLElement>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [perto, setPerto] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (perto || !el) return;
    const obs = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((e) => e.isIntersecting)) {
          setPerto(true);
          obs.disconnect();
        }
      },
      { rootMargin: '900px 0px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [perto]);
  return [ref, perto];
}

/** Quantos lotes têm os eventos desenhados a cada folga do navegador. */
const LOTES_POR_FOLGA = 3;

/** Altura reservada por evento enquanto o lote ainda não foi desenhado (uma linha de evento). */
const ALTURA_EVENTO_PX = 34;

function ItemDoTempo({ item, livro, filtro, lendo, liberado }: { item: ItemLinha; livro: LivroPorId; filtro: FiltroHistorico; lendo: number[]; liberado: boolean }) {
  const primeiro = item.lotes[item.lotes.length - 1]!; // o mais antigo do passo: a descrição de quem começou
  const eventos = eventosDoItem(item);
  const olha = filtroOlhaEventos(filtro);
  const unico = item.lotes.length === 1 ? item.lotes[0]! : null;
  const faltam = unico ? unico.totalEventos - unico.eventos.length : 0;
  const [lista, chegouPerto] = useQuandoPerto<HTMLUListElement>();
  const perto = chegouPerto || liberado;
  return (
    <li className="lote" tabIndex={-1} data-testid="lote" data-lote={item.chave} data-marca={item.marca ?? undefined} data-passo-agrupado={item.passoAgrupado ? 'sim' : undefined}>
      <header className="lote-cab">
        <h3 className="lote-titulo">
          <span className="lote-n">{rotuloDosLotes(item)}</span>
          {item.marca && (
            <span className={`selo selo-${item.marca}`} data-testid="marca-lote">
              {item.marca === 'refazer' ? 'Refazer' : 'Desfazer'}
            </span>
          )}
          <span className="lote-descricao">{primeiro.descricao}</span>
        </h3>
        <span className="suave lote-quando">
          {primeiro.autor} · {dataHora(primeiro.criadoEm)}
          {item.marca && ` · ${rotuloDoQueDesfaz(item)}`}
        </span>
        {item.passoAgrupado && (
          <span className="selo selo-pequeno" data-testid="passo-agrupado">
            {`um passo só: ${item.lotes.length} gravações seguidas, desfeitas juntas`}
          </span>
        )}
      </header>
      {unico && loteSemEventoDoFiltro(unico, filtro) && (
        <p className="suave lote-nota" role="note" data-testid="nota-ver-mais">
          Este lote entrou no filtro por um evento que ainda não está na lista. Use “Ver mais eventos” para chegar a ele.
        </p>
      )}
      <ul className="eventos-lote" ref={lista} style={perto ? undefined : { minHeight: eventos.length * ALTURA_EVENTO_PX }}>
        {perto &&
          eventos.map((e) => <Evento key={e.n} e={e} livro={livro} destaque={olha && eventoCorresponde(e, filtro)} />)}
      </ul>
      {unico && faltam > 0 && (
        <div className="lote-mais">
          <span className="suave" data-testid="eventos-mostrados">{`Mostrando ${unico.eventos.length} de ${unico.totalEventos} eventos.`}</span>
          <button type="button" className="botao" disabled={lendo.includes(unico.n)} onClick={() => void verMais(unico.n)}>
            Ver mais eventos
          </button>
        </div>
      )}
    </li>
  );
}

function ExportarRegistro() {
  const exportando = useLoja(lojaHistorico, (s) => s.exportando);
  const ativa = useLoja(lojaTarefa, (s) => s.ativa);
  const [formato, setFormato] = useState<'xlsx' | 'csv'>('xlsx');

  const exportar = async () => {
    const r = await exportarRegistro(formato);
    if (r === 'ok') mostrarAviso({ texto: 'Registro exportado.' });
    else if (r === 'cancelado') mostrarAviso({ texto: 'Exportação cancelada. Nada foi gravado.' });
    else mostrarAviso({ texto: r.erro });
  };

  return (
    <div className="linha exportar-registro" data-testid="exportar-registro">
      <label htmlFor="formato-registro">Formato</label>
      <select id="formato-registro" value={formato} disabled={exportando} onChange={(e) => setFormato(e.target.value as 'xlsx' | 'csv')}>
        <option value="xlsx">xlsx (planilha)</option>
        <option value="csv">csv (texto, com ponto e vírgula)</option>
      </select>
      <button type="button" className="botao" disabled={exportando || ativa !== null} onClick={() => void exportar()}>
        Exportar o registro
      </button>
      <Info texto={TEXTO_EXPORTAR} />
      {exportando && ativa && (
        <span role="status" className="suave" data-testid="progresso-exportar">
          {ativa.id === null ? `${ativa.rotulo}: aguardando o início…` : ativa.total === null ? `${ativa.rotulo}…` : `${ativa.rotulo}: ${ativa.feito} de ${ativa.total}`}
          <button type="button" className="botao botao-leve" disabled={ativa.id === null} onClick={() => void cancelarTarefa()}>
            Cancelar
          </button>
        </span>
      )}
    </div>
  );
}

/** Os nomes dos códigos, para as frases dos eventos; relido quando o livro muda (renomear). */
function useLivroPorId(): LivroPorId {
  const versao = useLoja(lojaAtualizacao, (s) => s.versao);
  const idProjeto = useLoja(lojaApp, (s) => s.projeto?.idProjeto ?? '');
  const [livro, setLivro] = useState<LivroPorId>(new Map());
  useEffect(() => {
    let vivo = true;
    const a = apiReal();
    if (!a?.livro?.obter) return;
    a.livro.obter().then(
      (r) => vivo && Array.isArray(r) && setLivro(new Map(r.map((c) => [c.id, { nome: c.nome }]))),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [idProjeto, versao]);
  return livro;
}

/** Seção "Linha do tempo" da aba Histórico: os lotes do registro, com filtros, "Carregar mais" e "Exportar o registro". */
export function LinhaDoTempo() {
  const { lotes, proximo, carregado, carregando, falhou, filtro, lendoEventos } = useLoja(lojaHistorico, (s) => s);
  const idProjeto = useLoja(lojaApp, (s) => s.projeto?.idProjeto ?? '');
  const pilha = useLoja(lojaApp, (s) => chaveDaPilha(s.pilha));
  const versao = useLoja(lojaAtualizacao, (s) => s.versao);
  const livro = useLivroPorId();
  const itens = useMemo(() => agruparLotes(lotes), [lotes]);

  // depois da primeira tela, o resto dos lotes se desenha aos poucos, nas folgas do navegador: o teclado precisa de todos os
  // botões de comentário no documento (um lote sem eventos desenhados faz o Tab pular da região desenhada para "Carregar mais")
  const [desenhados, setDesenhados] = useState(0);
  useEffect(() => {
    if (desenhados >= itens.length) return;
    const proximo = () => setDesenhados((d) => proximoLimiteDesenhado(d, itens.length, LOTES_POR_FOLGA));
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(proximo, { timeout: 200 });
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(proximo, 16);
    return () => clearTimeout(id);
  }, [desenhados, itens.length]);

  // a lista se lê ao abrir a aba, a cada "Atualizar" e quando algo é gravado ou desfeito (a pilha muda). Só a pilha
  // mudando, a página nova se junta ao que já estava na tela (Carregar mais e Ver mais abertos sobrevivem a um Ctrl+Z)
  const ultima = useRef<{ idProjeto: string; versao: number } | null>(null);
  useEffect(() => {
    const antes = ultima.current;
    ultima.current = { idProjeto, versao };
    void carregarHistorico({ manter: antes !== null && antes.idProjeto === idProjeto && antes.versao === versao });
  }, [idProjeto, versao, pilha]);
  useEffect(() => {
    void carregarAutores();
  }, [idProjeto, pilha]);

  return (
    <section className="linha-do-tempo" aria-labelledby="titulo-linha-do-tempo" data-testid="linha-do-tempo">
      <div className="linha">
        <h2 id="titulo-linha-do-tempo">Linha do tempo</h2>
        <Info texto="Tudo o que mudou no projeto, do mais recente ao mais antigo, em lotes: cada lote é uma ação sua (ou um desfazer, um refazer, uma restauração). Gravações seguidas de uma mesma anotação aparecem como um passo só, porque é assim que o Ctrl+Z as desfaz. Desfazer e Refazer aparecem marcados, com o lote que desfazem ou refazem. Com filtro de tipo ou de comentário, o evento que passou fica marcado “no filtro”; num lote grande ele pode estar atrás de “Ver mais eventos”. Clique num comentário para abrir a ficha dele." />
      </div>
      <FiltrosHistorico />
      <ExportarRegistro />
      {falhou && (
        <p role="alert" data-testid="historico-erro">
          Não foi possível ler o histórico. Tente de novo mais tarde.
        </p>
      )}
      {!carregado && !falhou && <p className="suave">Carregando…</p>}
      {carregado && itens.length === 0 && !falhou && (
        <p className="suave" data-testid="historico-vazio">
          Nenhum lote passa nos filtros.
        </p>
      )}
      {itens.length > 0 && (
        <ol className="lotes" data-testid="lotes">
          {itens.map((item, i) => (
            <ItemDoTempo key={item.chave} item={item} livro={livro} filtro={filtro} lendo={lendoEventos} liberado={i < desenhados} />
          ))}
        </ol>
      )}
      {proximo !== null && (
        <button type="button" className="botao" disabled={carregando} onClick={() => void carregarMais()} data-testid="carregar-mais">
          Carregar mais lotes
        </button>
      )}
    </section>
  );
}
