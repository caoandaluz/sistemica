import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/paridade/**/*.test.ts'],
    environment: 'node',
    // folga para máquina carregada (vários processos de teste ao mesmo tempo): os testes do banco e da paridade
    // passam de 5 s sob carga; um teste travado de verdade ainda para em 1 min
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // uma pasta temporária por rodada, apagada no fim (e as sobras de rodadas interrompidas, na seguinte)
    globalSetup: ['tests/rodada-temporaria.ts'],
  },
});
