// Comparação em três vias da importação (contrato 2.9 e 2.10, v1.9), comum ao xlsx e ao QDPX. Pura: recebe a base (o
// estado no evento da exportação), o que o arquivo diz (`EstadoArquivo`, já normalizado pelo leitor) e o atual (a cópia
// instantânea de que a análise parte), e devolve os itens (cada um com as operações do motor), os avisos agregados e os
// erros do item. Por campo, sobre valores normalizados: `base = arquivo` → nada; `atual = arquivo` → nada;
// `atual = base` → muda (marcado); senão → conflito (desmarcado). Linha ausente nunca é remoção.
// O que fica aqui (vale para os dois formatos): vídeo + ID repetido; linha desalinhada (Texto original, ou aplicação de
// outro comentário ou de outro código); Retirar; linha nova (comentário que existe e é elegível, código conhecido e
// ativo, nunca SEM, citação até 10.000 caracteres, igual a uma ativa → nada); Anotações só pelo acréscimo ao fim [I6];
// códigos criados e renomeados (nome de 1 a 80 grafemas, sem " (R17)" no fim, sem repetir outro nome sem maiúsculas nem
// acentos) e a dependência das aplicações de um código criado pelo arquivo [I2]; e a regra geral: toda operação montada
// passa no `OperacaoZ` (senão, erro do item). O que é só de um formato (as colunas só conferidas e a linha apagada do
// xlsx, o casamento por GUID do QDPX) fica com o leitor de cada um.
// Mensagens: só aba, linha, coluna, rótulo do comentário (`Laje C0001`) e id de código conhecido; nunca texto de
// comentário, citação, anotação ou o que o arquivo trouxe numa célula. Avisos agregados por tipo (contagem e os 20
// primeiros rótulos, "e mais N"); erros até 500, o último dizendo "e mais N erros".
import { chaveNome, contarGrafemas } from '../../compartilhado/esquema';
import { OperacaoZ, type Operacao } from '../../compartilhado/operacoes';
import { ROTULO_ESTADO, ROTULO_POSICAO, ROTULO_VIDEO } from '../../compartilhado/rotulos';
import { chaveAlvo, type Alvo, type AnaliseImportacao, type EstadoRevisao, type ItemImportacao, type Posicao } from '../../compartilhado/tipos';
import { formaNaPlanilha, linhaDaAnotacao, MARCA_CORTE, textoDasAnotacoes } from '../../exportar/modelo';
import { NOME_PAI_R17 } from '../../exportar/qdpx';
import type { AnotacaoComparavel, ComentarioComparavel, EstadoComparavel } from './estado';
import { normalizarTexto } from './normalizar';

/** Tipos de `qdpx_guid` (o `CHECK` da tabela; contrato 2.10). */
export type TipoGuid = 'documento' | 'codigo' | 'selecao' | 'usuario';
/**
 * Um GUID vindo do ATLAS.ti, gravado por um evento `qdpx.guid` só se a operação do item gerou evento (contrato 2.9).
 * `codificacaoNova`: a `Coding` criada no ATLAS.ti, cuja chave (`codificacao:<aplicacaoId>`) usa o id da aplicação que o
 * `codigo.adicionar` do item cria (contrato 2.10).
 */
export type GuidImportado = { tipo: TipoGuid; chave: string; guid: string } | { tipo: 'selecao'; codificacaoNova: true; guid: string };

/** Um aviso antes de agregar: `tipo` é a frase (igual para os do mesmo tipo); `rotulo`, onde (aba e linha, ou o rótulo). */
export type Aviso = { tipo: string; rotulo: string };

/** `idComentario`: a coluna ID da aba Comentários (a chave da linha, com o Vídeo). */
export type CampoComentario = 'texto' | 'posicao' | 'estado' | 'comentarioRapido' | 'anotacoes' | 'idComentario';
export type CampoCodigo = 'video' | 'id' | 'codigo' | 'citacao' | 'aplicacaoId' | 'retirar';

/**
 * Uma linha da aba Comentários (xlsx), já normalizada pelo leitor. Campo ausente: a coluna faltou ou a célula não deu
 * valor (o leitor já registrou o erro); não é comparado. O `Texto original` é a exceção: sempre vem.
 */
export type ComentarioArquivo = {
  alvo: Alvo;
  /** Onde, para as mensagens (`Comentários, linha 5`). */
  onde: string;
  /**
   * `Texto original`, para a conferência de linha desalinhada. `null`: a célula não deu um texto (fórmula, data, erro),
   * e a linha é desalinhada; sem a coluna, o leitor declara `semTextoOriginal` no `EstadoArquivo`.
   */
  texto: string | null;
  posicao?: Posicao;
  estado?: EstadoRevisao;
  comentarioRapido?: string;
  /** A célula `Anotações` inteira. */
  anotacoes?: string;
};

