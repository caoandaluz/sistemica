// Estado comparável da importação (contrato 2.9, v1.9): o que a comparação em três vias lê da base (o estado no evento
// da exportação) e do atual (a cópia instantânea de que a análise parte). Por comentário: o texto (para a conferência de
// linha desalinhada e da citação), se é excluído, posição, estado, comentário rápido, as anotações ativas e todas as
// aplicações; e o livro (nome, supercategoria e se está ativo). Os valores ficam como estão no banco: quem compara os
// normaliza. Roda na thread da análise.
import { chaveAlvo, type Alvo, type EstadoRevisao, type MarcaExportacao, type Posicao, type VideoId } from '../../compartilhado/tipos';
import { abrirBanco, type Banco } from '../db/abrir';
import { ErroMontagem, montarEstado, type CtxMontagem } from '../db/estado-no-evento';
import { MENSAGEM_OUTRO_PROJETO } from './analisar-entrada';

export type AplicacaoComparavel = { id: number; alvo: Alvo; codigo: string; citacao: string; camada: 'literal' | 'r17'; ativa: boolean };
/** Uma anotação ativa (as removidas não entram), com o que a forma exportada usa (`<autor> (<data>): <texto>`). */
export type AnotacaoComparavel = { id: number; autor: string; criadaEm: string; texto: string };
export type ComentarioComparavel = {
  alvo: Alvo;
  texto: string;
  /** Excluído pela preparação (ou sem linha de estado): não é elegível; nada se importa para ele. */
  excluido: boolean;
  posicao: Posicao;
  estado: EstadoRevisao;
  comentarioRapido: string;
  /** As ativas, por id. */
  anotacoes: AnotacaoComparavel[];
  /** Todas (ativas e inativas), por id. */
  aplicacoes: AplicacaoComparavel[];
};
export type CodigoComparavel = { id: string; nome: string; supercategoria: string; ativo: boolean };
export type EstadoComparavel = {
  /** Por `L:C0001`. */
  comentarios: ReadonlyMap<string, ComentarioComparavel>;
  /** Todas as aplicações, por id. */
  aplicacoes: ReadonlyMap<number, AplicacaoComparavel>;
  codigos: ReadonlyMap<string, CodigoComparavel>;
};

/** O estado comparável a partir das listas (os índices por id). */
export function montarEstadoComparavel(comentarios: readonly ComentarioComparavel[], codigos: readonly CodigoComparavel[]): EstadoComparavel {
  const porChave = new Map<string, ComentarioComparavel>();
  const aplicacoes = new Map<number, AplicacaoComparavel>();
  for (const c of comentarios) {
    porChave.set(chaveAlvo(c.alvo), c);
    for (const a of c.aplicacoes) aplicacoes.set(a.id, a);
  }
  return { comentarios: porChave, aplicacoes, codigos: new Map(codigos.map((c) => [c.id, c])) };
}

type LinhaComentario = { video: VideoId; id: string; texto: string; exclusao: string; posicao: Posicao | null; estado: EstadoRevisao | null; comentario_rapido: string | null };

/** Lê o estado comparável de um banco (a cópia instantânea ou o banco montado no evento da exportação). */
export function lerEstadoComparavel(b: Banco): EstadoComparavel {
  const linhas = b
    .prepare(
      `SELECT c.video, c.id, c.texto, c.exclusao, e.posicao, e.estado, e.comentario_rapido
         FROM comentario c LEFT JOIN comentario_estado e ON e.video = c.video AND e.id = c.id
        ORDER BY (c.video <> 'L'), c.id`,
    )
    .all() as LinhaComentario[];
  const comentarios = linhas.map(
    (l): ComentarioComparavel => ({
      alvo: { video: l.video, id: l.id },
      texto: l.texto,
      excluido: l.exclusao !== '' || l.estado === null,
      posicao: l.posicao ?? 'I',
      estado: l.estado ?? 'nao_revisado',
      comentarioRapido: l.comentario_rapido ?? '',
      anotacoes: [],
      aplicacoes: [],
    }),
  );
  const porChave = new Map(comentarios.map((c) => [chaveAlvo(c.alvo), c]));
  for (const a of b.prepare('SELECT id, video, comentario, codigo, citacao, camada, ativa FROM aplicacao ORDER BY id').all() as {
    id: number;
    video: VideoId;
    comentario: string;
    codigo: string;
    citacao: string;
    camada: 'literal' | 'r17';
    ativa: number;
  }[]) {
    porChave.get(`${a.video}:${a.comentario}`)?.aplicacoes.push({
      id: Number(a.id), alvo: { video: a.video, id: a.comentario }, codigo: a.codigo, citacao: a.citacao, camada: a.camada, ativa: Number(a.ativa) === 1,
    });
  }
  for (const n of b.prepare('SELECT id, video, comentario, autor, criada_em, texto FROM anotacao WHERE ativa = 1 ORDER BY id').all() as {
    id: number;
    video: string;
    comentario: string;
    autor: string;
    criada_em: string;
    texto: string;
  }[]) {
    porChave.get(`${n.video}:${n.comentario}`)?.anotacoes.push({ id: Number(n.id), autor: n.autor, criadaEm: n.criada_em, texto: n.texto });
  }
  type LinhaCodigo = { id: string; nome: string; supercategoria: string; ativo: number };
  const codigos = (b.prepare('SELECT id, nome, supercategoria, ativo FROM codigo ORDER BY ordem, id').all() as LinhaCodigo[]).map(
    (c): CodigoComparavel => ({ id: c.id, nome: c.nome, supercategoria: c.supercategoria, ativo: Number(c.ativo) === 1 }),
  );
  return montarEstadoComparavel(comentarios, codigos);
}

