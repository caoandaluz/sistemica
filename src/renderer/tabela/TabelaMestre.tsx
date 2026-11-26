import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Alvo, ColunaId } from '../../compartilhado/tipos';
import { Voltar } from '../componentes/Voltar';
import { lojaApp, lojaAtualizacao } from '../estado/app';
import { useLoja } from '../estado/loja';
import { ir } from '../estado/navegacao';
import { BarraFiltros } from './BarraFiltros';
import { Detalhes } from './Detalhes';
import { FiltroColuna } from './FiltroColuna';
import { Grade, montarColunas, type Ativa } from './Grade';
import { localizarEmTudo } from './localizar';
import { carregarTabela, linhaDoAlvo, lojaTabela } from './lojaTabela';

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

  const [ativa, setAtiva] = useState<Ativa>(null);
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

  const fecharFunil = useCallback(() => setFunil(null), []);
  const fecharDetalhe = useCallback(() => setDetalhe(null), []);
  const aoVisiveis = useCallback((primeira: number, ultima: number) => setJanela((j) => (j.primeira === primeira && j.ultima === ultima ? j : { primeira, ultima })), []);

  const linhaDetalhe = detalhe ? linhaDoAlvo(linhas, detalhe) : undefined;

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
          aoAbrirFicha={(alvo) => ir({ aba: 'ficha', alvo })}
          aoVisiveis={aoVisiveis}
        />
        {linhaDetalhe && <Detalhes linha={linhaDetalhe} codigos={codigos} aoFechar={fecharDetalhe} />}
      </div>
      {funil && <FiltroColuna key={funil.coluna} coluna={funil.coluna} linhas={linhas} codigos={codigos} filtro={filtro} ancora={funil.ancora} aoFechar={fecharFunil} />}
    </section>
  );
}