/**
 * Uma linha da aba Códigos (xlsx: todas, com ou sem `ID da aplicação`) ou uma codificação do QDPX (acréscimo, sem id; ou
 * retirada, com o id e `retirar`).
 */
export type LinhaCodigoArquivo = {
  onde: string;
  alvo: Alvo;
  codigo: string;
  citacao: string;
  /** `null`: linha nova (acréscimo). */
  aplicacaoId: number | null;
  retirar: boolean;
  /** QDPX: `ATLAS.ti: <nome>` (contrato 2.10). */
  motivo?: string;
  guids?: GuidImportado[];
  /** (Tarefa 9, QDPX) A retirada vem desmarcada (o leitor tem dúvida sobre o documento e avisa). */
  desmarcada?: true;
};

/**
 * Um código novo que o arquivo traz (QDPX: `ATLAS-<n>`). `reaproveita`: o leitor casou o código com um `ATLAS-<n>`
 * inativo do projeto (pelo GUID) e o reativa mesmo com outro nome; sem ele, um inativo com outro nome é erro do item.
 */
export type CodigoNovoArquivo = {
  onde: string;
  id: string;
  nome: string;
  supercategoria: string;
  reaproveita?: true;
  motivo?: string;
  guids?: GuidImportado[];
};
/** Um código nosso com outro nome no arquivo (QDPX). */
export type RenomearArquivo = { onde: string; codigo: string; nome: string; motivo?: string; guids?: GuidImportado[] };

/** O que o arquivo diz, depois do leitor de cada formato (contrato 2.9 e 2.10). */
export type EstadoArquivo = {
  comentarios: ComentarioArquivo[];
  codigos: LinhaCodigoArquivo[];
  criar: CodigoNovoArquivo[];
  renomear: RenomearArquivo[];
  /**
   * xlsx: `true` quando a marca diz `vista = sim`. Linha nova de um comentário fora da aba Comentários: com a vista,
   * aviso "fora da vista exportada"; sem, "sem linha na aba Comentários". `null` (QDPX): sem essa conferência.
   */
  vista: boolean | null;
  /**
   * A coluna de cada campo no arquivo (a letra), para as mensagens; sem ela, o nome do cabeçalho. Dada (o xlsx), os erros
   * e avisos de linha citam também a coluna da chave e os de Códigos a do campo (aba, linha e coluna, [I6]); sem ela (o
   * QDPX, em que "onde" é um rótulo), só os campos de Comentários citam a coluna.
   */
  colunas?: Partial<Record<CampoComentario | CampoCodigo, string>>;
  /**
   * xlsx sem a coluna `Texto original`: as linhas de Comentários não podem ser conferidas. Cada uma dá o aviso agregado,
   * os outros campos são comparados como sempre, e as mudanças delas vêm desmarcadas.
   */
  semTextoOriginal?: true;
  /**
   * (Tarefa 9, QDPX) Retiradas demais para uma volta do ATLAS.ti (o leitor decide e avisa): os itens de `codigo.remover`
   * vêm desmarcados (a `situacao` continua `muda`).
   */
  retiradasDesmarcadas?: true;
  /** Do leitor, antes de agregar; entram junto com os da comparação. */
  avisos: Aviso[];
  /** Do leitor (erros do item já prontos, com aba, linha e coluna). */
  erros: string[];
};

/** Um item com o que o principal grava ao aplicar (as operações, os GUIDs e o motivo dos eventos). */
export type ItemComOperacoes = ItemImportacao & { operacoes: Operacao[]; guids: GuidImportado[]; motivo?: string };
/** A análise como a thread a devolve e o principal a guarda (contrato 2.9). */
export type AnaliseGuardada = Omit<AnaliseImportacao, 'idAnalise' | 'itens'> & { itens: ItemComOperacoes[] };
export type ResultadoComparacao = { itens: ItemComOperacoes[]; avisos: string[]; erros: string[] };

export const MAXIMO_ERROS = 500;
export const MAXIMO_ROTULOS = 20;
const MAXIMO_CITACAO = 10_000;
const MAXIMO_NOME_CODIGO = 80;
/** Os valores para mostrar (`base`, `arquivo`, `atual`) ficam até aqui, em unidades UTF-16, cortados por grafema. */
export const MAXIMO_MOSTRAR = 10_000;

/**
 * Tetos da saída da comparação (revisão da Tarefa 9, Fable I2), para os dois formatos: itens e caracteres somados das
 * operações. Acima, a análise é recusada (`RecusaComparacao`), sem devolver os itens.
 */
export const TETOS_COMPARACAO = { itens: 50_000, caracteres: 32 * 1024 * 1024 } as const;
export const MENSAGEM_COMPARACAO_DEMAIS =
  'O arquivo traz mudanças demais para uma importação (mais de 50.000, ou texto que soma mais de 32 milhões de caracteres). Nada foi importado.';
