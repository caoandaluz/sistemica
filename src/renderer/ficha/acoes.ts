// Ações da ficha: monta as operações (contrato 4), manda como um lote e traduz a resposta. Nenhuma mudança de dado
// passa por outro caminho. Depois de qualquer lote, desfazer ou refazer a ficha se recarrega pela pilha (ver Ficha.tsx).
import type { ApiSistemica } from '../../preload/api';
import type { Operacao } from '../../compartilhado/operacoes';
import { type Alvo, type Ficha } from '../../compartilhado/tipos';
import { api } from '../api';
import { aplicarLoteDetalhado } from '../estado/lotes';
import { AnotacoesPendentes } from './anotacoesPendentes';

/** O preload real tem todos os canais; `ApiCasca` só declara os que a casca usa. */
export function apiReal(): ApiSistemica | null {
  return api() as unknown as ApiSistemica | null;
}

export { aplicarLote } from '../estado/lotes';
export { codigosEditaveis, operacoesDeCodigos } from '../estado/codigosLote';

/** Nomes digitados (separados por ponto e vírgula) para a lista de atores; quem já estava mantém a regra. */
export function operacaoDeAtores(alvo: Alvo, atuais: Ficha['atores'], texto: string): Operacao | null {
  const nomes = [...new Set(texto.split(/[;\n]/).map((n) => n.trim()).filter((n) => n !== ''))];
  if (nomes.join('\u0000') === atuais.map((a) => a.ator).join('\u0000')) return null;
  return { tipo: 'atores.mudar', alvo, valor: nomes.map((ator) => ({ ator, regra: atuais.find((a) => a.ator === ator)?.regra ?? '' })) };
}

/** Tempo máximo esperando a trava de lotes: dentro dos 3 s que o principal dá ao fechar a janela. */
const ESPERA_TRAVA_MS = 2500;

/**
 * Cria ou edita uma anotação e devolve o id gravado (a criada é a de maior id deste comentário, com o texto enviado).
 * Espera a trava de lotes em vez de desistir; se não gravou, falha (a anotação continua pendente e grava de novo).
 */
async function gravarAnotacao(alvo: Alvo, anotacaoId: number | null, texto: string): Promise<number | null> {
  const opcoes = { aguardar: ESPERA_TRAVA_MS, silencioso: true };
  if (anotacaoId !== null) {
    const r = await aplicarLoteDetalhado('Editar anotação', [{ tipo: 'anotacao.editar', alvo, anotacaoId, texto }], opcoes);
    if (r === 'falhou') throw new Error('anotação não gravada');
    return anotacaoId;
  }
  const r = await aplicarLoteDetalhado('Anotar', [{ tipo: 'anotacao.criar', alvo, texto }], opcoes);
  if (r === 'falhou') throw new Error('anotação não gravada');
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
