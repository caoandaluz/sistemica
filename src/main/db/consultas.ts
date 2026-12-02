// Consultas de leitura sobre as tabelas de estado (contrato 4: `tabela.obter`, `tabela.linhas`, `comentario.obter`,
// `livro.obter`, `historico.consultar`, `revisao.revisadosHoje`). Só leem; nenhuma muda o banco. A tabela inteira sai
// de poucas consultas em lote (uma por tabela), montadas em memória, para as 4.335 linhas reais saírem de uma vez.
import type { AplicacaoFicha, Alvo, CodigoInfo, EventoDaFicha, Ficha, Ironia, LinhaTabela, Posicao, EstadoRevisao, VideoId } from '../../compartilhado/tipos';
import { localizarCitacao } from '../../origem/texto';
import type { Banco } from './abrir';
import { instrucao } from './aplicar';
import { emLeitura, totalEventosDoLote } from './historico';
import { ErroOperacao } from './motor';

export const EVENTOS_POR_PAGINA = 50;

const chave = (video: string, id: string) => `${video}:${id}`;
const dois = (n: number) => String(n).padStart(2, '0');

function relogio(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  return `${dois(Math.floor(s / 3600))}:${dois(Math.floor((s % 3600) / 60))}:${dois(s % 60)}`;
}

/** `[hh:mm:ss–hh:mm:ss]`, como na origem (`lerTempoMomento` lê de volta); tempo único vira `[hh:mm:ss]`. */
export function rotuloMomento(inicio: number, fim: number): string {
  return inicio === fim ? `[${relogio(inicio)}]` : `[${relogio(inicio)}–${relogio(fim)}]`;
}

/** Restringe uma consulta aos alvos (lista JSON ligada como parâmetro); sem alvos, nenhum filtro. */
function filtroAlvos(colVideo: string, colId: string, alvos: Alvo[] | undefined): { sql: string; params: string[] } {
  if (!alvos) return { sql: '', params: [] };
  return {
    sql: ` AND (${colVideo}, ${colId}) IN (SELECT json_extract(value, '$.video'), json_extract(value, '$.id') FROM json_each(?))`,
    params: [JSON.stringify(alvos.map((a) => ({ video: a.video, id: a.id })))],
  };
}

type LinhaBase = {
  video: VideoId; id: string; tipo: 'comentario' | 'resposta'; pai: string | null; autor: string; data: string; curtidas: number; texto: string;
  coordenada: number; posicao: Posicao; ironia: Ironia; estado: EstadoRevisao; comentario_rapido: string; origem_declarada: string;
  regra_posicao: string; duvida: string;
};

/** Agrupa linhas por comentário, mantendo a ordem da consulta. */
function agrupar<T extends Record<string, unknown>, V>(linhas: T[], colVideo: keyof T, colId: keyof T, valor: (l: T) => V): Map<string, V[]> {
  const m = new Map<string, V[]>();
  for (const l of linhas) {
    const k = chave(String(l[colVideo]), String(l[colId]));
    let lista = m.get(k);
    if (!lista) m.set(k, (lista = []));
    lista.push(valor(l));
  }
  return m;
}

/**
 * Linhas da Tabela mestre (só comentários elegíveis: não excluídos e com estado), Laje antes de Eduardo, por id.
 * Com `alvos`, só as linhas desses comentários (depois de um lote); alvo inexistente ou excluído não volta.
 */
