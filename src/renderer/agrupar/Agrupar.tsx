// Janela Agrupar (desenhos 7-agrupar e 8-agrupar-selecao; especificação 8.1): a edição do rascunho de um esquema de
// agrupamento. À esquerda, as categorias do livro (ListaCategorias); no centro, os grupos do rascunho (Grupos); embaixo,
// com categorias escolhidas, a barra de seleção (Criar grupo, Adicionar a, Fundir, Ver comentários, Limpar seleção).
// Tudo pode ser feito pelo mouse (arrastar) e pelo teclado (barra de seleção e menus).
//
// Os números são contados nos códigos originais, com o vídeo e o R17 do recorte e sem esquema (o rascunho é o esquema
// que está sendo montado): um índice do recorte sem esquema, o mesmo que as outras telas guardam. Nada aqui grava: o
// rascunho vive em `lojaAgrupar` (com as regras de quando ele acompanha o esquema ativo). Na Tarefa 9b: a barra do
// esquema no topo (seletor, desfazer no rascunho, simular, salvar, aplicar, comparar; `BarraEsquema`), o impacto do grupo
// em foco com o antes e depois do Painel (`Impacto`) e as sugestões de pares (`Sugestoes`) à direita, e a comparação de
// dois esquemas embaixo (`Comparar`).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CodigoLivro, Esquema } from '../../compartilhado/esquema';
import type { EsquemaSalvo } from '../../compartilhado/tipos';
import { linhasDaInterseccao } from '../analise/coocorrencia';
import { umaLinha } from '../graficos/texto';
import type { Indice } from '../analise/indice';
import type { Recorte } from '../analise/recorte';
import { indiceDe, type AnalisePronta } from '../analise/useAnalise';
import { DialogoConfirmar } from '../componentes/DialogoConfirmar';
import { Info } from '../componentes/Info';
import { aoRecarregarTudo, lojaApp } from '../estado/app';
import { useLoja } from '../estado/loja';
import { listarEsquemas } from '../estado/lotes';
import { Janela, ListaAbaixo } from '../lateral/Janela';
import type { ListaAberta } from '../lateral/modelo';
import { useListaAberta } from '../lateral/useListaAberta';
import type { Arraste } from './arrastar';
import { BarraEsquema } from './BarraEsquema';
import { Comparar } from './Comparar';
import { Grupos } from './Grupos';
import { Impacto } from './Impacto';
import { ListaCategorias } from './ListaCategorias';
import {
  abrirNome,
  adicionarAoGrupo,
  apagar,
  avisar,
  criarComCategorias,
  focarGrupo,
  juntar,
  limparSelecao,
  lojaAgrupar,
  renomear,
  selecionar,
  sincronizar,
  tirarCategorias,
  trocarModo,
} from './lojaAgrupar';
import { MenuGrupos } from './MenuGrupos';
import { linhasDaUniao, resumosDosGrupos, textoCategorias, textoComentarios, uniaoDosCodigos } from './modeloAgrupar';
import { Sugestoes } from './Sugestoes';
import './agrupar.css';

const INFO_JANELA =
  'Monte um esquema de agrupamento: junte categorias do livro em grupos. No modo Agrupar, o grupo vira uma supercategoria e as categorias continuam separadas dentro dele; no modo Fundir, as categorias do grupo viram uma categoria só. Arraste categorias da lista para um grupo ou para "Novo grupo", ou escolha-as (Ctrl ou Shift para várias) e use a barra de seleção. Os números são contados nos códigos originais, com o vídeo e o R17 do recorte. Este é um rascunho: nada é gravado até você salvar, e os códigos dos comentários nunca mudam. No topo, abra outro esquema, desfaça mudanças do rascunho, simule o rascunho nas outras telas, salve, aplique (modo administrador) ou compare esquemas; à direita, o impacto do grupo escolhido e sugestões de pares de categorias.';

const INFO_SELECAO =
  'As categorias escolhidas na lista e quantos comentários do recorte têm alguma delas, sem contar duas vezes. Criar grupo faz um grupo novo com elas (modo Agrupar); Fundir faz um grupo novo no modo Fundir (viram uma categoria só); Adicionar a põe todas num grupo que já existe (saem do grupo em que estavam). Ver comentários abre a lista abaixo.';

/** Ações do rascunho que pedem confirmação (mantidas com o "Desfazer no rascunho", decisão da Tarefa 9b). */
type Confirmacao = { tipo: 'apagar'; grupo: string } | { tipo: 'juntar'; destino: string; origem: string };

/** O que a lista de comentários abaixo mostra: a seleção (os códigos de quando se pediu), um grupo do rascunho ou um par sugerido. */
type SelecaoLista = { tipo: 'selecao'; codigos: string[] } | { tipo: 'grupo'; id: string } | { tipo: 'par'; a: string; b: string };

