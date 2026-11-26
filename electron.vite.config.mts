import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  main: {
    build: { outDir: 'out/main' },
  },
  preload: {
    // janela com sandbox: o preload precisa sair em CommonJS
    build: { outDir: 'out/preload', rollupOptions: { output: { format: 'cjs' } } },
  },
  renderer: {
    root: resolve('src/renderer'),
    base: './',
    build: { outDir: resolve('out/renderer'), rollupOptions: { input: resolve('src/renderer/index.html') } },
    plugins: [react()],
  },
});
