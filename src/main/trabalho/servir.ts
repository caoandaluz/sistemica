// O lado da thread dos trabalhos fora da janela: lê o pedido (`workerData`), roda o trabalho do tipo pedido e manda ao
// principal o progresso e, no fim, a saída ou o erro (só a classe e o código, nunca a mensagem). O pedido de cancelar
// chega por uma memória compartilhada (`Atomics`), que o trabalho lê a qualquer momento, até no meio de um laço
// síncrono. Separado das entradas da thread (`trabalhador.ts` e `trabalhador-teste.ts`) para elas e os testes servirem,
// pela mesma função, conjuntos diferentes de trabalhos.
import type { MessagePort } from 'node:worker_threads';
import type { CtxTrabalho, Trabalho } from './erros';

/** O pedido que o principal passa em `workerData`. */
export type PedidoThread = { tipo: string; entrada: unknown; pastaTemp: string; sinal: Int32Array };

/** O que a thread manda ao principal. */
export type MensagemDaThread =
  | { tipo: 'progresso'; feito: number; total: number | null }
  | { tipo: 'ok'; resultado: Uint8Array | object }
  | { tipo: 'erro'; nome: string; code?: string; errcode?: number };

/** Uma porta que envia mensagens (a `parentPort` da thread). */
type Porta = Pick<MessagePort, 'postMessage'>;

const numeroValido = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/** Bytes prontos para transferir: só um `ArrayBuffer` inteiro e próprio (um `Buffer` pequeno do bloco do Node é copiado). */
function paraTransferir(b: Uint8Array): Uint8Array<ArrayBuffer> {
  const buf = b.buffer;
  if (buf instanceof ArrayBuffer && b.byteOffset === 0 && b.byteLength === buf.byteLength) return b as Uint8Array<ArrayBuffer>;
  return new Uint8Array(b);
}

function enviarSaida(porta: Porta, r: Uint8Array | object): void {
  if (!(r instanceof Uint8Array)) {
    porta.postMessage({ tipo: 'ok', resultado: r } satisfies MensagemDaThread);
    return;
  }
  const bytes = paraTransferir(r);
  try {
    porta.postMessage({ tipo: 'ok', resultado: bytes } satisfies MensagemDaThread, [bytes.buffer]);
  } catch {
    // buffer que não se transfere (marcado pelo Node): vai copiado
    porta.postMessage({ tipo: 'ok', resultado: new Uint8Array(bytes) } satisfies MensagemDaThread);
  }
}

/**
 * Só a classe e o código atravessam a fronteira da thread (revisão da Tarefa 2, M3): a mensagem de um leitor de xlsx
 * ou de XML pode citar o conteúdo lido (uma célula, um trecho), e nunca pode chegar ao registro do principal. O código
 * numérico do SQLite (`errcode`, só um número) também atravessa: é por ele que disco cheio ou sem acesso se separa de
 * arquivo ruim (revisão dos Steps 4 a 6, Important 1).
 */
function erroParaMensagem(e: unknown): MensagemDaThread {
  const x = (e ?? {}) as { name?: unknown; code?: unknown; errcode?: unknown };
  return {
    tipo: 'erro',
    nome: typeof x.name === 'string' ? x.name : 'Error',
    ...(typeof x.code === 'string' ? { code: x.code } : {}),
    ...(typeof x.errcode === 'number' && Number.isSafeInteger(x.errcode) ? { errcode: x.errcode } : {}),
  };
}

/** Roda o pedido com os `trabalhos` dados e responde pela `porta`. */
export function servir(porta: Porta, dados: unknown, trabalhos: Readonly<Record<string, Trabalho>>): void {
  const pedido = dados as PedidoThread;
  const ctx: CtxTrabalho = {
    pastaTemp: pedido.pastaTemp,
    cancelado: () => Atomics.load(pedido.sinal, 0) !== 0,
    progresso(feito, total) {
      if (!numeroValido(feito) || (total !== null && !numeroValido(total))) return;
      porta.postMessage({ tipo: 'progresso', feito, total } satisfies MensagemDaThread);
    },
  };
  const trabalho = Object.hasOwn(trabalhos, pedido.tipo) ? trabalhos[pedido.tipo] : undefined;
  if (!trabalho) {
    porta.postMessage({ tipo: 'erro', nome: 'Error', code: 'ETIPO' } satisfies MensagemDaThread);
    return;
  }
  void (async () => {
    try {
      enviarSaida(porta, await trabalho(pedido.entrada, ctx));
    } catch (e) {
      porta.postMessage(erroParaMensagem(e));
    }
  })();
}
