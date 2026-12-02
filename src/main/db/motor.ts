// Composição de um lote a partir das operações do usuário (contrato 3.2 e seção 4): lê o estado atual,
// monta `antes`/`depois`, pula o que já está no estado final, aplica a regra do SEM (2.2) e grava tudo
// numa transação só, com os eventos aplicados às tabelas de estado à medida que são compostos.
// `comporLote` é o compositor comum (Etapa 2): serve a `lote.aplicar` (por `aplicarLote`, que valida a entrada) e às
// respostas de Verificar, que emitem antes das operações os inversos da resposta vigente e o `verificar.responder`.
import { chaveNome, contarGrafemas } from '../../compartilhado/esquema';
import { EntradaLoteZ, type Operacao } from '../../compartilhado/operacoes';
import { ROTULO_ESTADO, ROTULO_POSICAO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { Alvo, EstadoRevisao, Mudou, Posicao } from '../../compartilhado/tipos';
import type { Banco } from './abrir';
import {
  aplicarEvento, alvoComentario, atoresDeOrigem, canonico, instrucao, lerAnotacao, lerAplicacao, lerAtores, lerCodigo, lerColuna, valorAnotacao,
  valorAplicacao, type EventoGravado, type ValorAplicacao,
} from './aplicar';
import { gravarLote, mudouDosTipos } from './eventos';
import { operacaoExigeAdmin } from '../permissoes';
import { idDeCodigoReservado } from '../../exportar/guid';

export type Contexto = { autor: string; agora: () => string; admin: boolean };

export class ErroPermissao extends Error {
  override name = 'ErroPermissao';
}
export class ErroOperacao extends Error {
  override name = 'ErroOperacao';
}

export const MENSAGEM_ADMIN = 'Ligue o modo administrador em Configurações para editar códigos.';
const PRIMEIRO_ID_NOVO = 1_000_000;

const rotulo = (a: Alvo) => `${a.video} ${a.id}`;

/** Nome de código, depois do trim, em grafemas (contrato 3.2, v1.9: `categoria.renomear` e `codigo.criar`). */
export const MAXIMO_NOME_CODIGO = 80;
export const MENSAGEM_NOME_CODIGO_TAMANHO = `O nome do código precisa ter de 1 a ${MAXIMO_NOME_CODIGO} caracteres.`;
export const mensagemNomeCodigoRepetido = (id: string) => `Já existe outro código com esse nome (${id}). Escolha outro nome.`;
/** O nome já é de um código desativado: o livro não o lista, então a mensagem não traz o id dele. */
export const MENSAGEM_NOME_CODIGO_DESATIVADO = 'Já existe um código desativado com esse nome, que o livro não mostra. Escolha outro nome.';

/**
 * O nome de um código como fica gravado (contrato 3.2, v1.9): depois do `trim`, de 1 a 80 grafemas, e diferente, sem
 * maiúsculas nem acentos, do nome de qualquer **outro** código da tabela `codigo`, ativo ou inativo (`proprio` não
 * conta; supercategorias e grupos de esquema não entram). Senão, `ErroOperacao` (que `lote.aplicar` devolve como
 * `Recusa`).
 */
function nomeDeCodigo(banco: Banco, nome: string, proprio: string): string {
  const limpo = nome.trim();
  const n = contarGrafemas(limpo);
  if (n < 1 || n > MAXIMO_NOME_CODIGO) throw new ErroOperacao(MENSAGEM_NOME_CODIGO_TAMANHO);
  const k = chaveNome(limpo);
  const outros = instrucao(banco, 'SELECT id, nome, ativo FROM codigo WHERE id <> ? ORDER BY ativo DESC, ordem, id').all(proprio) as { id: string; nome: string; ativo: number }[];
  // com um ativo e um desativado de mesmo nome, a mensagem cita o ativo (o primeiro, pela ordem acima)
  const igual = outros.find((c) => chaveNome(c.nome) === k);
  if (igual) throw new ErroOperacao(igual.ativo === 1 ? mensagemNomeCodigoRepetido(igual.id) : MENSAGEM_NOME_CODIGO_DESATIVADO);
  return limpo;
}

const vazio = (s: string) => s.trim() === '';

/** Conferências que não dependem do banco (decisões da Tarefa 3). */
function conferirForma(op: Operacao): void {
  switch (op.tipo) {
    case 'codigo.adicionar':
      if (vazio(op.codigo)) throw new ErroOperacao('código vazio');
      break;
    case 'codigo.remover':
    case 'codigo.reativar':
      if (op.aplicacaoId <= 0) throw new ErroOperacao(`aplicação inválida: ${op.aplicacaoId}`);
      break;
    case 'anotacao.editar':
      if (op.texto === undefined) throw new ErroOperacao('anotacao.editar sem texto');
      if (op.anotacaoId <= 0) throw new ErroOperacao(`anotação inválida: ${op.anotacaoId}`);
      break;
    case 'anotacao.remover':
      if (op.anotacaoId <= 0) throw new ErroOperacao(`anotação inválida: ${op.anotacaoId}`);
      break;
    case 'codigo.criar':
      if (vazio(op.id) || vazio(op.nome)) throw new ErroOperacao('código novo sem id ou sem nome');
      break;
    case 'categoria.renomear':
      if (vazio(op.codigo)) throw new ErroOperacao('renomear sem código');
      if (vazio(op.nome)) throw new ErroOperacao(MENSAGEM_NOME_CODIGO_TAMANHO);
      break;
    default:
      break;
  }
}

function avisoValor(op: Extract<Operacao, { valor: unknown }>): string {
  const a = rotulo(op.alvo);
  switch (op.tipo) {
    case 'estado.mudar':
      return `${a} já estava como ${ROTULO_ESTADO[op.valor as EstadoRevisao].toLowerCase()}`;
    case 'posicao.mudar':
      return `${a} já estava com posição ${ROTULO_POSICAO[op.valor as Posicao]}`;
    case 'ironia.mudar':
      return op.valor === '' ? `${a} já estava sem ironia` : `${a} já estava com ironia ${op.valor}`;
    case 'origem.mudar':
      return `${a} já estava com essa origem`;
    case 'comentario_rapido.mudar':
      return `${a} já estava com esse comentário rápido`;
    case 'atores.mudar':
      return `${a} já estava com esses atores`;
  }
}

type Tocado = { alvo: Alvo; aplicacoes: boolean; acrescentou: boolean };
type Resultado = { lote: number; avisos: string[]; alvos: Alvo[]; mudou: Mudou[] };

/**
 * Emite um evento de dados no lote em composição: aplica às tabelas na hora e guarda para gravar no fim. `motivo` (v1.9):
 * o do evento; sem ele, o da operação em composição (`motivoDe`), ou nenhum.
 */
export type Emissor = (tipo: string, alvo: string, antes: unknown, depois: unknown, motivo?: string) => void;

export type OpcoesComposicao = {
  /** `exigir`: operação de código sem modo administrador recusa o lote (`lote.aplicar`); `dispensar`: respostas de Verificar. */
  admin: 'exigir' | 'dispensar';
  /**
   * Chamado dentro da transação, antes das operações: o que ele emite entra no lote como está (sem a regra do SEM,
   * como num desfazer) e conta para "lote vazio". Lançar desfaz tudo.
   */
  antes?: (emitir: Emissor) => void;
  /**
   * Respostas de Verificar (contrato 1.3): `codigo.remover` só se a aplicação existe, é daquele comentário e está
   * ativa, e `atores.mudar` só se a lista atual é a de origem (2.3); senão a operação é pulada com aviso.
   */
  pularForaDaOrigem?: boolean;
  /**
   * `estado.mudar` compostos na hora pelo "sim" (pela identidade do objeto): só se aplicam a comentário em
   * `nao_revisado`; os outros são pulados com aviso. As demais operações seguem a regra comum.
   */
  soNaoRevisados?: ReadonlySet<Operacao>;
  /**
   * (v1.9, importação) Eventos de registro, os primeiros do lote (`importacao.aplicar`): não mudam estado e não contam
   * para "lote vazio"; sem nenhum evento de dados, nada é gravado, nem eles [I3].
   */
  registro?: (emitir: Emissor) => void;
  /**
   * (v1.9, importação) Chamado no fim, dentro da transação, depois da regra do SEM, sempre: `novasAplicacoes` dá, pelo
   * índice da operação, o id da aplicação que um `codigo.adicionar` criou; `comEvento`, os índices das operações que
   * geraram algum evento. O que ele emite entra no lote e não conta para "lote vazio": sem evento de dados, emitir lança
   * (os `qdpx.guid` só entram com a operação deles).
   */
  depois?: (emitir: Emissor, novasAplicacoes: ReadonlyMap<number, number>, comEvento: ReadonlySet<number>) => void;
  /** (v1.9, importação) O `motivo` dos eventos de cada operação, pelo índice (`ATLAS.ti: <nome>`); a regra do SEM não leva. */
  motivoDe?: (indiceOperacao: number) => string;
  /**
   * (v1.9, contrato 3.2) Chamado dentro da transação, depois de `antes` e das operações e antes da regra do SEM: as
   * operações forçadas da resposta de Verificar. O que ele emite entra no lote como está, e os comentários cujas
   * aplicações ele muda passam pela regra do SEM, como os das operações. Lançar desfaz tudo.
   */
  forcadas?: (emitir: Emissor) => void;
};

const rotuloVideo = (a: Alvo) => `${ROTULO_VIDEO[a.video]} ${a.id}`;
export const avisoForaDaOrigem = (a: Alvo) => `${rotuloVideo(a)}: mudou depois da preparação; não foi alterado`;
export const avisoJaRevisado = (a: Alvo) => `${rotuloVideo(a)}: já tinha sido revisado; o estado ficou como estava`;

/** `lote.aplicar`: valida a entrada (zod) e compõe o lote exigindo o modo administrador para códigos. */
export function aplicarLote(banco: Banco, entrada: { descricao: string; operacoes: Operacao[] }, ctx: Contexto): Resultado {
  const lida = EntradaLoteZ.safeParse(entrada);
  if (!lida.success)
    throw new ErroOperacao(`entrada inválida: ${lida.error.issues.map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`).join('; ')}`);
  return comporLote(banco, lida.data, ctx, { admin: 'exigir' });
}

/**
 * Compositor comum de lotes. Recebe operações já validadas (aceita lista vazia) e grava um lote desfazível com os
 * eventos de `registro` (v1.9), de `antes`, das operações, da regra do SEM e de `depois` (v1.9), nessa ordem. Sem nenhum
 * evento de dados, não grava (`lote: 0`).
 */
export function comporLote(banco: Banco, entrada: { descricao: string; operacoes: Operacao[] }, ctx: Contexto, opcoes: OpcoesComposicao): Resultado {
  const { descricao, operacoes } = entrada;
  if (opcoes.admin === 'exigir' && !ctx.admin && operacoes.some(operacaoExigeAdmin)) throw new ErroPermissao(MENSAGEM_ADMIN);
  operacoes.forEach(conferirForma);
  const pular = opcoes.pularForaDaOrigem === true;
  const agora = ctx.agora();

  return banco.transacao(() => {
    const ultimo = instrucao(banco, 'SELECT max(n) AS n FROM evento').get() as { n: number | null };
    const primeiroN = (ultimo.n ?? 0) + 1;
    const eventos: (EventoGravado & { motivo: string })[] = [];
    const avisos: string[] = [];
    const tocados = new Map<string, Tocado>();
    // a operação em composição (o motivo dos eventos dela e o que ela gerou); null fora do laço das operações
    let indice: number | null = null;
    const novasAplicacoes = new Map<number, number>();
    const comEvento = new Set<number>();

    const emitir = (tipo: string, alvo: string, antes: unknown, depois: unknown, motivo?: string): void => {
      const ev = {
        n: primeiroN + eventos.length, tipo, classe: 'dados' as const, alvo, antes: JSON.stringify(antes), depois: JSON.stringify(depois),
        motivo: motivo ?? (indice !== null ? (opcoes.motivoDe?.(indice) ?? '') : ''),
      };
      aplicarEvento(banco, ev, 'frente');
      eventos.push(ev);
      if (indice !== null) comEvento.add(indice);
    };
    // eventos de registro (v1.9): os primeiros do lote, sem mudar estado
    opcoes.registro?.((tipo, alvo, antes, depois, motivo) => {
      eventos.push({ n: primeiroN + eventos.length, tipo, classe: 'registro', alvo, antes: JSON.stringify(antes), depois: JSON.stringify(depois), motivo: motivo ?? '' });
    });
    const tocar = (a: Alvo): Tocado => {
      const k = `${a.video}:${a.id}`;
      let t = tocados.get(k);
      if (!t) tocados.set(k, (t = { alvo: { video: a.video, id: a.id }, aplicacoes: false, acrescentou: false }));
      return t;
    };
    const exigirComentario = (a: Alvo): void => {
      if (lerColuna(banco, 'estado.mudar', a.video, a.id) === undefined) throw new ErroOperacao(`comentário não encontrado: ${rotulo(a)}`);
    };
    const novoIdAplicacao = (): number => {
      const m = instrucao(banco, 'SELECT max(id) AS n FROM aplicacao').get() as { n: number | null };
      return Math.max(m.n ?? 0, PRIMEIRO_ID_NOVO - 1) + 1;
    };
    const exigirCodigoAtivo = (codigo: string): void => {
      const c = lerCodigo(banco, codigo);
      if (!c) throw new ErroOperacao(`código inexistente: ${codigo}`);
      if (c.ativo !== 1) throw new ErroOperacao(`o código ${codigo} está desativado`);
    };
    const aplicacaoDoAlvo = (a: Alvo, id: number) => {
      const l = lerAplicacao(banco, id);
      if (!l) throw new ErroOperacao(`aplicação inexistente: ${id}`);
      if (l.video !== a.video || l.comentario !== a.id) throw new ErroOperacao(`a aplicação ${id} não é de ${rotulo(a)}`);
      if (l.codigo === 'SEM') throw new ErroOperacao('o SEM é posto e tirado pelo programa');
      return l;
    };
    const anotacaoDoAlvo = (a: Alvo, id: number) => {
      const l = lerAnotacao(banco, id);
      if (!l || l.video !== a.video || l.comentario !== a.id) throw new ErroOperacao(`a anotação ${id} não é de ${rotulo(a)}`);
      return l;
    };

    // eventos de `antes` ((a') da resposta de Verificar e o verificar.responder): aplicados como estão; o comentário volta
    // em `alvos`, e o que reativa uma aplicação que não é SEM entra na regra do SEM no fim do lote (contrato 2.2 e 3.2:
    // a regra vale para todo lote composto; só desfazer, refazer, restaurar e reconstruir ficam fora)
    opcoes.antes?.((tipo, alvo, antes, depois) => {
      emitir(tipo, alvo, antes, depois);
      if (/^[LE]:/.test(alvo)) {
        const c = alvoComentario(alvo);
        const t = tocar({ video: c.video as Alvo['video'], id: c.id });
        if ((tipo === 'codigo.adicionar' || tipo === 'codigo.remover') && depois !== null && (depois as { codigo?: unknown }).codigo !== 'SEM') {
          t.aplicacoes = true;
          t.acrescentou = true;
        }
      }
    });

    for (const [i, op] of operacoes.entries()) {
      indice = i;
      switch (op.tipo) {
        case 'codigo.adicionar': {
          exigirComentario(op.alvo);
          if (op.codigo === 'SEM') throw new ErroOperacao('o SEM é posto e tirado pelo programa');
          exigirCodigoAtivo(op.codigo);
          const igual = instrucao(
            banco,
            "SELECT 1 AS x FROM aplicacao WHERE video = ? AND comentario = ? AND codigo = ? AND camada = 'literal' AND citacao = ? AND ativa = 1",
          ).get(op.alvo.video, op.alvo.id, op.codigo, op.citacao);
          if (igual) {
            avisos.push(`${rotulo(op.alvo)} já tinha o código ${op.codigo} com essa citação`);
            break;
          }
          const depois: ValorAplicacao = {
            aplicacaoId: novoIdAplicacao(), codigo: op.codigo, citacao: op.citacao, fonte: op.fonte, regra: '', trecho_video: '', camada: op.camada,
          };
          emitir('codigo.adicionar', `${op.alvo.video}:${op.alvo.id}`, null, depois);
          novasAplicacoes.set(i, depois.aplicacaoId);
          Object.assign(tocar(op.alvo), { aplicacoes: true, acrescentou: true });
          break;
        }
        case 'codigo.remover':
        case 'codigo.reativar': {
          exigirComentario(op.alvo);
          const remover = op.tipo === 'codigo.remover';
          if (pular && remover) {
            // aplicação que não existe, é de outro comentário ou já saiu: o comentário não está como na origem
            const a = lerAplicacao(banco, op.aplicacaoId);
            if (!a || a.video !== op.alvo.video || a.comentario !== op.alvo.id || a.ativa !== 1) {
              avisos.push(avisoForaDaOrigem(op.alvo));
              break;
            }
          }
          const l = aplicacaoDoAlvo(op.alvo, op.aplicacaoId);
          if ((l.ativa === 1) !== remover) {
            avisos.push(`${rotulo(op.alvo)}: a aplicação ${op.aplicacaoId} já estava ${remover ? 'removida' : 'ativa'}`);
            break;
          }
          if (!remover) exigirCodigoAtivo(l.codigo);
          const v = valorAplicacao(l);
          emitir(remover ? 'codigo.remover' : 'codigo.adicionar', `${op.alvo.video}:${op.alvo.id}`, remover ? v : null, remover ? null : v);
          const t = tocar(op.alvo);
          t.aplicacoes = true;
          if (!remover) t.acrescentou = true;
          break;
        }
        case 'posicao.mudar':
        case 'ironia.mudar':
        case 'estado.mudar':
        case 'origem.mudar':
        case 'comentario_rapido.mudar': {
          exigirComentario(op.alvo);
          const atual = lerColuna(banco, op.tipo, op.alvo.video, op.alvo.id)!;
          if (opcoes.soNaoRevisados?.has(op) && atual !== 'nao_revisado') {
            avisos.push(avisoJaRevisado(op.alvo));
            break;
          }
          if (atual === op.valor) {
            avisos.push(avisoValor(op));
            break;
          }
          emitir(op.tipo, `${op.alvo.video}:${op.alvo.id}`, atual, op.valor);
          tocar(op.alvo);
          break;
        }
        case 'atores.mudar': {
          exigirComentario(op.alvo);
          const atual = lerAtores(banco, op.alvo.video, op.alvo.id);
          if (pular && canonico(atual) !== canonico(atoresDeOrigem(banco, op.alvo.video, op.alvo.id))) {
            avisos.push(avisoForaDaOrigem(op.alvo));
            break;
          }
          const novo = op.valor.map((a) => ({ ator: a.ator, regra: a.regra }));
          if (canonico(atual) === canonico(novo)) {
            avisos.push(avisoValor(op));
            break;
          }
          emitir(op.tipo, `${op.alvo.video}:${op.alvo.id}`, atual, novo);
          tocar(op.alvo);
          break;
        }
        case 'anotacao.criar': {
          exigirComentario(op.alvo);
          const m = instrucao(banco, 'SELECT max(id) AS n FROM anotacao').get() as { n: number | null };
          emitir(op.tipo, `${op.alvo.video}:${op.alvo.id}`, null, { anotacaoId: (m.n ?? 0) + 1, autor: ctx.autor, criada_em: agora, texto: op.texto });
          tocar(op.alvo);
          break;
        }
        case 'anotacao.editar': {
          exigirComentario(op.alvo);
          const l = anotacaoDoAlvo(op.alvo, op.anotacaoId);
          if (l.ativa !== 1) throw new ErroOperacao(`a anotação ${op.anotacaoId} foi removida`);
          if (l.texto === op.texto) {
            avisos.push(`${rotulo(op.alvo)}: a anotação ${op.anotacaoId} já tinha esse texto`);
            break;
          }
          const antes = valorAnotacao(l);
          emitir(op.tipo, `${op.alvo.video}:${op.alvo.id}`, antes, { ...antes, texto: op.texto! });
          tocar(op.alvo);
          break;
        }
        case 'anotacao.remover': {
          exigirComentario(op.alvo);
          const l = anotacaoDoAlvo(op.alvo, op.anotacaoId);
          if (l.ativa !== 1) {
            avisos.push(`${rotulo(op.alvo)}: a anotação ${op.anotacaoId} já estava removida`);
            break;
          }
          emitir(op.tipo, `${op.alvo.video}:${op.alvo.id}`, valorAnotacao(l), null);
          tocar(op.alvo);
          break;
        }
        case 'codigo.criar': {
          if (op.id === 'SEM') throw new ErroOperacao('o SEM é posto e tirado pelo programa');
          // as chaves do QDPX (contrato 2.10) usam super:, r17: e pai-r17: um código com esse id teria o GUID de outro objeto
          if (idDeCodigoReservado(op.id)) throw new ErroOperacao(`o id ${op.id} é reservado pelo QDPX`);
          // (v1.9, contrato 3.2 e 2.10) um código desativado que não é da origem (um codigo.criar desfeito, como o
          // `ATLAS-<n>` que a importação do QDPX reaproveita) é reativado pelo mesmo codigo.criar, com `antes: null`
          const existente = lerCodigo(banco, op.id);
          if (existente && (existente.ativo === 1 || existente.criado_por === 'origem')) throw new ErroOperacao(`o código ${op.id} já existe`);
          const nome = nomeDeCodigo(banco, op.nome, op.id);
          const m = instrucao(banco, 'SELECT max(ordem) AS n FROM codigo').get() as { n: number | null };
          emitir(op.tipo, `codigo:${op.id}`, null, { id: op.id, nome, supercategoria: op.supercategoria, ordem: (m.n ?? 0) + 1, definicao: '' });
          break;
        }
        case 'categoria.renomear': {
          if (op.codigo === 'SEM') throw new ErroOperacao('o SEM é posto e tirado pelo programa');
          const c = lerCodigo(banco, op.codigo);
          if (!c) throw new ErroOperacao(`código inexistente: ${op.codigo}`);
          // igual ao atual (depois do trim): já no estado final, pulado antes da conferência de repetição
          if (c.nome === op.nome.trim()) {
            avisos.push(`o código ${op.codigo} já se chamava ${c.nome}`);
            break;
          }
          emitir(op.tipo, `codigo:${op.codigo}`, c.nome, nomeDeCodigo(banco, op.nome, op.codigo));
          break;
        }
      }
    }
    indice = null;

    // operações forçadas (Verificar, v1.9): aplicadas como estão; as que mexem em aplicações entram na regra do SEM
    opcoes.forcadas?.((tipo, alvo, antes, depois) => {
      emitir(tipo, alvo, antes, depois);
      if (!/^[LE]:/.test(alvo)) return;
      const c = alvoComentario(alvo);
      const t = tocar({ video: c.video as Alvo['video'], id: c.id });
      if (tipo === 'codigo.adicionar' || tipo === 'codigo.remover') {
        t.aplicacoes = true;
        if (depois !== null) t.acrescentou = true;
      }
    });

    // regra do SEM (contrato 2.2), ao fim do lote, nos comentários cujas aplicações o lote mexeu
    for (const t of tocados.values()) {
      if (!t.aplicacoes) continue;
      const { video, id } = t.alvo;
      const ativas = instrucao(banco, 'SELECT id, codigo FROM aplicacao WHERE video = ? AND comentario = ? AND ativa = 1 ORDER BY id').all(video, id) as {
        id: number;
        codigo: string;
      }[];
      const sem = ativas.filter((a) => a.codigo === 'SEM');
      if (t.acrescentou && sem.length > 0 && sem.length < ativas.length) {
        for (const s of sem) emitir('codigo.remover', `${video}:${id}`, valorAplicacao(lerAplicacao(banco, s.id)!), null);
      } else if (ativas.length === 0) {
        const antiga = instrucao(banco, "SELECT id FROM aplicacao WHERE video = ? AND comentario = ? AND codigo = 'SEM' ORDER BY id DESC LIMIT 1").get(video, id) as
          | { id: number }
          | undefined;
        const depois: ValorAplicacao = antiga
          ? valorAplicacao(lerAplicacao(banco, antiga.id)!)
          : { aplicacaoId: novoIdAplicacao(), codigo: 'SEM', citacao: '', fonte: 'programa', regra: '', trecho_video: '', camada: 'literal' };
        emitir('codigo.adicionar', `${video}:${id}`, null, depois);
      }
    }

    // só eventos de registro (ou nenhum) não fazem um lote [I3]; o que `depois` emite também não
    const semDados = !eventos.some((e) => e.classe === 'dados');
    opcoes.depois?.(
      semDados
        ? () => {
            throw new Error('o lote não tem evento de dados: nada mais é emitido');
          }
        : emitir,
      novasAplicacoes,
      comEvento,
    );
    if (semDados) return { lote: 0, avisos, alvos: [], mudou: [] };
    const g = gravarLote(
      banco,
      { autor: ctx.autor, criadoEm: agora, descricao, desfazivel: true, desfazLote: null },
      eventos.map(({ classe, tipo, alvo, antes, depois, motivo }) => ({ classe, tipo, alvo, antes, depois, motivo })),
    );
    if (g.primeiroEvento !== primeiroN) throw new Error('numeração dos eventos mudou durante o lote');
    return { lote: g.lote, avisos, alvos: [...tocados.values()].map((t) => t.alvo), mudou: mudouDosTipos(eventos.map((e) => e.tipo)) };
  });
}
