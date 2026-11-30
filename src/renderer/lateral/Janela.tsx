// Moldura das janelas da coluna lateral: cobre a aba como no desenho (5-bolhas), com Voltar, título, "i", a barra do
// recorte e o botão de fechar. Entrega o índice do recorte (`useAnalise`) a quem desenha; enquanto os números não chegam,
// ou se falharem, mostra o aviso no lugar do conteúdo. Também traz a chave liga/desliga e a lista de comentários aberta.
import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { Alvo } from '../../compartilhado/tipos';
import { BarraRecorte } from '../analise/BarraRecorte';
import { useAnalise, type AnalisePronta } from '../analise/useAnalise';
import { IconeFechar } from '../componentes/Icones';
import { Info } from '../componentes/Info';
import { ListaComentarios } from '../componentes/ListaComentarios';
import { Voltar } from '../componentes/Voltar';
import { ir, lojaNavegacao } from '../estado/navegacao';
import './lateral.css';

export type PropsJanela = {
  titulo: string;
  /** Texto do "i" da janela. */
  info: string;
  testid: string;
  /** Controles da janela (chaves, ordem), ao lado da barra do recorte. */
  controles?: ReactNode;
  /** Troca o Voltar global: uma janela com um nível dentro de si (Bolhas dentro de uma supercategoria) volta um nível antes de sair. */
  aoVoltar?: () => void;
  /** A janela conta nos códigos originais (Agrupar): a barra do recorte diz que o esquema não se aplica. */
  esquemaNaoSeAplica?: boolean;
  children: (a: AnalisePronta) => ReactNode;
};

/** Fecha a janela e volta para a aba que ela cobria. */
export function fecharJanela(): void {
  const { aba, alvo } = lojaNavegacao.obter().atual;
  ir({ aba, alvo });
}

export function Janela({ titulo, info, testid, controles, aoVoltar, esquemaNaoSeAplica = false, children }: PropsJanela) {
  const analise = useAnalise();
  const idTitulo = useId();
  return (
    <div className="janela-fundo">
      <section className="janela" aria-labelledby={idTitulo} data-testid={testid}>
        <header className="janela-cab">
          <Voltar aoVoltar={aoVoltar} />
          <h1 id={idTitulo}>{titulo}</h1>
          <Info texto={info} />
          <span className="janela-espaco" />
          <button type="button" className="botao botao-leve janela-fechar" aria-label="Fechar janela" title="Fechar janela" onClick={fecharJanela}>
            <IconeFechar />
          </button>
        </header>
        <div className="janela-barra">
          <BarraRecorte esquemaNaoSeAplica={esquemaNaoSeAplica} />
          {controles}
        </div>
        {analise.estado === 'carregando' && (
          <p className="suave" role="status">
            Carregando os números…
          </p>
        )}
        {analise.estado === 'falhou' && (
          <p role="alert">
            Não foi possível carregar os números desta janela.{' '}
            <button type="button" className="botao" onClick={analise.tentarDeNovo}>
              Tentar de novo
            </button>
          </p>
        )}
        {analise.estado === 'pronto' && children(analise)}
      </section>
    </div>
  );
}

/** Chave liga/desliga (`role="switch"`), com o nome sempre escrito ao lado. */
export function Chave({ rotulo, ligada, aoMudar, desabilitada = false, dica }: { rotulo: string; ligada: boolean; aoMudar: (ligada: boolean) => void; desabilitada?: boolean; dica?: string }) {
  return (
    <button type="button" role="switch" aria-checked={ligada} disabled={desabilitada} title={dica} className="chave" onClick={() => aoMudar(!ligada)}>
      <span className="chave-trilho" aria-hidden="true">
        <span className="chave-bolinha" />
      </span>
      {rotulo}
    </button>
  );
}

/** A lista de comentários abaixo do gráfico; ao abrir, vem para a vista. */
export function ListaAbaixo({ titulo, alvos, aoFechar }: { titulo: string; alvos: readonly Alvo[]; aoFechar: () => void }) {
  const secao = useRef<HTMLDivElement>(null);
  useEffect(() => {
    secao.current?.scrollIntoView?.({ block: 'nearest' });
  }, [alvos]);
  return (
    <div className="janela-lista" ref={secao} data-testid="janela-lista">
      <ListaComentarios titulo={titulo} alvos={alvos} aoFechar={aoFechar} />
    </div>
  );
}
