import { useEffect } from 'react';
import { Aviso } from '../componentes/Aviso';
import { desfazer, refazer } from '../estado/app';
import { alvoEhCampoDeTexto } from '../estado/atalhos';
import { useLoja } from '../estado/loja';
import { lojaNavegacao } from '../estado/navegacao';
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
      if (alvoEhCampoDeTexto(e.target instanceof Element ? e.target : null)) return;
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

export function Casca() {
  const nav = useLoja(lojaNavegacao, (s) => s.atual);
  useAtalhos();

  let tela;
  if (nav.lateral === 'configuracoes') tela = <Configuracoes />;
  else if (nav.lateral) tela = <EmBreve titulo={ROTULOS_LATERAIS[nav.lateral]} etapa={3} />;
  else
    switch (nav.aba) {
      case 'painel':
        tela = <EmBreve titulo="Painel" etapa={3} />;
        break;
      case 'tabela':
        tela = <TabelaMestre />;
        break;
      case 'ficha':
        tela = <EmBreve titulo="Ficha do comentário" />; // Tarefa 9 coloca a ficha aqui
        break;
      case 'revisao':
        tela = <EmBreve titulo="Revisão" etapa={2} />;
        break;
      case 'graficos':
        tela = <EmBreve titulo="Tabelas e gráficos" etapa={3} />;
        break;
      case 'importar':
        tela = <EmBreve titulo="Importar e exportar" etapa={4} />;
        break;
      case 'historico':
        tela = <EmBreve titulo="Histórico" etapa={4} />;
        break;
      case 'livro':
        tela = <EmBreve titulo="Livro de códigos" etapa={4} />;
        break;
    }

  return (
    <div className="casca">
      <ColunaLateral />
      <div className="casca-corpo">
        <BarraTopo />
        <main className="conteudo">{tela}</main>
      </div>
      <Aviso />
    </div>
  );
}
