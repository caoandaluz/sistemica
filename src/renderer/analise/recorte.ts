// O recorte de toda conta de análise (vídeo, com ou sem R17, esquema ativo ou simulado) e as categorias que ele
// produz a partir do livro (contrato 2.5): sem esquema, uma categoria por código ativo diferente de SEM, nas
// supercategorias do livro; com esquema, cada grupo `agrupar` vira uma supercategoria com as suas categorias e cada
// grupo `fundir` vira uma categoria só, na supercategoria do código de menor `ordem`. O esquema é lido pelo
// `esquemaVigente` (um esquema velho nunca é recusado). Ids com prefixo: `cat:<codigo>`, `grupo:<id>`, `super:<nome>`.
import { esquemaVigente, type CodigoLivro, type Esquema } from '../../compartilhado/esquema';
import type { VideoId } from '../../compartilhado/tipos';

export type Recorte = { video: VideoId | 'ambos'; comR17: boolean; esquema: Esquema | null; simulacao: boolean };

/** Os dois vídeos, com R17 (decisão registrada na Etapa 3), sem esquema. */
export const RECORTE_PADRAO: Recorte = { video: 'ambos', comR17: true, esquema: null, simulacao: false };

export type CategoriaRecorte = { id: string; nome: string; supercategoria: string; codigos: string[] };
export type SupercategoriaRecorte = { id: string; nome: string };

export const idCategoria = (codigo: string) => `cat:${codigo}`;
export const idGrupo = (grupo: string) => `grupo:${grupo}`;
export const idSupercategoria = (nome: string) => `super:${nome}`;

export function videosDoRecorte(r: Recorte): VideoId[] {
  return r.video === 'ambos' ? ['L', 'E'] : [r.video];
}

/**
 * Categorias e supercategorias do recorte, na ordem do livro (pela menor `ordem` dos códigos de cada uma). Só códigos
 * ativos e diferentes de SEM; uma supercategoria do livro que fica sem categorias some.
 */
export function categoriasDoRecorte(
  livro: readonly CodigoLivro[],
  esquema: Esquema | null,
): { categorias: CategoriaRecorte[]; supercategorias: SupercategoriaRecorte[] } {
  const ativos = livro.filter((c) => c.ativo && c.id !== 'SEM');
  const porId = new Map(ativos.map((c) => [c.id, c]));
  const ordem = (codigo: string) => porId.get(codigo)!.ordem;
  const pelaOrdem = (a: string, b: string) => ordem(a) - ordem(b) || (a < b ? -1 : a > b ? 1 : 0);

  type Cat = CategoriaRecorte & { ordem: number };
  const categorias: Cat[] = [];
  const nomesSuper = new Map<string, string>();
  const usados = new Set<string>();

  const grupos = esquema ? esquemaVigente(esquema, livro).esquema.grupos : [];
  for (const g of grupos) {
    // defensivo: um código em dois grupos (esquema fora da forma) fica no primeiro
    const codigos = g.codigos.filter((c) => porId.has(c) && !usados.has(c)).sort(pelaOrdem);
    if (codigos.length === 0) continue;
    for (const c of codigos) usados.add(c);
    if (g.modo === 'fundir') {
      const primeiro = porId.get(codigos[0]!)!;
      const sup = idSupercategoria(primeiro.supercategoria);
      nomesSuper.set(sup, primeiro.supercategoria);
      categorias.push({ id: idGrupo(g.id), nome: g.nome, supercategoria: sup, codigos, ordem: primeiro.ordem });
    } else {
      const sup = idGrupo(g.id);
      nomesSuper.set(sup, g.nome);
      for (const c of codigos) {
        const info = porId.get(c)!;
        categorias.push({ id: idCategoria(c), nome: info.nome, supercategoria: sup, codigos: [c], ordem: info.ordem });
      }
    }
  }
  for (const info of ativos) {
    if (usados.has(info.id)) continue;
    const sup = idSupercategoria(info.supercategoria);
    nomesSuper.set(sup, info.supercategoria);
    categorias.push({ id: idCategoria(info.id), nome: info.nome, supercategoria: sup, codigos: [info.id], ordem: info.ordem });
  }

  categorias.sort((a, b) => a.ordem - b.ordem || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const supercategorias: SupercategoriaRecorte[] = [];
  const vistas = new Set<string>();
  for (const c of categorias) {
    if (vistas.has(c.supercategoria)) continue;
    vistas.add(c.supercategoria);
    supercategorias.push({ id: c.supercategoria, nome: nomesSuper.get(c.supercategoria)! });
  }
  return { categorias: categorias.map(({ ordem: _o, ...c }) => c), supercategorias };
}
