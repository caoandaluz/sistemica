// Esquema de agrupamento (contrato 2.5, v1.8): a forma (zod estrito), as regras que só dependem do próprio esquema
// (nomes de 1 a 80 grafemas depois do trim, únicos sem diferenciar maiúsculas nem acentos; até 60 grupos; cada código
// em no máximo um grupo; nunca SEM) e a conferência com o livro (código existe e está ativo; nome de grupo diferente
// das supercategorias). `esquemaVigente` é a leitura de um esquema velho, depois que o livro mudou: códigos que não
// estão mais ativos saem, grupo vazio some, nome que coincide com uma supercategoria ganha o sufixo " (grupo)"; o
// esquema proposto (contrato 2.7) é criado por ela. Sem import de Node nem de Electron (a interface também usa).
import { z } from 'zod';

/** Esquemas salvos no máximo (contrato 2.5). */
export const MAXIMO_ESQUEMAS = 50;
export const MAXIMO_GRUPOS = 60;
/** Nome de esquema ou de grupo, em grafemas, depois do trim. */
export const MAXIMO_NOME = 80;
export const SUFIXO_GRUPO = ' (grupo)';

const segmentador = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });

/** Grafemas (`Intl.Segmenter`), não unidades de UTF-16. */
export function contarGrafemas(s: string): number {
  let n = 0;
  for (const _ of segmentador.segment(s)) n++;
  return n;
}

/** Chave de comparação de nomes: sem espaços nas pontas, sem acentos e sem diferença de maiúsculas (contrato 2.5). */
export function chaveNome(s: string): string {
  return s.trim().normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC').toLocaleLowerCase('pt-BR');
}

const nomeValido = (rotulo: string) =>
  z
    .string()
    .max(10_000, `${rotulo} precisa ter de 1 a ${MAXIMO_NOME} caracteres.`)
    .trim()
    .refine((s) => {
      const n = contarGrafemas(s);
      return n >= 1 && n <= MAXIMO_NOME;
    }, `${rotulo} precisa ter de 1 a ${MAXIMO_NOME} caracteres.`);

const GrupoZ = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,40}$/, 'O id do grupo precisa ter de 1 a 40 letras minúsculas, números ou hífens.'),
    nome: nomeValido('O nome do grupo'),
    modo: z.enum(['agrupar', 'fundir']),
    codigos: z
      .array(z.string().min(1, 'O id de um código não pode ser vazio.').max(100, 'O id de um código tem no máximo 100 caracteres.'))
      .min(1, 'Cada grupo precisa de pelo menos um código.')
      .max(1000, 'Um grupo tem no máximo 1000 códigos.'),
  })
  .strict();

export const EsquemaZ = z
  .object({
    formato: z.literal(1),
    nome: nomeValido('O nome do esquema'),
    grupos: z.array(GrupoZ).max(MAXIMO_GRUPOS, `Um esquema tem no máximo ${MAXIMO_GRUPOS} grupos.`),
  })
  .strict()
  .superRefine((e, ctx) => {
    const ids = new Set<string>();
    const nomes = new Set<string>();
    const codigos = new Set<string>();
    for (const g of e.grupos) {
      if (ids.has(g.id)) ctx.addIssue({ code: 'custom', message: `O id de grupo ${g.id} está repetido.` });
      ids.add(g.id);
      const chave = chaveNome(g.nome);
      if (nomes.has(chave)) ctx.addIssue({ code: 'custom', message: `O nome de grupo "${g.nome}" está repetido.` });
      nomes.add(chave);
      for (const c of g.codigos) {
        if (c === 'SEM') ctx.addIssue({ code: 'custom', message: 'O SEM não entra em nenhum grupo.' });
        else if (codigos.has(c)) ctx.addIssue({ code: 'custom', message: `O código ${c} está em mais de um grupo.` });
        codigos.add(c);
      }
    }
  });

export type Esquema = z.infer<typeof EsquemaZ>;
export type GrupoEsquema = Esquema['grupos'][number];

/** Esquema conferido pela forma e pelas regras próprias; `motivo` em português, sem texto de comentário. */
export function lerEsquema(entrada: unknown): { ok: true; esquema: Esquema } | { ok: false; motivo: string } {
  const r = EsquemaZ.safeParse(entrada);
  if (r.success) return { ok: true, esquema: r.data };
  const propria = r.error.issues.find((i) => i.code === 'custom' || i.code === 'too_big' || i.code === 'too_small' || i.code === 'invalid_format');
  return { ok: false, motivo: propria ? propria.message : 'O esquema não está num formato válido.' };
}

/** O que a conferência precisa de cada código do livro (tabela `codigo`). */
export type CodigoLivro = { id: string; nome: string; supercategoria: string; ordem: number; ativo: boolean };

const supercategoriasAtuais = (livro: readonly CodigoLivro[]) => new Set(livro.filter((c) => c.ativo).map((c) => chaveNome(c.supercategoria)));

/**
 * Conferência com o livro (contrato 2.5), para `esquema.salvar` e `esquema.ativar`: cada código existe, está ativo e não
 * é SEM; nenhum nome de grupo é igual ao de uma supercategoria atual (sem diferenciar maiúsculas nem acentos). Devolve o
 * primeiro problema, em português, ou `null`.
 */
export function conferirComLivro(e: Esquema, livro: readonly CodigoLivro[]): string | null {
  const porId = new Map(livro.map((c) => [c.id, c]));
  const supers = supercategoriasAtuais(livro);
  for (const g of e.grupos) {
    if (supers.has(chaveNome(g.nome))) return `O nome de grupo "${g.nome}" é igual ao de uma supercategoria do livro.`;
    for (const id of g.codigos) {
      if (id === 'SEM') return 'O SEM não entra em nenhum grupo.';
      const c = porId.get(id);
      if (!c) return `O código ${id} não existe no livro.`;
      if (!c.ativo) return `O código ${id} está desativado no livro.`;
    }
  }
  return null;
}

