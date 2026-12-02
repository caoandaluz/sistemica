// O texto do diálogo de confirmação de `verificar.responder` (contrato 3.2, v1.9; D1 = C, D6 = B): os comentários em
// conflito (rótulos, nunca texto), "e mais N" quando o total passa dos mostrados.
import type { PedidoConfirmacao } from '../../compartilhado/tipos';

/** Os rótulos do pedido, com "e mais N" para os que não vieram (o principal manda até 20). */
export function rotulosDoPedido(p: PedidoConfirmacao): string {
  const resto = p.total - p.comentarios.length;
  return resto > 0 ? `${p.comentarios.join(', ')} e mais ${resto}` : p.comentarios.join(', ');
}

/** O texto do diálogo: `primeira` quando o grupo ainda não tinha resposta; senão, a troca. */
export function textoDoPedido(p: PedidoConfirmacao, primeira: boolean): string {
  const lista = rotulosDoPedido(p);
  return primeira
    ? `Estes comentários foram mexidos à mão, ou por uma importação, desde a preparação: ${lista}. Responder vale para o grupo inteiro e substitui essas mudanças. Ctrl+Z desfaz.`
    : `Estes comentários foram mexidos à mão, ou por outra resposta ou importação: ${lista}. Trocar a resposta vale para o grupo inteiro e substitui essas mudanças. Ctrl+Z desfaz.`;
}
