// Entrada do processo isolado nos testes: as tarefas do app mais as só de teste (eco, progresso, queda, falta de memória,
// erro com uma cadeia que não pode atravessar, tarefa que nunca responde). Carregada pelo tsx (boot-trabalhador.ts).
import { servirIsolado } from '../../../src/main/trabalho/isolado-servir';
import { TAREFAS_ISOLADAS } from '../../../src/main/trabalho/isolado-tarefas';

servirIsolado({
  ...TAREFAS_ISOLADAS,
  eco: async (entrada) => entrada,
  progresso: async (entrada, ctx) => {
    const n = (entrada as { n: number }).n;
    for (let i = 1; i <= n; i++) {
      await new Promise((r) => setTimeout(r, 20));
      ctx.progresso(i, n);
    }
    return { feito: n };
  },
  // numa thread, process.abort() não existe: matar o próprio processo faz o que uma falta de memória fatal faria
  abortar: async () => void process.kill(process.pid, 'SIGKILL'),
  estourar: async () => {
    const guardados: string[] = [];
    for (;;) guardados.push(`${'x'.repeat(1_000_000)}${guardados.length}`);
  },
  erro: async () => {
    throw Object.assign(new Error('CADEIA-SECRETA-DO-ARQUIVO'), { name: 'ErroLeituraXml', code: 'EXML' });
  },
  // nunca responde e mantém a thread viva (só uma promessa pendente não a manteria: a thread sairia sem resposta, "queda")
  pendurar: () => new Promise(() => void setInterval(() => undefined, 1_000)),
  heap: async () => (await import('node:v8')).getHeapStatistics().heap_size_limit,
});
