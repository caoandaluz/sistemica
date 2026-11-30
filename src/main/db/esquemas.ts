// Esquemas por grupo no banco (contrato 2.5, 2.7, 3.2 e 4, v1.8). Os esquemas salvos (`esquema_agrupamento`, até 50,
// todos rascunho) ficam fora do registro: salvar e apagar não gravam evento. O esquema ativo vive em
// `projeto_config('esquema_ativo')` e só muda por evento `esquema.ativar` (dados, um passo de desfazer, modo
// administrador), com o backup `antes-esquema` antes; backup que falha recusa. O valor guardado são os bytes do JSON do
// evento, sem nova serialização. O esquema proposto entra uma vez por projeto, na abertura para escrita, com o evento
// de registro `esquema.propor` na mesma transação. Nenhuma mensagem leva texto de comentário.
import { chaveNome, conferirComLivro, esquemaNaOrdemDoLivro, esquemaVigente, lerEsquema, MAXIMO_ESQUEMAS, type CodigoLivro, type Esquema } from '../../compartilhado/esquema';
import type { EsquemaSalvo, Mudou } from '../../compartilhado/tipos';
import type { Banco } from './abrir';
import { aplicarEvento, instrucao, type EventoGravado } from './aplicar';
import { gravarLote } from './eventos';
import { colunaExiste } from './migracoes';
import { ErroOperacao, ErroPermissao, type Contexto } from './motor';

export { MAXIMO_ESQUEMAS };

export const MENSAGEM_ADMIN_ESQUEMA = 'Ligue o modo administrador em Configurações para aplicar um esquema.';
export const MENSAGEM_SEM_ESQUEMA = 'Esquema salvo não encontrado.';
export const MENSAGEM_NOME_REPETIDO = 'Já existe um esquema salvo com esse nome.';
export const MENSAGEM_LIMITE = `Já há ${MAXIMO_ESQUEMAS} esquemas salvos. Apague um para salvar outro.`;
export const MENSAGEM_BACKUP_ESQUEMA = 'Não foi possível fazer a cópia de segurança antes de aplicar o esquema; ele não foi aplicado.';
/** Descrição do lote do esquema proposto (contrato 2.7); os ids tirados vêm depois, entre parênteses. */
export const DESCRICAO_PROPOSTO = 'Esquema proposto criado';
/** Alvo do evento `esquema.ativar` (contrato 3.2). */
export const ALVO_ESQUEMA_ATIVO = 'projeto:esquema_ativo';

/** O backup `antes-esquema` falhou: nada foi gravado (`message` é a frase para a interface). */
export class ErroBackupEsquema extends Error {
  override name = 'ErroBackupEsquema';
  constructor(readonly causa: unknown) {
    super(MENSAGEM_BACKUP_ESQUEMA);
  }
}

export type ResultadoEsquema = { lote: number; avisos: string[]; alvos: []; mudou: Mudou[]; descricao: string };

/** O livro atual (tabela `codigo`), para a conferência do contrato 2.5. */
export function lerLivro(banco: Banco): CodigoLivro[] {
  return (instrucao(banco, 'SELECT id, nome, supercategoria, ordem, ativo FROM codigo ORDER BY ordem, id').all() as (Omit<CodigoLivro, 'ativo'> & { ativo: number })[]).map(
    (c) => ({ id: c.id, nome: c.nome, supercategoria: c.supercategoria, ordem: c.ordem, ativo: c.ativo === 1 }),
  );
}

type LinhaEsquema = { id: number; conteudo: string; atualizado_em: string };

/** Linhas de `esquema_agrupamento`; no banco v1 (só leitura) sem `atualizado_em`, a coluna vale `''` (contrato 1.8). */
function linhas(banco: Banco): LinhaEsquema[] {
  const atualizado = colunaExiste(banco, 'esquema_agrupamento', 'atualizado_em') ? 'atualizado_em' : "'' AS atualizado_em";
  return banco.prepare(`SELECT id, conteudo, ${atualizado} FROM esquema_agrupamento ORDER BY id`).all() as LinhaEsquema[];
}

function conteudoDe(l: LinhaEsquema): Esquema | null {
  let dados: unknown;
  try {
    dados = JSON.parse(l.conteudo);
  } catch {
    return null;
  }
  const r = lerEsquema(dados);
  return r.ok ? r.esquema : null;
}

/**
 * Os esquemas salvos, na ordem em que foram criados. Um esquema que ficou velho (o livro mudou) é lido como está;
 * uma linha que nem tem a forma de um esquema fica de fora (só o id vai para o registro).
 */
export function listarEsquemas(banco: Banco): EsquemaSalvo[] {
  const r: EsquemaSalvo[] = [];
  for (const l of linhas(banco)) {
    const conteudo = conteudoDe(l);
    if (!conteudo) {
      console.error(`[esquema.listar] o esquema salvo ${l.id} não tem a forma de um esquema; fica de fora`);
      continue;
    }
    r.push({ id: l.id, nome: conteudo.nome, atualizadoEm: l.atualizado_em, conteudo });
  }
  return r;
}