/** Os primeiros `n` grafemas de `s` (sem espaço no fim). */
function primeirosGrafemas(s: string, n: number): string {
  let r = '';
  let i = 0;
  for (const { segment } of segmentador.segment(s)) {
    if (i++ >= n) break;
    r += segment;
  }
  return r.trimEnd();
}

/**
 * O nome de um grupo que coincide com uma supercategoria, com o sufixo (contrato 2.5; esclarecido na Tarefa 9a): " (grupo)",
 * ou " (grupo 2)", " (grupo 3)"… se o nome com sufixo já está em `usados` (ou é outra supercategoria); a base é cortada
 * para o nome inteiro caber em 80 grafemas (72 com " (grupo)").
 */
function nomeComSufixo(nome: string, usados: ReadonlySet<string>, supers: ReadonlySet<string>): string {
  for (let n = 1; ; n++) {
    const sufixo = n === 1 ? SUFIXO_GRUPO : ` (grupo ${n})`;
    const candidato = primeirosGrafemas(nome.trim(), MAXIMO_NOME - contarGrafemas(sufixo)) + sufixo;
    const chave = chaveNome(candidato);
    if (!usados.has(chave) && !supers.has(chave)) return candidato;
  }
}

/**
 * O esquema como vale agora, com o livro atual (contrato 2.5): códigos que faltam no livro, desativados ou SEM saem;
 * um grupo que fica sem códigos sai; um nome de grupo igual ao de uma supercategoria atual ganha " (grupo)" (base cortada a 72 grafemas; se o nome com
 * sufixo já existe no esquema, " (grupo 2)", " (grupo 3)"…). Nunca
 * recusa. `tirados` lista os ids que saíram, na ordem do esquema (para a descrição do lote do esquema proposto).
 */
export function esquemaVigente(e: Esquema, livro: readonly CodigoLivro[]): { esquema: Esquema; tirados: { codigos: string[]; grupos: string[] } } {
  const ativos = new Set(livro.filter((c) => c.ativo && c.id !== 'SEM').map((c) => c.id));
  const supers = supercategoriasAtuais(livro);
  const tirados = { codigos: [] as string[], grupos: [] as string[] };
  const ficam: { g: GrupoEsquema; codigos: string[] }[] = [];
  for (const g of e.grupos) {
    const codigos = g.codigos.filter((c) => {
      if (ativos.has(c)) return true;
      tirados.codigos.push(c);
      return false;
    });
    if (codigos.length === 0) {
      tirados.grupos.push(g.id);
      continue;
    }
    ficam.push({ g, codigos });
  }
  // os nomes que não colidem ficam reservados primeiro; os que colidem ganham o sufixo sem repetir nenhum deles
  const usados = new Set(ficam.filter(({ g }) => !supers.has(chaveNome(g.nome))).map(({ g }) => chaveNome(g.nome)));
  const grupos: GrupoEsquema[] = ficam.map(({ g, codigos }) => {
    let nome = g.nome;
    if (supers.has(chaveNome(g.nome))) {
      nome = nomeComSufixo(g.nome, usados, supers);
      usados.add(chaveNome(nome));
    }
    return { id: g.id, nome, modo: g.modo, codigos };
  });
  return { esquema: { formato: 1, nome: e.nome, grupos }, tirados };
}

/**
 * Os códigos na ordem do livro (pela `ordem`, empate pelo id); os que não estão no livro vão para o fim, pelo id. É a
 * ordem em que os códigos de um grupo ficam guardados (esclarecimento da v1.8 no contrato 2.5, revisão final da Etapa 3):
 * `esquema.salvar` e o esquema proposto gravam assim, e a edição do rascunho também.
 */
export function codigosNaOrdemDoLivro(codigos: readonly string[], livro: readonly CodigoLivro[]): string[] {
  const ordem = new Map(livro.map((c) => [c.id, c.ordem]));
  return [...codigos].sort((a, b) => {
    const oa = ordem.get(a) ?? Number.POSITIVE_INFINITY;
    const ob = ordem.get(b) ?? Number.POSITIVE_INFINITY;
    if (oa !== ob) return oa < ob ? -1 : 1;
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

/** O esquema com os códigos de cada grupo na ordem do livro; já nela, o mesmo objeto. */
export function esquemaNaOrdemDoLivro(e: Esquema, livro: readonly CodigoLivro[]): Esquema {
  let mudou = false;
  const grupos = e.grupos.map((g) => {
    const codigos = codigosNaOrdemDoLivro(g.codigos, livro);
    if (codigos.every((c, i) => c === g.codigos[i])) return g;
    mudou = true;
    return { ...g, codigos };
  });
  return mudou ? { ...e, grupos } : e;
}

/**
 * Chave de comparação de dois esquemas (`''` para nenhum): o nome, os grupos na ordem deles (id, nome, modo) e os
 * códigos de cada grupo sem importar a ordem. Um esquema salvo antes de os códigos ficarem na ordem do livro e o mesmo
 * esquema reordenado têm a mesma chave.
 */
export function chaveEsquema(e: Esquema | null): string {
  if (e === null) return '';
  return JSON.stringify({
    formato: e.formato,
    nome: e.nome,
    grupos: e.grupos.map((g) => ({ id: g.id, nome: g.nome, modo: g.modo, codigos: [...g.codigos].sort() })),
  });
}
