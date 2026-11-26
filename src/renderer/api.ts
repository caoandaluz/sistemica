import type { EntradaLote } from '../compartilhado/operacoes';
import type { Alvo, CodigoInfo, Ficha, LinhaTabela, PilhaEstado, Preferencias, Recusa, ResultadoLote, SemProjeto } from '../compartilhado/tipos';

export type ProjetoInstalado = { idProjeto: string; titulo: string; ultimaAbertura: string | null };
export type RespostaAbrir =
  | { somenteLeitura: boolean; motivo?: string; videoDisponivel: Record<'L' | 'E', boolean> }
  | { erro: 'banco-danificado'; backups: unknown[] };
export type RespostaDesfazer =
  | { lote: number; resumo: string; alvos: Alvo[]; pilha: PilhaEstado }
  | { recusado: true; motivo: string; pilha: PilhaEstado };

/**
 * Parte da API do contrato (docs/contratos.md, seção 4) usada pela casca.
 * Assume o agrupamento por prefixo do canal (`preferencias.obter` -> `preferencias.obter()`).
 */
export interface ApiCasca {
  preferencias: {
    obter(): Promise<Preferencias>;
    mudar(p: { chave: keyof Preferencias; valor: Preferencias[keyof Preferencias] }): Promise<void>;
  };
  projeto: {
    abrirPacote(): Promise<{ idProjeto: string } | { erro: string }>;
    listar(): Promise<ProjetoInstalado[]>;
    abrir(p: { idProjeto: string }): Promise<RespostaAbrir>;
  };
  pilha: { obter(): Promise<PilhaEstado> };
  desfazer(): Promise<RespostaDesfazer>;
  refazer(): Promise<RespostaDesfazer>;
  /** Tabela mestre (Tarefa 7): o principal real traz os três; a tela se vira sem eles. */
  tabela?: { obter(): Promise<LinhaTabela[]>; linhas?(p: { alvos: Alvo[] }): Promise<LinhaTabela[] | SemProjeto> };
  livro?: { obter(): Promise<CodigoInfo[]> };
  comentario?: { obter(alvo: Alvo): Promise<Ficha> };
  /** Toda mudança de dado passa por aqui (ou por desfazer e refazer): uma ação do usuário, um lote. */
  lote?: { aplicar(entrada: EntradaLote): Promise<ResultadoLote | Recusa | SemProjeto> };
}

let atual: ApiCasca | null = null;

/** Só para testes de unidade. */
export function definirApi(a: ApiCasca | null): void {
  atual = a;
}

export function api(): ApiCasca | null {
  return atual;
}

function completa(a: unknown): a is ApiCasca {
  const x = a as Partial<ApiCasca> | undefined;
  return (
    !!x &&
    typeof x.preferencias?.obter === 'function' &&
    typeof x.projeto?.listar === 'function' &&
    typeof x.pilha?.obter === 'function' &&
    typeof x.desfazer === 'function' &&
    typeof x.refazer === 'function'
  );
}

/** Usa `window.sistemica` quando ele tem os métodos; a simulação só existe em desenvolvimento. */
export async function prepararApi(): Promise<void> {
  const real: unknown = (window as { sistemica?: unknown }).sistemica;
  if (completa(real)) {
    atual = real;
  } else if (import.meta.env.DEV) {
    const { criarApiSimulada } = await import('./api-simulada');
    atual = criarApiSimulada();
  }
}
