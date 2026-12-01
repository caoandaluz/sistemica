// Roda o trabalho `banco-trazido` (contrato 1.5, v1.9; D4 = A) na thread dos trabalhos, do processo principal. A
// thread que cai (`ETRABALHADOR`, inclusive sem memória, com um banco feito para isso) ou que para de avançar recusa o
// pacote (`invalido`), em vez de virar falha de disco; cancelamento (saída do programa) e erro de disco sobem como estão.
import type { Progresso } from '../../compartilhado/tipos';
import { ErroPrazo, ETRABALHADOR } from '../trabalho/erros';
import { rodarTrabalho } from '../trabalho/fila';
import {
  MENSAGEM_TRAZIDO_INTERROMPIDO, ROTULO_BANCO_TRAZIDO, TRABALHO_BANCO_TRAZIDO, type EntradaBancoTrazido, type ResultadoBancoTrazido,
} from './bancoTrazido-entrada';

/** Opções: o progresso (`tarefa.progresso`) e se a thread interrompida sobe como falha (o pacote embutido). */
export type OpcoesThreadTrazido = { aoProgresso?: (p: Progresso) => void; interrupcaoComoFalha?: boolean };

/**
 * Trabalho de escrita (grava na pasta provisória da instalação): fechar o projeto aberto não o cancela; a saída do
 * programa, sim. Revisão dos Steps 4 a 6: a thread que nem começou o trabalho (`ETRABALHADOR` sem `iniciou`: sem
 * trabalhador, ou caiu ao carregar) sobe como falha, nunca como pacote recusado; a que caiu ou parou de avançar no meio
 * recusa o pacote, salvo com `interrupcaoComoFalha` (o pacote embutido, Fable M1: não fica registrado como recusado e a
 * próxima partida tenta de novo).
 */
export async function montarTrazidoNaThread(e: EntradaBancoTrazido, o: OpcoesThreadTrazido = {}): Promise<ResultadoBancoTrazido> {
  try {
    return await rodarTrabalho<ResultadoBancoTrazido>(TRABALHO_BANCO_TRAZIDO, e, {
      rotulo: ROTULO_BANCO_TRAZIDO,
      leitura: false,
      ...(o.aoProgresso ? { aoProgresso: o.aoProgresso } : {}),
    }).resultado;
  } catch (x) {
    const y = x as { code?: unknown; iniciou?: unknown } | null;
    const caiu = y?.code === ETRABALHADOR;
    if (caiu && y?.iniciou !== true) throw x;
    if ((caiu || x instanceof ErroPrazo) && !o.interrupcaoComoFalha) return { recusa: MENSAGEM_TRAZIDO_INTERROMPIDO };
    throw x;
  }
}
