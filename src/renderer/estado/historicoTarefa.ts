// O progresso do trabalho fora da janela que a interface disparou (conferir com a origem e exportar o registro, no
// Histórico; exportar a tabela mestre, o QDPX e o pacote e analisar uma importação, em Importar e exportar; conferir o
// banco de um pacote, no Início): o principal manda `tarefa.progresso` com o rótulo do trabalho; aqui se guarda só o do
// trabalho que a tela começou, e "Cancelar" pede o fim dele pelo id do primeiro progresso. Uma loja só para o app: o
// principal roda um trabalho de cada vez e as telas desligam os botões de trabalho enquanto há um ativo. O componente
// `Progresso` desenha o estado e o "Cancelar".
import { api } from '../api';
import { criarLoja } from './loja';

export type TarefaAtiva = { id: string | null; rotulo: string; feito: number; total: number | null };

export const lojaTarefa = criarLoja<{ ativa: TarefaAtiva | null }>({ ativa: null });

/**
 * Roda `chamada` mostrando o progresso dos eventos com este `rotulo` (ou, quando `rotulo` é uma função, dos eventos cujo
 * rótulo passa nela: a análise do QDPX tem o rótulo dela); ao terminar (ou falhar), a tarefa some. `inicial` é o rótulo
 * mostrado antes do primeiro progresso (padrão: o próprio `rotulo`, quando é texto).
 */
export async function comProgresso<T>(rotulo: string | ((r: string) => boolean), chamada: () => Promise<T>, inicial?: string): Promise<T> {
  const aceita = typeof rotulo === 'string' ? (r: string) => r === rotulo : rotulo;
  const nome = inicial ?? (typeof rotulo === 'string' ? rotulo : 'Trabalhando');
  lojaTarefa.definir({ ativa: { id: null, rotulo: nome, feito: 0, total: null } });
  const desinscrever = api()?.tarefa?.aoProgresso((p) => {
    if (aceita(p.rotulo)) lojaTarefa.definir({ ativa: { id: p.id, rotulo: p.rotulo, feito: p.feito, total: p.total } });
  });
  try {
    return await chamada();
  } finally {
    desinscrever?.();
    lojaTarefa.definir({ ativa: null });
  }
}

/** Pede o fim da tarefa em andamento (o id vem com o primeiro progresso). */
export async function cancelarTarefa(): Promise<void> {
  const id = lojaTarefa.obter().ativa?.id;
  if (!id) return;
  try {
    await api()?.tarefa?.cancelar({ id });
  } catch {
    // o trabalho termina ou falha pelo caminho normal
  }
}
