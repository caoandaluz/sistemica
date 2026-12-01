// Aplicação de um evento às tabelas de estado (contrato 3.2) e conferência do estado de um alvo.
// Frente = aplicar o evento; inverso = aplicar com `antes` e `depois` trocados. Toda a semântica sai do
// valor de destino (`para`): por isso o evento inverso gravado num lote de desfazer, aplicado de frente,
// faz o mesmo que o evento original aplicado ao inverso.
import type { Banco, Instrucao } from './abrir';

export type EventoGravado = { n: number; tipo: string; classe: 'dados' | 'registro'; alvo: string; antes: string; depois: string };

export type ValorAplicacao = { aplicacaoId: number; codigo: string; citacao: string; fonte: string; regra: string; trecho_video: string; camada: string };
export type ValorAnotacao = { anotacaoId: number; autor: string; criada_em: string; texto: string };
export type ValorCodigo = { id: string; nome: string; supercategoria: string; ordem: number; definicao: string };
export type Ator = { ator: string; regra: string };

/** Colunas de `comentario_estado` mudadas pelos tipos de valor simples. */
export const COLUNA_SIMPLES: Readonly<Record<string, string>> = {
  'posicao.mudar': 'posicao',
  'ironia.mudar': 'ironia',
  'estado.mudar': 'estado',
  'origem.mudar': 'origem_declarada',
  'comentario_rapido.mudar': 'comentario_rapido',
};

const caches = new WeakMap<Banco, Map<string, Instrucao>>();

/** Instrução preparada uma vez por banco. */
export function instrucao(banco: Banco, sql: string): Instrucao {
  let m = caches.get(banco);
  if (!m) caches.set(banco, (m = new Map()));
  let s = m.get(sql);
  if (!s) m.set(sql, (s = banco.prepare(sql)));
  return s;
}

type LinhaAplicacao = ValorAplicacao & { video: string; comentario: string; ativa: number };
type LinhaAnotacao = ValorAnotacao & { video: string; comentario: string; ativa: number };
type LinhaCodigo = ValorCodigo & { criado_por: string; ativo: number };

export function lerAplicacao(banco: Banco, id: number): LinhaAplicacao | undefined {
  return instrucao(
    banco,
    'SELECT id AS aplicacaoId, codigo, citacao, fonte, regra, trecho_video, camada, video, comentario, ativa FROM aplicacao WHERE id = ?',
  ).get(id) as LinhaAplicacao | undefined;
}

export function lerAnotacao(banco: Banco, id: number): LinhaAnotacao | undefined {
  return instrucao(banco, 'SELECT id AS anotacaoId, autor, criada_em, texto, video, comentario, ativa FROM anotacao WHERE id = ?').get(id) as
    | LinhaAnotacao
    | undefined;
}

export function lerCodigo(banco: Banco, id: string): LinhaCodigo | undefined {
  return instrucao(banco, 'SELECT id, nome, supercategoria, ordem, definicao, criado_por, ativo FROM codigo WHERE id = ?').get(id) as
    | LinhaCodigo
    | undefined;
}

export type LinhaGrupo = { id: string; titulo: string; explicacao: string; respostas: string | null; resposta_atual: RespostaGrupo };

export function lerGrupo(banco: Banco, id: string): LinhaGrupo | undefined {
  return instrucao(banco, 'SELECT id, titulo, explicacao, respostas, resposta_atual FROM grupo_verificar WHERE id = ?').get(id) as LinhaGrupo | undefined;
}

/** Valor de uma coluna simples do comentário; `undefined` se o comentário não tem estado. */
export function lerColuna(banco: Banco, tipo: string, video: string, id: string): string | undefined {
  const col = COLUNA_SIMPLES[tipo];
  if (!col) throw new Error(`tipo sem coluna: ${tipo}`);
  const l = instrucao(banco, `SELECT ${col} AS v FROM comentario_estado WHERE video = ? AND id = ?`).get(video, id) as { v: string } | undefined;
  return l?.v;
}