const nomesSalvos = (banco: Banco, exceto?: number) =>
  new Set(listarEsquemas(banco).filter((e) => e.id !== exceto).map((e) => chaveNome(e.nome)));

/**
 * `esquema.salvar`: sem `id`, cria (até 50); com `id`, troca o conteúdo daquele esquema. Conferido pela forma, pelas
 * regras próprias e pelo livro; nome único entre os salvos (sem maiúsculas nem acentos). Grava `atualizado_em`. Fora
 * do registro (contrato 2.3): nenhum evento. Os códigos de cada grupo são gravados na ordem do livro (contrato 2.5,
 * esclarecimento da v1.8). Recusa com `ErroOperacao`.
 */
export function salvarEsquema(banco: Banco, entrada: { id?: number | undefined; conteudo: unknown }, agora: string): { id: number } {
  const lido = lerEsquema(entrada.conteudo);
  if (!lido.ok) throw new ErroOperacao(lido.motivo);
  const livro = lerLivro(banco);
  const problema = conferirComLivro(lido.esquema, livro);
  if (problema) throw new ErroOperacao(problema);
  const e = esquemaNaOrdemDoLivro(lido.esquema, livro);
  return banco.transacao(() => {
    if (entrada.id !== undefined && !instrucao(banco, 'SELECT 1 AS x FROM esquema_agrupamento WHERE id = ?').get(entrada.id)) throw new ErroOperacao(MENSAGEM_SEM_ESQUEMA);
    if (nomesSalvos(banco, entrada.id).has(chaveNome(e.nome))) throw new ErroOperacao(MENSAGEM_NOME_REPETIDO);
    const conteudo = JSON.stringify(e);
    if (entrada.id !== undefined) {
      instrucao(banco, 'UPDATE esquema_agrupamento SET nome = ?, conteudo = ?, atualizado_em = ? WHERE id = ?').run(e.nome, conteudo, agora, entrada.id);
      return { id: entrada.id };
    }
    const n = (instrucao(banco, 'SELECT count(*) AS n FROM esquema_agrupamento').get() as { n: number }).n;
    if (n >= MAXIMO_ESQUEMAS) throw new ErroOperacao(MENSAGEM_LIMITE);
    const r = instrucao(banco, "INSERT INTO esquema_agrupamento (nome, modo, conteudo, situacao, atualizado_em) VALUES (?, 'agrupar', ?, 'rascunho', ?)").run(
      e.nome, conteudo, agora,
    );
    return { id: Number(r.lastInsertRowid) };
  });
}

/** `esquema.apagar`: tira o esquema salvo (fora do registro). O esquema ativo, uma cópia completa, não muda. */
export function apagarEsquema(banco: Banco, id: number): void {
  const r = instrucao(banco, 'DELETE FROM esquema_agrupamento WHERE id = ?').run(id);
  if (Number(r.changes) !== 1) throw new ErroOperacao(MENSAGEM_SEM_ESQUEMA);
}

/** Texto guardado do esquema ativo (os bytes do evento), ou `'null'` sem esquema ativo. */
export function valorAtivo(banco: Banco): string {
  const l = instrucao(banco, "SELECT valor FROM projeto_config WHERE chave = 'esquema_ativo'").get() as { valor: string } | undefined;
  return l?.valor ?? 'null';
}

/** `esquema.ativo`: o esquema ativo, lido como está (nunca recusado por ter ficado velho), ou `null`. */
export function esquemaAtivo(banco: Banco): Esquema | null {
  const v = valorAtivo(banco);
  if (v === 'null') return null;
  const r = lerEsquema(JSON.parse(v) as unknown);
  if (!r.ok) {
    console.error('[esquema.ativo] o esquema ativo não tem a forma de um esquema');
    return null;
  }
  return r.esquema;
}

/**
 * `esquema.ativar` (contrato 4): modo administrador; `id` de um esquema salvo, conferido com o livro, ou `null` para
 * desativar. O mesmo estado é pulado com aviso (sem backup). Depois, `fazerBackup` (o `antes-esquema`): se falha,
 * `ErroBackupEsquema` e nada é gravado. Então, numa transação, um lote desfazível com um evento `esquema.ativar`
 * (`antes` = o texto guardado, `depois` = o `Esquema` completo). Quem chama põe o lote na pilha.
 */
