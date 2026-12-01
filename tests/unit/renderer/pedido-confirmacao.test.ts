import { beforeEach, describe, expect, it } from 'vitest';
import type { PedidoConfirmacao } from '../../../src/compartilhado/tipos';
import { definirApi } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import { lojaApp, mostrarAviso, passoEmAndamento } from '../../../src/renderer/estado/app';
import { responderGrupoDetalhado } from '../../../src/renderer/estado/lotes';
import { textoDoPedido } from '../../../src/renderer/revisao/pedidoConfirmacao';

// Troca de resposta com confirmação (contrato 3.2, v1.9; D1 = C, D6 = B): o principal devolve um `PedidoConfirmacao`
// (nada gravado); a interface pergunta com os rótulos e, confirmando, reenvia com `confirmar: <evento>`.

const PILHA = { desfazer: 'x', refazer: null, ultimoLoteEm: null };
const PEDIDO: PedidoConfirmacao = { confirmar: true, evento: 42, comentarios: ['Laje C0018', 'Laje C0024'], total: 2 };

beforeEach(() => {
  mostrarAviso(null);
  definirApi(null);
});

describe('responderGrupoDetalhado', () => {
  it('pedido de confirmação: volta em `pedido`, sem aviso nem pilha nova; confirmar vai junto no reenvio', async () => {
    const a = criarApiSimulada();
    const entradas: unknown[] = [];
    a.verificar = {
      ...a.verificar!,
      responder: async (e) => {
        entradas.push(e);
        return 'confirmar' in e ? { lote: 7, avisos: ['Mudanças substituídas em: Laje C0018, Laje C0024'], alvos: [], pilha: PILHA, mudou: [] } : PEDIDO;
      },
    };
    definirApi(a);
    lojaApp.definir({ pilha: { desfazer: null, refazer: null, ultimoLoteEm: null } });
    const d = await responderGrupoDetalhado('r10-h4', 'nao');
    expect(d).toEqual({ resultado: 'nada', avisos: [], pedido: PEDIDO });
    expect(lojaApp.obter().aviso).toBeNull();
    expect(lojaApp.obter().pilha.desfazer).toBeNull();
    expect(passoEmAndamento()).toBe(false);
    const c = await responderGrupoDetalhado('r10-h4', 'nao', PEDIDO.evento);
    expect(c.resultado).toBe('gravou');
    expect(entradas).toEqual([{ grupo: 'r10-h4', resposta: 'nao' }, { grupo: 'r10-h4', resposta: 'nao', confirmar: 42 }]);
    expect(lojaApp.obter().pilha).toEqual(PILHA);
  });
});

describe('textoDoPedido', () => {
  it('primeira resposta e troca, com os rótulos', () => {
    expect(textoDoPedido(PEDIDO, true)).toBe(
      'Estes comentários foram mexidos à mão, ou por uma importação, desde a preparação: Laje C0018, Laje C0024. Responder vale para o grupo inteiro e substitui essas mudanças. Ctrl+Z desfaz.',
    );
    expect(textoDoPedido(PEDIDO, false)).toBe(
      'Estes comentários foram mexidos à mão, ou por outra resposta ou importação: Laje C0018, Laje C0024. Trocar a resposta vale para o grupo inteiro e substitui essas mudanças. Ctrl+Z desfaz.',
    );
  });

  it('"e mais N" quando o total passa dos rótulos mostrados', () => {
    const vinte = Array.from({ length: 20 }, (_, i) => `Eduardo C${String(i + 1).padStart(4, '0')}`);
    expect(textoDoPedido({ confirmar: true, evento: 1, comentarios: vinte, total: 23 }, false)).toContain(`${vinte.join(', ')} e mais 3.`);
  });
});