/** A comparação passou dos tetos da saída: quem chama devolve `{ recusa: message }`. */
export class RecusaComparacao extends Error {
  override name = 'RecusaComparacao';
  constructor() {
    super(MENSAGEM_COMPARACAO_DEMAIS);
  }
}
/** Os caracteres de texto de uma operação (citação, anotação, valor, nome). */
function caracteresDe(op: Operacao): number {
  let n = 0;
  for (const v of Object.values(op)) if (typeof v === 'string') n += v.length;
  return n;
}

/**
 * (Revisão da Tarefa 9, decisão do coordenador) Um código novo ou renomeado com o nome de uma supercategoria (de um código
 * ativo, ou daquela em que o próprio arquivo cria códigos) ou de "Temas do vídeo (R17)" faria a próxima exportação do QDPX
 * recusar (dois códigos com o mesmo nome no ATLAS.ti): erro do item.
 */
export const MENSAGEM_NOME_DE_PAI = 'o nome é o de uma supercategoria ou de um código-pai no QDPX; a próxima exportação seria recusada';
const mensagemSupercategoriaComNome = (s: string) => `a supercategoria "${s}" tem o nome de um código; a próxima exportação seria recusada`;

/** As frases dos avisos (agregadas: "<frase> (N): <rótulos>."). */
export const AVISOS = {
  jaRetirada: 'Aplicações que já estavam retiradas no projeto; nada muda',
  citacaoMudada: 'Citação literal mudada numa linha com ID da aplicação; a citação não é importada',
  citacaoForaDoTexto: 'Linhas novas com uma citação que não está no texto do comentário; aceitas',
  foraDaVista: 'Linhas novas de comentários fora da vista exportada; aceitas',
  semLinha: 'Linhas novas de comentários sem linha na aba Comentários; aceitas',
  anotacaoCortada: 'Anotações cortadas na exportação; a célula não é importada',
  anotacaoMudada: 'Anotações mudadas fora do fim da célula; só o texto acrescentado ao fim é importado',
  linhasRepetidas: 'Linhas de anotação tiradas por já existirem no projeto',
  codigoJaExiste: 'Códigos novos que já existiam no projeto com o mesmo nome; nada muda',
  anotacaoJaExiste: 'Anotações acrescentadas que já existiam no projeto; nada muda',
  semTextoOriginal: 'Linhas de Comentários sem a coluna Texto original para conferir; as mudanças vêm desmarcadas',
} as const;

const NOME_COLUNA: Record<CampoComentario | CampoCodigo, string> = {
  texto: 'Texto original', posicao: 'Posição', estado: 'Estado de revisão', comentarioRapido: 'Comentário rápido', anotacoes: 'Anotações', idComentario: 'ID',
  video: 'Vídeo', id: 'ID', codigo: 'Código', citacao: 'Citação literal', aplicacaoId: 'ID da aplicação', retirar: 'Retirar',
};

/** A forma do ID de um comentário (a do `AlvoZ`). */
const ID_COMENTARIO = /^C\d{4}(\.R\d{2})?$/;
/**
 * O rótulo de um comentário (`Laje C0001`) para as mensagens. Um ID que não tem a forma de um ID de comentário (um texto
 * colado na coluna ID) nunca é repetido (revisão da Tarefa 7).
 */
export const rotuloDoAlvo = (a: Alvo): string =>
  `${(ROTULO_VIDEO as Record<string, string>)[a.video] ?? '(vídeo)'} ${ID_COMENTARIO.test(a.id) ? a.id : '(ID que não é de um comentário)'}`;

/** Até 20 rótulos separados por vírgula, e "e mais N" para o resto. */
export function listaDeRotulos(rotulos: readonly string[]): string {
  return rotulos.slice(0, MAXIMO_ROTULOS).join(', ') + (rotulos.length > MAXIMO_ROTULOS ? ` e mais ${rotulos.length - MAXIMO_ROTULOS}` : '');
}

/** Avisos do mesmo tipo juntos, na ordem em que o tipo apareceu: "<frase> (N): <até 20 rótulos> e mais N.". */
export function agregarAvisos(avisos: readonly Aviso[]): string[] {
  const porTipo = new Map<string, string[]>();
  for (const a of avisos) {
    const l = porTipo.get(a.tipo);
    if (l) l.push(a.rotulo);
    else porTipo.set(a.tipo, [a.rotulo]);
  }
  return [...porTipo].map(([tipo, rotulos]) => `${tipo} (${rotulos.length}): ${listaDeRotulos(rotulos)}.`);
}

/** No máximo `MAXIMO_ERROS` erros; o último diz quantos ficaram de fora. */
export function limitarErros(erros: readonly string[]): string[] {
  if (erros.length <= MAXIMO_ERROS) return [...erros];
  return [...erros.slice(0, MAXIMO_ERROS - 1), `e mais ${erros.length - (MAXIMO_ERROS - 1)} erros.`];
}