export async function ativarEsquema(banco: Banco, id: number | null, ctx: Contexto, fazerBackup: () => Promise<unknown>): Promise<ResultadoEsquema> {
  if (!ctx.admin) throw new ErroPermissao(MENSAGEM_ADMIN_ESQUEMA);
  let depois = 'null';
  let descricao = 'Desativar o esquema';
  if (id !== null) {
    const l = instrucao(banco, "SELECT id, conteudo, '' AS atualizado_em FROM esquema_agrupamento WHERE id = ?").get(id) as LinhaEsquema | undefined;
    if (!l) throw new ErroOperacao(MENSAGEM_SEM_ESQUEMA);
    const e = conteudoDe(l);
    if (!e) throw new ErroOperacao('O esquema salvo não está num formato válido.');
    const problema = conferirComLivro(e, lerLivro(banco));
    if (problema) throw new ErroOperacao(problema);
    depois = JSON.stringify(e);
    descricao = `Aplicar o esquema: ${e.nome}`;
  }
  const jaEsta = () => ({
    lote: 0, alvos: [] as [], mudou: [] as Mudou[], descricao,
    avisos: [depois === 'null' ? 'Nenhum esquema estava aplicado.' : 'Este esquema já estava aplicado.'],
  });
  if (valorAtivo(banco) === depois) return jaEsta();
  try {
    await fazerBackup();
  } catch (e) {
    throw new ErroBackupEsquema(e);
  }
  return banco.transacao((): ResultadoEsquema => {
    const antes = valorAtivo(banco);
    if (antes === depois) return jaEsta();
    const g = gravarLote(banco, { autor: ctx.autor, criadoEm: ctx.agora(), descricao, desfazivel: true, desfazLote: null }, [
      { classe: 'dados', tipo: 'esquema.ativar', alvo: ALVO_ESQUEMA_ATIVO, antes, depois },
    ]);
    const ev: EventoGravado = { n: g.primeiroEvento, tipo: 'esquema.ativar', classe: 'dados', alvo: ALVO_ESQUEMA_ATIVO, antes, depois };
    aplicarEvento(banco, ev, 'frente');
    return { lote: g.lote, avisos: [], alvos: [], mudou: ['esquema'], descricao };
  });
}

export type ResultadoProposto = { criado: boolean; lote: number; tirados: { codigos: string[]; grupos: string[] } };

/** Nome livre entre os esquemas salvos: o próprio, ou com " (2)", " (3)"… */
function nomeLivre(banco: Banco, nome: string): string {
  const usados = nomesSalvos(banco);
  if (!usados.has(chaveNome(nome))) return nome;
  for (let k = 2; ; k++) {
    const outro = `${nome} (${k})`;
    if (!usados.has(chaveNome(outro))) return outro;
  }
}

/**
 * Esquema proposto (contrato 2.7): só se o registro não tem nenhum evento `esquema.propor` (senão, `null`, sem gravar
 * nada). Conferido com o livro por `esquemaVigente` (códigos que faltam, desativados ou SEM saem; grupo vazio sai;
 * nome igual a uma supercategoria ganha " (grupo)"; zero grupos vale). Numa transação: insere como rascunho (se há
 * menos de 50 salvos; com o nome tornado único) e grava o lote do programa com o evento de registro, com os ids tirados
 * na descrição. Lança se o esquema embutido nem tem a forma de um esquema (a abertura registra e tenta de novo).
 */
export function criarEsquemaProposto(banco: Banco, idProjeto: string, proposto: Esquema, agora: string): ResultadoProposto | null {
  if (instrucao(banco, "SELECT 1 AS x FROM evento WHERE tipo = 'esquema.propor' LIMIT 1").get()) return null;
  const lido = lerEsquema(proposto);
  if (!lido.ok) throw new Error(`o esquema proposto embutido não é válido: ${lido.motivo}`);
  return banco.transacao((): ResultadoProposto | null => {
    if (instrucao(banco, "SELECT 1 AS x FROM evento WHERE tipo = 'esquema.propor' LIMIT 1").get()) return null;
    const livro = lerLivro(banco);
    const { esquema, tirados } = esquemaVigente(lido.esquema, livro);
    // os códigos de cada grupo na ordem do livro, como `esquema.salvar` grava (contrato 2.5)
    const final = { ...esquemaNaOrdemDoLivro(esquema, livro), nome: nomeLivre(banco, esquema.nome) };
    const conferido = lerEsquema(final);
    if (!conferido.ok) throw new Error(`o esquema proposto não passa na conferência: ${conferido.motivo}`);
    const n = (instrucao(banco, 'SELECT count(*) AS n FROM esquema_agrupamento').get() as { n: number }).n;
    const criado = n < MAXIMO_ESQUEMAS;
    if (criado)
      instrucao(banco, "INSERT INTO esquema_agrupamento (nome, modo, conteudo, situacao, atualizado_em) VALUES (?, 'agrupar', ?, 'rascunho', ?)").run(
        conferido.esquema.nome, JSON.stringify(conferido.esquema), agora,
      );
    const partes = [
      ...(tirados.codigos.length ? [`códigos tirados por não estarem ativos no livro: ${tirados.codigos.join(', ')}`] : []),
      ...(tirados.grupos.length ? [`grupos tirados por ficarem vazios: ${tirados.grupos.join(', ')}`] : []),
    ];
    const descricao = partes.length ? `${DESCRICAO_PROPOSTO} (${partes.join('; ')})` : DESCRICAO_PROPOSTO;
    const g = gravarLote(banco, { autor: 'programa', criadoEm: agora, descricao, desfazivel: false, desfazLote: null }, [
      { classe: 'registro', tipo: 'esquema.propor', alvo: idProjeto, antes: '{}', depois: JSON.stringify({ nome: conferido.esquema.nome }) },
    ]);
    return { criado, lote: g.lote, tirados };
  });
}
