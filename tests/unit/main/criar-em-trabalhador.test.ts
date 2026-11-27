import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test, vi } from 'vitest';
import { criadorEmTrabalhador } from '../../../src/main/db/criar-em-trabalhador';

// A criação do banco numa thread à parte devolve o mesmo que o caminho síncrono: ok, ou o erro com code/errcode
// (que separam erro de disco de origem ruim). Aqui o "trabalhador" é um script mínimo que imita o de verdade.

const pasta = mkdtempSync(join(tmpdir(), 'sis-trabalhador-'));
afterAll(() => rmSync(pasta, { recursive: true, force: true }));

function script(nome: string, corpo: string): string {
  const arquivo = join(pasta, nome);
  writeFileSync(arquivo, `const { parentPort, workerData } = require('node:worker_threads');\n${corpo}\n`);
  return arquivo;
}

describe('criadorEmTrabalhador', { timeout: 30_000 }, () => {
  test('ok: resolve, e a pasta chega ao trabalhador', async () => {
    const marca = join(pasta, 'marca.txt');
    const s = script('ok.cjs', `parentPort.postMessage({ tipo: 'comecou' }); require('node:fs').writeFileSync(${JSON.stringify(marca)}, workerData.pasta); parentPort.postMessage({ tipo: 'ok' });`);
    const reserva = vi.fn();
    await expect(criadorEmTrabalhador(s, reserva)('C:/projeto.instalando')).resolves.toBeUndefined();
    expect(reserva).not.toHaveBeenCalled();
    expect(readFileSync(marca, 'utf8')).toBe('C:/projeto.instalando');
  });

  test('erro do SQLite (disco cheio): rejeita com nome, mensagem, code e errcode do original', async () => {
    const s = script(
      'cheio.cjs',
      `parentPort.postMessage({ tipo: 'comecou' }); parentPort.postMessage({ tipo: 'erro', nome: 'Error', mensagem: 'database or disk is full', code: 'ERR_SQLITE_ERROR', errcode: 13 });`,
    );
    await expect(criadorEmTrabalhador(s, vi.fn())('x')).rejects.toMatchObject({ name: 'Error', message: 'database or disk is full', code: 'ERR_SQLITE_ERROR', errcode: 13 });
  });

  test('origem ruim (erro sem código): rejeita sem code, como o síncrono', async () => {
    const s = script('ruim.cjs', `parentPort.postMessage({ tipo: 'comecou' }); parentPort.postMessage({ tipo: 'erro', nome: 'Error', mensagem: 'mestre.csv sem as colunas esperadas' });`);
    const e = (await criadorEmTrabalhador(s, vi.fn())('x').catch((x: unknown) => x)) as Error & { code?: unknown };
    expect(e.message).toBe('mestre.csv sem as colunas esperadas');
    expect(e.code).toBeUndefined();
  });

  test('o trabalhador nem começa (script ausente): cai no caminho síncrono', async () => {
    const reserva = vi.fn();
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await expect(criadorEmTrabalhador(join(pasta, 'nao-existe.cjs'), reserva)('C:/p')).resolves.toBeUndefined();
    } finally {
      erro.mockRestore();
    }
    expect(reserva).toHaveBeenCalledWith('C:/p');
  });

  test('o trabalhador cai no meio: falha com ETRABALHADOR (conta como falha, não como pacote ruim), sem o caminho síncrono', async () => {
    const reserva = vi.fn();
    const s = script('cai.cjs', `parentPort.postMessage({ tipo: 'comecou' }); setTimeout(() => process.exit(3), 50);`);
    await expect(criadorEmTrabalhador(s, reserva)('x')).rejects.toMatchObject({ code: 'ETRABALHADOR' });
    expect(reserva).not.toHaveBeenCalled();
  });
});
