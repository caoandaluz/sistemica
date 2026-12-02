// Janela Atores (desenho 8): pessoas, partidos e governos citados nos comentários, agrupados por país, com a contagem
// por vídeo e os temas ligados a cada um. País e tipo podem ser corrigidos aqui: cada ator mostra a marca "sugestão"
// (vem da lista embutida no programa) ou "corrigido" (o pesquisador mexeu), e "Voltar à sugestão" desfaz a correção. A
// gravação passa pelo caminho único de lotes (`classificarAtor`): um passo de desfazer, com aviso e releitura dos atores.
// Uma sugestão nunca passa por cima de uma correção (regra do principal ao abrir o projeto). Só leitura: os botões de
// editar ficam desligados, com o motivo escrito. Nomes de ator e de país só entram como nó de texto.
import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { AtorInfo, TipoAtor, VideoId } from '../../compartilhado/tipos';
import type { Indice } from '../analise/indice';
import { chaveDoRecorte } from '../analise/useAnalise';
import { Info } from '../componentes/Info';
import { lojaApp } from '../estado/app';
import { classificarAtor } from '../estado/lotes';
import { useLoja } from '../estado/loja';
import { lojaNavegacao } from '../estado/navegacao';
import { comentarios, milhar } from '../graficos/apoio';
import { Quadro } from '../graficos/Quadro';
import '../graficos/tabelas-graficos.css';
import { Janela, ListaAbaixo } from './Janela';
import {
  acaoDeVolta,
  colunasDeVideos,
  edicaoDeAtor,
  grupoDePaises,
  listaDeAtores,
  motivoConfirmarDesligado,
  paisesEmUso,
  pedidoDeConfirmacao,
  tabelaDeAtores,
  TIPOS_DE_ATOR,
  type GrupoDePais,
  type LinhaAtor,
  type SelecaoAtores,
} from './modelo';
import { useListaAberta } from './useListaAberta';

const INFO_JANELA =
  'Pessoas, partidos e governos citados nos comentários, agrupados pelo país a que pertencem, com quantos comentários citam cada um em cada vídeo e os temas mais ligados. Cada ator traz a marca "sugestão" (país e tipo propostos pelo programa) ou "corrigido" (você mudou). Use Editar para corrigir o país e o tipo; "Voltar à sugestão" desfaz a correção. Clique num número para ver os comentários.';

const INFO_QUADRO =
  'Cada país soma os comentários dos seus atores, contando cada comentário uma vez. Os temas ligados são as categorias mais frequentes nos comentários que citam o ator. Atores sem país ficam em "Sem país", no fim. Só aparecem os atores citados no recorte atual. Exporta em xlsx e csv, com o recorte no título e no rodapé do arquivo.';

const INFO_EDICAO =
  'País é texto livre, com o nome em português (por exemplo Brasil, Argentina, Internacional); os países já usados aparecem como sugestão ao digitar. Salvar é um passo que Ctrl+Z desfaz. "Confirmar sugestão" mantém o país e o tipo propostos e os marca como seus, para que uma versão futura do programa não os mude. "Voltar à sugestão" apaga a sua correção e volta ao que o programa propôs; para um ator que o programa não conhece, o botão se chama "Limpar classificação" e deixa o ator sem país nem tipo.';

type PropsForm = {
  ator: LinhaAtor;
  idLista: string;
  salvando: boolean;
  aoSalvar: (pedido: { ator: string; pais: string; tipo: TipoAtor }) => void;
  aoVoltar: () => void;
  aoCancelar: () => void;
};