export function lerAtores(banco: Banco, video: string, id: string): Ator[] {
  return (instrucao(banco, 'SELECT ator, regra FROM ator_comentario WHERE video = ? AND id = ? ORDER BY ordem').all(video, id) as Ator[]).map(
    (a) => ({ ator: a.ator, regra: a.regra }),
  );
}

/**
 * Lista de atores de origem de um comentário (contrato 2.3, v1.6): o `antes` do primeiro evento `atores.mudar` daquele
 * alvo (índice `evento_alvo`) ou, se nunca houve um, a lista atual. Antes do primeiro `atores.mudar` a lista só pode
 * ser a da origem.
 */
export function atoresDeOrigem(banco: Banco, video: string, id: string): Ator[] {
  const primeiro = instrucao(banco, "SELECT antes FROM evento WHERE alvo = ? AND tipo = 'atores.mudar' ORDER BY n LIMIT 1").get(`${video}:${id}`) as
    | { antes: string }
    | undefined;
  if (!primeiro) return lerAtores(banco, video, id);
  const lista = JSON.parse(primeiro.antes) as unknown;
  if (!Array.isArray(lista)) throw new Error(`atores de origem ilegíveis em ${video}:${id}`);
  return (lista as Ator[]).map((a) => ({ ator: a.ator, regra: a.regra }));
}

export const valorAplicacao = (l: ValorAplicacao): ValorAplicacao => ({
  aplicacaoId: l.aplicacaoId, codigo: l.codigo, citacao: l.citacao, fonte: l.fonte, regra: l.regra, trecho_video: l.trecho_video, camada: l.camada,
});
export const valorAnotacao = (l: ValorAnotacao): ValorAnotacao => ({ anotacaoId: l.anotacaoId, autor: l.autor, criada_em: l.criada_em, texto: l.texto });
const valorCodigo = (l: ValorCodigo): ValorCodigo => ({ id: l.id, nome: l.nome, supercategoria: l.supercategoria, ordem: l.ordem, definicao: l.definicao });

/** `L:C0001` → partes; recusa outro formato. */
export function alvoComentario(alvo: string): { video: string; id: string } {
  const m = /^([LE]):(C\d{4}(?:\.R\d{2})?)$/.exec(alvo);
  if (!m) throw new Error(`alvo de comentário inválido: ${alvo}`);
  return { video: m[1]!, id: m[2]! };
}

/** `grupo:<id>` → id do grupo de Verificar; recusa outro formato. */
export function alvoGrupo(alvo: string): string {
  const m = /^grupo:([a-z0-9][a-z0-9-]{0,63})$/.exec(alvo);
  if (!m) throw new Error(`alvo de grupo inválido: ${alvo}`);
  return m[1]!;
}

/** Resposta de um grupo de Verificar (contrato 3.2, `verificar.responder`). */
export type RespostaGrupo = 'sim' | 'nao' | null;
const ehResposta = (v: unknown): v is RespostaGrupo => v === 'sim' || v === 'nao' || v === null;

/** `ator:<nome>` → nome do ator (v1.8); recusa outro formato. */
export function alvoAtor(alvo: string): string {
  if (!alvo.startsWith('ator:') || alvo.length === 'ator:'.length) throw new Error(`alvo de ator inválido: ${alvo}`);
  return alvo.slice('ator:'.length);
}

function alvoEsquema(ev: EventoGravado): void {
  if (ev.alvo !== 'projeto:esquema_ativo') throw new Error(`evento ${ev.n}: alvo de esquema inválido`);
}

/** Valor de `ator.classificar` (v1.8): `{ pais, tipo, fonte }`. */
export type ValorAtor = { pais: string; tipo: string; fonte: 'sugestao' | 'pesquisador' };
const TIPOS_ATOR = new Set(['', 'pessoa', 'partido', 'governo', 'instituicao', 'outro']);
function ehValorAtor(v: unknown): v is ValorAtor {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const x = v as Record<string, unknown>;
  return typeof x.pais === 'string' && typeof x.tipo === 'string' && TIPOS_ATOR.has(x.tipo) && (x.fonte === 'sugestao' || x.fonte === 'pesquisador');
}

