// Thread à parte (worker_threads) que confere a cópia de um backup: `integrity_check` numa conexão só de leitura e
// SHA-256 do arquivo (contrato 3.5). A cópia em si (`VACUUM INTO`) sai da conexão de escrita, no processo principal;
// aqui só se lê. Avisa que começou (antes disso, quem chama pode conferir no próprio processo) e devolve o resultado
// ou o erro com o código.
import { parentPort, workerData } from 'node:worker_threads';
import { conferirArquivo } from './conferir';

const porta = parentPort;
if (porta) {
  const { caminho } = workerData as { caminho: string };
  porta.postMessage({ tipo: 'comecou' });
  try {
    porta.postMessage({ tipo: 'ok', resultado: conferirArquivo(caminho) });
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
