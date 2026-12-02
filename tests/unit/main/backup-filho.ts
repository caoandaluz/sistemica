// Processo filho dos testes de morte de backups.test.ts, rodado com `node --import tsx`: faz um backup ou uma
// restauração e para no rename (síncrono ou assíncrono) que interessa (o do `.sqlite.parcial` do backup, ou o do `projeto.sqlite.restaurando`
// da restauração). Ali grava o arquivo de marca e fica parado até o pai matá-lo, como uma queda de energia.
// Uso: backup-filho.ts <marca> backup <pastaProjeto> | backup-filho.ts <marca> restaurar <pastaProjeto> <idBackup>
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { criarBackup, restaurarBackup } from '../../../src/main/backup/backups';
import { abrirBanco } from '../../../src/main/db/abrir';

const [marca, modo, pasta, id] = process.argv.slice(2);
if (!marca || !pasta || (modo !== 'backup' && modo !== 'restaurar')) {
  console.error('uso: backup-filho.ts <marca> backup|restaurar <pastaProjeto> [idBackup]');
  process.exit(2);
}

const parar = (de: string) => (modo === 'backup' ? de.endsWith('.sqlite.parcial') : de.endsWith(`${join(pasta, 'projeto.sqlite')}.restaurando`));
const original = fs.renameSync;
fs.renameSync = ((de: fs.PathLike, para: fs.PathLike) => {
  if (parar(String(de))) {
    fs.writeFileSync(marca, '');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); // parado aqui até morrer
  }
  original(de, para);
}) as typeof fs.renameSync;
// o fim do backup renomeia pelo `rename` de `node:fs/promises` (assíncrono, revisão final da Etapa 4, A-M2)
const originalAssinc = fs.promises.rename;
fs.promises.rename = (async (de: fs.PathLike, para: fs.PathLike) => {
  if (parar(String(de))) {
    fs.writeFileSync(marca, '');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); // parado aqui até morrer
  }
  return originalAssinc(de, para);
}) as typeof fs.promises.rename;
syncBuiltinESMExports();

void (async () => {
  if (modo === 'backup') {
    const banco = abrirBanco(join(pasta, 'projeto.sqlite'));
    await criarBackup(banco, pasta, 'manual');
  } else {
    await restaurarBackup(pasta, id ?? '', 'Pesquisador Teste');
  }
  console.error('o filho terminou sem parar no ponto marcado');
  process.exit(3);
})().catch((e: unknown) => {
  console.error(e instanceof Error ? `${e.name}: ${e.message}` : 'falha');
  process.exit(1);
});
