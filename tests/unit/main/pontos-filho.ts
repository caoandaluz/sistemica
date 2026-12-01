// Processo filho do teste de morte de pontos.test.ts, rodado com `node --import tsx`: restaura um ponto de salvamento e
// para no momento pedido, grava o arquivo de marca e fica parado até o pai matá-lo, como uma queda de energia.
// - `meio`: no meio da aplicação dos inversos (transação aberta, diário quente);
// - `commit`: com tudo aplicado, logo antes do COMMIT da transação de fora;
// - `depois`: depois de `restaurarPonto` voltar (transação gravada);
// - `nunca`: restaura e sai com código 0 (a mesma restauração, sem morte).
// Uso: pontos-filho.ts <marca> meio|commit|depois|nunca <pastaProjeto> <idPonto>
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirBanco, type Banco, type Instrucao } from '../../../src/main/db/abrir';
import { restaurarPonto } from '../../../src/main/db/pontos';

const [marca, quando, pasta, id] = process.argv.slice(2);
if (!marca || !pasta || !id || !['meio', 'commit', 'depois', 'nunca'].includes(quando ?? '')) {
  console.error('uso: pontos-filho.ts <marca> meio|commit|depois|nunca <pastaProjeto> <idPonto>');
  process.exit(2);
}

function parar(): void {
  writeFileSync(marca!, '');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); // parado aqui até morrer
}

const real = abrirBanco(join(pasta, 'projeto.sqlite'));
// cache pequeno: a transação derrama páginas no arquivo do banco antes do COMMIT, e a morte deixa o banco mexido pela
// metade com um diário quente (com o cache padrão, as páginas ficariam só na memória e o arquivo do banco intacto)
real.exec('PRAGMA cache_size=8');
// conta as escritas da restauração: o ponto automático e o lote gravam ~505 linhas, e os 500 inversos aplicados vêm
// depois; parar na 750ª é parar no meio dos inversos
let escritas = 0;
const PARAR_NA_ESCRITA = 750;
let profundidade = 0;
const banco: Banco = {
  exec: (sql) => real.exec(sql),
  pragma: (nome) => real.pragma(nome),
  fechar: () => real.fechar(),
  get isTransaction() {
    return real.isTransaction;
  },
  prepare(sql) {
    const s = real.prepare(sql);
    if (quando !== 'meio') return s;
    return new Proxy(s, {
      get(alvo, chave) {
        const v = Reflect.get(alvo, chave, alvo) as unknown;
        if (chave === 'run')
          return (...args: unknown[]) => {
            if (++escritas === PARAR_NA_ESCRITA) parar();
            return (v as (...a: unknown[]) => unknown).apply(alvo, args);
          };
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(alvo) : v;
      },
    }) as Instrucao;
  },
  transacao<T>(fn: () => T): T {
    return real.transacao(() => {
      profundidade++;
      try {
        const r = fn();
        if (profundidade === 1 && quando === 'commit') parar();
        return r;
      } finally {
        profundidade--;
      }
    });
  },
};

try {
  restaurarPonto(banco, Number(id), { autor: 'Pesquisador Teste', agora: () => new Date().toISOString(), admin: true });
} catch (e) {
  console.error(e instanceof Error ? `${e.name}: ${e.message}` : 'falha');
  process.exit(1);
}
if (quando === 'depois') parar();
if (quando !== 'nunca') {
  console.error('o filho terminou sem parar no ponto marcado');
  process.exit(3);
}
real.fechar();
process.exit(0);
