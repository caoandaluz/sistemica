import { useEffect } from 'react';
import { desfazer, refazer } from '../estado/app';
import { alvoEhCampoDeTexto, alvoEmConfirmacao } from '../estado/atalhos';
import { Voltar } from '../componentes/Voltar';
import { useLoja } from '../estado/loja';
import { lojaNavegacao } from '../estado/navegacao';
import { ConviteCopias } from '../componentes/ConviteCopias';
import { DialogoPonto } from '../componentes/DialogoPonto';
import { FaixaSoLeitura } from '../componentes/FaixaSoLeitura';
import { Ficha } from '../ficha/Ficha';
import { Salvamentos } from '../historico/Salvamentos';
import { Revisao } from '../revisao/Revisao';
import { TabelaMestre } from '../tabela/TabelaMestre';
import { Configuracoes } from '../telas/Configuracoes';
import { BarraTopo } from './BarraTopo';
import { ColunaLateral, ROTULOS_LATERAIS } from './ColunaLateral';
import { EmBreve } from './EmBreve';

function useAtalhos() {
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.repeat) return; // segurar a tecla não dispara várias chamadas
      const alvo = e.target instanceof Element ? e.target : null;
      if (alvoEhCampoDeTexto(alvo) || alvoEmConfirmacao(alvo)) return;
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

/** Aba Histórico: os salvamentos; a linha do tempo completa ainda não existe. */
function Historico() {
  return (
    <section className="tela" aria-labelledby="titulo-historico">
      <div className="tela-topo">
        <Voltar />
      </div>
      <h1 id="titulo-historico">Histórico</h1>
      <Salvamentos />
      <p className="suave">A linha do tempo completa chega numa próxima versão.</p>
    </section>
  );
}

export function Casca() {
  const nav = useLoja(lojaNavegacao, (s) => s.atual);
  useAtalhos();

  let tela;
  if (nav.lateral === 'configuracoes') tela = <Configuracoes />;
  else if (nav.lateral) tela = <EmBreve titulo={ROTULOS_LATERAIS[nav.lateral]} />;
  else
    switch (nav.aba) {
      case 'painel':
        tela = <EmBreve titulo="Painel" />;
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
        tela = <EmBreve titulo="Tabelas e gráficos" />;
        break;
      case 'importar':
        tela = <EmBreve titulo="Importar e exportar" />;
        break;
      case 'historico':
        tela = <Historico />;
        break;
      case 'livro':
        tela = <EmBreve titulo="Livro de códigos" />;
        break;
    }

  return (
    <div className="casca">
      <ColunaLateral />
      <div className="casca-corpo">
        <BarraTopo />
        <FaixaSoLeitura />
        <ConviteCopias />
        <main className="conteudo">{tela}</main>
      </div>
      <DialogoPonto />
    </div>
  );
}
