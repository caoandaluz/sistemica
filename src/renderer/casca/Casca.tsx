import { useEffect } from 'react';
import { desfazer, refazer } from '../estado/app';
import { alvoEhCampoDeTexto } from '../estado/atalhos';
import { useLoja } from '../estado/loja';
import { lojaNavegacao } from '../estado/navegacao';
import { Ficha } from '../ficha/Ficha';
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
        tela = <EmBreve titulo="Histórico" />;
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
        <main className="conteudo">{tela}</main>
      </div>
    </div>
  );
}