export function linhasTabela(banco: Banco, alvos?: Alvo[]): LinhaTabela[] {
  if (alvos && alvos.length === 0) return [];
  const consultar = <T>(sql: string, colVideo: string, colId: string, resto = ''): T[] => {
    const f = filtroAlvos(colVideo, colId, alvos);
    return instrucao(banco, `${sql}${f.sql}${resto}`).all(...f.params) as T[];
  };

  const base = consultar<LinhaBase>(
    `SELECT c.video, c.id, c.tipo, c.pai, c.autor, c.data, c.curtidas, c.texto, c.coordenada, e.posicao, e.ironia, e.estado,
       e.comentario_rapido, e.origem_declarada, e.regra_posicao, e.duvida
     FROM comentario c JOIN comentario_estado e ON e.video = c.video AND e.id = c.id
     WHERE c.exclusao = ''`,
    'c.video', 'c.id',
    " ORDER BY CASE c.video WHEN 'L' THEN 0 ELSE 1 END, c.id",
  );
  if (base.length === 0) return [];

  const aplicacoes = agrupar(
    consultar<{ video: string; comentario: string; id: number; codigo: string; camada: 'literal' | 'r17'; regra: string }>(
      'SELECT video, comentario, id, codigo, camada, regra FROM aplicacao WHERE ativa = 1', 'video', 'comentario', ' ORDER BY id',
    ),
    'video', 'comentario', (l) => l,
  );
  const atores = agrupar(
    consultar<{ video: string; id: string; ator: string }>('SELECT video, id, ator FROM ator_comentario WHERE 1 = 1', 'video', 'id', ' ORDER BY video, id, ordem'),
    'video', 'id', (l) => l.ator,
  );
  const momentos = agrupar(
    consultar<{ video: string; id: string; inicio: number; fim: number }>('SELECT video, id, inicio, fim FROM momento WHERE 1 = 1', 'video', 'id', ' ORDER BY video, id, ordem'),
    'video', 'id', (l) => ({ inicio: l.inicio, fim: l.fim }),
  );
  const anotacoes = new Map(
    consultar<{ video: string; comentario: string; n: number }>(
      'SELECT video, comentario, count(*) AS n FROM anotacao WHERE ativa = 1', 'video', 'comentario', ' GROUP BY video, comentario',
    ).map((l) => [chave(l.video, l.comentario), l.n]),
  );
  // grupos na ordem em que vieram da origem (rowid de grupo_verificar)
  const grupos = agrupar(
    consultar<{ video: string; id: string; grupo: string }>(
      'SELECT m.video, m.id, m.grupo FROM grupo_membro m JOIN grupo_verificar g ON g.id = m.grupo WHERE 1 = 1', 'm.video', 'm.id', ' ORDER BY g.rowid',
    ),
    'video', 'id', (l) => l.grupo,
  );

  return base.map((c): LinhaTabela => {
    const k = chave(c.video, c.id);
    const apl = aplicacoes.get(k) ?? [];
    // regras das aplicações ativas e da posição, sem as dos atores (como regras_usadas do mestre.csv)
    const regras = new Set(apl.map((a) => a.regra).filter((r) => r !== ''));
    if (c.regra_posicao !== '') regras.add(c.regra_posicao);
    return {
      video: c.video,
      id: c.id,
      tipo: c.tipo,
      pai: c.pai,
      autor: c.autor,
      data: c.data,
      curtidas: c.curtidas,
      texto: c.texto,
      codigos: apl.map((a) => ({ aplicacaoId: a.id, codigo: a.codigo, camada: a.camada })),
      posicao: c.posicao,
      ironia: c.ironia,
      estado: c.estado,
      comentarioRapido: c.comentario_rapido,
      atores: atores.get(k) ?? [],
      origem: c.origem_declarada,
      regras: [...regras].sort(),
      duvida: c.duvida,
      momentos: (momentos.get(k) ?? []).map((m) => rotuloMomento(m.inicio, m.fim)),
      momentosSeg: momentos.get(k) ?? [],
      nAnotacoes: anotacoes.get(k) ?? 0,
      coordenada: c.coordenada === 1,
      grupos: grupos.get(k) ?? [],
    };
  });
}

/** Ficha completa de um comentário elegível; recusa (ErroOperacao) comentário excluído ou inexistente. */
export function ficha(banco: Banco, alvo: Alvo): Ficha {
  const [linha] = linhasTabela(banco, [alvo]);
  if (!linha) throw new ErroOperacao(`comentário não encontrado: ${alvo.video} ${alvo.id}`);
  const { video, id } = linha;

  const pai = linha.pai
    ? ((instrucao(banco, 'SELECT id, autor, texto FROM comentario WHERE video = ? AND id = ?').get(video, linha.pai) as Ficha['pai'] | undefined) ?? null)
    : null;

  const aplicacoes = (
    instrucao(
      banco,
      'SELECT id, codigo, citacao, fonte, regra, trecho_video, camada FROM aplicacao WHERE video = ? AND comentario = ? AND ativa = 1 ORDER BY id',
    ).all(video, id) as { id: number; codigo: string; citacao: string; fonte: AplicacaoFicha['fonte']; regra: string; trecho_video: string; camada: AplicacaoFicha['camada'] }[]
  ).map((a): AplicacaoFicha => {
    const faixas = a.citacao === '' ? [] : localizarCitacao(linha.texto, a.citacao);
    return {
      aplicacaoId: a.id, codigo: a.codigo, citacao: a.citacao, fonte: a.fonte, regra: a.regra, trechoVideo: a.trecho_video, camada: a.camada,
      faixas, citacaoLocalizada: faixas.length > 0,
    };
  });

  const atores = (instrucao(banco, 'SELECT ator, regra FROM ator_comentario WHERE video = ? AND id = ? ORDER BY ordem').all(video, id) as Ficha['atores']).map(
    (a) => ({ ator: a.ator, regra: a.regra }),
  );

  const d = instrucao(
    banco,
    'SELECT origem_declarada, regra_posicao, trecho_video_posicao, nota_codificador, tempo_escrito FROM comentario_estado WHERE video = ? AND id = ?',
  ).get(video, id) as { origem_declarada: string; regra_posicao: string; trecho_video_posicao: string; nota_codificador: string; tempo_escrito: string };

  const momentos = (
    instrucao(banco, 'SELECT ordem, inicio, fim, texto, base, segmentos FROM momento WHERE video = ? AND id = ? ORDER BY ordem').all(video, id) as {
      ordem: number; inicio: number; fim: number; texto: string; base: string; segmentos: string;
    }[]
  ).map((m) => ({ ordem: m.ordem, inicio: m.inicio, fim: m.fim, texto: m.texto, base: m.base, segmentos: JSON.parse(m.segmentos) as number[] }));

  const anotacoes = (
    instrucao(banco, 'SELECT id, autor, criada_em, texto FROM anotacao WHERE video = ? AND comentario = ? AND ativa = 1 ORDER BY id').all(video, id) as {
      id: number; autor: string; criada_em: string; texto: string;
    }[]
  ).map((a) => ({ anotacaoId: a.id, autor: a.autor, criadaEm: a.criada_em, texto: a.texto }));

  return {
    linha,
    pai: pai ? { id: pai.id, autor: pai.autor, texto: pai.texto } : null,
    aplicacoes,
    atores,
    detalhe: {
      origemDeclarada: d.origem_declarada,
      regraPosicao: d.regra_posicao,
      trechoVideoPosicao: d.trecho_video_posicao,
      notaCodificador: d.nota_codificador,
      tempoEscrito: d.tempo_escrito,
    },
    momentos,
    anotacoes,
  };
}

