import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  timeout: 120_000,
  reporter: [['list']],
  // uma pasta temporária por rodada (o Electron lançado pelos testes herda TMP/TEMP), apagada no fim
  globalSetup: './tests/rodada-temporaria.ts',
});
