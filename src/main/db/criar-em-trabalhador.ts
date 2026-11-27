// Criação do banco numa thread à parte (ver criar-trabalhador.ts), com a mesma forma de erro do caminho síncrono.
// Sem import de Electron nem do `?modulePath`: quem chama passa o caminho do script do trabalhador.
import { Worker } from 'node:worker_threads';

type Mensagem =
  | { tipo: 'comecou' }
  | { tipo: 'ok' }
  | { tipo: 'erro'; nome: string; mensagem: string; code?: string; errcode?: number };

/**
 * `(pasta) => Promise<void>` que cria o banco no trabalhador `script`. Se o trabalhador nem chega a começar (script
 * ausente, thread recusada), cai em `reserva` (o caminho síncrono), para a instalação não depender disso. Se ele cai
 * no meio, o erro vem com código `ETRABALHADOR`: conta como falha (tenta de novo), não como pacote ruim.
 */
export function criadorEmTrabalhador(script: string, reserva: (pasta: string) => unknown): (pasta: string) => Promise<void> {
  return (pasta) =>
    new Promise<void>((resolver, rejeitar) => {
      let comecou = false;
      let acabou = false;
      const fim = (erro?: unknown) => {
        if (acabou) return;
        acabou = true;
        if (erro === undefined) resolver();
        else rejeitar(erro);
      };
      let w: Worker;
      try {
        w = new Worker(script, { workerData: { pasta } });
      } catch (e) {
        console.error(`[criar-banco] trabalhador recusado (${e instanceof Error ? e.name : 'falha'}); criando no processo principal`);
        try {
          reserva(pasta);
          fim();
        } catch (x) {
          fim(x);
        }
        return;
      }
      w.on('message', (m: Mensagem) => {
        if (m.tipo === 'comecou') comecou = true;
        else if (m.tipo === 'ok') fim();
        else
          fim(
            Object.assign(new Error(m.mensagem), {
              name: m.nome,
              ...(m.code !== undefined ? { code: m.code } : {}),
              ...(m.errcode !== undefined ? { errcode: m.errcode } : {}),
            }),
          );
      });
      w.on('error', (e) => {
        if (acabou) return;
        if (!comecou) {
          console.error(`[criar-banco] trabalhador não começou (${e.name}); criando no processo principal`);
          try {
            reserva(pasta);
            fim();
          } catch (x) {
            fim(x);
          }
          return;
        }
        fim(Object.assign(new Error('a criação do banco parou no meio'), { code: 'ETRABALHADOR' }));
      });
      w.on('exit', (codigo) => fim(Object.assign(new Error(`a criação do banco parou (código ${codigo})`), { code: 'ETRABALHADOR' })));
    });
}
