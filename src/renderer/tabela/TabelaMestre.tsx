import { useCallback, useEffect, useMemo, useState } from 'react';
import { ROTULO_ESTADO, ROTULO_POSICAO } from '../../compartilhado/rotulos';
import type { Alvo, ColunaId, EstadoRevisao, Posicao } from '../../compartilhado/tipos';
import { Voltar } from '../componentes/Voltar';
import { Info } from '../componentes/Info';
import { Progresso } from '../componentes/Progresso';
import { ROTULOS_TRABALHO } from '../../compartilhado/rotulos-trabalho';
import { FormularioPlanilha } from '../importar/FormularioPlanilha';
import { focarSeOFocoSumiu } from '../importar/exportar';

import { lojaApp, lojaAtualizacao, mostrarAviso } from '../estado/app';
import { definirFila } from '../estado/fila';
import { useLoja } from '../estado/loja';
import { ir } from '../estado/navegacao';
import { AcoesSelecionados } from './AcoesSelecionados';
import { BarraFiltros, Menu } from './BarraFiltros';
import { Detalhes } from './Detalhes';
import { EditorCodigosCelula, EditorEscolha } from './EditorEscolha';
import { descricaoDoLote, operacoesDeCodigos } from './edicao';
import { FiltroColuna } from './FiltroColuna';
import { COLUNAS_EDITAVEIS, Grade, montarColunas, type Ativa, type Edicao } from './Grade';
import { LocalizarSubstituir } from './LocalizarSubstituir';
import { localizarEmTudo } from './localizar';
import { aplicarLote } from '../estado/lotes';
import { carregarTabela, linhaDoAlvo, lojaTabela } from './lojaTabela';

const OPCOES_ESTADO = (Object.keys(ROTULO_ESTADO) as EstadoRevisao[]).map((valor) => ({ valor, rotulo: ROTULO_ESTADO[valor] }));
const OPCOES_POSICAO = (Object.keys(ROTULO_POSICAO) as Posicao[]).map((valor) => ({ valor, rotulo: ROTULO_POSICAO[valor] }));

