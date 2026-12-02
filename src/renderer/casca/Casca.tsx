import { useEffect } from 'react';
import { desfazer, refazer } from '../estado/app';
import { alvoEhCampoDeTexto, alvoEmConfirmacao, confirmacaoModalAberta } from '../estado/atalhos';
import { Voltar } from '../componentes/Voltar';
import { useLoja } from '../estado/loja';
import { lojaNavegacao, type Lateral } from '../estado/navegacao';
import { ConviteCopias } from '../componentes/ConviteCopias';
import { Info } from '../componentes/Info';
import { DialogoPonto } from '../componentes/DialogoPonto';
import { FaixaSimulacao } from '../componentes/FaixaSimulacao';
import { FaixaSoLeitura } from '../componentes/FaixaSoLeitura';
import { Ficha } from '../ficha/Ficha';
import { Agrupar } from '../agrupar/Agrupar';
import { Atores } from '../lateral/Atores';
import { Bolhas } from '../lateral/Bolhas';
import { Datas } from '../lateral/Datas';
import { Juntos } from '../lateral/Juntos';
import { LxE } from '../lateral/LxE';
import { Origem } from '../lateral/Origem';
import { Posicao } from '../lateral/Posicao';
import { Video } from '../lateral/Video';
import { LinhaDoTempo } from '../historico/LinhaDoTempo';
import { Reconstruir } from '../historico/Reconstruir';
import { Salvamentos } from '../historico/Salvamentos';
import { LivroDeCodigos } from '../livro/LivroDeCodigos';
import { TabelasGraficos } from '../graficos/TabelasGraficos';
import { Painel } from '../painel/Painel';
import { Revisao } from '../revisao/Revisao';
import { TabelaMestre } from '../tabela/TabelaMestre';
import { Configuracoes } from '../telas/Configuracoes';
import { ImportarExportar } from '../importar/ImportarExportar';
import { BarraTopo } from './BarraTopo';
import { ColunaLateral, ROTULOS_LATERAIS } from './ColunaLateral';
import { EmBreve } from './EmBreve';

function useAtalhos() {
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.repeat) return; // segurar a tecla não dispara várias chamadas
      const alvo = e.target instanceof Element ? e.target : null;
      if (alvoEhCampoDeTexto(alvo) || alvoEmConfirmacao(alvo) || confirmacaoModalAberta(document)) return;
      const tecla = e.key.toLowerCase();
      if (tecla === 'z' && !e.shiftKey) {
        e.preventDefault();
        void desfazer();
      } else if (tecla === 'y' || (tecla === 'z' && e.shiftKey)) {
        e.preventDefault();
        void refazer();
      }
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, []);
}

/** Aba Histórico: a linha do tempo com filtros, os salvamentos (pontos e backups) e Reconstruir. */
function Historico() {
  return (
    <section className="tela" aria-labelledby="titulo-historico">
      <div className="tela-topo">
        <Voltar />
      </div>
      <div className="linha">
        <h1 id="titulo-historico">Histórico</h1>
        <Info texto="O registro de tudo o que mudou no projeto. Aqui você vê a linha do tempo (com filtros e exportação), guarda e restaura pontos de salvamento e backups, e confere o banco com a origem." />
      </div>
      <LinhaDoTempo />
      <Salvamentos />
      <Reconstruir />
    </section>
  );
}

/** A janela de um painel da coluna lateral. */
function janelaLateral(lateral: Exclude<Lateral, 'configuracoes'>) {
  switch (lateral) {
    case 'bolhas':
      return <Bolhas />;
    case 'agrupar':
      return <Agrupar />;
    case 'lxe':
      return <LxE />;
    case 'posicao':
      return <Posicao />;
    case 'origem':
      return <Origem />;
    case 'datas':
      return <Datas />;
    case 'video':
      return <Video />;
    case 'juntos':
      return <Juntos />;
    case 'atores':
      return <Atores />;
    default:
      return <EmBreve titulo={ROTULOS_LATERAIS[lateral]} />;
  }
}

export function Casca() {
  const nav = useLoja(lojaNavegacao, (s) => s.atual);
  useAtalhos();

  let tela;
  if (nav.lateral === 'configuracoes') tela = <Configuracoes />;
  else if (nav.lateral) tela = janelaLateral(nav.lateral);
  else
    switch (nav.aba) {
      case 'painel':
        tela = <Painel />;
        break;
      case 'tabela':
        tela = <TabelaMestre />;
        break;
      case 'ficha':
        tela = <Ficha />;
        break;
      case 'revisao':
        tela = <Revisao />;
        break;
      case 'graficos':
        tela = <TabelasGraficos />;
        break;
      case 'importar':
        tela = <ImportarExportar />;
        break;
      case 'historico':
        tela = <Historico />;
        break;
      case 'livro':
        tela = <LivroDeCodigos />;
        break;
    }

  return (
    <div className="casca">
      <ColunaLateral />
      <div className="casca-corpo">
        <BarraTopo />
        <FaixaSoLeitura />
        <FaixaSimulacao />
        <ConviteCopias />
        <main className="conteudo">{tela}</main>
      </div>
      <DialogoPonto />
    </div>
  );
}
