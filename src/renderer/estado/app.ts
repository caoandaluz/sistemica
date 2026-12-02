import type { Alvo, BackupInfo, Mudou, PilhaEstado, Preferencias, Recusa, RecusaReaberta, RespostaAbrirProjeto, SemProjeto } from '../../compartilhado/tipos';
import { api, type RespostaDesfazer } from '../api';
import { reiniciarFila } from './fila';
import { criarLoja } from './loja';
import { ir, lojaNavegacao, reiniciarNavegacao, type Destino } from './navegacao';

export type Aviso = { texto: string; acao?: { rotulo: string; destino: Destino } };
export type ProjetoAberto = { idProjeto: string; somenteLeitura: boolean; motivo?: string; videoDisponivel: Record<'L' | 'E', boolean> };

const PILHA_VAZIA: PilhaEstado = { desfazer: null, refazer: null, ultimoLoteEm: null };

export const lojaApp = criarLoja<{
  projeto: ProjetoAberto | null;
  preferencias: Preferencias | null;
  pilha: PilhaEstado;
  aviso: Aviso | null;
  /** Mensagem que o Início mostra ao aparecer (o projeto que estava aberto deixou de estar); ele a lê uma vez. */
  mensagemInicio: string | null;
}>({
  projeto: null,
  preferencias: null,
  pilha: PILHA_VAZIA,
  aviso: null,
  mensagemInicio: null,
});

/** Sobe a cada "Atualizar"; a Tabela mestre e a Ficha assinam e recarregam. */
export const lojaAtualizacao = criarLoja<{ versao: number }>({ versao: 0 });

export function atualizar(): void {
  lojaAtualizacao.definir((s) => ({ versao: s.versao + 1 }));
}

const ouvintesDeRecarga = new Set<() => void | Promise<void>>();

/** Quem guarda dados que um ponto ou um backup restaurado muda (grupos de Verificar, contagens) se registra aqui. */
export function aoRecarregarTudo(fn: () => void | Promise<void>): () => void {
  ouvintesDeRecarga.add(fn);
  return () => {
    ouvintesDeRecarga.delete(fn);
  };
}

const ouvintesDeMudou = new Set<(mudou: Mudou[]) => void | Promise<void>>();

/**
 * Quem guarda o esquema ativo ou os atores (a análise) se registra aqui: depois de um lote, desfazer, refazer ou
 * restaurar ponto recebe o `mudou` do resultado (contrato 3.2, v1.8) e relê só o que ele lista.
 */
export function aoMudar(fn: (mudou: Mudou[]) => void | Promise<void>): () => void {
  ouvintesDeMudou.add(fn);
  return () => {
    ouvintesDeMudou.delete(fn);
  };
}

/** Avisa quem guarda esquema ativo e atores o que um lote mudou e espera a releitura. Vazio não avisa ninguém. */
export async function avisarMudou(mudou: readonly Mudou[] | undefined): Promise<void> {
  if (!mudou || mudou.length === 0) return;
  const lista = [...new Set(mudou)];
  await Promise.allSettled([...ouvintesDeMudou].map((f) => f(lista)));
}

/**
 * Depois de restaurar um ponto ou um backup quase tudo pode ter mudado, e a lista `alvos` do resultado só traz
 * comentários: relê a pilha, manda a Tabela mestre (linhas e códigos), a Ficha aberta e o livro de códigos recarregarem
 * (`atualizar`), avisa quem guarda grupos de Verificar e contagens e relê sempre o esquema ativo e os atores (contrato
 * 3.2, `mudou`).
 */
export async function recarregarTudo(): Promise<void> {
  const a = api();
  if (a) {
    try {
      const lida = await a.pilha.obter();
      lojaApp.definir({ pilha: 'erro' in lida ? PILHA_VAZIA : lida });
    } catch {
      lojaApp.definir({ pilha: PILHA_VAZIA });
    }
  }
  atualizar();
  await Promise.allSettled([...[...ouvintesDeRecarga].map((f) => f()), avisarMudou(['esquema', 'atores'])]);
}

// (v1.9) Um nome de código mudou (`categoria.renomear`) ou um código entrou (`codigo.criar`): a Tabela mestre, a Ficha,
// a análise e o livro de códigos releem o livro por `atualizar` (contrato 3.2, `mudou: 'livro'`). `recarregarTudo` não
// passa por aqui: o `atualizar` dela já relê o livro.
aoMudar((mudou) => {
  if (mudou.includes('livro')) atualizar();
});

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

const MENSAGEM_DANIFICADO_SEM_COPIA = 'O banco deste projeto está danificado. Peça ajuda a quem enviou o pacote.';

