// Livro de códigos: as contas da tela, sem React. Agrupa os códigos ativos por supercategoria, filtra pela busca (sem
// acento nem caixa), limpa as marcas de ênfase dos textos das regras e valida o nome do diálogo Renomear.
import { contarGrafemas } from '../../compartilhado/esquema';
import type { Alvo, CodigoInfo, LinhaTabela, RegraLivro } from '../../compartilhado/tipos';
import { normalizar } from '../tabela/colunas';

/** Limite do nome de um código (contrato 3.2: 1 a 80 grafemas depois de `trim`). */
export const MAXIMO_NOME = 80;

/**
 * Tira o negrito e o itálico do markdown (`**` e `*`) de um texto do livro, mantendo o conteúdo. O texto só é desenhado
 * como texto, nunca como HTML; sem isto, os asteriscos apareceriam na tela.
 */
export function limparMarcas(texto: string): string {
  return texto.replace(/\*+/g, '').replace(/[ \t]{2,}/g, ' ').trim();
}

/** "R1" quando a regra não tem título (o caso do livro real); "R1 — título" quando tem. Nunca um separador vazio. */
export function rotuloRegra(r: RegraLivro): string {
  const titulo = limparMarcas(r.titulo);
  return titulo === '' ? r.id : `${r.id} — ${titulo}`;
}

export type GrupoLivro = { supercategoria: string; codigos: CodigoInfo[] };

/** Só os códigos ativos; supercategorias na ordem do livro (a menor `ordem` de cada uma) e os códigos por `ordem` e id. */
export function agruparPorSupercategoria(codigos: readonly CodigoInfo[]): GrupoLivro[] {
  const ativos = codigos.filter((c) => c.ativo).sort((a, b) => a.ordem - b.ordem || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const grupos = new Map<string, CodigoInfo[]>();
  for (const c of ativos) {
    const lista = grupos.get(c.supercategoria);
    if (lista) lista.push(c);
    else grupos.set(c.supercategoria, [c]);
  }
  return [...grupos].map(([supercategoria, lista]) => ({ supercategoria, codigos: lista }));
}

const termo = (busca: string) => normalizar(busca.trim());

function textoDoCodigo(c: CodigoInfo): string {
  return normalizar([c.id, c.nome, c.supercategoria, c.definicao, c.inclui, c.naoInclui].join('\n'));
}

/** Os códigos que a busca acha (id, nome, supercategoria, definição, inclui e não inclui); grupo sem código some. */
export function filtrarCodigos(grupos: readonly GrupoLivro[], busca: string): GrupoLivro[] {
  const t = termo(busca);
  if (t === '') return [...grupos];
  return grupos.map((g) => ({ supercategoria: g.supercategoria, codigos: g.codigos.filter((c) => textoDoCodigo(c).includes(t)) })).filter((g) => g.codigos.length > 0);
}

/** As regras (R ou H) que a busca acha: id, título e texto, sem as marcas de ênfase. */
export function filtrarRegras(regras: readonly RegraLivro[], busca: string): RegraLivro[] {
  const t = termo(busca);
  if (t === '') return [...regras];
  return regras.filter((r) => normalizar([r.id, limparMarcas(r.titulo), limparMarcas(r.texto)].join('\n')).includes(t));
}

export function rotuloComentarios(n: number): string {
  return `${n.toLocaleString('pt-BR')} ${n === 1 ? 'comentário' : 'comentários'}`;
}

/** Os comentários que têm o código (em qualquer camada, como a contagem de `livro.obter`), na ordem das linhas. */
export function alvosDoCodigo(linhas: readonly LinhaTabela[], codigo: string): Alvo[] {
  const r: Alvo[] = [];
  for (const l of linhas) if (l.codigos.some((c) => c.codigo === codigo)) r.push({ video: l.video, id: l.id });
  return r;
}

/** O nome do diálogo Renomear: tamanho em grafemas depois de `trim`, e se cabe em 1 a 80. */
export function nomeDoCodigoValido(nome: string): { valido: boolean; tamanho: number } {
  const tamanho = contarGrafemas(nome.trim());
  return { valido: tamanho >= 1 && tamanho <= MAXIMO_NOME, tamanho };
}
