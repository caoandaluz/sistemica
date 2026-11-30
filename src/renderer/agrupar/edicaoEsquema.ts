// Edição do rascunho de um esquema de agrupamento (contrato 2.5), em funções puras: cada uma recebe o esquema e devolve
// um esquema novo, sem mexer no recebido, ou a recusa em português. As regras são as do contrato: até 60 grupos; id do
// grupo `^[a-z0-9-]{1,40}$`, único; nome de 1 a 80 grafemas depois do trim, único no esquema e diferente dos nomes de
// supercategoria do livro (sem diferenciar maiúsculas nem acentos); cada código em no máximo um grupo, ativo no livro e
// nunca SEM; cada grupo com pelo menos um código. Um grupo que fica sem códigos (as categorias foram para outro grupo ou
// saíram) é tirado do esquema, e o resultado diz quais saíram. Os códigos de cada grupo ficam na ordem do livro. Uma
// edição que não muda nada devolve o mesmo objeto (quem guarda o rascunho sabe que ele não foi alterado).
// A edição é só do rascunho: nada aqui grava; salvar e aplicar passam pelos canais `esquema.*` do principal.
import {
  chaveNome,
  codigosNaOrdemDoLivro,
  contarGrafemas,
  esquemaNaOrdemDoLivro,
  esquemaVigente,
  MAXIMO_GRUPOS,
  MAXIMO_NOME,
  type CodigoLivro,
  type Esquema,
  type GrupoEsquema,
} from '../../compartilhado/esquema';
import { ESQUEMA_PROPOSTO } from '../../origem/esquema-proposta';

export type ModoGrupo = GrupoEsquema['modo'];

/** Aceito: o esquema novo, o grupo em que a ação terminou (criado, destino) e os grupos que saíram por ficarem vazios. */
export type ResultadoEdicao = { ok: true; esquema: Esquema; grupo: string | null; removidos: GrupoEsquema[] } | { ok: false; motivo: string };

export const NOME_ESQUEMA_NOVO = 'Novo esquema';
export const NOME_GRUPO_NOVO = 'Novo grupo';
/** Códigos de um grupo, no máximo (a forma do contrato 2.5, `EsquemaZ`). */
export const MAXIMO_CODIGOS_GRUPO = 1000;
const GRUPO_CHEIO = `Um grupo tem no máximo ${MAXIMO_CODIGOS_GRUPO} categorias.`;

const recusa = (motivo: string): ResultadoEdicao => ({ ok: false, motivo });
const NAO_ACHOU = 'Grupo não encontrado.';

export function esquemaVazio(nome = NOME_ESQUEMA_NOVO): Esquema {
  return { formato: 1, nome, grupos: [] };
}

/** O grupo em que o código está, ou `null` (fora de grupo). */
export function grupoDoCodigo(e: Esquema, codigo: string): GrupoEsquema | null {
  return e.grupos.find((g) => g.codigos.includes(codigo)) ?? null;
}

/** Código → id do grupo em que está. */
export function codigosEmGrupos(e: Esquema): Map<string, string> {
  const m = new Map<string, string>();
  for (const g of e.grupos) for (const c of g.codigos) m.set(c, g.id);
  return m;
}

/** Supercategorias atuais do livro: as de algum código ativo (a mesma regra da conferência do principal). */
function supercategorias(livro: readonly CodigoLivro[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of livro) if (c.ativo) m.set(chaveNome(c.supercategoria), c.supercategoria);
  return m;
}

/** O problema do nome de um grupo (ou `null`): tamanho, repetido no esquema (fora o próprio grupo), igual a supercategoria. */
export function conferirNomeGrupo(e: Esquema, livro: readonly CodigoLivro[], nome: string, proprio: string | null = null): string | null {
  const n = nome.trim();
  const g = contarGrafemas(n);
  if (g < 1 || g > MAXIMO_NOME) return `O nome do grupo precisa ter de 1 a ${MAXIMO_NOME} caracteres.`;
  const chave = chaveNome(n);
  const igual = e.grupos.find((x) => x.id !== proprio && chaveNome(x.nome) === chave);
  if (igual) return `Já existe um grupo chamado "${igual.nome}".`;
  if (supercategorias(livro).has(chave)) return `"${n}" é o nome de uma supercategoria do livro. Escolha outro nome para o grupo.`;
  return null;
}

