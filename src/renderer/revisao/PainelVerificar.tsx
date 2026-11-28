import { useState } from 'react';
import type { GrupoResumo } from '../../compartilhado/tipos';
import { Info } from '../componentes/Info';
import { lojaApp } from '../estado/app';
import { useLoja } from '../estado/loja';
import { MENSAGEM_SO_LEITURA } from '../estado/salvamentos';
import { responderGrupoDetalhado } from '../estado/lotes';
import { lojaTabela } from '../tabela/lojaTabela';
import { rotuloResposta } from './Cartoes';
import { andamento } from './filtroRevisao';
import { carregarGrupos, lojaRevisao, mudarGrupo } from './lojaRevisao';

export const AGUARDANDO = 'Aguardando conferência do pesquisador';

/** Faixa de chips: "Todos" e um por grupo de Verificar, com a contagem. */
export function FaixaGrupos() {
  const grupos = useLoja(lojaRevisao, (s) => s.grupos);
  const escolhido = useLoja(lojaRevisao, (s) => s.grupo);
  const linhas = useLoja(lojaTabela, (s) => s.linhas);
  const total = andamento(linhas).total;
  const f = (n: number) => n.toLocaleString('pt-BR');
  return (
    <div className="faixa-grupos" role="group" aria-label="Grupos de Verificar" data-testid="faixa-grupos">
      <button type="button" className="chip" aria-pressed={escolhido === 'todos'} data-testid="chip-todos" onClick={() => mudarGrupo('todos')}>
        Todos <span className="chip-n">{f(total)}</span>
      </button>
      {grupos.map((g) => (
        <button key={g.id} type="button" className="chip" aria-pressed={escolhido === g.id} data-testid={`chip-${g.id}`} onClick={() => mudarGrupo(g.id)}>
          {g.titulo} <span className="chip-n">{f(g.membros)}</span>
        </button>
      ))}
      <Info texto="Verificar reúne os comentários que alguém precisa conferir: dúvidas dos codificadores, perguntas de regra e ampliações. Escolha um grupo para ver só os comentários dele; um comentário pode estar em mais de um grupo." />
    </div>
  );
}

const operacoesFrase = (n: number) => (n === 1 ? '1 código ou ator vai sair.' : `${n.toLocaleString('pt-BR')} códigos ou atores vão sair.`);

type Resultado = { avisos: string[]; motivo?: string };

function RespostaDoGrupo({ grupo }: { grupo: GrupoResumo }) {
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const somenteLeitura = useLoja(lojaApp, (s) => s.projeto?.somenteLeitura ?? false);
  const ligado = grupo.conferido && !ocupado && !somenteLeitura;
  // só leitura: o mesmo motivo das outras telas, na dica dos botões
  const dica = somenteLeitura ? MENSAGEM_SO_LEITURA : undefined;

  const responder = async (resposta: 'sim' | 'nao' | null) => {
    setConfirmando(false);
    setResultado(null);
    setOcupado(true);
    try {
      const r = await responderGrupoDetalhado(grupo.id, resposta);
      await carregarGrupos();
      setResultado({ avisos: r.avisos, ...(r.motivo !== undefined ? { motivo: r.motivo } : {}) });
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="resposta-grupo" data-testid="resposta-grupo">
      <div className="resposta-linha">
        <span>
          Resposta atual: <strong data-testid="resposta-atual">{rotuloResposta(grupo.respostaAtual)}</strong>
        </span>
        <Info texto="O que já foi respondido para o grupo todo. Cada resposta vira um passo só de desfazer (Ctrl+Z) e dá para trocar a resposta depois, desde que nenhum comentário do grupo tenha sido mexido à mão desde então. Se algum foi, a troca é recusada e a mensagem lista quais comentários mudaram (até 20)." />
      </div>
      <div className="resposta-botoes">
        <button type="button" className="botao botao-principal" disabled={!ligado} title={dica} onClick={() => void responder('sim')}>
          Aprovar todos (sim)
        </button>
        <Info texto="Marca como Confiável os comentários do grupo que ainda não foram revisados e aplica o que o “sim” prevê. Quem já tem estado de revisão não muda." />
        <button type="button" className="botao" disabled={!ligado} title={dica} onClick={() => setConfirmando(true)}>
          Recusar todos (não)
        </button>
        <Info texto="Aplica o “não” do grupo: tira os códigos e atores que a regra aplicou a esses comentários. Pede confirmação antes." />
        <button type="button" className="botao" disabled={!ligado || grupo.respostaAtual === null} title={dica} onClick={() => void responder(null)}>
          Limpar resposta
        </button>
        <Info texto="Desfaz o efeito da resposta atual do grupo e deixa o grupo sem resposta." />
        {!grupo.conferido && (
          <span className="resposta-aguardando" data-testid="aguardando-conferencia">
            {AGUARDANDO}
            <Info texto="O pesquisador precisa conferir as operações do “sim” e do “não” deste grupo (pendência A13) antes de os botões ligarem. Enquanto isso, dá para revisar os comentários um a um." />
          </span>
        )}
      </div>
      {confirmando && (
        <div className="resposta-confirmar" role="alertdialog" aria-label="Confirmar recusa" data-testid="confirmar-recusa">
          <span>
            <strong>Recusar todos?</strong> {operacoesFrase(grupo.operacoesNao)}
          </span>
          <button type="button" className="botao botao-principal" onClick={() => void responder('nao')}>
            Confirmar recusa
          </button>
          <button type="button" className="botao" onClick={() => setConfirmando(false)}>
            Cancelar
          </button>
        </div>
      )}
      {resultado?.motivo !== undefined && (
        <p className="resposta-recusa" role="alert" data-testid="resposta-recusa">
          Não foi possível responder: {resultado.motivo}
        </p>
      )}
      {resultado && resultado.motivo === undefined && resultado.avisos.length > 0 && (
        <div className="resposta-avisos" data-testid="resposta-avisos">
          <strong>Avisos</strong>
          <ul>
            {resultado.avisos.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Acima da lista, quando há um grupo escolhido: a explicação e, se ele tem resposta em bloco, a resposta atual e os botões. */
export function PainelVerificar() {
  const escolhido = useLoja(lojaRevisao, (s) => s.grupo);
  const grupo = useLoja(lojaRevisao, (s) => s.grupos.find((g) => g.id === s.grupo));
  if (escolhido === 'todos' || !grupo) return null;
  return (
    <section className="painel-verificar" aria-label={`Grupo ${grupo.titulo}`} data-testid="painel-verificar">
      <h2>{grupo.titulo}</h2>
      <p className="suave painel-explicacao">{grupo.explicacao}</p>
      {grupo.temResposta && <RespostaDoGrupo key={grupo.id} grupo={grupo} />}
    </section>
  );
}
