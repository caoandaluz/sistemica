// Ações da ficha: monta as operações (contrato 4), manda como um lote e traduz a resposta. Nenhuma mudança de dado
// passa por outro caminho. Depois de qualquer lote, desfazer ou refazer a ficha se recarrega pela pilha (ver Ficha.tsx).
import type { ApiSistemica } from '../../preload/api';
import type { Operacao } from '../../compartilhado/operacoes';
import { type Alvo, type AplicacaoFicha, type Ficha } from '../../compartilhado/tipos';
import { api } from '../api';
import { lojaApp, mostrarAviso } from '../estado/app';
import { AnotacoesPendentes } from './anotacoesPendentes';

/** O preload real tem todos os canais; `ApiCasca` só declara os que a casca usa. */
export function apiReal(): ApiSistemica | null {
  return api() as unknown as ApiSistemica | null;
}

/** Um lote = uma ação do usuário = um passo de desfazer. `true` se passou; recusa vira aviso com o motivo. */
export async function aplicarLote(descricao: string, operacoes: Operacao[]): Promise<boolean> {
  const a = apiReal();
  if (!a?.lote) {
    mostrarAviso({ texto: 'Sem ligação com o programa.' });
    return false;
  }
  try {
    const r = await a.lote.aplicar({ descricao, operacoes });
    if ('erro' in r) {
      mostrarAviso({ texto: 'Nenhum projeto aberto.' });
      return false;
    }
    lojaApp.definir({ pilha: r.pilha });
    if ('recusado' in r) {
      mostrarAviso({ texto: r.motivo });
      return false;
    }
    return true;
  } catch {
    mostrarAviso({ texto: 'Não foi possível gravar. Tente de novo.' });
    return false;
  }
}

const SEM = 'SEM';

/** Códigos literais ativos que o pesquisador pode editar (o SEM é posto e tirado pelo programa). */
export function codigosEditaveis(aplicacoes: AplicacaoFicha[]): AplicacaoFicha[] {
  return aplicacoes.filter((a) => a.camada === 'literal' && a.codigo !== SEM);
}

/** Do conjunto marcado no editor para as operações: tira todas as aplicações literais do que saiu, acrescenta o que entrou. */
export function operacoesDeCodigos(alvo: Alvo, aplicacoes: AplicacaoFicha[], novos: Set<string>): Operacao[] {
  const atuais = codigosEditaveis(aplicacoes);
  const idsAtuais = new Set(atuais.map((a) => a.codigo));
  const operacoes: Operacao[] = [];
  for (const a of atuais) if (!novos.has(a.codigo)) operacoes.push({ tipo: 'codigo.remover', alvo, aplicacaoId: a.aplicacaoId });
  for (const codigo of novos) {
    if (codigo === SEM || idsAtuais.has(codigo)) continue;
    operacoes.push({ tipo: 'codigo.adicionar', alvo, codigo, citacao: '', fonte: 'especialista', camada: 'literal' });
  }
  return operacoes;
}

/** Nomes digitados (separados por ponto e vírgula) para a lista de atores; quem já estava mantém a regra. */
export function operacaoDeAtores(alvo: Alvo, atuais: Ficha['atores'], texto: string): Operacao | null {
  const nomes = [...new Set(texto.split(/[;\n]/).map((n) => n.trim()).filter((n) => n !== ''))];
  if (nomes.join('\u0000') === atuais.map((a) => a.ator).join('\u0000')) return null;
  return { tipo: 'atores.mudar', alvo, valor: nomes.map((ator) => ({ ator, regra: atuais.find((a) => a.ator === ator)?.regra ?? '' })) };
}

/** Cria ou edita uma anotação e devolve o id gravado (a criada é a de maior id deste comentário, com o texto enviado). */
async function gravarAnotacao(alvo: Alvo, anotacaoId: number | null, texto: string): Promise<number | null> {
  if (anotacaoId !== null) {
    const ok = await aplicarLote('Editar anotação', [{ tipo: 'anotacao.editar', alvo, anotacaoId, texto }]);
    return ok ? anotacaoId : null;
  }
  const ok = await aplicarLote('Anotar', [{ tipo: 'anotacao.criar', alvo, texto }]);
  if (!ok) return null;
  const f = await apiReal()?.comentario.obter(alvo);
  if (!f || 'erro' in f) return null;
  const criada = [...f.anotacoes].sort((x, y) => y.anotacaoId - x.anotacaoId).find((x) => x.texto === texto);
  return criada?.anotacaoId ?? null;
}

/** Uma só para o app: sobrevive à troca de comentário e de tela, e é o que o fechar da janela descarrega. */
export const anotacoes = new AnotacoesPendentes(gravarAnotacao);

let descargaRegistrada = false;

/** Registra uma vez a descarga ao fechar (o principal espera até 3 s). */
export function registrarDescargaAoFechar(): void {
  if (descargaRegistrada) return;
  const a = apiReal();
  if (typeof a?.aoAntesDeFechar !== 'function') return;
  descargaRegistrada = true;
  a.aoAntesDeFechar(() => anotacoes.descarregar());
}
