// Thread à parte (worker_threads) que cria o banco do projeto na instalação de um pacote: `criarBancoDaOrigem` é
// síncrono e leva alguns segundos com o projeto real; no processo principal, a janela pararia de responder.
// Avisa que começou (antes disso, quem chama pode cair no caminho síncrono) e devolve ok ou o erro com o código
// (code/errcode), que separa erro de disco de origem ruim.
import { parentPort, workerData } from 'node:worker_threads';
import { criarBancoDaOrigem } from './criar';

const porta = parentPort;
if (porta) {
  const { pasta } = workerData as { pasta: string };
  porta.postMessage({ tipo: 'comecou' });
  try {
    criarBancoDaOrigem(pasta);
    porta.postMessage({ tipo: 'ok' });
  } catch (e) {
    const x = (e ?? {}) as { name?: unknown; message?: unknown; code?: unknown; errcode?: unknown };
    porta.postMessage({
      tipo: 'erro',
      nome: typeof x.name === 'string' ? x.name : 'Error',
      mensagem: typeof x.message === 'string' ? x.message : '',
      code: typeof x.code === 'string' ? x.code : undefined,
      errcode: typeof x.errcode === 'number' ? x.errcode : undefined,
    });
  }
}
