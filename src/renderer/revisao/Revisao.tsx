import { useEffect, useMemo, useState } from 'react';
import { ROTULO_ESTADO } from '../../compartilhado/rotulos';
import { chaveAlvo, type EstadoRevisao } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { Voltar } from '../componentes/Voltar';
import { lojaApp, lojaAtualizacao, mostrarAviso } from '../estado/app';
import { aplicarLote } from '../estado/lotes';
import { useLoja } from '../estado/loja';
import { MENSAGEM_SO_LEITURA } from '../estado/salvamentos';
import { Menu } from '../tabela/BarraFiltros';
import { descricaoDoLote, operacoesEmSelecao, AVISO_MUITAS_OPERACOES, LIMITE_OPERACOES } from '../tabela/edicao';
import { carregarTabela, linhaDoAlvo, lojaTabela } from '../tabela/lojaTabela';
import { Cartoes } from './Cartoes';
import { ListaRevisao } from './ListaRevisao';
import { RevisaoRapida } from './RevisaoRapida';
import { FaixaGrupos, PainelVerificar } from './PainelVerificar';
import { carregarGrupos, carregarRevisadosHoje, lojaRevisao, mudarBusca, mudarSoPendentes, refazerVista, selecionadosVisiveis } from './lojaRevisao';
import './revisao.css';

const ESTADOS = Object.keys(ROTULO_ESTADO) as EstadoRevisao[];

function MudarEstado() {
  const [estado, setEstado] = useState<EstadoRevisao>('confiavel');
  const vista = useLoja(lojaRevisao, (s) => s.vista);
  const selecionados = useLoja(lojaRevisao, (s) => s.selecionados);
  const n = useMemo(() => vista.filter((a) => selecionados.has(chaveAlvo(a))).length, [vista, selecionados]);
  const somenteLeitura = useLoja(lojaApp, (s) => s.projeto?.somenteLeitura ?? false);

  const aplicar = async (fechar: () => void) => {
    const alvos = selecionadosVisiveis();
    const linhas = lojaTabela.obter().linhas;
    const mapa = new Map(alvos.flatMap((a) => {
      const l = linhaDoAlvo(linhas, a);
      return l ? [[chaveAlvo(a), l] as const] : [];
    }));
    const operacoes = operacoesEmSelecao(alvos, { tipo: 'estado', valor: estado }, mapa);
    if (operacoes.length > LIMITE_OPERACOES) {
      mostrarAviso({ texto: AVISO_MUITAS_OPERACOES });
      return;
    }
    if (await aplicarLote(descricaoDoLote({ tipo: 'estado', valor: estado }, alvos), operacoes)) fechar();
  };

  return (
    <Menu rotulo="Mudar estado dos selecionados" testid="menu-mudar-estado" desligado={somenteLeitura} {...(somenteLeitura ? { dica: MENSAGEM_SO_LEITURA } : {})}>
      {(fechar) => (
        <>
          <div className="popover-cab">
            <strong>Mudar estado dos selecionados</strong>
            <Info texto="Vale para os comentários marcados que aparecem na lista agora e vira um passo só de desfazer (Ctrl+Z). Os comentários mudados continuam na lista até você apertar Atualizar." />
          </div>
          {n === 0 && <p className="suave">Marque comentários na caixa à esquerda de cada linha (Shift marca um intervalo).</p>}
          <fieldset className="campo acao-grupo" disabled={n === 0}>
            <legend>Novo estado</legend>
            <div className="linha">
              <select aria-label="Novo estado" value={estado} onChange={(e) => setEstado(e.target.value as EstadoRevisao)}>
                {ESTADOS.map((v) => (
                  <option key={v} value={v}>
                    {ROTULO_ESTADO[v]}
                  </option>
                ))}
              </select>
              <button type="button" className="botao botao-principal" onClick={() => void aplicar(fechar)}>
                Mudar estado de {n} {n === 1 ? 'comentário' : 'comentários'}
              </button>
            </div>
          </fieldset>
        </>
      )}
    </Menu>
  );
}

