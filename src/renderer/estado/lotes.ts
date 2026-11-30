// Caminho único de mudança de dado da interface: tabela e ficha mandam suas ações por aqui. Um lote = uma ação do
// usuário = um passo de desfazer. A trava (`aguardarTrava`) é a mesma de desfazer e refazer: um de cada vez.
import type { Operacao } from '../../compartilhado/operacoes';
import type { Esquema } from '../../compartilhado/esquema';
import type { EsquemaSalvo, Recusa, ResultadoLote, SemProjeto, TipoAtor } from '../../compartilhado/tipos';
import { api } from '../api';
import { acompanhar, aguardarTrava, avisarAlvosMudados, avisarMudou, AVISO_AGUARDE, ESPERA_ACAO_MS, lojaApp, mostrarAviso } from './app';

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
 * `aoMudarAlvos`) e o esquema ativo ou os atores que o lote mudou (`mudou`, em `aoMudar`) e traduz recusa e falha em aviso. A trava sempre solta. A descarga ao fechar espera os lotes em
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
    // as linhas mudadas e, se o lote mudou o esquema ativo ou os atores (contrato 3.2), só o que `mudou` lista
    await Promise.all([avisarAlvosMudados(r.alvos), avisarMudou(r.mudou)]);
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

/**
 * Classifica um ator (país e tipo) ou volta à sugestão embutida (`limpar`), num lote só, um passo de desfazer, pelo mesmo
 * caminho que as demais gravações: trava, pilha, avisos e a releitura dos atores que o `mudou` pede.
 */
export function classificarAtor(pedido: { ator: string; pais: string; tipo: TipoAtor } | { ator: string; limpar: true }): Promise<ResultadoDoLote> {
  if (!api()?.atores) {
    mostrarAviso({ texto: 'Sem ligação com o programa.' });
    return Promise.resolve('falhou');
  }
  return acompanhar(executar((a) => a.atores!.classificar(pedido), {}).then((d) => d.resultado));
}

/** `true` quando algo foi gravado. */
export async function aplicarLote(descricao: string, operacoes: Operacao[], opcoes?: Opcoes): Promise<boolean> {
  return (await aplicarLoteDetalhado(descricao, operacoes, opcoes)) === 'gravou';
}

/**
 * Aplica o esquema salvo `id` (ou, com `null`, tira o esquema ativo): modo administrador, backup `antes-esquema` antes
 * (falha recusa), um lote com o evento `esquema.ativar`, um passo de desfazer (contrato 4). Pelo mesmo caminho dos outros
 * lotes: trava, pilha, avisos e a releitura do esquema ativo que o `mudou` pede. A recusa volta em `motivo`.
 */
export function ativarEsquema(id: number | null): Promise<Detalhe> {
  if (!api()?.esquema) {
    mostrarAviso({ texto: 'Sem ligação com o programa.' });
    return Promise.resolve({ resultado: 'falhou', avisos: [] });
  }
  return acompanhar(executar((a) => a.esquema!.ativar({ id }), {}));
}

/** Resultado de salvar ou apagar um esquema (fora do registro: sem lote, sem desfazer). */
export type ResultadoEsquemaSalvo = { ok: true; id: number } | { ok: false; motivo: string };

/**
 * Grava fora do registro (`esquema.salvar` e `esquema.apagar`, contrato 2.3 e 4), com a mesma trava dos lotes (um de
 * cada vez). A recusa do principal (nome repetido, 50 salvos, só leitura, esquema que não confere com o livro) volta com
 * o motivo, sem aviso global: quem chamou mostra onde o pedido foi feito.
 */
async function foraDoRegistro(
  verbo: 'salvar' | 'apagar',
  chamar: (a: NonNullable<ReturnType<typeof api>>) => Promise<{ id: number } | { ok: true } | Recusa | SemProjeto>,
  id: number,
): Promise<ResultadoEsquemaSalvo> {
  const a = api();
  if (!a?.esquema) return { ok: false, motivo: 'Sem ligação com o programa.' };
  const soltar = await aguardarTrava(ESPERA_ACAO_MS);
  if (!soltar) return { ok: false, motivo: AVISO_AGUARDE };
  try {
    const r = await chamar(a);
    if ('erro' in r) return { ok: false, motivo: `Abra um projeto antes de ${verbo}.` };
    if ('recusado' in r) return { ok: false, motivo: r.motivo };
    return { ok: true, id: 'id' in r ? r.id : id };
  } catch {
    return { ok: false, motivo: `Não foi possível ${verbo}. Tente de novo.` };
  } finally {
    soltar();
  }
}

/** Salva o esquema: sem `id`, cria um novo; com `id`, troca o conteúdo daquele. */
export function salvarEsquema(pedido: { id?: number; conteudo: Esquema }): Promise<ResultadoEsquemaSalvo> {
  return acompanhar(foraDoRegistro('salvar', (a) => a.esquema!.salvar(pedido.id === undefined ? { conteudo: pedido.conteudo } : { id: pedido.id, conteudo: pedido.conteudo }), pedido.id ?? 0));
}

/** Apaga o esquema salvo (o esquema ativo, uma cópia completa, não muda). */
export function apagarEsquema(id: number): Promise<ResultadoEsquemaSalvo> {
  return acompanhar(foraDoRegistro('apagar', (a) => a.esquema!.apagar({ id }), id));
}

/** Os esquemas salvos (leitura; `null` se não deu para ler). */
export async function listarEsquemas(): Promise<EsquemaSalvo[] | null> {
  const listar = api()?.esquema?.listar;
  if (!listar) return null;
  try {
    const r = await listar();
    return Array.isArray(r) ? r : null;
  } catch {
    return null;
  }
}
