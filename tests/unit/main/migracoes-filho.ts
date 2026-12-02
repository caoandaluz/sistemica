// Processo filho do teste de morte de migracoes.test.ts, rodado com `node --import tsx --import importar-raw.mjs`:
// migra um banco v1 por `migrarComBackup` e para no momento pedido, grava o arquivo de marca e fica parado até o pai
// matá-lo, como uma queda de energia.
// - `backup`: no rename do `.sqlite.parcial` do backup `antes-migracao` (o banco ainda não foi mexido);
// - `meio`: na transação da migração, com o DDL da v2 e o `user_version = 2` feitos e o lote ainda não gravado;
// - `commit`: com tudo feito na transação, logo antes do COMMIT;
// - `depois`: depois de `migrarComBackup` voltar (transação gravada);
// - `nunca`: migra e sai com código 0 (a mesma migração, sem morte).
// Em `meio` e `commit`, antes de parar, o filho lê todas as tabelas com o cache pequeno: as páginas mudadas pela
// transação derramam no arquivo do banco antes do COMMIT, e a morte deixa o banco mexido pela metade com um diário
// quente (sem isso, as poucas páginas da migração ficariam só na memória e o arquivo do banco intacto).
// Uso: migracoes-filho.ts <marca> backup|meio|commit|depois|nunca <pastaProjeto> <idProjeto>
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { abrirBanco, type Instrucao } from '../../../src/main/db/abrir';
import { migrarComBackup } from '../../../src/main/db/migracoes';

const [marca, quando, pasta, idProjeto] = process.argv.slice(2);
if (!marca || !pasta || !idProjeto || !['backup', 'meio', 'commit', 'depois', 'nunca'].includes(quando ?? '')) {
  console.error('uso: migracoes-filho.ts <marca> backup|meio|commit|depois|nunca <pastaProjeto> <idProjeto>');
  process.exit(2);
}

function parar(): void {
  fs.writeFileSync(marca!, '');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); // parado aqui até morrer
}

const banco = abrirBanco(join(pasta, 'projeto.sqlite'));
banco.exec('PRAGMA cache_size=2');

/** Lê todas as tabelas: com o cache cheio de páginas mudadas, o SQLite as derrama no arquivo do banco. */
function derramar(): void {
  const tabelas = banco.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name").all() as { name: string }[];
  for (const t of tabelas) banco.prepare(`SELECT * FROM "${t.name}"`).all();
}

if (quando === 'backup') {
  const original = fs.renameSync;
  fs.renameSync = ((de: fs.PathLike, para: fs.PathLike) => {
    if (String(de).endsWith('.sqlite.parcial')) parar();
    original(de, para);
  }) as typeof fs.renameSync;
  // o fim do backup renomeia pelo `rename` de `node:fs/promises` (assíncrono, revisão final da Etapa 4, A-M2)
  const originalAssinc = fs.promises.rename;
  fs.promises.rename = (async (de: fs.PathLike, para: fs.PathLike) => {
    if (String(de).endsWith('.sqlite.parcial')) parar();
    return originalAssinc(de, para);
  }) as typeof fs.promises.rename;
  syncBuiltinESMExports();
}

// os ganchos trocam os métodos do próprio objeto do banco: o backup (`VACUUM INTO`) só aceita o banco que abrirBanco
// devolveu, e um invólucro novo não seria reconhecido
if (quando === 'meio') {
  const prepare = banco.prepare;
  banco.prepare = (sql: string): Instrucao => {
    const s = prepare(sql);
    if (!sql.startsWith('INSERT INTO lote')) return s;
    const run = s.run.bind(s);
    return Object.assign(s, {
      run: (...args: Parameters<Instrucao['run']>) => {
        if (Number(banco.pragma('user_version')) === 2) {
          derramar();
          parar();
        }
        return run(...args);
      },
    });
  };
}
if (quando === 'commit') {
  const transacao = banco.transacao;
  let profundidade = 0;
  banco.transacao = <T>(fn: () => T): T =>
    transacao(() => {
      profundidade++;
      try {
        const r = fn();
        if (profundidade === 1 && Number(banco.pragma('user_version')) === 2) {
          derramar();
          parar();
        }
        return r;
      } finally {
        profundidade--;
      }
    });
}

void (async () => {
  const r = await migrarComBackup(banco, pasta, { idProjeto });
  if (!('migrou' in r) || !r.migrou) {
    console.error(`a migração não aconteceu: ${JSON.stringify(r)}`);
    process.exit(1);
  }
  if (quando === 'depois') parar();
  if (quando !== 'nunca') {
    console.error('o filho terminou sem parar no ponto marcado');
    process.exit(3);
  }
  banco.fechar();
  process.exit(0);
})().catch((e: unknown) => {
  console.error(e instanceof Error ? `${e.name}: ${e.message}` : 'falha');
  process.exit(1);
});