/** "N selecionados (M visíveis)": os escondidos por filtro continuam marcados, mas a ação não os alcança. */
function ContadorSelecao() {
  const vista = useLoja(lojaRevisao, (s) => s.vista);
  const selecionados = useLoja(lojaRevisao, (s) => s.selecionados);
  const total = selecionados.size;
  const visiveis = useMemo(() => vista.reduce((n, a) => n + (selecionados.has(chaveAlvo(a)) ? 1 : 0), 0), [vista, selecionados]);
  const f = (x: number) => x.toLocaleString('pt-BR');
  const rotulo = `${f(total)} ${total === 1 ? 'selecionado' : 'selecionados'}${visiveis !== total ? ` (${f(visiveis)} ${visiveis === 1 ? 'visível' : 'visíveis'})` : ''}`;
  return (
    <>
      <span className="suave" data-testid="contador-selecao-revisao">
        {rotulo}
      </span>
      <Info texto="Marque as linhas na caixa à esquerda: clique marca uma e Shift+clique marca um intervalo. A caixa do cabeçalho marca todas as linhas da lista." />
    </>
  );
}

export function Revisao() {
  const busca = useLoja(lojaRevisao, (s) => s.busca);
  const soPendentes = useLoja(lojaRevisao, (s) => s.soPendentes);
  const vista = useLoja(lojaRevisao, (s) => s.vista);
  const carregado = useLoja(lojaTabela, (s) => s.carregado);
  const falhou = useLoja(lojaTabela, (s) => s.falhou);
  const cargaDe = useLoja(lojaTabela, (s) => s.cargaDe);
  const versao = useLoja(lojaAtualizacao, (s) => s.versao);
  const idProjeto = useLoja(lojaApp, (s) => s.projeto?.idProjeto ?? '');

  // as linhas são as da Tabela mestre: carrega com a mesma função (não recarrega se já está carregado) e a cada "Atualizar"
  useEffect(() => {
    void carregarTabela(`${idProjeto}:${versao}`);
  }, [idProjeto, versao]);

  // uma carga nova (primeira vez, ou "Atualizar", mesmo feita na Tabela) refaz a vista; mudar um estado aqui não
  useEffect(() => {
    if (cargaDe === null || cargaDe === lojaRevisao.obter().vistaDe) return;
    refazerVista();
    void carregarGrupos();
    void carregarRevisadosHoje();
  }, [cargaDe]);

  return (
    <section className="tela-revisao" aria-labelledby="titulo-revisao">
      <div className="tabela-topo revisao-cab-tela">
        <Voltar />
        <h1 id="titulo-revisao">Revisão</h1>
        <input
          type="search"
          className="revisao-busca"
          aria-label="Buscar no texto ou no ID"
          placeholder="Buscar no texto ou no ID"
          value={busca}
          onChange={(e) => mudarBusca(e.target.value)}
        />
        <label className="revisao-so-pendentes">
          <input type="checkbox" checked={soPendentes} onChange={(e) => mudarSoPendentes(e.target.checked)} />
          Só pendentes
          <Info texto="Ligada, a lista esconde os comentários já revisados (Confiável, Não confiável ou Analisado). Desligue para ver todos os comentários dos grupos." />
        </label>
        <MudarEstado />
        <ContadorSelecao />
      </div>
      <div className="revisao-topo">
        <Cartoes />
        <FaixaGrupos />
        <PainelVerificar />
      </div>
      {!carregado && <p className="suave revisao-aviso">Carregando a lista…</p>}
      {falhou && (
        <p className="revisao-aviso" role="alert">
          Não foi possível carregar os comentários. Tente Atualizar.
        </p>
      )}
      {carregado && !falhou && vista.length === 0 && (
        <p className="suave revisao-aviso" data-testid="revisao-vazia">
          {soPendentes ? 'Nenhum comentário pendente nesta seleção. Desligue “Só pendentes” para ver os já revisados.' : 'Nenhum comentário nesta seleção.'}
        </p>
      )}
      <div className="revisao-corpo-lista">
        <ListaRevisao />
      </div>
      <RevisaoRapida />
    </section>
  );
}
