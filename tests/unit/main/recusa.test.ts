import { describe, expect, test } from 'vitest';
import { PILHA_VAZIA, recusaDoProjeto } from '../../../src/main/recusa';

// Recusa de um canal que grava com o projeto fechado no meio (revisão final da Etapa 3): o backup `antes-esquema` espera
// na fila; se o projeto fecha, a recusa leva o motivo do backup e a pilha vazia, sem ler a conexão fechada.

describe('recusaDoProjeto', () => {
  const pilha = { desfazer: 'Aplicar o esquema: X', refazer: null, ultimoLoteEm: '2026-11-30T00:00:00.000Z' };
  test('projeto aberto: a pilha dele', () => {
    const p = { banco: 'conexão', pilha: { estado: (b: string) => (b === 'conexão' ? pilha : PILHA_VAZIA) } };
    expect(recusaDoProjeto('motivo', p, true)).toEqual({ recusado: true, motivo: 'motivo', pilha });
  });

  test('projeto fechado no meio: o motivo e a pilha vazia, sem tocar na conexão', () => {
    const fechado = {
      banco: 'conexão fechada',
      pilha: {
        estado: (): never => {
          throw new Error('database is not open');
        },
      },
    };
    expect(recusaDoProjeto('Não foi possível fazer a cópia de segurança antes de aplicar o esquema; ele não foi aplicado.', fechado, false)).toEqual({
      recusado: true,
      motivo: 'Não foi possível fazer a cópia de segurança antes de aplicar o esquema; ele não foi aplicado.',
      pilha: PILHA_VAZIA,
    });
  });
});