/** "Novo grupo", ou "Novo grupo 2", 3…: o primeiro que não está no esquema nem é supercategoria. */
export function nomeLivre(e: Esquema, livro: readonly CodigoLivro[], base = NOME_GRUPO_NOVO): string {
  for (let n = 1; ; n++) {
    const nome = n === 1 ? base : `${base} ${n}`;
    if (conferirNomeGrupo(e, livro, nome) === null) return nome;
  }
}

/** Id novo a partir do nome: sem acentos, minúsculas, números e hífens, até 40; "-2", "-3"… se já existe. */
export function idLivre(e: Esquema, nome: string): string {
  const base =
    nome
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/, '') || 'grupo';
  const usados = new Set(e.grupos.map((g) => g.id));
  if (!usados.has(base)) return base;
  for (let n = 2; ; n++) {
    const sufixo = `-${n}`;
    const id = `${base.slice(0, 40 - sufixo.length).replace(/-+$/, '')}${sufixo}`;
    if (!usados.has(id)) return id;
  }
}

/** Os códigos sem repetição, conferidos com o livro (existe, ativo, não SEM), ou a recusa. */
function conferirCodigos(codigos: readonly string[], livro: readonly CodigoLivro[]): { ok: true; codigos: string[] } | { ok: false; motivo: string } {
  const unicos = [...new Set(codigos)];
  if (unicos.length === 0) return { ok: false, motivo: 'Escolha pelo menos uma categoria.' };
  const porId = new Map(livro.map((c) => [c.id, c]));
  for (const id of unicos) {
    if (id === 'SEM') return { ok: false, motivo: 'O SEM não entra em nenhum grupo.' };
    const c = porId.get(id);
    if (!c) return { ok: false, motivo: `A categoria ${id} não existe no livro.` };
    if (!c.ativo) return { ok: false, motivo: `A categoria ${id} está desativada no livro.` };
  }
  return { ok: true, codigos: unicos };
}

/** Os códigos na ordem do livro (a mesma regra do principal ao salvar: `codigosNaOrdemDoLivro`). */
const naOrdemDoLivro = codigosNaOrdemDoLivro;

/** Tira os códigos de todos os grupos (menos `exceto`); os que ficam vazios saem e são devolvidos à parte. */
function retirar(grupos: readonly GrupoEsquema[], codigos: ReadonlySet<string>, exceto: string | null = null): { grupos: GrupoEsquema[]; removidos: GrupoEsquema[] } {
  const novos: GrupoEsquema[] = [];
  const removidos: GrupoEsquema[] = [];
  for (const g of grupos) {
    if (g.id === exceto || !g.codigos.some((c) => codigos.has(c))) {
      novos.push(g);
      continue;
    }
    const resto = g.codigos.filter((c) => !codigos.has(c));
    if (resto.length === 0) removidos.push(g);
    else novos.push({ ...g, codigos: resto });
  }
  return { grupos: novos, removidos };
}

const com = (e: Esquema, grupos: GrupoEsquema[]): Esquema => ({ formato: 1, nome: e.nome, grupos });

/** Grupo novo com as categorias (que saem do grupo em que estavam). Sem nome, o primeiro "Novo grupo" livre. */
export function criarGrupo(e: Esquema, livro: readonly CodigoLivro[], pedido: { codigos: readonly string[]; nome?: string; modo?: ModoGrupo }): ResultadoEdicao {
  const cs = conferirCodigos(pedido.codigos, livro);
  if (!cs.ok) return recusa(cs.motivo);
  const { grupos, removidos } = retirar(e.grupos, new Set(cs.codigos));
  if (grupos.length >= MAXIMO_GRUPOS) return recusa(`Um esquema tem no máximo ${MAXIMO_GRUPOS} grupos.`);
  const semEles = com(e, grupos);
  let nome: string;
  if (pedido.nome === undefined) nome = nomeLivre(semEles, livro);
  else {
    // o nome é conferido contra o esquema inteiro: um grupo que vai sair por ficar vazio ainda não liberou o nome
    const problema = conferirNomeGrupo(e, livro, pedido.nome);
    if (problema) return recusa(problema);
    nome = pedido.nome.trim();
  }
  if (cs.codigos.length > MAXIMO_CODIGOS_GRUPO) return recusa(GRUPO_CHEIO);
  const id = idLivre(e, nome);
  const grupo: GrupoEsquema = { id, nome, modo: pedido.modo ?? 'agrupar', codigos: naOrdemDoLivro(cs.codigos, livro) };
  return { ok: true, esquema: com(e, [...grupos, grupo]), grupo: id, removidos };
}

