// Caminho único de mudança de dado da interface: tabela e ficha mandam suas ações por aqui. Um lote = uma ação do
// usuário = um passo de desfazer. A trava (`aguardarTrava`) é a mesma de desfazer e refazer: um de cada vez.
import type { Operacao } from '../../compartilhado/operacoes';
import type { Esquema } from '../../compartilhado/esquema';
import type { EsquemaSalvo, PedidoConfirmacao, Recusa, ResultadoLote, SemProjeto, TipoAtor } from '../../compartilhado/tipos';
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
  /**
   * Toda recusa ou falha volta só em `motivo`, sem o aviso global: quem chamou mostra a mensagem onde o pedido foi feito
   * (um diálogo), e ela não é anunciada duas vezes. A trava ocupada e o "sem projeto" também.
   */
  motivoSemAviso?: boolean;
  /** Os avisos de um lote gravado também não vão para o aviso global: quem chamou os mostra (o resultado da importação). */
  semAvisos?: boolean;
};

/**
 * Manda as operações como um lote só; atualiza a pilha, relê as linhas mudadas (quem guarda linhas se registra em
 * `aoMudarAlvos`) e o esquema ativo ou os atores que o lote mudou (`mudou`, em `aoMudar`) e traduz recusa e falha em aviso. A trava sempre solta. A descarga ao fechar espera os lotes em
 * andamento (`aguardarAcoes`), inclusive os que ainda esperam a trava.
 */
export function aplicarLoteDetalhado(descricao: string, operacoes: Operacao[], opcoes: Opcoes = {}): Promise<ResultadoDoLote> {
  return acompanhar(aplicar(descricao, operacoes, opcoes));
}

type Chamada = (a: NonNullable<ReturnType<typeof api>>) => Promise<ResultadoLote | Recusa | SemProjeto | PedidoConfirmacao>;

/**
 * Resultado completo: `avisos` traz todos (o aviso da tela mostra só o primeiro) e `motivo` o texto de uma recusa.
 * `pedido` (v1.9, `verificar.responder`): nada foi gravado e o principal pede confirmação (resultado `nada`).
 */
export type Detalhe = { resultado: ResultadoDoLote; avisos: string[]; motivo?: string; pedido?: PedidoConfirmacao; lote?: number };

/**
 * Caminho único de gravação: uma chamada ao principal que devolve um lote, com a trava, a pilha, os avisos e a releitura
 * das linhas mudadas. O lote da interface (`lote.aplicar`) e a resposta a um grupo (`verificar.responder`) passam por aqui.
 */
async function executar(chamar: Chamada, opcoes: Opcoes): Promise<Detalhe> {
  /** Falha sem lote: aviso global, ou (`motivoSemAviso`) só o `motivo`, para quem chamou mostrar. */
  const falhar = (texto: string): Detalhe => {
    if (opcoes.motivoSemAviso) return { resultado: 'falhou', avisos: [], motivo: texto };
    mostrarAviso({ texto });
    return { resultado: 'falhou', avisos: [] };
  };
  const a = api();
  if (!a) return falhar('Sem ligação com o programa.');
  // a primeira tentativa é síncrona: quem chama primeiro pega a trava primeiro
  const soltar = await aguardarTrava(opcoes.aguardar ?? ESPERA_ACAO_MS);
  if (!soltar) return falhar(AVISO_AGUARDE);
  try {
    const r = await chamar(a);
    if ('erro' in r) return falhar('Abra um projeto antes de editar.');
    // (v1.9) conflito sem confirmação: nada gravado, sem pilha nova; quem chamou pergunta e reenvia
    if ('confirmar' in r) return { resultado: 'nada', avisos: [], pedido: r };
    lojaApp.definir({ pilha: r.pilha });
    if ('recusado' in r) {
      if (!opcoes.motivoSemAviso) mostrarAviso({ texto: r.motivo });
      return { resultado: 'falhou', avisos: [], motivo: r.motivo };
    }
    if (r.lote === 0) {
      if (!opcoes.silencioso) mostrarAviso({ texto: r.avisos[0] ?? 'Nada mudou: já estava assim.' });
      return { resultado: 'nada', avisos: r.avisos, lote: 0 };
    }
    if (r.avisos.length > 0 && !opcoes.semAvisos) mostrarAviso({ texto: r.avisos.length === 1 ? r.avisos[0]! : `${r.avisos[0]} (e mais ${r.avisos.length - 1})` });
    // as linhas mudadas e, se o lote mudou o esquema ativo ou os atores (contrato 3.2), só o que `mudou` lista
    await Promise.all([avisarAlvosMudados(r.alvos), avisarMudou(r.mudou)]);
    return { resultado: 'gravou', avisos: r.avisos, lote: r.lote };
  } catch {
    return falhar('Não foi possível salvar. Tente de novo.');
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
 * conferido, só leitura…) vira aviso com o motivo, e também volta em `motivo`. (v1.9) Comentário do grupo mexido à mão:
 * nada é gravado e volta `pedido`; confirmando, reenvie com `confirmar` = `pedido.evento`.
 */
export function responderGrupoDetalhado(grupo: string, resposta: 'sim' | 'nao' | null, confirmar?: number): Promise<Detalhe> {
  if (!api()?.verificar) {
    mostrarAviso({ texto: 'Sem ligação com o programa.' });
    return Promise.resolve({ resultado: 'falhou', avisos: [] });
  }
  const entrada = confirmar === undefined ? { grupo, resposta } : { grupo, resposta, confirmar };
  return acompanhar(executar((a) => a.verificar!.responder(entrada), {}));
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

/**
 * Renomeia um código (`categoria.renomear`, admin; contrato 3.2): um lote, um passo de desfazer, pelo mesmo caminho dos
 * outros lotes (trava, pilha, e o `mudou: 'livro'` que faz as telas relerem o livro). A recusa do principal (nome fora
 * de 1 a 80 grafemas, repetido, sem modo administrador, só leitura) e as falhas (trava ocupada, sem projeto, sem ligação)
 * voltam em `motivo`, sem aviso global: a mensagem aparece só no diálogo.
 */
export function renomearCategoria(codigo: string, nome: string): Promise<Detalhe> {
  return acompanhar(executar((a) => a.lote!.aplicar({ descricao: 'Renomear categoria', operacoes: [{ tipo: 'categoria.renomear', codigo, nome }] }), { motivoSemAviso: true }));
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

/**
 * Aplica os itens escolhidos de uma análise de importação (`importar.aplicar`, admin; contrato 2.9 e 4, v1.9): um lote só,
 * um passo de desfazer, com o backup `antes-importacao` feito pelo principal. Pelo mesmo caminho dos outros lotes (trava,
 * pilha, releitura das linhas e do livro), sem aviso global: a tela de diferenças mostra o resultado, os avisos e a recusa
 * (`motivo`).
 */
export function aplicarImportacao(idAnalise: string, escolhidos: string[]): Promise<Detalhe> {
  if (!api()?.importar) return Promise.resolve({ resultado: 'falhou', avisos: [], motivo: 'Sem ligação com o programa.' });
  return acompanhar(executar((a) => a.importar!.aplicar({ idAnalise, escolhidos }), { motivoSemAviso: true, silencioso: true, semAvisos: true }));
}
