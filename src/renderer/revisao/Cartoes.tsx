import { useMemo, type ReactNode } from 'react';
import type { GrupoResumo } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { useLoja } from '../estado/loja';
import { lojaTabela } from '../tabela/lojaTabela';
import { andamento } from './filtroRevisao';
import { lojaRevisao } from './lojaRevisao';

/** As nove perguntas de regra (`pergunta-1` a `pergunta-9`) só entram no pacote depois da conferência (A13). */
export const PERGUNTAS_DE_REGRA = 9;
/** Grupos das ampliações (contrato 1.3). */
export const GRUPOS_AMPLIACAO = ['r10-h4', 'r13-h3'] as const;

const RESPOSTA: Record<'sim' | 'nao', string> = { sim: 'sim', nao: 'não' };

export const rotuloResposta = (r: GrupoResumo['respostaAtual']): string => (r === null ? 'sem resposta' : RESPOSTA[r]);

function Cartao({ titulo, info, testid, children }: { titulo: string; info: string; testid: string; children: ReactNode }) {
  return (
    <div className="cartao-revisao" data-testid={testid}>
      <div className="cartao-revisao-cab">
        <span className="suave">{titulo}</span>
        <Info texto={info} />
      </div>
      {children}
    </div>
  );
}

const f = (n: number) => n.toLocaleString('pt-BR');

export function Cartoes() {
  const linhas = useLoja(lojaTabela, (s) => s.linhas);
  const grupos = useLoja(lojaRevisao, (s) => s.grupos);
  const revisadosHoje = useLoja(lojaRevisao, (s) => s.revisadosHoje);
  const { total, revisados } = useMemo(() => andamento(linhas), [linhas]);

  // as perguntas de regra ainda não existem no pacote: contam como pendentes até chegarem e serem conferidas
  const perguntasConferidas = grupos.filter((g) => g.id.startsWith('pergunta-') && g.conferido).length;
  const aguardam = Math.max(0, PERGUNTAS_DE_REGRA - perguntasConferidas);
  const ampliacoes = GRUPOS_AMPLIACAO.map((id) => grupos.find((g) => g.id === id)).filter((g): g is GrupoResumo => g !== undefined);
  const membrosAmpliacoes = ampliacoes.reduce((n, g) => n + g.membros, 0);

  return (
    <div className="cartoes-revisao">
      <Cartao
        titulo="Para revisar"
        testid="cartao-para-revisar"
        info="Quantos dos comentários que estão em algum grupo de Verificar já foram revisados (Confiável, Não confiável ou Analisado). Um comentário que está em dois grupos conta uma vez só."
      >
        <strong className="cartao-revisao-valor">
          {f(revisados)} de {f(total)}
        </strong>
        <span className="suave">revisados nos grupos de Verificar</span>
      </Cartao>
      <Cartao
        titulo="Perguntas de regra"
        testid="cartao-perguntas"
        info="São nove perguntas de regra. Elas só entram no programa depois que o pesquisador conferir, uma a uma, as operações do “sim” e do “não” de cada uma (pendência A13). Até lá, os botões de resposta em bloco ficam desligados."
      >
        <strong className="cartao-revisao-valor">{f(aguardam)}</strong>
        <span className="suave">aguardam conferência</span>
      </Cartao>
      <Cartao
        titulo="Ampliações"
        testid="cartao-ampliacoes"
        info="Duas ampliações de regra (R10-H4 e R13-H3). Mostra quantos comentários estão nelas e a resposta atual de cada uma. “Aprovar todos” e “Recusar todos” ficam no grupo, na lista abaixo."
      >
        <strong className="cartao-revisao-valor">{f(membrosAmpliacoes)}</strong>
        <span className="suave">
          {ampliacoes.length === 0
            ? 'comentários nas ampliações'
            : ampliacoes.map((g) => `${g.id.toUpperCase()}: ${f(g.membros)} · ${rotuloResposta(g.respostaAtual)}`).join(' | ')}
        </span>
      </Cartao>
      <Cartao
        titulo="Revisados hoje"
        testid="cartao-hoje"
        info="Comentários que passaram hoje para Confiável, Não confiável ou Analisado. Conta cada comentário uma vez, pelo último estado marcado hoje."
      >
        <strong className="cartao-revisao-valor">{revisadosHoje === null ? '—' : f(revisadosHoje)}</strong>
        <span className="suave">comentários revisados hoje</span>
      </Cartao>
    </div>
  );
}
