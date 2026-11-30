import type { CodigoInfo, LinhaTabela } from '../../../src/compartilhado/tipos';

export function linha(p: Partial<LinhaTabela> & { id: string }): LinhaTabela {
  return {
    video: 'E',
    tipo: 'comentario',
    pai: null,
    autor: 'ficticio_1',
    data: '2026-03-01T08:00:00Z',
    curtidas: 0,
    texto: 'texto',
    codigos: [],
    posicao: 'I',
    ironia: '',
    estado: 'nao_revisado',
    comentarioRapido: '',
    atores: [],
    origem: '',
    regras: [],
    duvida: '',
    momentos: [],
    momentosSeg: [],
    nAnotacoes: 0,
    coordenada: false,
    grupos: [],
    ...p,
  };
}

let contador = 0;
export function aplic(codigo: string, camada: 'literal' | 'r17' = 'literal', aplicacaoId = ++contador) {
  return { aplicacaoId, codigo, camada };
}

export function codigoInfo(id: string, nome: string, supercategoria = 'Posição'): CodigoInfo {
  return { id, nome, supercategoria, ordem: 1, definicao: '', inclui: '', naoInclui: '', ativo: true, criadoPor: 'origem', comentarios: 0 };
}

export const CODIGOS = new Map<string, CodigoInfo>([
  ['APOIO-OBRA', codigoInfo('APOIO-OBRA', 'Apoio à obra')],
  ['DEMORA-OBRA', codigoInfo('DEMORA-OBRA', 'Demora da obra')],
  ['IMIGRACAO', codigoInfo('IMIGRACAO', 'Islã e imigração', 'Temas')],
]);