export function Agrupar() {
  return (
    <Janela titulo="Agrupar categorias" info={INFO_JANELA} testid="janela-agrupar" esquemaNaoSeAplica>
      {(a) => <AgruparPronto a={a} />}
    </Janela>
  );
}

const quadro = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

function AgruparPronto({ a }: { a: AnalisePronta }) {
  const idProjeto = useLoja(lojaApp, (s) => s.projeto?.idProjeto ?? '');
  const s = useLoja(lojaAgrupar, (x) => x);
  const { livro } = a;

  // o rascunho acompanha projeto, esquema ativo e livro (regras em lojaAgrupar); antes do primeiro desenho, para não piscar
  useLayoutEffect(() => {
    sincronizar(idProjeto, a.esquemaAtivo, livro);
  }, [idProjeto, a.esquemaAtivo, livro]);

  // o recorte do usuário (vídeo e R17), sem esquema: os números são dos códigos originais
  const video = a.recorte.video;
  const comR17 = a.recorte.comR17;
  const recorte = useMemo<Recorte>(() => ({ video, comR17, esquema: null, simulacao: false }), [video, comR17]);
  const ix = useMemo(() => indiceDe(a.linhas, a.codigos, recorte), [a.linhas, a.codigos, recorte]);

  if (!s.rascunho || s.projeto !== idProjeto) {
    return (
      <p className="suave" role="status">
        Preparando o rascunho…
      </p>
    );
  }
  return <Edicao a={a} ix={ix} livro={livro} ativo={a.esquemaAtivo} />;
}

