import type { Alvo, PilhaEstado, Preferencias, RespostaAbrirProjeto } from '../../compartilhado/tipos';
import { api, type RespostaDesfazer } from '../api';
import { reiniciarFila } from './fila';
import { criarLoja } from './loja';
import { ir, lojaNavegacao, reiniciarNavegacao, type Destino } from './navegacao';

export type Aviso = { texto: string; acao?: { rotulo: string; destino: Destino } };
export type ProjetoAberto = { idProjeto: string; somenteLeitura: boolean; videoDisponivel: Record<'L' | 'E', boolean> };

const PILHA_VAZIA: PilhaEstado = { desfazer: null, refazer: null, ultimoLoteEm: null };

export const lojaApp = criarLoja<{
  projeto: ProjetoAberto | null;
  preferencias: Preferencias | null;
  pilha: PilhaEstado;
  aviso: Aviso | null;
}>({
  projeto: null,
  preferencias: null,
  pilha: PILHA_VAZIA,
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

/** Mensagem do Início para cada erro de `projeto.abrir` (contrato 1.8). A lista de backups da restauração guiada vem na Tarefa 8. */
const MENSAGEM_ERRO_ABERTURA: Record<Extract<RespostaAbrirProjeto, { erro: string }>['erro'], string> = {
  'em-uso': 'O projeto ainda está sendo fechado por outra janela. Tente de novo em alguns segundos.',
  'sem-acesso': 'Não foi possível acessar o banco do projeto agora (antivírus ou permissão). Tente de novo.',
  'versao-nova': 'Este projeto foi gravado por uma versão mais nova do Sistemica.',
  'banco-danificado': 'O banco deste projeto está danificado. Peça ajuda a quem enviou o pacote.',
  'banco-ausente': 'O banco deste projeto está danificado. Peça ajuda a quem enviou o pacote.',
};

const ouvintesDeAbertura = new Set<() => void>();

/** Quem guarda estado de tela (a Revisão) se registra aqui para recomeçar do zero cada vez que um projeto é aberto. */
export function aoAbrirProjeto(fn: () => void): () => void {
  ouvintesDeAbertura.add(fn);
  return () => {
    ouvintesDeAbertura.delete(fn);
  };
}

export async function abrirProjeto(idProjeto: string): Promise<string | null> {
  const a = api();
  if (!a) return 'Sem ligação com o programa.';
  try {
    const r = await a.projeto.abrir({ idProjeto });
    if ('erro' in r) return MENSAGEM_ERRO_ABERTURA[r.erro];
    const lida = await a.pilha.obter();
    const pilha = 'erro' in lida ? PILHA_VAZIA : lida;
    reiniciarNavegacao();
    reiniciarFila();
    for (const f of [...ouvintesDeAbertura]) f();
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
  if ('erro' in r) {
    // o principal não tem projeto aberto: a pilha que a tela mostra não vale mais
    lojaApp.definir({ pilha: PILHA_VAZIA });
    mostrarAviso({ texto: 'Nenhum projeto aberto. Volte ao início e abra o projeto de novo.' });
    return;
  }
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

/** Pega a trava, esperando até `ms` (o principal dá 3 s ao fechar a janela). `null` se não deu tempo. */
export async function aguardarTrava(ms: number): Promise<(() => void) | null> {
  const limite = Date.now() + ms;
  for (;;) {
    const soltar = tentarTrava();
    if (soltar) return soltar;
    if (Date.now() >= limite) return null;
    await new Promise((r) => setTimeout(r, 10));
  }
}

/**
 * Quanto uma ação do usuário (lote, desfazer, refazer) espera a anterior terminar antes de desistir com aviso: o
 * bastante para a gravação ao sair de um campo, que roda logo antes do clique seguinte.
 */
export const ESPERA_ACAO_MS = 1500;
export const AVISO_AGUARDE = 'Aguarde a ação anterior terminar e tente de novo.';

const emAndamento = new Set<Promise<unknown>>();

/** Registra uma ação que grava (lote, desfazer, refazer) até ela terminar, para `aguardarAcoes`. */
export function acompanhar<T>(p: Promise<T>): Promise<T> {
  emAndamento.add(p);
  const tirar = () => {
    emAndamento.delete(p);
  };
  p.then(tirar, tirar);
  return p;
}

/**
 * Espera, até `ms`, as ações que gravam terminarem (inclusive as que ainda esperam a trava) e a trava ficar livre.
 * `true` se tudo terminou a tempo. É o que a descarga ao fechar usa antes de responder ao principal.
 */
export async function aguardarAcoes(ms: number): Promise<boolean> {
  const limite = Date.now() + ms;
  while (emAndamento.size > 0) {
    const resta = limite - Date.now();
    if (resta <= 0) return false;
    let relogio: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([Promise.allSettled([...emAndamento]), new Promise<void>((r) => (relogio = setTimeout(r, resta)))]);
    clearTimeout(relogio);
  }
  const soltar = await aguardarTrava(Math.max(0, limite - Date.now()));
  soltar?.();
  return soltar !== null;
}

/** Uma chamada de cada vez (espera a anterior até `ESPERA_ACAO_MS`); falha de IPC vira aviso e a trava sempre solta. */
async function passo(tipo: 'desfazer' | 'refazer'): Promise<void> {
  const a = api();
  if (!a) return;
  const soltar = await aguardarTrava(ESPERA_ACAO_MS);
  if (!soltar) {
    mostrarAviso({ texto: AVISO_AGUARDE });
    return;
  }
  try {
    tratarResposta(tipo === 'desfazer' ? 'Desfeito' : 'Refeito', await a[tipo]());
  } catch {
    mostrarAviso({ texto: tipo === 'desfazer' ? 'Não foi possível desfazer. Tente de novo.' : 'Não foi possível refazer. Tente de novo.' });
  } finally {
    soltar();
  }
}

export const passoEmAndamento = () => emVoo;

export const desfazer = () => acompanhar(passo('desfazer'));
export const refazer = () => acompanhar(passo('refazer'));

export function abrirDestino(d: Destino): void {
  // a Ficha que o aviso abre não veio da Tabela nem da Revisão: vale a vista atual da Tabela, nunca uma fila velha
  if (d.aba === 'ficha') reiniciarFila();
  ir(d);
  mostrarAviso(null);
}
