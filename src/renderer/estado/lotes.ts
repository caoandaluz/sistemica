// Caminho único de mudança de dado da interface: tabela e ficha mandam suas ações por aqui. Um lote = uma ação do
// usuário = um passo de desfazer. A trava (`tentarTrava`) é a mesma de desfazer e refazer: um de cada vez.
import type { Operacao } from '../../compartilhado/operacoes';
import { api } from '../api';
import { avisarAlvosMudados, lojaApp, mostrarAviso, tentarTrava } from './app';

export type ResultadoDoLote = 'gravou' | 'nada' | 'falhou';

type Opcoes = {
  /** Espera até esta quantidade de ms por uma trava ocupada (gravação em segundo plano, como a descarga ao fechar). Sem isso, trava ocupada recusa com aviso. */
  aguardar?: number;
  /** Sem aviso de "nada mudou" (gravação em segundo plano). */
  silencioso?: boolean;
};

/** Pega a trava, esperando até `ms` (o principal dá 3 s ao fechar a janela). `null` se não deu tempo. */
export async function aguardarTrava(ms: number): Promise<(() => void) | null> {
  const limite = Date.now() + ms;
  for (;;) {
    const soltar = tentarTrava();
    if (soltar) return soltar;
    if (Date.now() >= limite) return null;
    await new Promise((r) => setTimeout(r, 10));
  }
}

/**
 * Manda as operações como um lote só; atualiza a pilha, relê as linhas mudadas (quem guarda linhas se registra em
 * `aoMudarAlvos`) e traduz recusa e falha em aviso. A trava sempre solta.
 */
export async function aplicarLoteDetalhado(descricao: string, operacoes: Operacao[], opcoes: Opcoes = {}): Promise<ResultadoDoLote> {
  const a = api();
  if (!a?.lote) {
    mostrarAviso({ texto: 'Sem ligação com o programa.' });
    return 'falhou';
  }
  if (operacoes.length === 0) {
    if (!opcoes.silencioso) mostrarAviso({ texto: 'Nada para mudar.' });
    return 'nada';
  }
  const soltar = opcoes.aguardar !== undefined ? await aguardarTrava(opcoes.aguardar) : tentarTrava();
  if (!soltar) {
    mostrarAviso({ texto: 'Aguarde a ação anterior terminar e tente de novo.' });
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
