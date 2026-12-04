// Tipos e erros dos trabalhos fora da janela (contrato 4, v1.9), comuns à thread e ao principal. Ficam fora de
// `registro.ts` (que reúne os trabalhos e, com eles, o ExcelJS e o SheetJS) para o principal importar só isto.

/** O que cada trabalho recebe além da entrada. */
export type CtxTrabalho = {
  /** Avança o progresso (zera o prazo de inatividade no principal). */
  progresso(feito: number, total: number | null): void;
  /** O principal pediu o fim: o trabalho para assim que puder (`pararSeCancelado`). */
  cancelado(): boolean;
  /** A pasta temporária deste trabalho (`sistemica-trabalho-*`), com o que o principal preparou nela; o principal a apaga. */
  pastaTemp: string;
};

export type Trabalho = (entrada: unknown, ctx: CtxTrabalho) => Promise<Uint8Array | object>;

/** O trabalho parou porque o principal pediu (`tarefa.cancelar`, fechar o projeto, sair do programa). */
export class ErroCancelado extends Error {
  override name = 'ErroCancelado';
  readonly code = 'ECANCELADO';
  constructor() {
    super('O trabalho foi cancelado.');
  }
}

/** O trabalho ficou sem avançar pelo prazo de inatividade e a thread foi terminada. */
export class ErroPrazo extends Error {
  override name = 'ErroPrazo';
  readonly code = 'EPRAZO';
  constructor() {
    super('O trabalho parou de avançar e foi interrompido.');
  }
}

/** Código do erro de uma thread que caiu (inclusive sem memória) ou nem começou. */
export const ETRABALHADOR = 'ETRABALHADOR';

/** Lança `ErroCancelado` se o principal pediu o fim. */
export function pararSeCancelado(ctx: Pick<CtxTrabalho, 'cancelado'>): void {
  if (ctx.cancelado()) throw new ErroCancelado();
}
