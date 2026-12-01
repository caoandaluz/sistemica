// Trabalho do canal de teste `teste.trabalhoLento` (contrato 4.1, v1.9). Fica fora de `TRABALHOS`: só o trabalhador
// de teste (`trabalhador-teste.ts`), que o app usa com `SISTEMICA_TESTE=1` fora do instalador, o serve; o trabalhador
// do app não o conhece.
import { open } from 'node:fs/promises';
import { z } from 'zod';
import { pararSeCancelado, type CtxTrabalho, type Trabalho } from './erros';

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Passo do trabalho de teste: um progresso a cada passo. */
const PASSO_TESTE_MS = 100;

const TesteLentoZ = z.object({ ms: z.number().int().min(0).max(600_000), parcial: z.string().min(1).nullable() }).strict();

/**
 * Só espera `ms`, com progresso e cancelamento cooperativo. Com `parcial`, grava devagar uma linha por passo nesse
 * arquivo (o `.parcial` do destino), como uma exportação em fluxo.
 */
async function testeLento(entrada: unknown, ctx: CtxTrabalho): Promise<{ ms: number }> {
  const { ms, parcial } = TesteLentoZ.parse(entrada);
  const arquivo = parcial ? await open(parcial, 'w') : null;
  try {
    for (let feito = 0; feito < ms; ) {
      pararSeCancelado(ctx);
      const passo = Math.min(PASSO_TESTE_MS, ms - feito);
      await esperar(passo);
      feito += passo;
      if (arquivo) await arquivo.write(`${feito}\n`);
      ctx.progresso(feito, ms);
    }
  } finally {
    await arquivo?.close();
  }
  return { ms };
}

/** Os trabalhos que só o trabalhador de teste serve. */
export const TRABALHOS_DE_TESTE_DO_APP: Record<string, Trabalho> = {
  'teste-lento': testeLento,
};