/** Mensagem do Início para cada erro de `projeto.abrir` (contrato 1.8). */
const MENSAGEM_ERRO_ABERTURA: Record<Extract<RespostaAbrirProjeto, { erro: string }>['erro'], string> = {
  'em-uso': 'O projeto ainda está sendo fechado por outra janela. Tente de novo em alguns segundos.',
  'sem-acesso': 'Não foi possível acessar o banco do projeto agora (antivírus ou permissão). Tente de novo.',
  'versao-nova': 'Este projeto foi gravado por uma versão mais nova do Sistemica.',
  'banco-danificado': MENSAGEM_DANIFICADO_SEM_COPIA,
  'banco-ausente': 'O banco deste projeto não foi encontrado e não há cópia de segurança. Reinstale o projeto pelo pacote.',
  'manifesto-invalido': 'O arquivo de descrição deste projeto (manifesto.json) está ausente ou foi alterado. Reinstale o projeto pelo pacote.',
};

const ouvintesDeAbertura = new Set<() => void>();

/** Quem guarda estado de tela (a Revisão) se registra aqui para recomeçar do zero cada vez que um projeto é aberto. */
export function aoAbrirProjeto(fn: () => void): () => void {
  ouvintesDeAbertura.add(fn);
  return () => {
    ouvintesDeAbertura.delete(fn);
  };
}

/** Os backups que a restauração guiada pode oferecer: a cópia `danificado` nunca é oferecida (contrato 3.5). */
export function backupsRestauraveis(backups: BackupInfo[] | undefined): BackupInfo[] {
  return (backups ?? []).filter((b) => b.motivo !== 'danificado');
}

/**
 * O que o Início precisa para oferecer a restauração guiada de um projeto (sem modo administrador). `semBanco`: o
 * banco não existe (`banco-ausente`), então não há banco atual para guardar antes.
 */
export type Restauracao = { idProjeto: string; backups: BackupInfo[]; semBanco?: true };

/**
 * Resultado de abrir (ou restaurar) um projeto pelo Início. `falha` traz a mensagem; com `restauracao`, o Início lista os
 * backups ("Restaurar este"). `soLeitura` só existe quando o projeto abriu em leitura por cadeia quebrada e ainda não
 * entrou na casca: abre o projeto assim mesmo.
 */
export type ResultadoAbertura =
  | { tipo: 'aberto' }
  | { tipo: 'falha'; mensagem: string; restauracao?: Restauracao; soLeitura?: () => Promise<void> };

type AbertoOk = Exclude<RespostaAbrirProjeto, { erro: string }>;

function falhaDeAbertura(idProjeto: string, r: Extract<RespostaAbrirProjeto, { erro: string }>): ResultadoAbertura {
  if (r.erro === 'banco-danificado' || r.erro === 'banco-ausente') {
    const backups = backupsRestauraveis(r.backups);
    if (backups.length > 0) {
      const o = r.erro === 'banco-ausente' ? 'O banco deste projeto não foi encontrado.' : 'O banco deste projeto está danificado.';
      return {
        tipo: 'falha',
        mensagem: `${o} Escolha uma cópia de segurança para restaurar.`,
        restauracao: { idProjeto, backups, ...(r.erro === 'banco-ausente' ? { semBanco: true as const } : {}) },
      };
    }
  }
  return { tipo: 'falha', mensagem: MENSAGEM_ERRO_ABERTURA[r.erro] };
}

/** Entra na casca com um projeto aberto pelo principal. `reiniciar`: abertura nova (as telas recomeçam do zero). */
async function entrarNoProjeto(idProjeto: string, r: AbertoOk, reiniciar: boolean): Promise<void> {
  const a = api();
  const lida = a ? await a.pilha.obter() : PILHA_VAZIA;
  const pilha = 'erro' in lida ? PILHA_VAZIA : lida;
  if (reiniciar) {
    reiniciarNavegacao();
    reiniciarFila();
    for (const f of [...ouvintesDeAbertura]) f();
  }
  lojaApp.definir({
    projeto: { idProjeto, somenteLeitura: r.somenteLeitura, ...(r.motivo ? { motivo: r.motivo } : {}), videoDisponivel: r.videoDisponivel },
    aviso: null,
    mensagemInicio: null,
    pilha,
  });
}

/**
 * Abre o projeto pelo Início. Com `oferecerRestauracao`, o projeto que abre em leitura por cadeia quebrada, com
 * backups, não entra na casca de imediato: o Início lista os backups e oferece "Abrir só para leitura" (contrato 1.8, g).
 */
