// Saída do programa (contrato 4, v1.9; revisão da Tarefa 2, M2): o prazo de 10 s conta desde o começo do fechamento
// (inclui a descarga da interface), e a saída é uma só: fechar a janela e o `will-quit` chamam `encerrar`, e a segunda
// chamada espera a mesma saída, sem um prazo novo. Os canais são registrados de verdade com um Electron de mentira.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test, vi } from 'vitest';
import { limparTemporarias, temporaria } from '../../temporarias';

vi.mock('electron', () => ({
  app: { getVersion: () => '0.4.0', getPath: () => tmpdir() },
  ipcMain: { handle: () => undefined },
  dialog: {},
  nativeImage: {},
  shell: {},
}));

const { registrarCanais } = await import('../../../src/main/ipc');
const { registrarLonga } = await import('../../../src/main/trabalho/longas');

afterAll(limparTemporarias);

test('o prazo conta desde o começo do fechamento; a segunda chamada é a mesma saída, sem prazo novo', async () => {
  const pasta = temporaria(join(tmpdir(), 'sis-encerrar-'));
  const canais = registrarCanais({ janela: () => null, raiz: join(pasta, 'projetos'), arquivoPreferencias: join(pasta, 'preferencias.json') });
  const t0 = Date.now();
  const cancelamentos: number[] = [];
  let soltar: () => void = () => undefined;
  registrarLonga(
    'trabalho de teste',
    new Promise<void>((r) => (soltar = r)),
    () => {
      cancelamentos.push(Date.now() - t0);
      soltar();
    },
  );
  // o fechamento começou 900 ms antes (a descarga da interface levou esse tempo): sobram 100 ms dos 1.000
  await canais.encerrar(1000, t0 - 900);
  expect(cancelamentos).toHaveLength(1);
  expect(cancelamentos[0]!).toBeGreaterThanOrEqual(80);
  expect(cancelamentos[0]!).toBeLessThan(600);

  // o will-quit chama de novo: a mesma saída, já terminada (nada é esperado de novo)
  registrarLonga('backup', new Promise((r) => setTimeout(r, 2000)));
  const t1 = Date.now();
  await canais.encerrar(1000);
  expect(Date.now() - t1).toBeLessThan(200);
  expect(cancelamentos).toHaveLength(1);
});
