import type { ReactNode } from 'react';
import { fecharProjeto } from '../estado/app';
import { useLoja } from '../estado/loja';
import { ir, lojaNavegacao, type Lateral } from '../estado/navegacao';
import {
  IconeAgrupar,
  IconeAtores,
  IconeBolhas,
  IconeConfiguracoes,
  IconeDatas,
  IconeJuntos,
  IconeLxE,
  IconeOrigem,
  IconePosicao,
  IconeVideo,
} from '../componentes/Icones';

export const ROTULOS_LATERAIS: Record<Lateral, string> = {
  bolhas: 'Bolhas',
  agrupar: 'Agrupar',
  lxe: 'L × E',
  video: 'Vídeo',
  juntos: 'Juntos',
  atores: 'Atores',
  origem: 'Origem',
  posicao: 'Posição',
  datas: 'Datas',
  configuracoes: 'Configurações',
};

const ITENS: { id: Exclude<Lateral, 'configuracoes'>; icone: ReactNode }[] = [
  { id: 'bolhas', icone: <IconeBolhas /> },
  { id: 'agrupar', icone: <IconeAgrupar /> },
  { id: 'lxe', icone: <IconeLxE /> },
  { id: 'video', icone: <IconeVideo /> },
  { id: 'juntos', icone: <IconeJuntos /> },
  { id: 'atores', icone: <IconeAtores /> },
  { id: 'origem', icone: <IconeOrigem /> },
  { id: 'posicao', icone: <IconePosicao /> },
  { id: 'datas', icone: <IconeDatas /> },
];

export function ColunaLateral() {
  const nav = useLoja(lojaNavegacao, (s) => s.atual);
  const botao = (id: Lateral, icone: ReactNode) => (
    <button
      key={id}
      type="button"
      className="rail-botao"
      aria-label={ROTULOS_LATERAIS[id]}
      aria-current={nav.lateral === id ? 'page' : undefined}
      onClick={() => ir({ aba: nav.aba, alvo: nav.alvo, lateral: id })}
    >
      {icone}
      <span>{ROTULOS_LATERAIS[id]}</span>
    </button>
  );
  return (
    <nav className="rail" aria-label="Painéis laterais">
      <button type="button" className="rail-logo" aria-label="Voltar ao início" title="Voltar ao início" onClick={fecharProjeto}>
        S
      </button>
      <div className="rail-lista">{ITENS.map((i) => botao(i.id, i.icone))}</div>
      <div className="rail-fim">{botao('configuracoes', <IconeConfiguracoes />)}</div>
    </nav>
  );
}