/** Tipos de `qdpx_guid` (o `CHECK` da tabela; contrato 2.10, v1.9). */
const TIPOS_GUID = new Set(['documento', 'codigo', 'selecao', 'usuario']);

/** `qdpx:<tipo>:<chave>` → tipo e chave (v1.9); a chave pode ter dois-pontos (`trecho:L:C0001:0-12`). Recusa outro formato. */
export function alvoQdpx(alvo: string): { tipo: string; chave: string } {
  const m = /^qdpx:([a-z]+):(.+)$/s.exec(alvo);
  if (!m || !TIPOS_GUID.has(m[1]!)) throw new Error(`alvo de GUID do QDPX inválido: ${alvo}`);
  return { tipo: m[1]!, chave: m[2]! };
}

function lerGuid(banco: Banco, tipo: string, chave: string): string | null {
  const l = instrucao(banco, 'SELECT guid FROM qdpx_guid WHERE tipo = ? AND chave = ?').get(tipo, chave) as { guid: string } | undefined;
  return l ? l.guid : null;
}

function alvoCodigo(alvo: string): string {
  if (!alvo.startsWith('codigo:') || alvo.length === 'codigo:'.length) throw new Error(`alvo de código inválido: ${alvo}`);
  return alvo.slice('codigo:'.length);
}

function lerJson(texto: string, ev: EventoGravado): unknown {
  try {
    return JSON.parse(texto) as unknown;
  } catch {
    throw new Error(`evento ${ev.n}: JSON ilegível`);
  }
}

function umaLinha(r: { changes: number | bigint }, ev: EventoGravado, o_que: string): void {
  if (Number(r.changes) !== 1) throw new Error(`evento ${ev.n} (${ev.tipo} ${ev.alvo}): ${o_que} não encontrado`);
}

/** Identidade (aplicação ou anotação) do lado não nulo do evento. */
function identidade(ev: EventoGravado, campo: 'aplicacaoId' | 'anotacaoId'): number {
  const a = lerJson(ev.antes, ev) as Record<string, unknown> | null;
  const d = lerJson(ev.depois, ev) as Record<string, unknown> | null;
  const id = (a ?? d)?.[campo];
  if (typeof id !== 'number' || !Number.isSafeInteger(id)) throw new Error(`evento ${ev.n}: sem ${campo}`);
  if (a && d && a[campo] !== d[campo]) throw new Error(`evento ${ev.n}: ${campo} diferente em antes e depois`);
  return id;
}