type Via = 'nada' | 'muda' | 'conflito';
/** A regra das três vias (contrato 2.9). */
export function tresVias<T>(base: T, arquivo: T, atual: T): Via {
  if (base === arquivo || atual === arquivo) return 'nada';
  return atual === base ? 'muda' : 'conflito';
}

/** O texto do comentário como a planilha o leva, normalizado (a conferência de linha desalinhada). */
const textoExportado = (texto: string): string => normalizarTexto(formaNaPlanilha(texto, 'xlsx'));
/** A célula `Anotações` como a exportação a deixou, normalizada. */
const celulaDasAnotacoes = (anotacoes: readonly AnotacaoComparavel[]): string => normalizarTexto(formaNaPlanilha(textoDasAnotacoes(anotacoes), 'xlsx'));

/** Uma aplicação ativa igual; as que o próprio arquivo retira não contam (revisão da Tarefa 9: senão a retirada iria sozinha). */
const ehAplicacaoIgual = (c: ComentarioComparavel, codigo: string, citacao: string, retiradas: ReadonlySet<number>): boolean =>
  c.aplicacoes.some((a) => a.ativa && a.camada === 'literal' && a.codigo === codigo && !retiradas.has(a.id) && normalizarTexto(a.citacao) === citacao);

/** A comparação em três vias (contrato 2.9 e 2.10). Pura. */
export function compararTresVias(base: EstadoComparavel, arquivo: EstadoArquivo, atual: EstadoComparavel): ResultadoComparacao {
  const itens: ItemComOperacoes[] = [];
  const avisos: Aviso[] = [...arquivo.avisos];
  const erros: string[] = [...arquivo.erros];

  const coluna = (campo: CampoComentario | CampoCodigo) => arquivo.colunas?.[campo] ?? NOME_COLUNA[campo];
  const erro = (onde: string, motivo: string, campo?: CampoComentario | CampoCodigo) =>
    void erros.push(`${onde}${campo ? `, coluna ${coluna(campo)}` : ''}: ${motivo}.`);
  const avisar = (tipo: string, rotulo: string) => void avisos.push({ tipo, rotulo });
  let caracteres = 0;
  // só com as colunas do leitor (xlsx): a coluna da chave e as de Códigos nas mensagens de linha
  const comColunas = arquivo.colunas !== undefined;
  const campoX = (campo: CampoComentario | CampoCodigo) => (comColunas ? campo : undefined);
  const ondeX = (onde: string, campo: CampoComentario | CampoCodigo) => (comColunas ? `${onde}, coluna ${coluna(campo)}` : onde);

  /** O item entra se as operações passam no `OperacaoZ` (regra geral, contrato 2.9); senão, é erro do item. */
  const acrescentar = (item: ItemComOperacoes, onde: string, campo?: CampoComentario | CampoCodigo): boolean => {
    for (const op of item.operacoes) {
      const r = OperacaoZ.safeParse(op);
      if (!r.success) {
        const longo = r.error.issues.some((i) => i.code === 'too_big');
        erro(onde, `a mudança não está num formato válido${longo ? ' (texto acima de 10.000 caracteres)' : ''}`, campo);
        return false;
      }
    }
    itens.push(item);
    for (const op of item.operacoes) caracteres += caracteresDe(op);
    if (itens.length > TETOS_COMPARACAO.itens || caracteres > TETOS_COMPARACAO.caracteres) throw new RecusaComparacao();
    return true;
  };

  // nomes propostos pelo arquivo (criar e renomear): dois iguais entre si também colidem
  const propostos = new Map<string, number>();
  // o mesmo id de código novo mais de uma vez: todas as ocorrências são erro, e nenhuma vira item
  const vezesDoId = new Map<string, number>();
  for (const c of arquivo.criar) vezesDoId.set(c.id, (vezesDoId.get(c.id) ?? 0) + 1);
  for (const n of [...arquivo.criar.map((c) => c.nome), ...arquivo.renomear.map((r) => r.nome)]) propostos.set(chaveNome(n), (propostos.get(chaveNome(n)) ?? 0) + 1);
  /** Nome de código novo ou renomeado (contrato 2.10 e 3.2): o problema, ou `null`. */
  // os nomes de código-pai no QDPX: as supercategorias dos códigos ativos, as em que o arquivo cria códigos, e o pai R17
  const nomesDePai = new Set([
    ...[...atual.codigos.values()].filter((c) => c.ativo && c.supercategoria.trim() !== '').map((c) => chaveNome(c.supercategoria)),
    ...arquivo.criar.map((c) => chaveNome(c.supercategoria)).filter((k) => k !== ''),
    chaveNome(NOME_PAI_R17),
  ]);
  const problemaDoNome = (nome: string, proprio: string): string | null => {
    const n = contarGrafemas(nome);
    if (n < 1 || n > MAXIMO_NOME_CODIGO) return `o nome do código precisa ter de 1 a ${MAXIMO_NOME_CODIGO} caracteres`;
    if (/ \(r17\)$/i.test(nome)) return 'o nome do código não pode terminar em " (R17)"';
    if (nomesDePai.has(chaveNome(nome))) return MENSAGEM_NOME_DE_PAI;
    const k = chaveNome(nome);
    for (const c of atual.codigos.values()) if (c.id !== proprio && chaveNome(c.nome) === k) return 'já existe um código com esse nome';
    if ((propostos.get(k) ?? 0) > 1) return 'já existe um código com esse nome';
    return null;
  };

  // ---- códigos criados pelo arquivo: o item, ou nada (já existe igual), ou a falha (as aplicações dele também falham)
  const criados = new Map<string, { item: string | null; falhou: boolean }>();
  for (const c of arquivo.criar) {
    const situacao = criados.get(c.id) ?? { item: null as string | null, falhou: true };
    criados.set(c.id, situacao);
    if ((vezesDoId.get(c.id) ?? 0) > 1) {
      erro(c.onde, `o código novo ${c.id} aparece mais de uma vez`);
      continue;
    }
    if (c.id === 'SEM') {
      erro(c.onde, 'o SEM é posto e tirado pelo programa');
      continue;
    }
    const nome = normalizarTexto(c.nome);
    const existente = atual.codigos.get(c.id);
    if (existente?.ativo) {
      if (normalizarTexto(existente.nome) === nome) {
        situacao.falhou = false;
        avisar(AVISOS.codigoJaExiste, c.onde);
      } else erro(c.onde, `o código ${c.id} já existe no projeto com outro nome`);
      continue;
    }
    // um código inativo vale como ausente: o codigo.criar o reaproveita (contrato 3.2), com o mesmo nome ou quando o leitor
    // declarou o reaproveitamento (casou pelo GUID); com outro nome, sem a declaração, é outro código no mesmo id
    if (existente && !c.reaproveita && chaveNome(existente.nome) !== chaveNome(nome)) {
      erro(c.onde, `o código ${c.id} já existe, desativado, com outro nome`);
      continue;
    }
    const problema = problemaDoNome(nome, c.id);
    if (problema) {
      erro(c.onde, problema);
      continue;
    }
    const sk = chaveNome(c.supercategoria);
    if (sk !== '' && [...atual.codigos.values()].some((x) => x.ativo && x.id !== c.id && chaveNome(x.nome) === sk)) {
      erro(c.onde, mensagemSupercategoriaComNome(c.supercategoria));
      continue;
    }
    const item = novoItem({
      id: `codigo:${c.id}:criar`, alvo: null, codigo: c.id, tipo: 'codigo.criar', situacao: 'muda', base: '', arquivo: nome, atual: '',
      operacoes: [{ tipo: 'codigo.criar', id: c.id, nome, supercategoria: c.supercategoria }], guids: c.guids, motivo: c.motivo,
    });
    if (acrescentar(item, c.onde)) Object.assign(situacao, { item: item.id, falhou: false });
  }

  // ---- códigos renomeados pelo arquivo, em três vias
  const renomeados = new Set<string>();
  for (const r of arquivo.renomear) {
    if (renomeados.has(r.codigo)) {
      // o id só é citado quando é de um código do projeto (nunca o que o arquivo trouxe)
      erro(r.onde, atual.codigos.has(r.codigo) ? `o código ${r.codigo} aparece mais de uma vez` : 'código desconhecido');
      continue;
    }
    renomeados.add(r.codigo);
    if (r.codigo === 'SEM') {
      erro(r.onde, 'o SEM não se renomeia');
      continue;
    }
    const b = base.codigos.get(r.codigo);
    const a = atual.codigos.get(r.codigo);
    if (!b || !a) {
      erro(r.onde, 'código desconhecido');
      continue;
    }
    const nome = normalizarTexto(r.nome);
    const nomeBase = normalizarTexto(b.nome);
    const nomeAtual = normalizarTexto(a.nome);
    const via = tresVias(nomeBase, nome, nomeAtual);
    if (via === 'nada') continue;
    if (!a.ativo) {
      erro(r.onde, `o código ${r.codigo} está desativado`);
      continue;
    }
    const problema = problemaDoNome(nome, r.codigo);
    if (problema) {
      erro(r.onde, problema);
      continue;
    }
    acrescentar(
      novoItem({
        id: `codigo:${r.codigo}:renomear`, alvo: null, codigo: r.codigo, tipo: 'categoria.renomear', situacao: via, base: nomeBase, arquivo: nome, atual: nomeAtual,
        operacoes: [{ tipo: 'categoria.renomear', codigo: r.codigo, nome }], guids: r.guids, motivo: r.motivo,
      }),
      r.onde,
    );
  }

  // ---- aba Comentários: posição, estado e comentário rápido em três vias; anotações pelo acréscimo ao fim
  const linhasPorAlvo = new Map<string, ComentarioArquivo[]>();
  for (const l of arquivo.comentarios) {
    const k = chaveAlvo(l.alvo);
    const ls = linhasPorAlvo.get(k);
    if (ls) ls.push(l);
    else linhasPorAlvo.set(k, [l]);
  }
  for (const [k, linhas] of linhasPorAlvo) {
    if (linhas.length > 1) {
      for (const l of linhas) erro(l.onde, `${rotuloDoAlvo(l.alvo)} aparece em mais de uma linha; as linhas foram ignoradas`, campoX('idComentario'));
      continue;
    }
    const l = linhas[0]!;
    const rotulo = rotuloDoAlvo(l.alvo);
    const b = base.comentarios.get(k);
    const a = atual.comentarios.get(k);
    if (!b || !a) {
      erro(l.onde, `${rotulo} não existe no projeto`, campoX('idComentario'));
      continue;
    }
    if (b.excluido) {
      erro(l.onde, `${rotulo} é um comentário excluído`, campoX('idComentario'));
      continue;
    }
    // sem a coluna (declarado pelo leitor): a linha não se confere, e o que ela muda vem desmarcado
    const semTexto = arquivo.semTextoOriginal === true;
    if (semTexto) avisar(AVISOS.semTextoOriginal, l.onde);
    else if (l.texto === null) {
      erro(l.onde, 'a célula não tem um texto (linha desalinhada); nada da linha foi importado', 'texto');
      continue;
    } else if (l.texto !== textoExportado(b.texto)) {
      erro(l.onde, 'o texto não confere com o do comentário (linha desalinhada); nada da linha foi importado', 'texto');
      continue;
    }
    const daLinha = (it: ItemComOperacoes): ItemComOperacoes => (semTexto ? { ...it, marcado: false } : it);
    const alvo = { video: l.alvo.video, id: l.alvo.id };
    if (l.posicao !== undefined) {
      const via = tresVias(b.posicao, l.posicao, a.posicao);
      if (via !== 'nada')
        acrescentar(
          daLinha(novoItem({
            id: `${k}:posicao`, alvo, codigo: null, tipo: 'posicao.mudar', situacao: via, base: ROTULO_POSICAO[b.posicao], arquivo: ROTULO_POSICAO[l.posicao],
            atual: ROTULO_POSICAO[a.posicao], operacoes: [{ tipo: 'posicao.mudar', alvo, valor: l.posicao }],
          })),
          l.onde, 'posicao',
        );
    }
    if (l.estado !== undefined) {
      const via = tresVias(b.estado, l.estado, a.estado);
      if (via !== 'nada')
        acrescentar(
          daLinha(novoItem({
            id: `${k}:estado`, alvo, codigo: null, tipo: 'estado.mudar', situacao: via, base: ROTULO_ESTADO[b.estado], arquivo: ROTULO_ESTADO[l.estado],
            atual: ROTULO_ESTADO[a.estado], operacoes: [{ tipo: 'estado.mudar', alvo, valor: l.estado }],
          })),
          l.onde, 'estado',
        );
    }
    if (l.comentarioRapido !== undefined) {
      const vb = normalizarTexto(b.comentarioRapido);
      const va = normalizarTexto(a.comentarioRapido);
      const via = tresVias(vb, l.comentarioRapido, va);
      if (via !== 'nada')
        acrescentar(
          daLinha(novoItem({
            id: `${k}:comentario_rapido`, alvo, codigo: null, tipo: 'comentario_rapido.mudar', situacao: via, base: vb, arquivo: l.comentarioRapido, atual: va,
            operacoes: [{ tipo: 'comentario_rapido.mudar', alvo, valor: l.comentarioRapido }],
          })),
          l.onde, 'comentarioRapido',
        );
    }
    if (l.anotacoes !== undefined) {
      const onde = ondeX(l.onde, 'anotacoes');
      const texto = acrescimoDasAnotacoes(b, a, l.anotacoes, (tipo, n) => avisar(tipo, n === undefined ? onde : `${onde} (${n} ${n === 1 ? 'linha' : 'linhas'})`));
      if (texto !== null)
        acrescentar(
          daLinha(novoItem({
            id: `${k}:anotacao`, alvo, codigo: null, tipo: 'anotacao.criar', situacao: 'muda', base: '', arquivo: texto, atual: '',
            operacoes: [{ tipo: 'anotacao.criar', alvo, texto }],
          })),
          l.onde, 'anotacoes',
        );
    }
  }

  // ---- aba Códigos (ou as codificações do QDPX)
  const idsVistos = new Set<number>();
  const retiradasDoArquivo = new Set(arquivo.codigos.filter((l) => l.retirar && l.aplicacaoId !== null).map((l) => l.aplicacaoId!));
  const novasVistas = new Set<string>();
  arquivo.codigos.forEach((l, indice) => {
    const k = chaveAlvo(l.alvo);
    const rotulo = rotuloDoAlvo(l.alvo);
    const alvo = { video: l.alvo.video, id: l.alvo.id };
    if (l.aplicacaoId !== null) {
      const id = l.aplicacaoId;
      if (idsVistos.has(id)) return erro(l.onde, `o ID da aplicação ${id} está repetido (linha copiada); a linha foi ignorada`, campoX('aplicacaoId'));
      idsVistos.add(id);
      const ba = base.aplicacoes.get(id);
      if (!ba?.ativa) return erro(l.onde, `o ID da aplicação ${id} não está na exportação`, campoX('aplicacaoId'));
      if (ba.alvo.video !== l.alvo.video || ba.alvo.id !== l.alvo.id)
        return erro(l.onde, `a aplicação ${id} é de outro comentário (linha desalinhada); nada da linha foi importado`, campoX('id'));
      if (ba.codigo !== l.codigo) return erro(l.onde, `o código não é o da aplicação ${id} (linha desalinhada); nada da linha foi importado`, campoX('codigo'));
      const citacaoBase = normalizarTexto(ba.citacao);
      // no QDPX (vista null) a citação é o trecho do ATLAS.ti, não uma célula: sem o aviso do xlsx
      if (arquivo.vista !== null && citacaoBase !== l.citacao) avisar(AVISOS.citacaoMudada, ondeX(l.onde, 'citacao'));
      if (!l.retirar) return;
      if (ba.codigo === 'SEM') return erro(l.onde, 'Retirar não vale para o SEM, que o programa põe e tira', campoX('retirar'));
      const aa = atual.aplicacoes.get(id);
      if (!aa?.ativa) return avisar(AVISOS.jaRetirada, ondeX(l.onde, 'retirar'));
      acrescentar(
        novoItem({
          id: `aplicacao:${id}:remover`, alvo, codigo: ba.codigo, tipo: 'codigo.remover', situacao: 'muda', marcado: arquivo.retiradasDesmarcadas !== true && l.desmarcada !== true, base: citacaoBase, arquivo: '',
          atual: normalizarTexto(aa.citacao), operacoes: [{ tipo: 'codigo.remover', alvo, aplicacaoId: id }], guids: l.guids, motivo: l.motivo,
        }),
        l.onde,
        campoX('retirar'),
      );
      return;
    }

    // linha nova: acréscimo
    if (l.retirar) return erro(l.onde, 'Retirar só vale numa linha com ID da aplicação', campoX('retirar'));
    const b = base.comentarios.get(k);
    const a = atual.comentarios.get(k);
    if (!b || !a) return erro(l.onde, `${rotulo} não existe no projeto`, campoX('id'));
    if (b.excluido) return erro(l.onde, `${rotulo} é um comentário excluído`, campoX('id'));
    if (l.codigo === 'SEM') return erro(l.onde, 'o SEM é posto e tirado pelo programa', campoX('codigo'));
    const criado = criados.get(l.codigo);
    let dependeDe: string[] = [];
    if (criado) {
      if (criado.falhou) return erro(l.onde, `a aplicação depende do código novo ${l.codigo}, que não pôde ser criado`, campoX('codigo'));
      if (criado.item) dependeDe = [criado.item];
    } else {
      const c = atual.codigos.get(l.codigo);
      if (!c) return erro(l.onde, 'código desconhecido', campoX('codigo'));
      if (!c.ativo) return erro(l.onde, `o código ${l.codigo} está desativado`, campoX('codigo'));
    }
    if (l.citacao.length > MAXIMO_CITACAO) return erro(l.onde, 'a citação tem mais de 10.000 caracteres', campoX('citacao'));
    // igual a uma aplicação ativa na base (nada mudou no arquivo) ou no atual (já está) → nada; repetida no arquivo → uma
    if (ehAplicacaoIgual(b, l.codigo, l.citacao, retiradasDoArquivo) || ehAplicacaoIgual(a, l.codigo, l.citacao, retiradasDoArquivo)) return;
    const chaveNova = `${k}|${l.codigo}|${l.citacao}`;
    if (novasVistas.has(chaveNova)) return;
    novasVistas.add(chaveNova);
    const entrou = acrescentar(
      novoItem({
        id: `nova:${indice}`, alvo, codigo: l.codigo, tipo: 'codigo.adicionar', situacao: 'muda', base: '', arquivo: l.citacao, atual: '', dependeDe,
        operacoes: [{ tipo: 'codigo.adicionar', alvo, codigo: l.codigo, citacao: l.citacao, fonte: 'especialista', camada: 'literal' }],
        guids: l.guids, motivo: l.motivo,
      }),
      l.onde,
      campoX('citacao'),
    );
    if (!entrou) return;
    if (arquivo.vista !== null && !linhasPorAlvo.has(k)) avisar(arquivo.vista ? AVISOS.foraDaVista : AVISOS.semLinha, ondeX(l.onde, 'id'));
    // no QDPX (vista null) a citação é o trecho exato do texto original, por construção: sem o aviso do xlsx
    if (arquivo.vista !== null && l.citacao !== '' && !normalizarTexto(b.texto).includes(l.citacao)) avisar(AVISOS.citacaoForaDoTexto, ondeX(l.onde, 'citacao'));
  });

  return { itens, avisos: agregarAvisos(avisos), erros: limitarErros(erros) };
}

