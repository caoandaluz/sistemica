import type { RespostaAbrirPacote } from '../api';

/**
 * O que o Início mostra quando "Abrir pacote" não instalou (`ja-instalado` fica com o Início, que oferece abrir o
 * projeto). `cancelado` sem `detalhe` é o diálogo fechado sem escolher: nada a dizer. `cancelado` com `detalhe` é a
 * conferência do banco do pacote cancelada (contrato 4.3): o detalhe do principal, como aviso, não como erro.
 */
export function mensagemDoPacote(r: Exclude<RespostaAbrirPacote, { idProjeto: string } | { erro: 'ja-instalado' }>): { tipo: 'aviso' | 'erro'; texto: string } | null {
  if (r.erro === 'cancelado') return r.detalhe ? { tipo: 'aviso', texto: r.detalhe } : null;
  if (r.erro === 'invalido') return { tipo: 'erro', texto: `Este pacote não pode ser instalado. ${r.detalhe ?? 'O arquivo não é um pacote do Sistemica.'}` };
  return { tipo: 'erro', texto: r.detalhe ?? 'Não foi possível instalar o pacote. Confira o espaço livre no disco e tente de novo.' };
}
