// O lado do processo isolado (revisão da Tarefa 7, Critical): recebe um pedido `{ tipo, entrada, heapMb, script }`, roda
// a tarefa do registro e manda o progresso e, no fim, o resultado ou o erro (só a classe e o código: a mensagem de um
// leitor de xlsx ou de XML pode citar o conteúdo lido). Um pedido por processo: o principal termina o processo quando a
// resposta chega. Funciona no `utilityProcess` do Electron (`process.parentPort`) e no `child_process.fork`
// (`process.send`).
// O limite de memória: o `utilityProcess` não aceita `--max-old-space-size` (conferido no Electron 45: o limite fica em
// ~4 GiB), então a tarefa roda numa thread deste processo, com `resourceLimits` (o `script` é este mesmo arquivo, que o
// principal passa). Sem memória, a thread cai (ou, numa alocação grande, o processo isolado inteiro): nos dois casos o
// processo sai sem resposta, e o principal recusa.
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

export type CtxIsolado = { progresso(feito: number, total: number | null): void };
/** Uma tarefa isolada: pura (entrada e caminhos que o principal passa), sem Electron nem o banco do projeto. */
export type TarefaIsolada = (entrada: unknown, ctx: CtxIsolado) => Promise<unknown>;

type PortaPai = { on(ev: 'message', fn: (e: { data: unknown }) => void): void; postMessage(m: unknown): void };
type Canal = { aoMensagem(fn: (m: unknown) => void): void; enviar(m: unknown): void };

function canal(): Canal {
  const pai = (process as unknown as { parentPort?: PortaPai }).parentPort;
  if (pai) return { aoMensagem: (fn) => pai.on('message', (e) => fn(e.data)), enviar: (m) => pai.postMessage(m) };
  return { aoMensagem: (fn) => void process.on('message', fn), enviar: (m) => void process.send?.(m as never) };
}

const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/** Roda a tarefa e manda cada mensagem por `enviar`. */
async function rodar(tarefas: Readonly<Record<string, TarefaIsolada>>, tipo: unknown, entrada: unknown, enviar: (m: unknown) => void): Promise<void> {
  const tarefa = typeof tipo === 'string' && Object.hasOwn(tarefas, tipo) ? tarefas[tipo] : undefined;
  if (!tarefa) {
    enviar({ tipo: 'erro', nome: 'Error', code: 'ETIPO' });
    return;
  }
  const ctx: CtxIsolado = {
    progresso: (feito, total) => {
      if (ok(feito) && (total === null || ok(total))) enviar({ tipo: 'progresso', feito, total });
    },
  };
  try {
    enviar({ tipo: 'ok', resultado: await tarefa(entrada, ctx) });
  } catch (e) {
    const x = (e ?? {}) as { name?: unknown; code?: unknown };
    enviar({ tipo: 'erro', nome: typeof x.name === 'string' ? x.name : 'Error', ...(typeof x.code === 'string' ? { code: x.code } : {}) });
  }
}

/** Atende o primeiro pedido com as `tarefas` dadas (no processo isolado, numa thread com o limite de memória). */
export function servirIsolado(tarefas: Readonly<Record<string, TarefaIsolada>>): void {
  if (!isMainThread) {
    // a thread do processo isolado: roda a tarefa e responde à thread principal dele
    const { tipo, entrada } = (workerData ?? {}) as { tipo?: unknown; entrada?: unknown };
    void rodar(tarefas, tipo, entrada, (m) => parentPort?.postMessage(m));
    return;
  }
  const c = canal();
  let atendido = false;
  c.aoMensagem((m) => {
    if (atendido) return;
    atendido = true;
    const { tipo, entrada, heapMb, script } = (m ?? {}) as { tipo?: unknown; entrada?: unknown; heapMb?: unknown; script?: unknown };
    if (typeof script !== 'string' || !ok(heapMb)) {
      // sem como pôr o limite de memória: roda aqui mesmo (só nos testes que não passam o script)
      void rodar(tarefas, tipo, entrada, c.enviar);
      return;
    }
    let respondeu = false;
    const w = new Worker(script, { workerData: { tipo, entrada }, resourceLimits: { maxOldGenerationSizeMb: heapMb } });
    w.on('message', (x: { tipo?: unknown }) => {
      if (x?.tipo === 'ok' || x?.tipo === 'erro') respondeu = true;
      c.enviar(x);
    });
    w.on('error', () => undefined); // sem memória ou queda da thread: a saída abaixo decide
    w.on('exit', () => {
      // a thread saiu sem resposta (sem memória, queda): o processo sai sem resposta, e o principal recusa
      if (!respondeu) process.exit(70);
    });
  });
}
