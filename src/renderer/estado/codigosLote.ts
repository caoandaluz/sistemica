// A regra dos códigos que a interface edita, num lugar só (tabela e ficha): só a camada literal, nunca o SEM (do
// programa) nem os R17 (do vídeo).
import type { Operacao } from '../../compartilhado/operacoes';
import type { Alvo } from '../../compartilhado/tipos';

export const SEM = 'SEM';

type Aplicacao = { aplicacaoId: number; codigo: string; camada: 'literal' | 'r17' };

/** Aplicações literais ativas que o pesquisador pode editar. */
export function codigosEditaveis<T extends Aplicacao>(aplicacoes: T[]): T[] {
  return aplicacoes.filter((a) => a.camada === 'literal' && a.codigo !== SEM);
}

/** Do conjunto marcado às operações: tira todas as aplicações literais do que saiu e acrescenta o que entrou (citação vazia, fonte especialista). */
export function operacoesDeCodigos(alvo: Alvo, aplicacoes: Aplicacao[], marcados: Set<string>): Operacao[] {
  const atuais = codigosEditaveis(aplicacoes);
  const tem = new Set(atuais.map((a) => a.codigo));
  const a: Alvo = { video: alvo.video, id: alvo.id };
  const ops: Operacao[] = [];
  for (const c of atuais) if (!marcados.has(c.codigo)) ops.push({ tipo: 'codigo.remover', alvo: a, aplicacaoId: c.aplicacaoId });
  for (const codigo of marcados) {
    if (codigo === SEM || tem.has(codigo)) continue;
    ops.push({ tipo: 'codigo.adicionar', alvo: a, codigo, citacao: '', fonte: 'especialista', camada: 'literal' });
  }
  return ops;
}