function FormDoAtor({ ator, idLista, salvando, aoSalvar, aoVoltar, aoCancelar }: PropsForm) {
  const [pais, setPais] = useState(ator.paisEscrito);
  const [tipo, setTipo] = useState<TipoAtor>(ator.tipo);
  const campo = useRef<HTMLInputElement>(null);
  const idPais = useId();
  const idTipo = useId();
  const idErro = useId();
  const idMotivo = useId();
  const edicao = edicaoDeAtor(ator.ator, { pais: ator.paisEscrito, tipo: ator.tipo }, { pais, tipo });
  const confirmacao = pedidoDeConfirmacao(ator);
  const motivoConfirmar = confirmacao ? motivoConfirmarDesligado({ salvando, mexido: edicao.pode }) : null;
  const volta = acaoDeVolta(ator);
  useEffect(() => campo.current?.focus(), []);

  const aoEnviar = (e: FormEvent) => {
    e.preventDefault();
    if (edicao.pedido && !salvando) aoSalvar(edicao.pedido);
  };
  const aoTeclar = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    // o Esc é do formulário: fecha só ele (a lista de comentários aberta não fecha junto)
    e.preventDefault();
    aoCancelar();
  };
  return (
    <form className="atores-form" onSubmit={aoEnviar} onKeyDown={aoTeclar} aria-label={`Corrigir ${ator.ator}`} data-testid="atores-form">
      <span className="atores-form-nome">
        {ator.ator} <Info texto={INFO_EDICAO} />
      </span>
      <span className="atores-form-campo">
        <label htmlFor={idPais}>País</label>
        <input
          id={idPais}
          ref={campo}
          type="text"
          list={idLista}
          value={pais}
          autoComplete="off"
          aria-invalid={edicao.erro !== null}
          aria-describedby={edicao.erro ? idErro : undefined}
          onChange={(e) => setPais(e.target.value)}
        />
      </span>
      <span className="atores-form-campo">
        <label htmlFor={idTipo}>Tipo</label>
        <select id={idTipo} value={tipo} onChange={(e) => setTipo(e.target.value as TipoAtor)}>
          {TIPOS_DE_ATOR.map((t) => (
            <option key={t.valor} value={t.valor}>
              {t.rotulo}
            </option>
          ))}
        </select>
      </span>
      <button type="submit" className="botao" disabled={!edicao.pode || salvando}>
        Salvar
      </button>
      {confirmacao && (
        <button
          type="button"
          className="botao"
          disabled={motivoConfirmar !== null}
          aria-describedby={motivoConfirmar ? idMotivo : undefined}
          onClick={() => aoSalvar(confirmacao)}
        >
          Confirmar sugestão
        </button>
      )}
      {motivoConfirmar && (
        <span id={idMotivo} className="atores-form-motivo suave">
          {motivoConfirmar}
        </span>
      )}
      {volta && (
        <button type="button" className="botao" disabled={salvando} onClick={aoVoltar}>
          {volta}
        </button>
      )}
      <button type="button" className="botao botao-leve" onClick={aoCancelar}>
        Cancelar
      </button>
      <span id={idErro} className="atores-form-erro" role="alert">
        {edicao.erro}
      </span>
    </form>
  );
}

type PropsPronto = { ix: Indice; info: readonly AtorInfo[] };

