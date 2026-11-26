import type { Alvo } from '../../compartilhado/tipos';
import { criarLoja } from './loja';

export type Aba = 'painel' | 'tabela' | 'ficha' | 'revisao' | 'graficos' | 'importar' | 'historico' | 'livro';
export type Lateral = 'bolhas' | 'lxe' | 'video' | 'juntos' | 'atores' | 'origem' | 'posicao' | 'datas' | 'configuracoes';
/** `lateral` presente: um painel da coluna lateral cobre a aba. */
export type Destino = { aba: Aba; alvo?: Alvo; lateral?: Lateral };

const INICIAL: Destino = { aba: 'tabela' };
const MAXIMO_VOLTA = 50;

export const lojaNavegacao = criarLoja<{ atual: Destino; anteriores: Destino[] }>({ atual: INICIAL, anteriores: [] });

function igual(a: Destino, b: Destino): boolean {
  return a.aba === b.aba && a.lateral === b.lateral && a.alvo?.video === b.alvo?.video && a.alvo?.id === b.alvo?.id;
}

export function ir(destino: Destino): void {
  const { atual, anteriores } = lojaNavegacao.obter();
  if (igual(atual, destino)) return;
  lojaNavegacao.definir({ atual: destino, anteriores: [...anteriores, atual].slice(-MAXIMO_VOLTA) });
}

export function podeVoltar(): boolean {
  return lojaNavegacao.obter().anteriores.length > 0;
}

export function voltar(): void {
  const { anteriores } = lojaNavegacao.obter();
  const anterior = anteriores[anteriores.length - 1];
  if (!anterior) return;
  lojaNavegacao.definir({ atual: anterior, anteriores: anteriores.slice(0, -1) });
}

export function reiniciarNavegacao(): void {
  lojaNavegacao.definir({ atual: INICIAL, anteriores: [] });
}