/**
 * Anotações [I6] (contrato 2.9): só o texto acrescentado ao fim da célula. A célula igual à da exportação → nada;
 * cortada na exportação → aviso, nada; que não começa com a da exportação, ou cujo acréscimo não começa numa linha nova
 * (só espaços e tabulações antes da quebra; texto grudado na última anotação é edição dela) → aviso, nada. O acréscimo
 * (normalizado: sem as quebras e os espaços das pontas) que já existe inteiro nas anotações ativas atuais (o texto ou a
 * forma exportada) → aviso, nada; senão, saem as linhas iguais a uma linha de anotação ativa ou à primeira linha da forma
 * exportada (aviso com a contagem). Devolve o texto da anotação a criar, ou `null`.
 */
function acrescimoDasAnotacoes(
  b: ComentarioComparavel,
  a: ComentarioComparavel,
  celula: string,
  avisar: (tipo: string, linhas?: number) => void,
): string | null {
  const daBase = celulaDasAnotacoes(b.anotacoes);
  if (celula === daBase) return null;
  if (daBase.includes(MARCA_CORTE) || celula.includes(MARCA_CORTE)) {
    avisar(AVISOS.anotacaoCortada);
    return null;
  }
  // o acréscimo começa numa linha nova (com, no máximo, espaços e tabulações antes da quebra: a célula exportada perde, na
  // normalização, o espaço do fim da última anotação, e o pesquisador pode digitar um antes do Alt+Enter); texto grudado
  // na última anotação é edição dela (aviso), não uma anotação nova
  if (!celula.startsWith(daBase) || (daBase !== '' && !/^[^\S\n]*\n/.test(celula.slice(daBase.length)))) {
    avisar(AVISOS.anotacaoMudada);
    return null;
  }
  const acrescimo = normalizarTexto(celula.slice(daBase.length));
  if (acrescimo === '') return null;
  const textos = a.anotacoes.map((x) => normalizarTexto(x.texto));
  const formas = a.anotacoes.map((x) => normalizarTexto(linhaDaAnotacao(x)));
  if (textos.includes(acrescimo) || formas.includes(acrescimo)) {
    avisar(AVISOS.anotacaoJaExiste);
    return null;
  }
  const existentes = new Set([...textos.flatMap((t) => t.split('\n')), ...formas.map((f) => f.split('\n')[0]!)].filter((l) => l.trim() !== ''));
  const linhas = acrescimo.split('\n');
  const ficam = linhas.filter((l) => l.trim() === '' || !existentes.has(l));
  if (ficam.length < linhas.length) avisar(AVISOS.linhasRepetidas, linhas.length - ficam.length);
  const resto = normalizarTexto(ficam.join('\n'));
  return resto === '' ? null : resto;
}