export function TabelaMestre() {
  const linhas = useLoja(lojaTabela, (s) => s.linhas);
  const vista = useLoja(lojaTabela, (s) => s.vista);
  const filtro = useLoja(lojaTabela, (s) => s.filtro);
  const ordem = useLoja(lojaTabela, (s) => s.ordem);
  const colunasVisiveis = useLoja(lojaTabela, (s) => s.colunasVisiveis);
  const congeladas = useLoja(lojaTabela, (s) => s.congeladas);
  const selecionados = useLoja(lojaTabela, (s) => s.selecionados);
  const codigos = useLoja(lojaTabela, (s) => s.codigos);
  const carregado = useLoja(lojaTabela, (s) => s.carregado);
  const falhou = useLoja(lojaTabela, (s) => s.falhou);
  const versao = useLoja(lojaAtualizacao, (s) => s.versao);
  const idProjeto = useLoja(lojaApp, (s) => s.projeto?.idProjeto ?? '');
  const modoAdministrador = useLoja(lojaApp, (s) => s.preferencias?.modoAdministrador ?? false);

  const [ativa, setAtiva] = useState<Ativa>(null);
  const [editando, setEditando] = useState<(Edicao & { ancora: HTMLElement }) | null>(null);
  const [funil, setFunil] = useState<{ coluna: ColunaId; ancora: HTMLElement } | null>(null);
  const [detalhe, setDetalhe] = useState<Alvo | null>(null);
  const [termo, setTermo] = useState('');
  const [posicaoAchado, setPosicaoAchado] = useState(0);
  const [janela, setJanela] = useState({ primeira: 0, ultima: 0 });

  // carrega na primeira vez e a cada "Atualizar" (que reaplica filtro e ordem); voltar à aba não recarrega
  useEffect(() => {
    void carregarTabela(`${idProjeto}:${versao}`);
  }, [idProjeto, versao]);

  const idsDaGrade = useMemo(() => montarColunas(colunasVisiveis, congeladas).colunas.map((c) => c.id), [colunasVisiveis, congeladas]);

  // a busca olha a vista atual; as linhas editadas aparecem no lugar em que estão
  const achados = useMemo(() => {
    const ls = vista.map((a) => linhaDoAlvo(linhas, a)).filter((l) => l !== undefined);
    return localizarEmTudo(ls, termo, codigos, idsDaGrade);
  }, [vista, linhas, termo, codigos, idsDaGrade]);
  const conjuntoAchados = useMemo(() => new Set(achados.map((a) => `${a.indice}:${a.coluna}`)), [achados]);
  const achadoAtual = achados.length > 0 ? achados[Math.min(posicaoAchado, achados.length - 1)]! : null;

  useEffect(() => setPosicaoAchado(0), [termo]);

  const proximoAchado = useCallback(
    (sentido: 1 | -1) => {
      if (achados.length === 0) return;
      const n = (posicaoAchado + sentido + achados.length) % achados.length;
      setPosicaoAchado(n);
      const a = achados[n]!;
      const c = Math.max(0, idsDaGrade.indexOf(a.coluna));
      setAtiva({ i: a.indice, c });
    },
    [achados, posicaoAchado, idsDaGrade],
  );

  // a Ficha anda pela ordem que a Tabela tem na hora em que a Ficha é aberta
  const abrirFicha = useCallback((alvo: Alvo) => {
    definirFila('tabela', lojaTabela.obter().vista);
    ir({ aba: 'ficha', alvo });
  }, []);
  const fecharFunil = useCallback(() => setFunil(null), []);
  const fecharDetalhe = useCallback(() => setDetalhe(null), []);
  const aoVisiveis = useCallback((primeira: number, ultima: number) => setJanela((j) => (j.primeira === primeira && j.ultima === ultima ? j : { primeira, ultima })), []);

  const linhaDetalhe = detalhe ? linhaDoAlvo(linhas, detalhe) : undefined;

  // ---- edição na célula: cada ação vira um lote só (aplicarLote) ----
  const fecharEdicao = useCallback((devolverFoco: boolean) => {
    setEditando(null);
    if (devolverFoco) document.querySelector<HTMLElement>('[data-testid="grade"]')?.focus();
  }, []);
  const abrirEdicao = useCallback((alvo: Alvo, coluna: ColunaId, ancora: HTMLElement) => {
    if (!COLUNAS_EDITAVEIS.has(coluna)) return setEditando(null);
    setEditando((e) => (e && e.coluna === coluna && e.alvo.video === alvo.video && e.alvo.id === alvo.id ? e : { alvo, coluna, ancora }));
  }, []);

  const confirmarTexto = useCallback(
    (alvo: Alvo, valor: string, devolverFoco: boolean) => {
      fecharEdicao(devolverFoco);
      void aplicarLote(descricaoDoLote({ tipo: 'comentarioRapido' }, [alvo]), [{ tipo: 'comentario_rapido.mudar', alvo: { video: alvo.video, id: alvo.id }, valor }]);
    },
    [fecharEdicao],
  );
  const escolherEstado = (alvo: Alvo, valor: EstadoRevisao) => {
    fecharEdicao(true);
    void aplicarLote(descricaoDoLote({ tipo: 'estado', valor }, [alvo]), [{ tipo: 'estado.mudar', alvo: { video: alvo.video, id: alvo.id }, valor }]);
  };
  const escolherPosicao = (alvo: Alvo, valor: Posicao) => {
    fecharEdicao(true);
    void aplicarLote(descricaoDoLote({ tipo: 'posicao', valor }, [alvo]), [{ tipo: 'posicao.mudar', alvo: { video: alvo.video, id: alvo.id }, valor }]);
  };

  // o campo de texto vive na célula: se a linha sai da tela, a edição acaba (o texto digitado é confirmado ao desmontar)
  useEffect(() => {
    if (!editando || editando.coluna !== 'comentarioRapido') return;
    const i = vista.findIndex((a) => a.video === editando.alvo.video && a.id === editando.alvo.id);
    if (i < janela.primeira || i > janela.ultima) setEditando(null);
  }, [editando, vista, janela]);

  const linhaEditada = editando ? linhaDoAlvo(linhas, editando.alvo) : undefined;
  const aplicarCodigos = (marcados: Set<string>) => {
    if (!editando || !linhaEditada) return;
    fecharEdicao(true);
    void aplicarLote(descricaoDoLote({ tipo: 'codigos' }, [editando.alvo]), operacoesDeCodigos(linhaEditada, marcados));
  };

  return (
    <section className="tela-tabela" aria-labelledby="titulo-tabela">
      <div className="tabela-topo">
        <Voltar />
        <h1 id="titulo-tabela">Tabela mestre</h1>
      </div>
      <BarraFiltros
        termo={termo}
        aoMudarTermo={setTermo}
        aoProximoAchado={proximoAchado}
        nAchados={achados.length}
        posicaoAchado={Math.min(posicaoAchado, Math.max(0, achados.length - 1))}
        primeiraVisivel={janela.primeira}
        ultimaVisivel={janela.ultima}
      />
      <div className="barra-linha barra-acoes">
        <LocalizarSubstituir />
        <AcoesSelecionados />
        <Menu rotulo="Exportar" testid="menu-exportar-tabela">
          {(fechar) => (
            <>
              <div className="popover-cab">
                <strong>Exportar a tabela mestre</strong>
                <Info texto="A tabela inteira ou só a vista de agora (os comentários que passam nos filtros, na ordem da classificação). O xlsx é o que volta pela importação, em Importar e exportar. O QDPX e o pacote do projeto estão lá." />
              </div>
              <FormularioPlanilha
                soVistaInicial
                aoComecar={fechar}
                aoTerminar={(r) => {
                  mostrarAviso({ texto: r.texto });
                  // o menu fechou e a descarga tirou o foco: ele volta ao botão "Exportar", se ainda estiver perdido
                  focarSeOFocoSumiu(document.querySelector<HTMLElement>('[data-testid="menu-exportar-tabela"]'));
                }}
              />
            </>
          )}
        </Menu>
        <Progresso testid="progresso-exportar-tabela" aceita={(r) => r === ROTULOS_TRABALHO.planilha} />
      </div>

      {!carregado && <p className="suave tabela-aviso">Carregando a tabela…</p>}
      {falhou && <p className="tabela-aviso" role="alert">Não foi possível carregar a tabela. Tente Atualizar.</p>}
      {carregado && !falhou && vista.length === 0 && (
        <p className="suave tabela-aviso">{linhas.length === 0 ? 'Este projeto não tem comentários.' : 'Nenhum comentário passa pelos filtros.'}</p>
      )}
      <div className="tabela-corpo">
        <Grade
          linhas={linhas}
          vista={vista}
          colunasVisiveis={colunasVisiveis}
          congeladas={congeladas}
          codigos={codigos}
          selecionados={selecionados}
          filtro={filtro}
          ordem={ordem}
          ativa={ativa}
          achados={conjuntoAchados}
          achadoAtual={achadoAtual}
          aoMudarAtiva={setAtiva}
          aoAbrirFunil={(coluna, ancora) => setFunil((f) => (f?.coluna === coluna ? null : { coluna, ancora }))}
          aoVerDetalhes={setDetalhe}
          aoAbrirFicha={abrirFicha}
          editando={editando}
          aoEditar={abrirEdicao}
          aoConfirmarTexto={confirmarTexto}
          aoCancelarEdicao={fecharEdicao}
          aoVisiveis={aoVisiveis}
        />
        {linhaDetalhe && <Detalhes linha={linhaDetalhe} codigos={codigos} aoFechar={fecharDetalhe} />}
      </div>
      {editando && linhaEditada && editando.coluna === 'estado' && (
        <EditorEscolha
          titulo="Estado"
          opcoes={OPCOES_ESTADO}
          atual={linhaEditada.estado}
          ancora={editando.ancora}
          info="Em que ponto está a revisão deste comentário. Escolha um valor para aplicar; Esc cancela. Dá para desfazer com Ctrl+Z."
          aoEscolher={(v) => escolherEstado(editando.alvo, v)}
          aoFechar={fecharEdicao}
        />
      )}
      {editando && linhaEditada && editando.coluna === 'posicao' && (
        <EditorEscolha
          titulo="Posição"
          opcoes={OPCOES_POSICAO}
          atual={linhaEditada.posicao}
          ancora={editando.ancora}
          info="Posição do comentário diante do tema do vídeo. Escolha um valor para aplicar; Esc cancela. Dá para desfazer com Ctrl+Z."
          aoEscolher={(v) => escolherPosicao(editando.alvo, v)}
          aoFechar={fecharEdicao}
        />
      )}
      {editando && linhaEditada && editando.coluna === 'codigos' && (
        <EditorCodigosCelula
          linha={linhaEditada}
          codigos={codigos}
          somenteLeitura={!modoAdministrador}
          ancora={editando.ancora}
          aoAplicar={aplicarCodigos}
          aoAbrirFicha={() => {
            fecharEdicao(false);
            abrirFicha(editando.alvo);
          }}
          aoFechar={fecharEdicao}
        />
      )}
      {funil && <FiltroColuna key={funil.coluna} coluna={funil.coluna} linhas={linhas} codigos={codigos} filtro={filtro} ancora={funil.ancora} aoFechar={fecharFunil} />}
    </section>
  );
}