export async function abrirProjetoDetalhado(idProjeto: string, oferecerRestauracao = true): Promise<ResultadoAbertura> {
  const a = api();
  if (!a) return { tipo: 'falha', mensagem: 'Sem ligação com o programa.' };
  try {
    const r = await a.projeto.abrir({ idProjeto });
    if ('erro' in r) return falhaDeAbertura(idProjeto, r);
    const backups = backupsRestauraveis(r.backups);
    if (oferecerRestauracao && r.somenteLeitura && backups.length > 0) {
      return {
        tipo: 'falha',
        mensagem: `${r.motivo ?? 'O registro de mudanças não confere.'} Você pode restaurar uma cópia de segurança ou abrir só para leitura.`,
        restauracao: { idProjeto, backups },
        soLeitura: () => entrarNoProjeto(idProjeto, r, true),
      };
    }
    await entrarNoProjeto(idProjeto, r, true);
    return { tipo: 'aberto' };
  } catch {
    return { tipo: 'falha', mensagem: 'Não foi possível abrir o projeto. Tente de novo.' };
  }
}

/** Abre o projeto e entra na casca sempre que ele abre (mesmo em leitura). `null` se abriu; senão, a mensagem. */
export async function abrirProjeto(idProjeto: string): Promise<string | null> {
  const r = await abrirProjetoDetalhado(idProjeto, false);
  return r.tipo === 'aberto' ? null : r.mensagem;
}

/**
 * Restauração guiada (sem modo administrador) pelo Início: restaura o backup e reabre pelas checagens. Se o principal
 * recusar depois de fechar o projeto, ou a reabertura falhar, o programa fica no Início com a mensagem; nunca numa tela
 * de projeto que já não está aberto.
 */
export async function restaurarGuiado(idProjeto: string, idBackup: string): Promise<ResultadoAbertura> {
  const a = api();
  if (!a?.projeto.restaurarGuiado) return { tipo: 'falha', mensagem: 'Sem ligação com o programa.' };
  let r;
  try {
    r = await a.projeto.restaurarGuiado({ idProjeto, idBackup });
  } catch {
    voltarAoInicio();
    return { tipo: 'falha', mensagem: 'Não foi possível restaurar o backup. Tente de novo.' };
  }
  if ('erro' in r) {
    voltarAoInicio();
    if (r.erro === 'recusado') return { tipo: 'falha', mensagem: r.detalhe };
    return falhaDeAbertura(idProjeto, r);
  }
  try {
    await entrarNoProjeto(idProjeto, r, true);
  } catch {
    voltarAoInicio();
    return { tipo: 'falha', mensagem: 'O backup foi restaurado, mas não foi possível abrir o projeto. Tente de novo.' };
  }
  return { tipo: 'aberto' };
}

export const MENSAGEM_SEM_PROJETO = 'Nenhum projeto aberto. Abra o projeto de novo.';

/**
 * Depois de `backup.restaurar` o principal reabriu o projeto: a casca fica onde estava, com o que a reabertura disse
 * (leitura ou escrita, vídeos), e tudo é recarregado. Se a reabertura falhou, o projeto já não está aberto: volta ao Início
 * com a mensagem. `true` se o projeto segue aberto.
 */
export async function retomarAposRestauracao(r: RespostaAbrirProjeto | SemProjeto): Promise<boolean> {
  const id = lojaApp.obter().projeto?.idProjeto;
  if ('erro' in r) {
    voltarAoInicio(r.erro === 'sem-projeto' ? MENSAGEM_SEM_PROJETO : MENSAGEM_ERRO_ABERTURA[r.erro]);
    return false;
  }
  if (!id) return false;
  await entrarNoProjeto(id, r, false);
  await recarregarTudo();
  return true;
}

/**
 * Recusa de `backup.restaurar` ou `reconstruir.substituir`: com `reaberto` (o projeto foi fechado e reaberto sem trocar
 * o banco), a casca segue o que a reabertura disse, como numa restauração; sem ele, só a pilha. Relê tudo e mostra o
 * motivo da recusa (depois da reabertura, que limpa o aviso).
 */
export async function seguirRecusaDeRestauracao(r: Recusa | RecusaReaberta): Promise<void> {
  if ('reaberto' in r) await retomarAposRestauracao(r.reaberto);
  else {
    lojaApp.definir({ pilha: r.pilha });
    await recarregarTudo();
  }
  mostrarAviso({ texto: r.motivo });
}

/** Sai da casca para o Início; `mensagem` aparece lá (o projeto que estava aberto deixou de estar). */
export function voltarAoInicio(mensagem: string | null = null): void {
  lojaApp.definir({ projeto: null, aviso: null, pilha: PILHA_VAZIA, mensagemInicio: mensagem });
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
  void avisarMudou(r.mudou);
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