/** As recusas da base (contrato 2.9): sem texto de comentário. */
export const MENSAGENS_BASE = {
  outroProjeto: MENSAGEM_OUTRO_PROJETO,
  marca: 'O arquivo não confere com o registro deste projeto: o evento da exportação não está nele, ou tem outro hash.',
  montagem: (motivo: string) => `Não foi possível montar o projeto como estava na exportação: ${motivo}.`,
};

export type OpcoesBases = {
  /** Pasta com `manifesto.json` e `origem/` (só lida). */
  pastaProjeto: string;
  /** A cópia instantânea de que a análise parte (só lida): é o atual e é de onde a base é montada. */
  copiaViva: string;
  /** A marca lida do arquivo. */
  marca: MarcaExportacao;
  /** Onde montar a base, quando a marca não é o último evento (não pode existir; fica para quem apaga a pasta do trabalho). */
  destinoBase: string;
};
export type BasesDaImportacao = { base: EstadoComparavel; atual: EstadoComparavel; eventoAtual: number; hashAtual: string };

/**
 * A base e o atual da comparação (contrato 2.9), na thread da análise. O atual e `eventoAtual`/`hashAtual` vêm da cópia
 * instantânea. A marca é conferida nessa mesma cópia: o projeto (o alvo do evento 1) e o evento da exportação, pelo
 * número e pelo hash; não confere → recusa. Se a marca é o último evento, a base é o próprio atual; senão, é montada pela
 * origem e pelos eventos da mesma cópia até a marca (`montarEstado` com `ate: { n, hash }`, que confere de novo o evento
 * na cópia). Um evento que não se aplica vira recusa (só o número e o tipo); cancelamento e erro de disco sobem.
 */
export function lerBaseEAtual(o: OpcoesBases, ctx: CtxMontagem = {}): BasesDaImportacao | { recusa: string } {
  const vivo = abrirBanco(o.copiaViva, { somenteLeitura: true });
  let atual: EstadoComparavel;
  let ultimo: { n: number; hash: string };
  try {
    const primeiro = vivo.prepare('SELECT alvo FROM evento WHERE n = 1').get() as { alvo: unknown } | undefined;
    if (primeiro?.alvo !== o.marca.idProjeto) return { recusa: MENSAGENS_BASE.outroProjeto };
    const naCopia = vivo.prepare('SELECT hash FROM evento WHERE n = ?').get(o.marca.ultimoEvento) as { hash: unknown } | undefined;
    if (naCopia?.hash !== o.marca.hashUltimoEvento) return { recusa: MENSAGENS_BASE.marca };
    const l = vivo.prepare('SELECT n, hash FROM evento ORDER BY n DESC LIMIT 1').get() as { n: number; hash: string };
    ultimo = { n: Number(l.n), hash: l.hash };
    atual = lerEstadoComparavel(vivo);
  } finally {
    vivo.fechar();
  }
  if (ultimo.n === o.marca.ultimoEvento) return { base: atual, atual, eventoAtual: ultimo.n, hashAtual: ultimo.hash };
  try {
    const ate = { n: o.marca.ultimoEvento, hash: o.marca.hashUltimoEvento };
    montarEstado({ pastaProjeto: o.pastaProjeto, copiaViva: o.copiaViva, ate, destino: o.destinoBase, comRegistro: false, confiavel: true }, ctx);
  } catch (e) {
    if (e instanceof ErroMontagem) return { recusa: MENSAGENS_BASE.montagem(e.evento !== null ? `o evento ${e.evento} (${e.tipo}) não se aplica` : e.message) };
    throw e;
  }
  const montado = abrirBanco(o.destinoBase, { somenteLeitura: true });
  try {
    return { base: lerEstadoComparavel(montado), atual, eventoAtual: ultimo.n, hashAtual: ultimo.hash };
  } finally {
    montado.fechar();
  }
}
