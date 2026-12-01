// Entrada de um processo isolado que aborta na leitura (como uma falta de memória fatal do V8 faria): o principal tem de
// recusar a importação e seguir. Carregada pelo tsx (boot-trabalhador.ts).
import { servirIsolado } from '../../../src/main/trabalho/isolado-servir';
import { TAREFA_LER_XLSX } from '../../../src/main/importar/ler-arquivo';

// numa thread, process.abort() não existe: matar o próprio processo faz o que uma falta de memória fatal faria
servirIsolado({ [TAREFA_LER_XLSX]: async () => void process.kill(process.pid, 'SIGKILL') });