/** Aplica um evento às tabelas de estado. Alvo que não existe ou não confere lança erro (a transação de quem chama desfaz tudo). */
export function aplicarEvento(banco: Banco, ev: EventoGravado, sentido: 'frente' | 'inverso'): void {
  if (ev.classe === 'registro') return;
  if (ev.classe !== 'dados') throw new Error(`evento ${ev.n}: classe desconhecida`);
  const de = lerJson(sentido === 'frente' ? ev.antes : ev.depois, ev);
  const para = lerJson(sentido === 'frente' ? ev.depois : ev.antes, ev);

  const simples = COLUNA_SIMPLES[ev.tipo];
  if (simples) {
    const c = alvoComentario(ev.alvo);
    if (typeof para !== 'string') throw new Error(`evento ${ev.n}: valor não é texto`);
    umaLinha(instrucao(banco, `UPDATE comentario_estado SET ${simples} = ? WHERE video = ? AND id = ?`).run(para, c.video, c.id), ev, 'comentário');
    return;
  }

  switch (ev.tipo) {
    case 'codigo.adicionar':
    case 'codigo.remover': {
      const c = alvoComentario(ev.alvo);
      if (para !== null) {
        const v = para as ValorAplicacao;
        if (de !== null) throw new Error(`evento ${ev.n}: antes e depois preenchidos`);
        const l = lerAplicacao(banco, v.aplicacaoId);
        if (l) {
          if (l.video !== c.video || l.comentario !== c.id || l.codigo !== v.codigo || l.camada !== v.camada)
            throw new Error(`evento ${ev.n}: a aplicação ${v.aplicacaoId} não confere com o evento`);
          instrucao(banco, 'UPDATE aplicacao SET ativa = 1 WHERE id = ?').run(v.aplicacaoId);
        } else if (ev.tipo === 'codigo.adicionar') {
          instrucao(
            banco,
            'INSERT INTO aplicacao (id,video,comentario,codigo,citacao,fonte,regra,trecho_video,camada,proveniencia,ativa) VALUES (?,?,?,?,?,?,?,?,?,?,1)',
          ).run(v.aplicacaoId, c.video, c.id, v.codigo, v.citacao, v.fonte, v.regra, v.trecho_video, v.camada, `evento:${ev.n}`);
        } else {
          throw new Error(`evento ${ev.n}: aplicação ${v.aplicacaoId} inexistente`);
        }
      } else {
        const id = identidade(ev, 'aplicacaoId');
        umaLinha(instrucao(banco, 'UPDATE aplicacao SET ativa = 0 WHERE id = ? AND video = ? AND comentario = ?').run(id, c.video, c.id), ev, 'aplicação');
      }
      return;
    }
    case 'atores.mudar': {
      const c = alvoComentario(ev.alvo);
      if (!Array.isArray(para)) throw new Error(`evento ${ev.n}: atores não é lista`);
      instrucao(banco, 'DELETE FROM ator_comentario WHERE video = ? AND id = ?').run(c.video, c.id);
      const ins = instrucao(banco, 'INSERT INTO ator_comentario (video,id,ordem,ator,regra) VALUES (?,?,?,?,?)');
      (para as Ator[]).forEach((a, ordem) => ins.run(c.video, c.id, ordem, a.ator, a.regra));
      return;
    }
    case 'anotacao.criar':
    case 'anotacao.editar':
    case 'anotacao.remover': {
      const c = alvoComentario(ev.alvo);
      const id = identidade(ev, 'anotacaoId');
      if (para === null) {
        umaLinha(instrucao(banco, 'UPDATE anotacao SET ativa = 0 WHERE id = ? AND video = ? AND comentario = ?').run(id, c.video, c.id), ev, 'anotação');
        return;
      }
      const v = para as ValorAnotacao;
      const l = lerAnotacao(banco, id);
      if (l && (l.video !== c.video || l.comentario !== c.id || l.autor !== v.autor || l.criada_em !== v.criada_em))
        throw new Error(`evento ${ev.n}: a anotação ${id} não confere com o evento`);
      if (ev.tipo === 'anotacao.editar') {
        if (!l || l.ativa !== 1) throw new Error(`evento ${ev.n}: anotação ${id} inexistente ou removida`);
        instrucao(banco, 'UPDATE anotacao SET texto = ? WHERE id = ?').run(v.texto, id);
      } else if (l) {
        // reativar (inverso de remover, ou refazer de criar): o texto volta a ser o do evento
        instrucao(banco, 'UPDATE anotacao SET texto = ?, ativa = 1 WHERE id = ?').run(v.texto, id);
      } else if (ev.tipo === 'anotacao.criar') {
        instrucao(banco, 'INSERT INTO anotacao (id,video,comentario,autor,criada_em,texto,ativa) VALUES (?,?,?,?,?,?,1)').run(
          id, c.video, c.id, v.autor, v.criada_em, v.texto,
        );
      } else {
        throw new Error(`evento ${ev.n}: anotação ${id} inexistente`);
      }
      return;
    }
    case 'codigo.criar': {
      const id = alvoCodigo(ev.alvo);
      if (para === null) {
        umaLinha(instrucao(banco, 'UPDATE codigo SET ativo = 0 WHERE id = ?').run(id), ev, 'código');
        return;
      }
      const v = para as ValorCodigo;
      if (v.id !== id) throw new Error(`evento ${ev.n}: id do código não confere com o alvo`);
      const l = lerCodigo(banco, id);
      if (l) {
        // refazer de criar: o código existe desativado
        if (l.criado_por === 'origem') throw new Error(`evento ${ev.n}: o código ${id} é da origem`);
        instrucao(banco, 'UPDATE codigo SET nome = ?, supercategoria = ?, ordem = ?, definicao = ?, ativo = 1 WHERE id = ?').run(
          v.nome, v.supercategoria, v.ordem, v.definicao, id,
        );
      } else {
        instrucao(banco, 'INSERT INTO codigo (id,nome,supercategoria,ordem,definicao,criado_por,ativo) VALUES (?,?,?,?,?,?,1)').run(
          id, v.nome, v.supercategoria, v.ordem, v.definicao, `evento:${ev.n}`,
        );
      }
      return;
    }
    case 'categoria.renomear': {
      const id = alvoCodigo(ev.alvo);
      if (typeof para !== 'string') throw new Error(`evento ${ev.n}: nome não é texto`);
      umaLinha(instrucao(banco, 'UPDATE codigo SET nome = ? WHERE id = ?').run(para, id), ev, 'código');
      return;
    }
    case 'verificar.responder': {
      // v1.6: a resposta vigente do grupo vem de eventos (frente = `depois`, inverso = `antes`)
      const id = alvoGrupo(ev.alvo);
      if (!ehResposta(para)) throw new Error(`evento ${ev.n}: resposta inválida`);
      umaLinha(instrucao(banco, 'UPDATE grupo_verificar SET resposta_atual = ? WHERE id = ?').run(para, id), ev, 'grupo');
      return;
    }
    case 'esquema.ativar': {
      // v1.8: o valor guarda os bytes do JSON do evento como estão, sem nova serialização (contrato 3.2)
      alvoEsquema(ev);
      const texto = sentido === 'frente' ? ev.depois : ev.antes;
      if (para === null) {
        instrucao(banco, "DELETE FROM projeto_config WHERE chave = 'esquema_ativo'").run();
        return;
      }
      if (typeof para !== 'object' || Array.isArray(para)) throw new Error(`evento ${ev.n}: o esquema não é um objeto`);
      instrucao(banco, "INSERT INTO projeto_config (chave, valor) VALUES ('esquema_ativo', ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor").run(texto);
      return;
    }
    case 'ator.classificar': {
      // v1.8: a linha de ator_info do ator vira `para`; `null` apaga a linha
      const ator = alvoAtor(ev.alvo);
      if (para === null) {
        instrucao(banco, 'DELETE FROM ator_info WHERE ator = ?').run(ator);
        return;
      }
      if (!ehValorAtor(para)) throw new Error(`evento ${ev.n}: classificação de ator inválida`);
      instrucao(
        banco,
        'INSERT INTO ator_info (ator, pais, tipo, fonte) VALUES (?, ?, ?, ?) ON CONFLICT (ator) DO UPDATE SET pais = excluded.pais, tipo = excluded.tipo, fonte = excluded.fonte',
      ).run(ator, para.pais, para.tipo, para.fonte);
      return;
    }
    case 'qdpx.guid': {
      // v1.9: a linha de qdpx_guid (tipo, chave) vira `para`; `null` apaga a linha. Só eventos gravam a tabela [I5]
      const { tipo, chave } = alvoQdpx(ev.alvo);
      if (para === null) {
        instrucao(banco, 'DELETE FROM qdpx_guid WHERE tipo = ? AND chave = ?').run(tipo, chave);
        return;
      }
      if (typeof para !== 'string' || para === '') throw new Error(`evento ${ev.n}: GUID inválido`);
      instrucao(banco, 'INSERT INTO qdpx_guid (tipo, chave, guid) VALUES (?, ?, ?) ON CONFLICT (tipo, chave) DO UPDATE SET guid = excluded.guid').run(
        tipo, chave, para,
      );
      return;
    }
    default:
      throw new Error(`evento ${ev.n}: tipo de dados desconhecido: ${ev.tipo}`);
  }
}