/** As categorias vão para o grupo (na ordem do livro) e saem de onde estavam. */
export function moverParaGrupo(e: Esquema, livro: readonly CodigoLivro[], codigos: readonly string[], grupoId: string): ResultadoEdicao {
  const destino = e.grupos.find((g) => g.id === grupoId);
  if (!destino) return recusa(NAO_ACHOU);
  const cs = conferirCodigos(codigos, livro);
  if (!cs.ok) return recusa(cs.motivo);
  if (cs.codigos.every((c) => destino.codigos.includes(c))) return { ok: true, esquema: e, grupo: grupoId, removidos: [] };
  const { grupos, removidos } = retirar(e.grupos, new Set(cs.codigos), grupoId);
  const juntos = naOrdemDoLivro([...new Set([...destino.codigos, ...cs.codigos])], livro);
  if (juntos.length > MAXIMO_CODIGOS_GRUPO) return recusa(GRUPO_CHEIO);
  return { ok: true, esquema: com(e, grupos.map((g) => (g.id === grupoId ? { ...g, codigos: juntos } : g))), grupo: grupoId, removidos };
}

/** As categorias saem do grupo em que estão e voltam a valer como no livro. Nenhuma em grupo: o mesmo esquema. */
export function tirarDoGrupo(e: Esquema, codigos: readonly string[]): ResultadoEdicao {
  const tirar = new Set(codigos);
  if (!e.grupos.some((g) => g.codigos.some((c) => tirar.has(c)))) return { ok: true, esquema: e, grupo: null, removidos: [] };
  const { grupos, removidos } = retirar(e.grupos, new Set(codigos));
  return { ok: true, esquema: com(e, grupos), grupo: null, removidos };
}

export function renomearGrupo(e: Esquema, livro: readonly CodigoLivro[], grupoId: string, nome: string): ResultadoEdicao {
  if (!e.grupos.some((g) => g.id === grupoId)) return recusa(NAO_ACHOU);
  const problema = conferirNomeGrupo(e, livro, nome, grupoId);
  if (problema) return recusa(problema);
  const n = nome.trim();
  if (e.grupos.some((g) => g.id === grupoId && g.nome === n)) return { ok: true, esquema: e, grupo: grupoId, removidos: [] };
  return { ok: true, esquema: com(e, e.grupos.map((g) => (g.id === grupoId ? { ...g, nome: n } : g))), grupo: grupoId, removidos: [] };
}

export function mudarModo(e: Esquema, grupoId: string, modo: ModoGrupo): ResultadoEdicao {
  const g = e.grupos.find((x) => x.id === grupoId);
  if (!g) return recusa(NAO_ACHOU);
  if (g.modo === modo) return { ok: true, esquema: e, grupo: grupoId, removidos: [] };
  return { ok: true, esquema: com(e, e.grupos.map((x) => (x.id === grupoId ? { ...x, modo } : x))), grupo: grupoId, removidos: [] };
}

/** Os grupos de `origens` entram no `destino`, que fica com o nome, o modo e o lugar dele; as origens saem. */
export function juntarGrupos(e: Esquema, livro: readonly CodigoLivro[], destino: string, origens: readonly string[]): ResultadoEdicao {
  const alvo = e.grupos.find((g) => g.id === destino);
  if (!alvo) return recusa(NAO_ACHOU);
  const outras = [...new Set(origens)];
  if (outras.length === 0 || outras.includes(destino)) return recusa('Escolha outro grupo para juntar.');
  const vindos = outras.map((id) => e.grupos.find((g) => g.id === id));
  if (vindos.some((g) => g === undefined)) return recusa(NAO_ACHOU);
  const removidos = vindos as GrupoEsquema[];
  const codigos = naOrdemDoLivro([...new Set([...alvo.codigos, ...removidos.flatMap((g) => g.codigos)])], livro);
  if (codigos.length > MAXIMO_CODIGOS_GRUPO) return recusa(GRUPO_CHEIO);
  const saem = new Set(outras);
  const grupos = e.grupos.filter((g) => !saem.has(g.id)).map((g) => (g.id === destino ? { ...g, codigos } : g));
  return { ok: true, esquema: com(e, grupos), grupo: destino, removidos };
}