type NovoItem = Omit<ItemComOperacoes, 'marcado' | 'dependeDe' | 'guids' | 'motivo'> & {
  /** Sem ele: marcado quando muda. */
  marcado?: boolean;
  dependeDe?: string[] | undefined;
  guids?: GuidImportado[] | undefined;
  motivo?: string | undefined;
};

const segmentador = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
/** Um valor para mostrar até `MAXIMO_MOSTRAR` unidades UTF-16, cortado por grafema e terminado em "…" quando passa. */
function paraMostrar(s: string): string {
  if (s.length <= MAXIMO_MOSTRAR) return s;
  let fim = 0;
  for (const { segment, index } of segmentador.segment(s)) {
    if (index + segment.length > MAXIMO_MOSTRAR - 1) break;
    fim = index + segment.length;
  }
  return `${s.slice(0, fim)}…`;
}

/** O item, marcado quando muda; os valores para mostrar cortados; `motivo` só quando há. */
function novoItem(p: NovoItem): ItemComOperacoes {
  const item: ItemComOperacoes = {
    id: p.id, alvo: p.alvo, codigo: p.codigo, tipo: p.tipo, situacao: p.situacao, base: paraMostrar(p.base), arquivo: paraMostrar(p.arquivo),
    atual: paraMostrar(p.atual),
    marcado: p.marcado ?? p.situacao === 'muda', dependeDe: p.dependeDe ?? [], operacoes: p.operacoes, guids: p.guids ?? [],
  };
  if (p.motivo !== undefined) item.motivo = p.motivo;
  return item;
}