/** Estado atual do alvo, na mesma forma de `antes`/`depois` do evento. */
function estadoAtual(banco: Banco, ev: EventoGravado): unknown {
  if (COLUNA_SIMPLES[ev.tipo]) {
    const c = alvoComentario(ev.alvo);
    const v = lerColuna(banco, ev.tipo, c.video, c.id);
    if (v === undefined) throw new Error(`evento ${ev.n}: comentário ${ev.alvo} sem estado`);
    return v;
  }
  switch (ev.tipo) {
    case 'codigo.adicionar':
    case 'codigo.remover': {
      const c = alvoComentario(ev.alvo);
      const l = lerAplicacao(banco, identidade(ev, 'aplicacaoId'));
      if (!l || l.ativa !== 1) return null;
      if (l.video !== c.video || l.comentario !== c.id) return { outroComentario: `${l.video}:${l.comentario}` };
      return valorAplicacao(l);
    }
    case 'atores.mudar': {
      const c = alvoComentario(ev.alvo);
      return lerAtores(banco, c.video, c.id);
    }
    case 'anotacao.criar':
    case 'anotacao.editar':
    case 'anotacao.remover': {
      const c = alvoComentario(ev.alvo);
      const l = lerAnotacao(banco, identidade(ev, 'anotacaoId'));
      if (!l || l.ativa !== 1) return null;
      if (l.video !== c.video || l.comentario !== c.id) return { outroComentario: `${l.video}:${l.comentario}` };
      return valorAnotacao(l);
    }
    case 'codigo.criar': {
      const l = lerCodigo(banco, alvoCodigo(ev.alvo));
      return l && l.ativo === 1 ? valorCodigo(l) : null;
    }
    case 'categoria.renomear': {
      const l = lerCodigo(banco, alvoCodigo(ev.alvo));
      if (!l) throw new Error(`evento ${ev.n}: código ${ev.alvo} inexistente`);
      return l.nome;
    }
    case 'verificar.responder': {
      const l = lerGrupo(banco, alvoGrupo(ev.alvo));
      if (!l) throw new Error(`evento ${ev.n}: grupo ${ev.alvo} inexistente`);
      return l.resposta_atual;
    }
    case 'ator.classificar': {
      const l = instrucao(banco, 'SELECT pais, tipo, fonte FROM ator_info WHERE ator = ?').get(alvoAtor(ev.alvo)) as ValorAtor | undefined;
      return l ? { pais: l.pais, tipo: l.tipo, fonte: l.fonte } : null;
    }
    case 'qdpx.guid': {
      // v1.9 (contrato 3.2): a coluna guid; linha ausente = null
      const { tipo, chave } = alvoQdpx(ev.alvo);
      return lerGuid(banco, tipo, chave);
    }
    default:
      throw new Error(`evento ${ev.n}: tipo de dados desconhecido: ${ev.tipo}`);
  }
}

/** JSON com chaves em ordem: igualdade de valor sem depender da ordem das chaves. */
export function canonico(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonico).join(',')}]`;
  if (v !== null && typeof v === 'object')
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonico((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  return JSON.stringify(v);
}

/**
 * O estado atual do alvo é igual ao `antes` (ou ao `depois`) do evento? Eventos de registro não têm estado. Para
 * `esquema.ativar` (v1.8, contrato 3.3) a comparação é entre cadeias: o texto guardado em `projeto_config` (ou `'null'`
 * sem linha) contra o texto do evento.
 */
export function conferirAlvo(banco: Banco, ev: EventoGravado, esperado: 'antes' | 'depois'): boolean {
  if (ev.classe === 'registro') return true;
  if (ev.tipo === 'esquema.ativar') {
    alvoEsquema(ev);
    const l = instrucao(banco, "SELECT valor FROM projeto_config WHERE chave = 'esquema_ativo'").get() as { valor: string } | undefined;
    return (l?.valor ?? 'null') === ev[esperado];
  }
  return canonico(estadoAtual(banco, ev)) === canonico(lerJson(ev[esperado], ev));
}
