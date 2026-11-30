// Livro e linhas fictícias para os testes do núcleo de análise (sem nenhum texto da pesquisa).
import type { CodigoInfo, LinhaTabela } from '../../../../src/compartilhado/tipos';
import type { Esquema } from '../../../../src/compartilhado/esquema';
import { RECORTE_PADRAO, type Recorte } from '../../../../src/renderer/analise/recorte';
import { aplic, linha } from '../linhas-teste';

export function cod(id: string, nome: string, supercategoria: string, ordem: number, ativo = true): CodigoInfo {
  return { id, nome, supercategoria, ordem, definicao: '', inclui: '', naoInclui: '', ativo, criadoPor: 'origem', comentarios: 0 };
}

/** Cinco categorias ativas em três supercategorias, um código desativado e o SEM. */
export const LIVRO: CodigoInfo[] = [
  cod('A1', 'Apoio', 'Apoio e ataque', 1),
  cod('A2', 'Ataque', 'Apoio e ataque', 2),
  cod('B1', 'Eleição', 'Eleição', 3),
  cod('B2', 'Voto', 'Eleição', 4),
  cod('C1', 'Fé', 'Religião', 5),
  cod('X9', 'Velho', 'Religião', 6, false),
  cod('SEM', 'Sem tema', 'Sem tema', 99),
];

/**
 * Laje: L1 (A1, A2), L2 (A1 literal e A1 R17), L3 (só B1 R17), L4 (SEM), L5 (nada).
 * Eduardo: E1 (A2, B1, C1), E2 (B2 e o X9 desativado), E3 (SEM), E4 (A1, A1 repetido).
 */
export function linhasBase(): LinhaTabela[] {
  return [
    linha({ video: 'L', id: 'L1', codigos: [aplic('A1'), aplic('A2')], posicao: 'A', ironia: 'a favor', estado: 'confiavel', grupos: ['g'] }),
    linha({ video: 'L', id: 'L2', codigos: [aplic('A1'), aplic('A1', 'r17')], posicao: 'A', grupos: ['g', 'h'] }),
    linha({ video: 'L', id: 'L3', codigos: [aplic('B1', 'r17')], posicao: 'C', momentosSeg: [{ inicio: 30, fim: 70 }] }),
    linha({ video: 'L', id: 'L4', codigos: [aplic('SEM')], posicao: 'I', estado: 'analisar' }),
    linha({ video: 'L', id: 'L5', codigos: [], posicao: 'I' }),
    linha({ video: 'E', id: 'E1', codigos: [aplic('A2'), aplic('B1'), aplic('C1')], posicao: 'A', ironia: 'contra', grupos: ['h'], estado: 'analisado' }),
    linha({ video: 'E', id: 'E2', codigos: [aplic('B2'), aplic('X9')], posicao: 'C' }),
    linha({ video: 'E', id: 'E3', codigos: [aplic('SEM')], posicao: 'I' }),
    linha({ video: 'E', id: 'E4', codigos: [aplic('A1'), aplic('A1')], posicao: 'A', momentosSeg: [{ inicio: 0, fim: 4 }, { inicio: 3, fim: 59 }] }),
  ];
}

export function recorte(p: Partial<Recorte> = {}): Recorte {
  return { ...RECORTE_PADRAO, ...p };
}

export function esquema(grupos: Esquema['grupos'], nome = 'Teste'): Esquema {
  return { formato: 1, nome, grupos };
}