/**
 * Todos os códigos (ativos e desativados), na ordem, com o nº de comentários distintos com o código ativo. Comentário
 * excluído não conta: é o mesmo conjunto das linhas da Tabela mestre (`linhasTabela`, `exclusao = ''`) e de `livro.exemplos`.
 */
export function codigosComContagem(banco: Banco): CodigoInfo[] {
  const contagem = new Map(
    (
      instrucao(
        banco,
        `SELECT codigo, count(*) AS n FROM (
           SELECT DISTINCT a.codigo, a.video, a.comentario FROM aplicacao a JOIN comentario c ON c.video = a.video AND c.id = a.comentario
           WHERE a.ativa = 1 AND c.exclusao = ''
         ) GROUP BY codigo`,
      ).all() as {
        codigo: string;
        n: number;
      }[]
    ).map((l) => [l.codigo, l.n]),
  );
  return (
    instrucao(banco, 'SELECT id, nome, supercategoria, ordem, definicao, inclui, nao_inclui, ativo, criado_por FROM codigo ORDER BY ordem, id').all() as {
      id: string; nome: string; supercategoria: string; ordem: number; definicao: string; inclui: string; nao_inclui: string; ativo: number; criado_por: string;
    }[]
  ).map((c) => ({
    id: c.id, nome: c.nome, supercategoria: c.supercategoria, ordem: c.ordem, definicao: c.definicao, inclui: c.inclui, naoInclui: c.nao_inclui,
    ativo: c.ativo === 1, criadoPor: c.criado_por, comentarios: contagem.get(c.id) ?? 0,
  }));
}

/**
 * Eventos (de dados e de registro), mais recentes primeiro, 50 por página; `pagina` começa em 0.
 * Com `alvo`, só os eventos daquele comentário.
 */
export function historicoDoAlvo(banco: Banco, alvo: Alvo | undefined, pagina: number): EventoDaFicha[] {
  if (!Number.isSafeInteger(pagina) || pagina < 0) throw new ErroOperacao(`página inválida: ${pagina}`);
  const sql = `SELECT e.n, e.lote, l.autor, l.criado_em AS criadoEm, e.tipo, e.alvo, e.antes, e.depois, l.descricao AS descricaoLote,
       l.desfaz_lote AS desfazLote
     FROM evento e JOIN lote l ON l.n = e.lote${alvo ? ' WHERE e.alvo = ?' : ''} ORDER BY e.n DESC LIMIT ? OFFSET ?`;
  const params: (string | number)[] = alvo ? [chave(alvo.video, alvo.id)] : [];
  params.push(EVENTOS_POR_PAGINA, pagina * EVENTOS_POR_PAGINA);
  return emLeitura(banco, () => {
    const linhas = instrucao(banco, sql).all(...params) as Omit<EventoDaFicha, 'eventosDoLote'>[];
    // o total de cada lote (os eventos de outros comentários contam): uma busca por lote distinto da página
    const totais = new Map<number, number>();
    for (const e of linhas) if (!totais.has(e.lote)) totais.set(e.lote, totalEventosDoLote(banco, e.lote));
    return linhas.map((e) => ({ ...e, eventosDoLote: totais.get(e.lote)! }));
  });
}

/**
 * `revisao.revisadosHoje` (contrato 4, v1.6): comentários distintos cujo último `estado.mudar` de hoje (dia de `agora`
 * no fuso local; lotes de desfazer, refazer e respostas contam como qualquer outro) levou a um estado revisado
 * (`confiavel`, `nao_confiavel` ou `analisado`).
 */
export function revisadosHoje(banco: Banco, agora: Date): number {
  const inicio = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const fim = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1);
  const l = instrucao(
    banco,
    `SELECT count(*) AS n FROM evento e WHERE e.n IN (
       SELECT max(h.n) FROM evento h JOIN lote l ON l.n = h.lote
       WHERE h.tipo = 'estado.mudar' AND h.classe = 'dados' AND l.criado_em >= ? AND l.criado_em < ?
       GROUP BY h.alvo)
     AND json_extract(e.depois, '$') IN ('confiavel', 'nao_confiavel', 'analisado')`,
  ).get(inicio.toISOString(), fim.toISOString()) as { n: number };
  return l.n;
}
