// Caminho único de mudança de dado da interface: tabela e ficha mandam suas ações por aqui. Um lote = uma ação do
// usuário = um passo de desfazer. A trava (`aguardarTrava`) é a mesma de desfazer e refazer: um de cada vez.
import type { Operacao } from '../../compartilhado/operacoes';
import type { Recusa, ResultadoLote, SemProjeto } from '../../compartilhado/tipos';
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

type Chamada = (a: NonNullable<ReturnType<typeof api>>) => Promise<ResultadoLote | Recusa | SemProjeto>;

/** Resultado completo: `avisos` traz todos (o aviso da tela mostra só o primeiro) e `motivo` o texto de uma recusa. */
export type Detalhe = { resultado: ResultadoDoLote; avisos: string[]; motivo?: string };

/**
 * Caminho único de gravação: uma chamada ao principal que devolve um lote, com a trava, a pilha, os avisos e a releitura
 * das linhas mudadas. O lote da interface (`lote.aplicar`) e a resposta a um grupo (`verificar.responder`) passam por aqui.
 */
async function executar(chamar: Chamada, opcoes: Opcoes): Promise<Detalhe> {
  const a = api();
  if (!a) {
    mostrarAviso({ texto: 'Sem ligação com o programa.' });
    return { resultado: 'falhou', avisos: [] };
  }
  // a primeira tentativa é síncrona: quem chama primeiro pega a trava primeiro
  const soltar = await aguardarTrava(opcoes.aguardar ?? ESPERA_ACAO_MS);
  if (!soltar) {
    mostrarAviso({ texto: AVISO_AGUARDE });
    return { resultado: 'falhou', avisos: [] };
  }
  try {
    const r = await chamar(a);
    if ('erro' in r) {
      mostrarAviso({ texto: 'Abra um projeto antes de editar.' });
      return { resultado: 'falhou', avisos: [] };
    }
    lojaApp.definir({ pilha: r.pilha });
    if ('recusado' in r) {
      mostrarAviso({ texto: r.motivo });
      return { resultado: 'falhou', avisos: [], motivo: r.motivo };
    }
    if (r.lote === 0) {
      if (!opcoes.silencioso) mostrarAviso({ texto: r.avisos[0] ?? 'Nada mudou: já estava assim.' });
      return { resultado: 'nada', avisos: r.avisos };
    }
    if (r.avisos.length > 0) mostrarAviso({ texto: r.avisos.length === 1 ? r.avisos[0]! : `${r.avisos[0]} (e mais ${r.avisos.length - 1})` });
    await avisarAlvosMudados(r.alvos);
    return { resultado: 'gravou', avisos: r.avisos };
  } catch {
    mostrarAviso({ texto: 'Não foi possível salvar. Tente de novo.' });
    return { resultado: 'falhou', avisos: [] };
  } finally {
    soltar();
  }
}

async function aplicar(descricao: string, operacoes: Operacao[], opcoes: Opcoes): Promise<ResultadoDoLote> {
  if (!api()?.lote) {
    mostrarAviso({ texto: 'Sem ligação com o programa.' });
    return 'falhou';
  }
  if (operacoes.length === 0) {
    if (!opcoes.silencioso) mostrarAviso({ texto: 'Nada para mudar.' });
    return 'nada';
  }
  return (await executar((a) => a.lote!.aplicar({ descricao, operacoes }), opcoes)).resultado;
}

/**
 * Responde a um grupo de Verificar (`null` limpa) num lote só, um passo de desfazer. Recusa do principal (grupo não
 * conferido, conflito com uma edição feita à mão depois da resposta atual…) vira aviso com o motivo, e também volta em `motivo`.
 */
export function responderGrupoDetalhado(grupo: string, resposta: 'sim' | 'nao' | null): Promise<Detalhe> {
  if (!api()?.verificar) {
    mostrarAviso({ texto: 'Sem ligação com o programa.' });
    return Promise.resolve({ resultado: 'falhou', avisos: [] });
  }
  return acompanhar(executar((a) => a.verificar!.responder({ grupo, resposta }), {}));
}

/** `true` quando algo foi gravado. */
export async function aplicarLote(descricao: string, operacoes: Operacao[], opcoes?: Opcoes): Promise<boolean> {
  return (await aplicarLoteDetalhado(descricao, operacoes, opcoes)) === 'gravou';
}
