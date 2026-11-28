// Pontos de salvamento e backups na interface (contratos 3.4 e 3.5): a lista da aba Histórico, criar e restaurar
// ponto, fazer, exportar e restaurar backup, a pasta de cópias e os avisos do principal. Restaurar descarrega antes as
// edições pendentes (a mesma descarga de fechar a janela), segura a trava dos lotes durante a chamada e, no fim, recarrega
// tudo: a lista `alvos` do resultado só traz comentários e não basta.
import type { BackupInfo, PontoInfo } from '../../compartilhado/tipos';
import { api } from '../api';
import { descarregarAoFechar } from '../casca/descargaAoFechar';
import {
  acompanhar,
  aguardarAcoes,
  aguardarTrava,
  AVISO_AGUARDE,
  ESPERA_ACAO_MS,
  aoAbrirProjeto,
  carregarPreferencias,
  lojaApp,
  mostrarAviso,
  MENSAGEM_SEM_PROJETO,
  recarregarTudo,
  retomarAposRestauracao,
  voltarAoInicio,
} from './app';
import { criarLoja } from './loja';

export const MENSAGEM_ADMIN_RESTAURAR_PONTO = 'Ligue o modo administrador em Configurações para restaurar um ponto de salvamento.';
export const MENSAGEM_ADMIN_RESTAURAR_BACKUP = 'Ligue o modo administrador em Configurações para restaurar um backup.';
export const MENSAGEM_SO_LEITURA = 'O projeto está aberto só para leitura.';
const SEM_LIGACAO = 'Sem ligação com o programa.';

export const MAXIMO_NOME_PONTO = 120;

/** Tamanho do nome como o principal conta: caracteres (pontos de código) depois de tirar os espaços das pontas. */
export function tamanhoDoNome(nome: string): number {
  return [...nome.trim()].length;
}

export type EstadoSalvamentos = {
  pontos: PontoInfo[];
  backups: BackupInfo[];
  carregado: boolean;
  falhou: boolean;
  /** Uma ação que grava (backup agora, restaurar) está em andamento: os botões se desligam. */
  ocupado: boolean;
};

function inicial(): EstadoSalvamentos {
  return { pontos: [], backups: [], carregado: false, falhou: false, ocupado: false };
}

export const lojaSalvamentos = criarLoja<EstadoSalvamentos>(inicial());

// a lista de um projeto não vale para o seguinte
aoAbrirProjeto(() => lojaSalvamentos.definir(inicial()));

/** Lê pontos e backups do principal. Falha de leitura não apaga o que a tela já tinha. */
export async function carregarSalvamentos(): Promise<void> {
  const a = api();
  if (!a?.ponto || !a.backup) {
    lojaSalvamentos.definir({ falhou: true, carregado: true });
    return;
  }
  try {
    const [pontos, backups] = await Promise.all([a.ponto.listar(), a.backup.listar()]);
    if (!Array.isArray(pontos) || !Array.isArray(backups)) {
      lojaSalvamentos.definir({ falhou: true, carregado: true });
      return;
    }
    lojaSalvamentos.definir({ pontos, backups, carregado: true, falhou: false });
  } catch {
    lojaSalvamentos.definir({ falhou: true, carregado: true });
  }
}

// ---- o diálogo "Criar ponto de salvamento" (um só, desenhado pela casca; a barra do topo e a Ficha o abrem) ----

export const lojaDialogoPonto = criarLoja<{ aberto: boolean }>({ aberto: false });

export function abrirDialogoPonto(): void {
  lojaDialogoPonto.definir({ aberto: true });
}

export function fecharDialogoPonto(): void {
  lojaDialogoPonto.definir({ aberto: false });
}

export type ResultadoPonto = { ok: true } | { ok: false; mensagem: string };

/**
 * Cria o ponto de salvamento (modo comum; não entra na pilha de desfazer). Espera as gravações em andamento terminarem
 * (uma edição que acabou de sair do campo entra no ponto). A recusa do principal (nome fora do tamanho, só leitura, sem
 * o nome de quem usa) volta como `mensagem`, para o diálogo mostrá-la sem fechar.
 */
export async function criarPonto(nome: string): Promise<ResultadoPonto> {
  const a = api();
  if (!a?.ponto) return { ok: false, mensagem: SEM_LIGACAO };
  try {
    await aguardarAcoes(ESPERA_ACAO_MS);
    const r = await a.ponto.criar({ nome });
    if ('erro' in r) return { ok: false, mensagem: MENSAGEM_SEM_PROJETO };
    if ('recusado' in r) {
      lojaApp.definir({ pilha: r.pilha });
      return { ok: false, mensagem: r.motivo };
    }
  } catch {
    return { ok: false, mensagem: 'Não foi possível criar o ponto de salvamento. Tente de novo.' };
  }
  mostrarAviso({ texto: `Ponto de salvamento criado: ${nome.trim()}` });
  void carregarSalvamentos();
  return { ok: true };
}

// ---- restaurar ----

/**
 * Descarrega as edições pendentes, pega a trava dos lotes e roda `chamada` com ela. `null` se a trava não soltou a tempo
 * (um aviso já foi mostrado). `ocupado` liga durante todo o tempo.
 */
async function comDescarga<T>(chamada: () => Promise<T>): Promise<{ valor: T } | null> {
  lojaSalvamentos.definir({ ocupado: true });
  try {
    await descarregarAoFechar();
    const soltar = await aguardarTrava(ESPERA_ACAO_MS);
    if (!soltar) {
      mostrarAviso({ texto: AVISO_AGUARDE });
      return null;
    }
    try {
      return { valor: await acompanhar(chamada()) };
    } finally {
      soltar();
    }
  } finally {
    lojaSalvamentos.definir({ ocupado: false });
  }
}

