import type { Alvo, PilhaEstado, Preferencias } from '../../compartilhado/tipos';
import { api, type RespostaDesfazer } from '../api';
import { criarLoja } from './loja';
import { ir, lojaNavegacao, reiniciarNavegacao, type Destino } from './navegacao';

export type Aviso = { texto: string; acao?: { rotulo: string; destino: Destino } };
export type ProjetoAberto = { idProjeto: string; somenteLeitura: boolean; videoDisponivel: Record<'L' | 'E', boolean> };

export const lojaApp = criarLoja<{
  projeto: ProjetoAberto | null;
  preferencias: Preferencias | null;
  pilha: PilhaEstado;
  aviso: Aviso | null;
}>({
  projeto: null,
  preferencias: null,
  pilha: { desfazer: null, refazer: null, ultimoLoteEm: null },
  aviso: null,
});

/** Sobe a cada "Atualizar"; a Tabela mestre e a Ficha assinam e recarregam. */
export const lojaAtualizacao = criarLoja<{ versao: number }>({ versao: 0 });

export function atualizar(): void {
  lojaAtualizacao.definir((s) => ({ versao: s.versao + 1 }));
}

export async function carregarPreferencias(): Promise<void> {
  const a = api();
  if (!a) return;
  lojaApp.definir({ preferencias: await a.preferencias.obter() });
}

export async function mudarPreferencia<K extends keyof Preferencias>(chave: K, valor: Preferencias[K]): Promise<void> {
  const a = api();
  if (!a) return;
  try {
    await a.preferencias.mudar({ chave, valor });
    await carregarPreferencias();
  } catch {
    mostrarAviso({ texto: 'Não foi possível gravar a configuração. Tente de novo.' });
  }
}

export async function abrirProjeto(idProjeto: string): Promise<string | null> {
  const a = api();
  if (!a) return 'Sem ligação com o programa.';
  try {
    const r = await a.projeto.abrir({ idProjeto });
    if ('erro' in r) return 'O banco deste projeto está danificado. Peça ajuda a quem enviou o pacote.';
    const pilha = await a.pilha.obter();
    reiniciarNavegacao();
    lojaApp.definir({ projeto: { idProjeto, somenteLeitura: r.somenteLeitura, videoDisponivel: r.videoDisponivel }, aviso: null, pilha });
    return null;
  } catch {
    return 'Não foi possível abrir o projeto. Tente de novo.';
  }
}

export function fecharProjeto(): void {
  lojaApp.definir({ projeto: null, aviso: null });
}

export function mostrarAviso(aviso: Aviso | null): void {
  lojaApp.definir({ aviso });
}

function alvoEstaNaTela(destino: Destino, alvos: Alvo[]): boolean {
  const a = destino.alvo;
  return destino.aba === 'ficha' && !destino.lateral && !!a && alvos.some((x) => x.video === a.video && x.id === a.id);
}

const ouvintesDeAlvos = new Set<(alvos: Alvo[]) => void | Promise<void>>();

/** Quem guarda linhas na memória (a Tabela mestre) se registra aqui para reler os comentários mudados por desfazer e refazer. */
export function aoMudarAlvos(fn: (alvos: Alvo[]) => void | Promise<void>): () => void {
  ouvintesDeAlvos.add(fn);
  return () => {
    ouvintesDeAlvos.delete(fn);
  };
}

/** Avisa quem guarda linhas que estes comentários mudaram e espera a releitura. */
export async function avisarAlvosMudados(alvos: Alvo[]): Promise<void> {
  await Promise.all([...ouvintesDeAlvos].map((f) => f(alvos)));
}

export function tratarResposta(rotulo: 'Desfeito' | 'Refeito', r: RespostaDesfazer): void {
  lojaApp.definir({ pilha: r.pilha });
  if ('recusado' in r) {
    mostrarAviso({ texto: r.motivo });
    return;
  }
  void avisarAlvosMudados(r.alvos);
  const primeiro = r.alvos[0];
  if (primeiro && !alvoEstaNaTela(lojaNavegacao.obter().atual, r.alvos)) {
    mostrarAviso({ texto: `${rotulo}: ${r.resumo}`, acao: { rotulo: 'Abrir', destino: { aba: 'ficha', alvo: primeiro } } });
  }
}

let emVoo = false;

/** Lotes, desfazer e refazer andam um de cada vez. Devolve quem solta a trava, ou `null` se já há um em andamento. */
export function tentarTrava(): (() => void) | null {
  if (emVoo) return null;
  emVoo = true;
  return () => {
    emVoo = false;
  };
}

/** Uma chamada de cada vez; falha de IPC vira aviso e a trava sempre solta. */
async function passo(tipo: 'desfazer' | 'refazer'): Promise<void> {
  const a = api();
  if (!a) return;
  const soltar = tentarTrava();
  if (!soltar) return;
  try {
    tratarResposta(tipo === 'desfazer' ? 'Desfeito' : 'Refeito', await a[tipo]());
  } catch {
    mostrarAviso({ texto: tipo === 'desfazer' ? 'Não foi possível desfazer. Tente de novo.' : 'Não foi possível refazer. Tente de novo.' });
  } finally {
    soltar();
  }
}

export const passoEmAndamento = () => emVoo;

export const desfazer = () => passo('desfazer');
export const refazer = () => passo('refazer');

export function abrirDestino(d: Destino): void {
  ir(d);
  mostrarAviso(null);
}
