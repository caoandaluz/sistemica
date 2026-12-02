import { cancelarTarefa, lojaTarefa, type TarefaAtiva } from '../estado/historicoTarefa';
import { useLoja } from '../estado/loja';

/** O texto do progresso: antes do primeiro evento, "aguardando o início"; sem total, só o rótulo; com total, "N de M". */
export function textoDoProgresso(t: TarefaAtiva): string {
  if (t.id === null) return `${t.rotulo}: aguardando o início…`;
  if (t.total === null) return `${t.rotulo}…`;
  return `${t.rotulo}: ${t.feito.toLocaleString('pt-BR')} de ${t.total.toLocaleString('pt-BR')}`;
}

/**
 * O progresso do trabalho fora da janela que a tela começou (`lojaTarefa`), com "Cancelar" (`tarefa.cancelar`). Só aparece
 * enquanto há um trabalho cujo rótulo passa em `aceita` (padrão: qualquer um). "Cancelar" fica desligado até o primeiro
 * progresso, que traz o id do trabalho.
 */
export function Progresso({ testid, aceita }: { testid: string; aceita?: (rotulo: string) => boolean }) {
  const ativa = useLoja(lojaTarefa, (s) => s.ativa);
  if (!ativa || (aceita && !aceita(ativa.rotulo))) return null;
  return (
    <span role="status" className="suave progresso" data-testid={testid}>
      <span className="progresso-texto">{textoDoProgresso(ativa)}</span>
      {ativa.total !== null && ativa.total > 0 && <progress className="progresso-barra" max={ativa.total} value={Math.min(ativa.feito, ativa.total)} aria-hidden="true" />}
      <button type="button" className="botao botao-leve" disabled={ativa.id === null} onClick={() => void cancelarTarefa()}>
        Cancelar
      </button>
    </span>
  );
}