function AtoresPronto({ ix, info }: PropsPronto) {
  const grupos = useMemo(() => grupoDePaises(ix, info), [ix, info]);
  const paises = useMemo(() => paisesEmUso(info), [info]);
  const colunas = useMemo(() => colunasDeVideos(ix), [ix]);
  const resolver = useCallback((i: Indice, sel: SelecaoAtores) => listaDeAtores(i, info, sel), [info]);
  const { sel, abrir, fechar, lista, alvos } = useListaAberta<SelecaoAtores>(ix, resolver);

  const projeto = useLoja(lojaApp, (s) => s.projeto);
  const somenteLeitura = projeto?.somenteLeitura ?? false;
  const motivoLeitura = projeto?.motivo ? `: ${projeto.motivo}` : '';
  const idLeitura = useId();
  const idLista = useId();

  const [editando, setEditando] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [devolverFoco, setDevolverFoco] = useState<string | null>(null);
  const botoes = useRef(new Map<string, HTMLButtonElement>());
  const linhas = useRef(new Map<string, HTMLTableRowElement>());

  // o Painel pode abrir a janela já com um ator escolhido (`foco` do destino): rola até ele, destaca e leva o foco
  const foco = useLoja(lojaNavegacao, (s) => s.atual.foco);
  const focoFeito = useRef<string | undefined>(undefined);
  const [destacado, setDestacado] = useState<string | null>(null);
  useEffect(() => {
    if (!foco || focoFeito.current === foco) return;
    const el = linhas.current.get(foco);
    if (!el) return;
    focoFeito.current = foco;
    el.scrollIntoView?.({ block: 'center' });
    el.focus();
    setDestacado(foco);
  }, [foco, grupos]);

  // depois de salvar ou cancelar, o foco volta ao botão Editar do ator (a linha pode ter mudado de país)
  useEffect(() => {
    if (devolverFoco === null || editando !== null) return;
    botoes.current.get(devolverFoco)?.focus();
    setDevolverFoco(null);
  }, [devolverFoco, editando, grupos]);

  // o ator em edição saiu do recorte (outro vídeo, por exemplo): o formulário fecha
  useEffect(() => {
    if (editando !== null && !grupos.some((g) => g.atores.some((a) => a.ator === editando))) setEditando(null);
  }, [editando, grupos]);

  const fecharForm = (ator: string) => {
    setEditando(null);
    setDevolverFoco(ator);
  };
  const gravar = async (ator: string, pedido: Parameters<typeof classificarAtor>[0]) => {
    setSalvando(true);
    try {
      const r = await classificarAtor(pedido);
      if (r !== 'falhou') fecharForm(ator);
    } finally {
      setSalvando(false);
    }
  };

  const celulas = (rotulo: string, n: { L: number; E: number; total: number }, escolher: (video: VideoId | null) => void) =>
    colunas.map((c) => {
      const v = c.video === 'L' ? n.L : c.video === 'E' ? n.E : n.total;
      return (
        <td key={c.rotulo} className="tg-num">
          {v > 0 ? (
            <button type="button" className="tg-celula" aria-label={`${rotulo}, ${c.rotulo}: ${comentarios(v)}`} onClick={() => escolher(c.video)}>
              {milhar(v)}
            </button>
          ) : (
            <span className="tg-celula tg-celula-fixa">{milhar(v)}</span>
          )}
        </td>
      );
    });

  const aoEscolherPais = (g: GrupoDePais, video: VideoId | null) => abrir({ alvo: { tipo: 'pais', nome: g.semPais ? '' : g.pais }, video });
  const nColunas = 4 + colunas.length + 1;

  return (
    <>
      <Quadro
        titulo="Atores por país"
        info={INFO_QUADRO}
        nomeArquivo="Atores - por pais"
        png={false}
        tabela={() => tabelaDeAtores(ix, grupos)}
        recorte={ix.recorte}
        chaveErro={chaveDoRecorte(ix.recorte)}
      >
        {somenteLeitura && (
          <p id={idLeitura} className="suave" role="status" data-testid="atores-so-leitura">
            Edição desligada: o projeto está aberto só para leitura{motivoLeitura}
          </p>
        )}
        <datalist id={idLista}>
          {paises.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        {grupos.length === 0 ? (
          <p className="suave" data-testid="atores-vazio">
            Nenhum ator citado neste recorte.
          </p>
        ) : (
          <div className="tg-rolagem atores-rolagem" role="region" aria-label="Tabela: atores por país" tabIndex={0}>
            <table className="tg-tabela" data-testid="atores-tabela">
              <thead>
                <tr>
                  <th scope="col">País e ator</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Classificação</th>
                  {colunas.map((c) => (
                    <th key={c.rotulo} scope="col" className="tg-num">
                      {c.rotulo}
                    </th>
                  ))}
                  <th scope="col">Temas ligados</th>
                  <th scope="col">Edição</th>
                </tr>
              </thead>
              <tbody>
                {grupos.map((g) => (
                  <Fragment key={g.semPais ? '\u0000sem-pais' : g.pais}>
                    <tr className="tg-pais" data-testid="atores-pais" data-pais={g.pais}>
                      <th scope="row" className="tg-nome">
                        <button type="button" className="tg-linha" title={g.pais} aria-label={`Ver os comentários do país ${g.pais}`} onClick={() => aoEscolherPais(g, null)}>
                          {g.pais}
                        </button>
                      </th>
                      <td />
                      <td />
                      {celulas(`País ${g.pais}`, g, (v) => aoEscolherPais(g, v))}
                      <td />
                      <td />
                    </tr>
                    {g.atores.map((a) => (
                      <Fragment key={a.ator}>
                        <tr
                          className="tg-ator"
                          data-testid="atores-ator"
                          data-ator={a.ator}
                          data-marca={a.marca}
                          ref={(el) => {
                            if (el) linhas.current.set(a.ator, el);
                            else linhas.current.delete(a.ator);
                          }}
                          tabIndex={-1}
                          aria-current={destacado === a.ator ? 'true' : undefined}
                        >
                          <th scope="row" className="tg-nome">
                            <button
                              type="button"
                              className="tg-linha"
                              title={a.ator}
                              aria-label={`Ver os comentários do ator ${a.ator}`}
                              onClick={() => abrir({ alvo: { tipo: 'ator', nome: a.ator }, video: null })}
                            >
                              {a.ator}
                            </button>
                            {destacado === a.ator && <span className="suave atores-escolhido"> (escolhido no Painel)</span>}
                          </th>
                          <td>{a.rotuloTipo}</td>
                          <td>
                            <span className="atores-marca" data-marca={a.marca}>
                              {a.marca}
                            </span>
                          </td>
                          {celulas(a.ator, a, (v) => abrir({ alvo: { tipo: 'ator', nome: a.ator }, video: v }))}
                          <td className="tg-temas">
                            {a.temas
                              .slice(0, 3)
                              .map((t) => `${t.nome} (${milhar(t.n)})`)
                              .join(', ')}
                            {a.temas.length > 3 && (
                              <span title={a.temas.map((t) => `${t.nome} (${milhar(t.n)})`).join(', ')}> e mais {a.temas.length - 3}</span>
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="botao botao-leve"
                              ref={(el) => {
                                if (el) botoes.current.set(a.ator, el);
                                else botoes.current.delete(a.ator);
                              }}
                              disabled={somenteLeitura}
                              aria-label={`Editar país e tipo de ${a.ator}`}
                              aria-describedby={somenteLeitura ? idLeitura : undefined}
                              title={somenteLeitura ? `Edição desligada: o projeto está aberto só para leitura${motivoLeitura}` : undefined}
                              aria-expanded={editando === a.ator}
                              onClick={() => setEditando(editando === a.ator ? null : a.ator)}
                            >
                              Editar
                            </button>
                          </td>
                        </tr>
                        {editando === a.ator && !somenteLeitura && (
                          <tr className="atores-edicao">
                            <td colSpan={nColunas}>
                              <FormDoAtor
                                ator={a}
                                idLista={idLista}
                                salvando={salvando}
                                aoSalvar={(pedido) => void gravar(a.ator, pedido)}
                                aoVoltar={() => void gravar(a.ator, { ator: a.ator, limpar: true })}
                                aoCancelar={() => fecharForm(a.ator)}
                              />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Quadro>
      {lista && alvos && sel && <ListaAbaixo titulo={lista.titulo} alvos={alvos} aoFechar={fechar} />}
    </>
  );
}

export function Atores() {
  return (
    <Janela titulo="Atores citados" info={INFO_JANELA} testid="janela-atores">
      {(a) => <AtoresPronto ix={a.indice} info={a.atores} />}
    </Janela>
  );
}