/** Restaura o ponto (modo administrador; o principal confere). `true` se restaurou. */
export async function restaurarPonto(ponto: PontoInfo): Promise<boolean> {
  const a = api();
  if (!a?.ponto) {
    mostrarAviso({ texto: SEM_LIGACAO });
    return false;
  }
  const apiPonto = a.ponto;
  try {
    const feito = await comDescarga(() => apiPonto.restaurar({ id: ponto.id }));
    if (!feito) return false;
    const r = feito.valor;
    if ('erro' in r) {
      voltarAoInicio(MENSAGEM_SEM_PROJETO);
      return false;
    }
    lojaApp.definir({ pilha: r.pilha });
    if ('recusado' in r) {
      mostrarAviso({ texto: r.motivo });
      return false;
    }
    await recarregarTudo();
    await carregarSalvamentos();
    mostrarAviso({ texto: `Ponto restaurado: ${ponto.nome}` });
    return true;
  } catch {
    mostrarAviso({ texto: 'Não foi possível restaurar o ponto. Tente de novo.' });
    return false;
  }
}

/**
 * Restaura o backup (modo administrador): o principal fecha o projeto, restaura e reabre. A interface recarrega tudo e,
 * se a reabertura falhou, volta ao Início com a mensagem. `true` se o projeto reabriu com o backup restaurado.
 */
export async function restaurarBackup(backup: BackupInfo): Promise<boolean> {
  const a = api();
  if (!a?.backup) {
    mostrarAviso({ texto: SEM_LIGACAO });
    return false;
  }
  const apiBackup = a.backup;
  try {
    const feito = await comDescarga(() => apiBackup.restaurar({ id: backup.id }));
    if (!feito) return false;
    const r = feito.valor;
    if ('recusado' in r) {
      // recusa antes de fechar nada, ou depois de reabrir sem trocar o banco: nada foi restaurado, mas a reabertura
      // zera a pilha e pode ter acontecido; relê tudo do mesmo jeito
      lojaApp.definir({ pilha: r.pilha });
      mostrarAviso({ texto: r.motivo });
      await recarregarTudo();
      await carregarSalvamentos();
      return false;
    }
    const aberto = await retomarAposRestauracao(r);
    if (!aberto) return false;
    await carregarSalvamentos();
    mostrarAviso({ texto: 'Backup restaurado.' });
    return true;
  } catch {
    mostrarAviso({ texto: 'Não foi possível restaurar o backup. Tente de novo.' });
    return false;
  }
}

// ---- backups ----

/** "Fazer backup agora" (motivo manual). */
export async function fazerBackupAgora(): Promise<boolean> {
  const a = api();
  if (!a?.backup) {
    mostrarAviso({ texto: SEM_LIGACAO });
    return false;
  }
  lojaSalvamentos.definir({ ocupado: true });
  try {
    const r = await a.backup.criar();
    if ('erro' in r) {
      mostrarAviso({ texto: r.erro === 'sem-projeto' ? MENSAGEM_SEM_PROJETO : r.erro });
      return false;
    }
    mostrarAviso({ texto: 'Backup criado.' });
    await carregarSalvamentos();
    return true;
  } catch {
    mostrarAviso({ texto: 'Não foi possível fazer o backup. Tente de novo.' });
    return false;
  } finally {
    lojaSalvamentos.definir({ ocupado: false });
  }
}

/** "Exportar…": o diálogo de salvar é do principal; fechar o diálogo sem escolher não é erro. */
export async function exportarBackup(backup: BackupInfo): Promise<boolean> {
  const a = api();
  if (!a?.backup) {
    mostrarAviso({ texto: SEM_LIGACAO });
    return false;
  }
  try {
    const r = await a.backup.exportar({ id: backup.id });
    if ('ok' in r) {
      mostrarAviso({ texto: 'Backup exportado.' });
      return true;
    }
    if (r.erro !== 'cancelado') mostrarAviso({ texto: r.erro === 'sem-projeto' ? MENSAGEM_SEM_PROJETO : r.erro });
    return false;
  } catch {
    mostrarAviso({ texto: 'Não foi possível exportar o backup. Tente de novo.' });
    return false;
  }
}

// ---- pasta de cópias de segurança (contrato 2.4) ----

/** O convite da primeira abertura: "Agora não" vale até o fim desta sessão do programa. */
export const lojaConvite = criarLoja<{ dispensado: boolean }>({ dispensado: false });

export function dispensarConvite(): void {
  lojaConvite.definir({ dispensado: true });
}

/** O diálogo de pasta é do principal, que grava a preferência; a interface relê as preferências. `true` se escolheu. */
export async function escolherPastaDeCopias(): Promise<boolean> {
  const a = api();
  if (!a?.backup) {
    mostrarAviso({ texto: SEM_LIGACAO });
    return false;
  }
  try {
    const r = await a.backup.escolherPasta();
    if ('erro' in r) return false; // cancelado
    await carregarPreferencias();
    mostrarAviso({ texto: 'Pasta de cópias de segurança escolhida.' });
    return true;
  } catch {
    mostrarAviso({ texto: 'Não foi possível escolher a pasta. Tente de novo.' });
    return false;
  }
}

/** Os avisos do principal sobre backups (espaço, espelho) aparecem no rodapé. Devolve quem desfaz a inscrição. */
export function inscreverAvisosDeBackup(): () => void {
  const backup = api()?.backup;
  if (typeof backup?.aoAvisar !== 'function') return () => undefined;
  return backup.aoAvisar((msg) => mostrarAviso({ texto: msg }));
}
