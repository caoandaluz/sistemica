// Caminho único de mudança de dado da interface: tabela e ficha mandam suas ações por aqui. Um lote = uma ação do
// usuário = um passo de desfazer. A trava (`aguardarTrava`) é a mesma de desfazer e refazer: um de cada vez.
import type { Operacao } from '../../compartilhado/operacoes';
import { api } from '../api';
import { acompanhar, aguardarTrava, avisarAlvosMudados, AVISO_AGUARDE, ESPERA_ACAO_MS, lojaApp, mostrarAviso } from './app';

export { aguardarTrava } from './app';

export type ResultadoDoLote = 'gravou' | 'nada' | 'falhou';

type Opcoes = {
  /**
   * Espera até esta quantidade de ms por uma trava ocupada (gravação em segundo plano, como a descarga ao fechar). Sem
   * isso, espera `ESPERA_ACAO_MS` (a gravação ao sair de um campo, logo antes do clique) e então recusa com aviso.
   */
  aguardar?: number;
  /** Sem aviso de "nada mudou" (gravação em segundo plano). */
  silencioso?: boolean;
};

/**
 * Manda as operações como um lote só; atualiza a pilha, relê as linhas mudadas (quem guarda linhas se registra em
 * `aoMudarAlvos`) e traduz recusa e falha em aviso. A trava sempre solta. A descarga ao fechar espera os lotes em
 * andamento (`aguardarAcoes`), inclusive os que ainda esperam a trava.
 */
export function aplicarLoteDetalhado(descricao: string, operacoes: Operacao[], opcoes: Opcoes = {}): Promise<ResultadoDoLote> {
  return acompanhar(aplicar(descricao, operacoes, opcoes));
}

async function aplicar(descricao: string, operacoes: Operacao[], opcoes: Opcoes): Promise<ResultadoDoLote> {
  const a = api();
  if (!a?.lote) {
    mostrarAviso({ texto: 'Sem ligação com o programa.' });
    return 'falhou';
  }
  if (operacoes.length === 0) {
    if (!opcoes.silencioso) mostrarAviso({ texto: 'Nada para mudar.' });
    return 'nada';
  }
  // a primeira tentativa é síncrona: quem chama primeiro pega a trava primeiro
  const soltar = await aguardarTrava(opcoes.aguardar ?? ESPERA_ACAO_MS);
  if (!soltar) {
    mostrarAviso({ texto: AVISO_AGUARDE });
    return 'falhou';
  }
  try {
    const r = await a.lote.aplicar({ descricao, operacoes });
    if ('erro' in r) {
      mostrarAviso({ texto: 'Abra um projeto antes de editar.' });
      return 'falhou';
    }
    lojaApp.definir({ pilha: r.pilha });
    if ('recusado' in r) {
      mostrarAviso({ texto: r.motivo });
      return 'falhou';
    }
    if (r.lote === 0) {
      if (!opcoes.silencioso) mostrarAviso({ texto: r.avisos[0] ?? 'Nada mudou: já estava assim.' });
      return 'nada';
    }
    if (r.avisos.length > 0) mostrarAviso({ texto: r.avisos.length === 1 ? r.avisos[0]! : `${r.avisos[0]} (e mais ${r.avisos.length - 1})` });
    await avisarAlvosMudados(r.alvos);
    return 'gravou';
  } catch {
    mostrarAviso({ texto: 'Não foi possível salvar. Tente de novo.' });
    return 'falhou';
  } finally {
    soltar();
  }
}

/** `true` quando algo foi gravado. */
export async function aplicarLote(descricao: string, operacoes: Operacao[], opcoes?: Opcoes): Promise<boolean> {
  return (await aplicarLoteDetalhado(descricao, operacoes, opcoes)) === 'gravou';
}