/** O grupo sai; as categorias dele voltam a valer como no livro. */
export function apagarGrupo(e: Esquema, grupoId: string): ResultadoEdicao {
  const g = e.grupos.find((x) => x.id === grupoId);
  if (!g) return recusa(NAO_ACHOU);
  return { ok: true, esquema: com(e, e.grupos.filter((x) => x.id !== grupoId)), grupo: null, removidos: [g] };
}

/**
 * O rascunho com o livro atual (depois de uma restauração ou de outra mudança do livro): `esquemaVigente` (códigos que
 * não estão mais ativos saem, grupo vazio sai, nome igual a uma supercategoria ganha " (grupo)") e os códigos na ordem
 * do livro. Sem mudança, devolve o mesmo objeto. `mudouConteudo` diz se a conferência tirou códigos ou grupos ou
 * renomeou um grupo (o sufixo " (grupo)"); só pôr os códigos na ordem do livro não conta (revisão final da Etapa 3: um
 * esquema salvo com outra ordem não fica "com mudanças" por isso).
 */
export function conciliarComLivro(
  e: Esquema,
  livro: readonly CodigoLivro[],
): { esquema: Esquema; codigosTirados: string[]; gruposTirados: GrupoEsquema[]; renomeados: string[]; mudouConteudo: boolean } {
  const { esquema, tirados } = esquemaVigente(e, livro);
  const ordenado = esquemaNaOrdemDoLivro(esquema, livro);
  const gruposTirados = e.grupos.filter((g) => tirados.grupos.includes(g.id));
  const nomeAntes = new Map(e.grupos.map((g) => [g.id, g.nome]));
  const renomeados = ordenado.grupos.filter((g) => nomeAntes.get(g.id) !== g.nome).map((g) => g.id);
  const igual = JSON.stringify(ordenado) === JSON.stringify(e);
  return {
    esquema: igual ? e : ordenado,
    codigosTirados: tirados.codigos,
    gruposTirados,
    renomeados,
    mudouConteudo: tirados.codigos.length > 0 || gruposTirados.length > 0 || renomeados.length > 0,
  };
}

/**
 * O esquema salvo é o proposto ("Proposta do especialista")? Pela regra do nome do contrato 2.7: o nome embutido, ou
 * ele com " (2)", " (3)"… quando já havia um esquema com esse nome; sem maiúsculas nem acentos. O evento `esquema.propor`
 * guarda o nome exato, mas nenhum canal o expõe sem varrer o histórico; um falso positivo só muda o padrão do diálogo de
 * Salvar para "como novo", o lado seguro (decisão da revisão da Tarefa 9b).
 */
export function ehEsquemaProposto(nome: string): boolean {
  const k = chaveNome(nome);
  const base = chaveNome(ESQUEMA_PROPOSTO.nome);
  return k === base || (k.startsWith(base) && /^ \(\d+\)$/.test(k.slice(base.length)));
}

const segmentador = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });
const primeiros = (s: string, n: number) => [...segmentador.segment(s)].slice(0, n).map((x) => x.segment).join('').trimEnd();

/**
 * Nome para salvar como um esquema novo: o próprio, se nenhum esquema salvo tem esse nome (sem maiúsculas nem acentos);
 * senão, ele com " (cópia)", " (cópia 2)"…, com a base cortada para caber em 80 grafemas (revisão final da Etapa 3: com
 * a "Proposta do especialista" ligada, Salvar vem como esquema novo e o nome dela seria recusado por repetido).
 */
export function nomeLivreDeEsquema(nome: string, usados: readonly string[]): string {
  const ocupados = new Set(usados.map(chaveNome));
  const n = nome.trim();
  if (!ocupados.has(chaveNome(n))) return n;
  for (let k = 1; ; k++) {
    const sufixo = k === 1 ? ' (cópia)' : ` (cópia ${k})`;
    const candidato = primeiros(n, MAXIMO_NOME - contarGrafemas(sufixo)) + sufixo;
    if (!ocupados.has(chaveNome(candidato))) return candidato;
  }
}