function Edicao({ a, ix, livro, ativo }: { a: AnalisePronta; ix: Indice; livro: CodigoLivro[]; ativo: Esquema | null }) {
  const s = useLoja(lojaAgrupar, (x) => x);
  const rascunho = s.rascunho!;
  const resumos = useMemo(() => resumosDosGrupos(ix, livro, rascunho), [ix, livro, rascunho]);
  const uniaoSelecao = useMemo(() => uniaoDosCodigos(ix, s.selecao), [ix, s.selecao]);
  const [confirmar, setConfirmar] = useState<Confirmacao | null>(null);
  const [comparando, setComparando] = useState(false);

  // os esquemas salvos (o proposto entre eles), relidos ao abrir a janela, depois de salvar ou apagar e depois de restaurar
  const [salvos, setSalvos] = useState<EsquemaSalvo[] | null>([]);
  const leitura = useRef(0);
  const lerSalvos = useCallback(() => {
    const n = ++leitura.current;
    void listarEsquemas().then((r) => {
      if (n === leitura.current) setSalvos(r);
    });
  }, []);
  useEffect(() => lerSalvos(), [lerSalvos]);
  // uma restauração (backup ou ponto) troca a tabela de esquemas salvos: o seletor relê a lista (a loja confere o vínculo)
  useEffect(() => aoRecarregarTudo(lerSalvos), [lerSalvos]);

  // antes e depois, no painel: o recorte do usuário com o esquema ativo e com o rascunho
  const { video, comR17 } = ix.recorte;
  const ixAntes = useMemo(() => indiceDe(a.linhas, a.codigos, { video, comR17, esquema: ativo, simulacao: false }), [a.linhas, a.codigos, video, comR17, ativo]);
  const ixDepois = useMemo(() => indiceDe(a.linhas, a.codigos, { video, comR17, esquema: rascunho, simulacao: true }), [a.linhas, a.codigos, video, comR17, rascunho]);

  // elementos que recebem o foco depois de uma ação (o cartão de um grupo, "Novo grupo", a lista)
  const cartoes = useRef(new Map<string | null, HTMLElement>());
  const lista = useRef<HTMLDivElement | null>(null);
  const registrarCartao = useCallback((grupo: string | null, el: HTMLElement | null) => {
    if (el) cartoes.current.set(grupo, el);
    else cartoes.current.delete(grupo);
  }, []);
  const registrarLista = useCallback((el: HTMLDivElement | null) => {
    lista.current = el;
  }, []);
  // o foco espera um quadro (o cartão novo já está na tela); um pedido mais novo cancela o que ainda espera, e o cartão
  // de um grupo que sumiu nesse meio-tempo não manda o foco para "Novo grupo" (o foco fica onde a ação seguinte o pôs)
  const geracaoFoco = useRef(0);
  const focarCartao = useCallback(async (grupo: string | null) => {
    const n = ++geracaoFoco.current;
    await quadro();
    if (n !== geracaoFoco.current) return;
    const el = cartoes.current.get(grupo);
    el?.focus();
    el?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const focarLista = useCallback(async () => {
    const n = ++geracaoFoco.current;
    await quadro();
    if (n !== geracaoFoco.current) return;
    lista.current?.querySelector<HTMLElement>('[role=option][tabindex="0"]')?.focus();
  }, []);

  // a lista de comentários de um grupo segue o rascunho (o grupo mudou, a lista muda; o grupo saiu, ela fecha)
  const resolver = useCallback(
    (x: Indice, sel: SelecaoLista): ListaAberta | null => {
      if (sel.tipo === 'par') {
        const linhas = linhasDaInterseccao(x, `cat:${sel.a}`, `cat:${sel.b}`);
        const nome = (c: string) => umaLinha(livro.find((y) => y.id === c)?.nome ?? c);
        return linhas.length === 0 ? null : { titulo: `Comentários com ${nome(sel.a)} e ${nome(sel.b)}`, linhas };
      }
      if (sel.tipo === 'selecao') {
        const linhas = linhasDaUniao(x, sel.codigos);
        return linhas.length === 0 ? null : { titulo: `Comentários de ${textoCategorias(sel.codigos.length)} escolhidas`, linhas };
      }
      const g = rascunho.grupos.find((y) => y.id === sel.id);
      if (!g) return null;
      const linhas = linhasDaUniao(x, g.codigos);
      return linhas.length === 0 ? null : { titulo: `Comentários do grupo ${umaLinha(g.nome)}`, linhas };
    },
    [rascunho, livro],
  );
  const aberta = useListaAberta<SelecaoLista>(ix, resolver);

  const nomeDe = useCallback((codigo: string) => livro.find((c) => c.id === codigo)?.nome ?? codigo, [livro]);

  const soltar = (grupo: string | null, arr: Arraste) => {
    if (grupo === null) {
      const novo = criarComCategorias(livro, 'agrupar', arr.codigos);
      // as categorias arrastadas que estavam escolhidas saem da seleção (como pela barra)
      if (novo) selecionar(s.selecao.filter((c) => !arr.codigos.includes(c)), null);
      return;
    }
    if (arr.de === grupo) return;
    if (adicionarAoGrupo(livro, grupo, arr.codigos)) selecionar(lojaAgrupar.obter().selecao.filter((c) => !arr.codigos.includes(c)), null);
  };

  const criar = (modo: 'agrupar' | 'fundir') => {
    criarComCategorias(livro, modo);
  };

  const adicionar = (grupo: string) => {
    if (adicionarAoGrupo(livro, grupo)) void focarCartao(grupo);
  };

  const novoGrupo = () => {
    if (s.selecao.length > 0) criar('agrupar');
    else avisar('Escolha categorias na lista (ou arraste-as para "Novo grupo") para criar um grupo.');
  };

  const tirar = (grupo: string, codigo: string) => {
    const g = rascunho.grupos.find((x) => x.id === grupo);
    const ultimo = g !== undefined && g.codigos.length === 1;
    if (tirarCategorias([codigo], nomeDe)) void focarCartao(ultimo ? null : grupo);
  };

  const confirmarAcao = () => {
    if (!confirmar) return;
    if (confirmar.tipo === 'apagar') {
      // o foco vai para o cartão seguinte (na ordem da tela), ou para "Novo grupo" se era o último
      const i = rascunho.grupos.findIndex((g) => g.id === confirmar.grupo);
      apagar(confirmar.grupo);
      void focarCartao(rascunho.grupos[i + 1]?.id ?? null);
    } else {
      juntar(livro, confirmar.destino, confirmar.origem);
      void focarCartao(confirmar.destino);
    }
    setConfirmar(null);
  };

  const nomeGrupo = (id: string) => umaLinha(rascunho.grupos.find((g) => g.id === id)?.nome ?? '');
  const textoConfirmar = (c: Confirmacao): { titulo: string; botao: string; texto: string } =>
    c.tipo === 'apagar'
      ? { titulo: `Apagar o grupo ${nomeGrupo(c.grupo)}?`, botao: 'Apagar grupo', texto: 'As categorias dele voltam para fora de grupo. "Desfazer no rascunho" traz o grupo de volta.' }
      : {
          titulo: `Juntar o grupo ${nomeGrupo(c.origem)} a ${nomeGrupo(c.destino)}?`,
          botao: 'Juntar',
          texto: `As categorias de "${nomeGrupo(c.origem)}" entram em "${nomeGrupo(c.destino)}", que fica com o nome e o modo dele; o grupo "${nomeGrupo(c.origem)}" sai. "Desfazer no rascunho" separa os dois de novo.`,
        };

  return (
    <div className="agrupar" data-testid="agrupar">
      <BarraEsquema
        livro={livro}
        ativo={ativo}
        salvos={salvos}
        aoMudarSalvos={lerSalvos}
        comparando={comparando}
        aoComparar={() => setComparando((c) => !c)}
        aoRecomecar={() => void focarLista()}
      />
      <p className="agrupar-mensagem" role="status" data-testid="agrupar-mensagem">
        {/* a chave pelo número da mensagem: a mesma frase de novo é anunciada de novo */}
        {s.mensagem && !s.mensagem.alerta ? <span key={s.mensagem.n}>{s.mensagem.texto}</span> : null}
      </p>
      <p className="agrupar-mensagem agrupar-alerta" role="alert" data-testid="agrupar-alerta">
        {s.mensagem?.alerta ? <span key={s.mensagem.n}>{s.mensagem.texto}</span> : null}
      </p>

      <div className="agrupar-corpo">
        <ListaCategorias
          ix={ix}
          livro={livro}
          rascunho={rascunho}
          selecao={s.selecao}
          ancora={s.ancora}
          aoSelecionar={selecionar}
          aoTirar={(codigos) => {
            tirarCategorias(codigos, nomeDe);
          }}
          registrar={registrarLista}
        />
        <Grupos
          resumos={resumos}
          foco={s.foco}
          renomeando={s.renomeando}
          registrar={registrarCartao}
          aoRenomear={(g, n) => renomear(livro, g, n)}
          aoAbrirNome={abrirNome}
          aoMudarModo={trocarModo}
          aoSoltar={soltar}
          aoTirar={tirar}
          aoJuntar={(destino, origem) => setConfirmar({ tipo: 'juntar', destino, origem })}
          aoApagar={(grupo) => setConfirmar({ tipo: 'apagar', grupo })}
          aoVer={(grupo) => aberta.abrir({ tipo: 'grupo', id: grupo })}
          aoFocar={focarGrupo}
          aoDevolverFoco={(g) => void focarCartao(g)}
          aoNovoGrupo={novoGrupo}
        />
        <div className="agrupar-direita">
          <Impacto ix={ix} ixAntes={ixAntes} ixDepois={ixDepois} livro={livro} rascunho={rascunho} ativo={ativo} foco={s.foco} aoVer={(grupo) => aberta.abrir({ tipo: 'grupo', id: grupo })} />
          <Sugestoes
            ix={ix}
            rascunho={rascunho}
            aoVer={(x, y) => aberta.abrir({ tipo: 'par', a: x, b: y })}
            aoCriar={(x, y) => {
              // como pela barra de seleção: o nome do grupo novo já abre, com o foco
              criarComCategorias(livro, 'agrupar', [x, y]);
            }}
          />
        </div>
      </div>

      {comparando && (
        <Comparar
          linhas={a.linhas}
          codigos={a.codigos}
          video={video}
          comR17={comR17}
          livro={livro}
          rascunho={rascunho}
          ativo={ativo}
          salvos={salvos}
          aoFechar={() => {
            setComparando(false);
            requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="barra-esquema"] button[aria-pressed]')?.focus());
          }}
        />
      )}

      {aberta.lista && aberta.alvos && <ListaAbaixo titulo={aberta.lista.titulo} alvos={aberta.alvos} aoFechar={aberta.fechar} />}

      {s.selecao.length > 0 && (
        <div className="agrupar-selecao" role="group" aria-label="Categorias escolhidas" data-testid="barra-selecao">
          <strong data-testid="selecao-n">{textoCategorias(s.selecao.length)} {s.selecao.length === 1 ? 'escolhida' : 'escolhidas'}</strong>
          <span data-testid="selecao-uniao">{textoComentarios(uniaoSelecao.comentarios)}, sem contar duas vezes</span>
          <button type="button" className="botao" onClick={() => criar('agrupar')}>
            <span aria-hidden="true">+ </span>Criar grupo
          </button>
          <MenuGrupos rotulo="Adicionar a" titulo="Adicionar as categorias escolhidas ao grupo" opcoes={rascunho.grupos.map((g) => ({ id: g.id, nome: g.nome }))} aoEscolher={adicionar} acima testid="menu-adicionar" />
          <button type="button" className="botao" onClick={() => criar('fundir')}>
            Fundir
          </button>
          <button type="button" className="botao" onClick={() => aberta.abrir({ tipo: 'selecao', codigos: [...s.selecao] })} disabled={uniaoSelecao.comentarios === 0}>
            Ver comentários
          </button>
          <button
            type="button"
            className="botao botao-leve"
            onClick={() => {
              limparSelecao();
              void focarLista();
            }}
          >
            <span aria-hidden="true">× </span>Limpar seleção
          </button>
          <Info texto={INFO_SELECAO} />
        </div>
      )}

      {confirmar && (
        <DialogoConfirmar titulo={textoConfirmar(confirmar).titulo} confirmar={textoConfirmar(confirmar).botao} aoConfirmar={confirmarAcao} aoCancelar={() => setConfirmar(null)}>
          <p>{textoConfirmar(confirmar).texto}</p>
        </DialogoConfirmar>
      )}
    </div>
  );
}
