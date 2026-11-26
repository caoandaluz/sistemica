import { ROTULO_ESTADO, ROTULO_POSICAO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { CodigoInfo, ColunaId, LinhaTabela } from '../../compartilhado/tipos';

export const VAZIO = '(vazio)';

export type Coluna = {
  id: ColunaId;
  titulo: string;
  largura: number;
  /** Valores de filtro: um por código, ator, regra, grupo e momento; um só nas demais. Vazio vira `(vazio)`. */
  valoresDe(l: LinhaTabela, codigos: Map<string, CodigoInfo>): string[];
  /** Texto exibido; serve também para classificar, filtrar por "contém" e localizar. */
  texto(l: LinhaTabela, codigos: Map<string, CodigoInfo>): string;
};

const ROTULO_TIPO = { comentario: 'Comentário', resposta: 'Resposta' } as const;

export function nomeDoCodigo(id: string, codigos: Map<string, CodigoInfo>): string {
  return codigos.get(id)?.nome ?? id;
}

/** Ids de código sem repetição (o mesmo código aplicado duas vezes conta uma vez). */
export function idsDeCodigos(l: LinhaTabela): string[] {
  return [...new Set(l.codigos.map((c) => c.codigo))];
}

function nomesDeCodigos(l: LinhaTabela, codigos: Map<string, CodigoInfo>): string[] {
  return idsDeCodigos(l).map((id) => nomeDoCodigo(id, codigos));
}

function unicos(valores: string[]): string[] {
  return [...new Set(valores)];
}

function lista(valores: string[]): string[] {
  const v = unicos(valores.filter((x) => x !== ''));
  return v.length > 0 ? v : [VAZIO];
}

function um(valor: string): string[] {
  return [valor === '' ? VAZIO : valor];
}

function dia(data: string): string {
  return data.slice(0, 10);
}

/** Texto de um valor de filtro para a tela (estado, posição, vídeo e tipo guardam a sigla; códigos, o id). */
export function rotuloDoValor(coluna: ColunaId, valor: string, codigos?: Map<string, CodigoInfo>): string {
  if (valor === VAZIO) return VAZIO;
  switch (coluna) {
    case 'video':
      return ROTULO_VIDEO[valor as 'L' | 'E'] ?? valor;
    case 'tipo':
      return ROTULO_TIPO[valor as 'comentario' | 'resposta'] ?? valor;
    case 'posicao':
      return ROTULO_POSICAO[valor as 'A' | 'C' | 'I'] ?? valor;
    case 'estado':
      return ROTULO_ESTADO[valor as keyof typeof ROTULO_ESTADO] ?? valor;
    case 'codigos':
      return codigos ? nomeDoCodigo(valor, codigos) : valor;
    default:
      return valor;
  }
}

function simples(id: ColunaId, titulo: string, largura: number, valor: (l: LinhaTabela) => string): Coluna {
  return { id, titulo, largura, valoresDe: (l) => um(valor(l)), texto: (l) => valor(l) };
}

function listada(id: ColunaId, titulo: string, largura: number, itens: (l: LinhaTabela, c: Map<string, CodigoInfo>) => string[]): Coluna {
  return { id, titulo, largura, valoresDe: (l, c) => lista(itens(l, c)), texto: (l, c) => itens(l, c).join('; ') };
}

/** Na ordem das colunas da tela (depois de nº e caixa de seleção). */
export const COLUNAS: Coluna[] = [
  simples('id', 'ID', 110, (l) => l.id),
  { id: 'video', titulo: 'Vídeo', largura: 100, valoresDe: (l) => [l.video], texto: (l) => ROTULO_VIDEO[l.video] },
  { id: 'tipo', titulo: 'Tipo', largura: 100, valoresDe: (l) => [l.tipo], texto: (l) => ROTULO_TIPO[l.tipo] },
  simples('autor', 'Autor', 140, (l) => l.autor),
  { id: 'data', titulo: 'Data', largura: 100, valoresDe: (l) => um(dia(l.data)), texto: (l) => dia(l.data) },
  { id: 'curtidas', titulo: 'Curtidas', largura: 90, valoresDe: (l) => [String(l.curtidas)], texto: (l) => String(l.curtidas) },
  simples('texto', 'Texto', 320, (l) => l.texto),
  {
    id: 'codigos',
    titulo: 'Códigos',
    largura: 300,
    // o filtro guarda o id do código (o nome pode mudar); a tela e a busca usam o nome
    valoresDe: (l) => lista(idsDeCodigos(l)),
    texto: (l, c) => nomesDeCodigos(l, c).join('; '),
  },
  { id: 'posicao', titulo: 'Posição', largura: 120, valoresDe: (l) => [l.posicao], texto: (l) => ROTULO_POSICAO[l.posicao] },
  { id: 'ironia', titulo: 'Ironia', largura: 90, valoresDe: (l) => um(l.ironia), texto: (l) => l.ironia },
  listada('momentos', 'Momento', 130, (l) => l.momentos),
  { id: 'estado', titulo: 'Estado', largura: 130, valoresDe: (l) => [l.estado], texto: (l) => ROTULO_ESTADO[l.estado] },
  simples('comentarioRapido', 'Comentário rápido', 220, (l) => l.comentarioRapido),
  listada('atores', 'Atores', 160, (l) => l.atores),
  simples('origem', 'Origem', 140, (l) => l.origem),
  listada('regras', 'Regras', 110, (l) => l.regras),
  simples('duvida', 'Dúvida', 160, (l) => l.duvida),
  { id: 'nAnotacoes', titulo: 'Anotações', largura: 100, valoresDe: (l) => [String(l.nAnotacoes)], texto: (l) => String(l.nAnotacoes) },
  listada('grupos', 'Grupos', 160, (l) => l.grupos),
];

export const COLUNA_POR_ID: Record<ColunaId, Coluna> = Object.fromEntries(COLUNAS.map((c) => [c.id, c])) as Record<ColunaId, Coluna>;

/** Escondidas até o pesquisador pedir. */
export const COLUNAS_PADRAO: ColunaId[] = COLUNAS.map((c) => c.id).filter((id) => !['tipo', 'autor', 'data', 'curtidas'].includes(id));

/** Colunas com valor numérico: classificam como números. */
export const COLUNAS_NUMERICAS: ReadonlySet<ColunaId> = new Set<ColunaId>(['curtidas', 'nAnotacoes']);

/** Sem acento e sem caixa. */
export function normalizar(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
