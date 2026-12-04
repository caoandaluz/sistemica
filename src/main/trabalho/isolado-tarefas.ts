// As tarefas que o processo isolado sabe rodar (revisão da Tarefa 7, Critical): a leitura de arquivos não confiáveis, o
// xlsx e (Tarefa 9) o QDPX. Roda só dentro do processo isolado.
import { TAREFA_LER_QDPX } from '../importar/analisar-entrada';
import { lerXlsxIsolado, TAREFA_LER_XLSX } from '../importar/ler-arquivo';
import { lerQdpxIsolado } from '../importar/ler-qdpx';
import type { TarefaIsolada } from './isolado-servir';

export const TAREFAS_ISOLADAS: Record<string, TarefaIsolada> = {
  [TAREFA_LER_XLSX]: lerXlsxIsolado,
  [TAREFA_LER_QDPX]: lerQdpxIsolado,
};
