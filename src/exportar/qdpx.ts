// QDPX da ida (contrato 2.10, v1.9; Q1, Q2, C2, I13): o projeto como o ATLAS.ti o importa (REFI-QDA), lido do banco
// (no app, a cópia instantânea, dentro do trabalho fora da janela). Um documento (`TextSource`) por comentário elegível,
// com o nome do rótulo (`Laje C0001`) e o texto só no `.txt` de `sources/` (UTF-8 sem BOM, só LF). Uma
// `PlainTextSelection` por (documento, trecho) e, dentro dela, uma `Coding` por código, com o GUID da aplicação de menor
// id; posições em pontos de código, `ini` inclusivo e `fim` exclusivo, no texto do documento; citação vazia ou que não
// se acha (nem exata, nem pelas partes em volta de reticências) dá o documento inteiro; texto vazio não tem seleção.
// Supercategorias como códigos-pai não codificáveis; a camada R17 como códigos `<nome> (R17)`, filhos de "Temas do vídeo
// (R17)" e reunidos num conjunto de códigos com esse nome; `SEM` e códigos inativos fora. Conjuntos de documentos por
// vídeo, posição e estado; usuário "Sistemica"; a marca (com a versão do formato) na nota "Sistemica" e, de reserva, na
// descrição do conjunto de códigos "Sistemica" e na do `Project`. O `project.qde` não leva data nenhuma nem texto de
// comentário ou citação, então duas exportações do mesmo estado dão o mesmo arquivo. Todo GUID vem da tabela de
// identidades (`guid.ts`), único, e sai em maiúsculas, como o ATLAS.ti os grava. Recusas (`ErroQdpx`, devolvidas pelo
// trabalho como `{ recusa }`): id de código reservado, dois códigos com o mesmo nome e GUID calculado repetido.
import { join } from 'node:path';
import yazl from 'yazl';
import { chaveNome } from '../compartilhado/esquema';
import { ROTULO_ESTADO, ROTULO_POSICAO, ROTULO_VIDEO } from '../compartilhado/rotulos';
import type { EstadoRevisao, Posicao, VideoId } from '../compartilhado/tipos';
import { abrirBanco, type Banco } from '../main/db/abrir';
import { pararSeCancelado, type CtxTrabalho } from '../main/trabalho/erros';
import { ErroQdpx, idDeCodigoReservado, lerGuidsGravados, resolverGuids, type GuidsResolvidos, type TipoGuid } from './guid';
import { lerMarca, type Marca } from './modelo';
import { EntradaQdpxZ, NOME_COPIA_QDPX } from './qdpx-entrada';
import { EscritorXml } from './xml';

/** O espaço de nomes do projeto REFI-QDA (QDA-XML 1.0). */
export const NS_QDPX = 'urn:QDA-XML:project:1.0';
const NS_XSI = 'http://www.w3.org/2001/XMLSchema-instance';
const LOCAL_ESQUEMA = `${NS_QDPX} http://schema.qdasoftware.org/versions/Project/v1.0/Project.xsd`;

/** O usuário da ida (contrato 2.10). */
export const USUARIO_QDPX = 'Sistemica';
/** O código-pai da camada R17 e o conjunto de códigos com o mesmo nome. */
export const NOME_PAI_R17 = 'Temas do vídeo (R17)';
/** O sufixo do nome da variante R17 de um código. */
export const SUFIXO_R17 = ' (R17)';
/** A nota e o conjunto de códigos que levam a marca. */
export const NOME_MARCA_QDPX = 'Sistemica';
/** A pasta dos textos dentro do zip. */
export const PASTA_FONTES = 'sources';
/**
 * A versão do formato da ida, no campo `v` da marca (a volta trata a marca sem `v` como 1 e recusa outra versão).
 *
 * REGRA (revisão da Tarefa 9, Fable I5): a volta refaz a ida com `planejarQdpx` no estado da marca e casa contra ela.
 * Qualquer mudança na saída do plano (a regra do trecho, `trechoDaCitacao`, `paraLF`; as chaves ou os GUIDs; o que entra
 * ou sai do arquivo) muda o que uma marca antiga quer dizer. Então: sobe `v` e, ou mantém o plano antigo para as marcas
 * antigas, ou faz a volta recusar as marcas antigas. Nunca mude o plano sem isso (um arquivo devolvido pelo ATLAS.ti
 * depois da mudança daria retiradas e acréscimos falsos).
 */
export const VERSAO_MARCA_QDPX = 1;

/** Um texto de `sources/`: `nome` é `<GUID do documento>.txt`; `texto`, o do documento (`paraLF`). */
export type FonteQdpx = { nome: string; texto: string };

/** Números da exportação (para o relatório; nenhum texto). */
export type ContagensQdpx = {
  documentos: number;
  /** Documentos de texto vazio (sem seleção). */
  documentosVazios: number;
  /** Códigos codificáveis (os literais e as variantes R17). */
  codigos: number;
  /** Aplicações exportadas: ativas, de código ativo diferente de `SEM`, em comentário elegível de texto não vazio. */
  aplicacoes: number;
  /** Aplicações deixadas de fora por estarem num documento de texto vazio. */
  aplicacoesSemTexto: number;
  citacoesVazias: number;
  /** Citação não vazia que não se acha no texto (nem exata, nem por partes, ou com parte curta): documento inteiro. */
  citacoesAusentes: number;
  /** Citação com reticências achada pelas partes. */
  citacoesPorPartes: number;
  /** Das ausentes, as que caíram na regra da parte com menos de 3 pontos de código. */
  citacoesFragmentoCurto: number;
  selecoes: number;
  /** Seleções de um trecho (a citação achada). */
  selecoesTrecho: number;
  /** Seleções do documento inteiro. */
  selecoesInteiro: number;
  codificacoes: number;
  /** GUIDs de `qdpx_guid` trocados pelo calculado (fora da forma, ou já usados por outro objeto). */
  guidsGravadosIgnorados: number;
};

export type ResultadoQdpx = { qde: string; fontes: FonteQdpx[]; contagens: ContagensQdpx };

// ---------------------------------------------------------------------------------------------------------------------
// O texto do documento e as posições em pontos de código

const BOM = 0xfeff;

/**
 * O texto do documento (o do `.txt`): o do comentário sem um U+FEFF no começo (um leitor o tomaria por BOM, e o `.txt`
 * é UTF-8 sem BOM) e com CRLF e CR sozinho trocados por LF. `mapa` leva uma posição (unidades UTF-16, de 0 ao fim) do
 * texto do documento de volta ao texto original. Uma posição logo antes de um LF que veio de um CRLF cai antes do CR;
 * logo depois, depois do par.
 */
export function paraLF(texto: string): { texto: string; mapa: (posLF: number) => number } {
  const desvio = texto.charCodeAt(0) === BOM ? 1 : 0;
  const base = desvio ? texto.slice(1) : texto;
  // posições, no texto com LF, dos LF que vieram de um CRLF (cada um encurta o texto em uma unidade)
  const pares: number[] = [];
  let lf = base;
  if (base.includes('\r')) {
    for (const m of base.matchAll(/\r\n?/g)) if (m[0].length === 2) pares.push(m.index - pares.length);
    lf = base.replace(/\r\n?/g, '\n');
  }
  const tamanho = lf.length;
  const mapa = (posLF: number): number => {
    if (!Number.isInteger(posLF) || posLF < 0 || posLF > tamanho) throw new RangeError('posição fora do texto');
    // quantos pares ficam antes da posição (busca binária: `pares` é crescente)
    let a = 0;
    let z = pares.length;
    while (a < z) {
      const m = (a + z) >> 1;
      if (pares[m]! < posLF) a = m + 1;
      else z = m;
    }
    return posLF + a + desvio;
  };
  return { texto: lf, mapa };
}

const ehAlto = (c: number) => c >= 0xd800 && c <= 0xdbff;
const ehBaixo = (c: number) => c >= 0xdc00 && c <= 0xdfff;

/** Quantos pontos de código há em `texto.slice(0, indiceUtf16)` (um par substituto conta um). */
export function pontosAte(texto: string, indiceUtf16: number): number {
  if (!Number.isInteger(indiceUtf16) || indiceUtf16 < 0 || indiceUtf16 > texto.length) throw new RangeError('índice fora do texto');
  let n = 0;
  for (let i = 0; i < indiceUtf16; i++) {
    if (i > 0 && ehBaixo(texto.charCodeAt(i)) && ehAlto(texto.charCodeAt(i - 1))) continue;
    n++;
  }
  return n;
}

/** O inverso de `pontosAte`: o índice UTF-16 em que começa o ponto de código número `pontos` (o fim, se for o total). */
export function indiceDosPontos(texto: string, pontos: number): number {
  if (!Number.isInteger(pontos) || pontos < 0) throw new RangeError('posição fora do texto');
  let i = 0;
  for (let n = 0; n < pontos; n++) {
    if (i >= texto.length) throw new RangeError('posição fora do texto');
    i += ehAlto(texto.charCodeAt(i)) && i + 1 < texto.length && ehBaixo(texto.charCodeAt(i + 1)) ? 2 : 1;
  }
  return i;
}

/** Metade de surrogate sem par. */
const SURROGATE_SOZINHO = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
/** Há reticências: `…` ou três pontos ou mais. */
const RETICENCIAS = /…|\.{3,}/;
/**
 * O separador das partes de uma citação: reticências (`…` ou três pontos ou mais, e o que vier colado delas), com os
 * espaços em volta e um `[ ]` ou `( )` que as envolva.
 */
const SEPARADOR = /\s*(?:\[\s*(?:…|\.{3,})[….]*\s*\]|\(\s*(?:…|\.{3,})[….]*\s*\)|(?:…|\.{3,})[….]*)\s*/;
/** Uma parte com menos pontos de código que isto leva ao documento inteiro (um trecho curto seria preciso e errado). */
export const MINIMO_PONTOS_PARTE = 3;

/** Como o trecho de uma citação foi achado: `exata`, `partes` (reticências); ou o documento inteiro: `vazia`, `ausente`, `curta`. */
export type ComoTrecho = 'exata' | 'partes' | 'vazia' | 'ausente' | 'curta';
export type Trecho = { ini: number; fim: number; inteiro: boolean; como: ComoTrecho };

/** A primeira ocorrência de `alvo` em `texto` a partir de `de` que começa e termina em fronteira de ponto de código. */
function achar(texto: string, alvo: string, de: number): number {
  const fronteira = (i: number) => !(i > 0 && i < texto.length && ehAlto(texto.charCodeAt(i - 1)) && ehBaixo(texto.charCodeAt(i)));
  for (let i = texto.indexOf(alvo, de); i >= 0; i = texto.indexOf(alvo, i + 1)) if (fronteira(i) && fronteira(i + alvo.length)) return i;
  return -1;
}

/**
 * O trecho de uma aplicação (contrato 2.10), em pontos de código do texto do documento (`textoLF`, de `paraLF`), `fim`
 * exclusivo e nunca além de `totalPontos`. A citação, com CRLF e CR trocados por LF:
 * (a) a primeira ocorrência exata;
 * (b) senão, se tem reticências (`…` ou três pontos ou mais), as partes em volta delas (sem os espaços colados e sem um
 *     `[ ]` ou `( )` que as envolva), cada uma aparada; partes vazias saem; nenhuma parte → documento inteiro;
 * (c) a janela mais curta: cada ocorrência da primeira parte, em ordem, é um começo; a partir dele, cada parte seguinte é
 *     a primeira ocorrência a partir do fim da anterior; das janelas completas (do começo da primeira parte ao fim da
 *     última), fica a mais curta em pontos de código e, no empate, a mais à esquerda; nenhuma completa → documento
 *     inteiro;
 * (d) uma parte com menos de 3 pontos de código → documento inteiro.
 * Citação vazia, com metade de surrogate sem par, ou que não se acha → documento inteiro.
 */
export function trechoDaCitacao(textoLF: string, citacao: string, totalPontos = pontosAte(textoLF, textoLF.length)): Trecho {
  const inteiro = (como: ComoTrecho): Trecho => ({ ini: 0, fim: totalPontos, inteiro: true, como });
  const trecho = (i: number, j: number, como: ComoTrecho): Trecho => {
    const fim = Math.min(pontosAte(textoLF, j), totalPontos);
    return { ini: Math.min(pontosAte(textoLF, i), fim), fim, inteiro: false, como };
  };
  const c = citacao.includes('\r') ? citacao.replace(/\r\n?/g, '\n') : citacao;
  if (c === '') return inteiro('vazia');
  if (SURROGATE_SOZINHO.test(c)) return inteiro('ausente');
  const i = achar(textoLF, c, 0);
  if (i >= 0) return trecho(i, i + c.length, 'exata');
  if (!RETICENCIAS.test(c)) return inteiro('ausente');
  const partes = c.split(SEPARADOR).map((p) => p.trim()).filter((p) => p !== '');
  if (!partes.length) return inteiro('ausente');
  if (partes.some((p) => pontosAte(p, p.length) < MINIMO_PONTOS_PARTE)) return inteiro('curta');
  const [primeira, ...resto] = partes as [string, ...string[]];
  let melhor: { ini: number; fim: number; pontos: number } | null = null;
  for (let ini = achar(textoLF, primeira, 0); ini >= 0; ini = achar(textoLF, primeira, ini + 1)) {
    let fim = ini + primeira.length;
    for (const p of resto) {
      const j = achar(textoLF, p, fim);
      // sem esta parte depois deste começo, também não há depois de um começo mais à direita
      if (j < 0) return melhor ? trecho(melhor.ini, melhor.fim, 'partes') : inteiro('ausente');
      fim = j + p.length;
    }
    const pontos = pontosAte(textoLF.slice(ini, fim), fim - ini);
    // estritamente menor: no empate fica a janela mais à esquerda
    if (!melhor || pontos < melhor.pontos) melhor = { ini, fim, pontos };
  }
  return melhor ? trecho(melhor.ini, melhor.fim, 'partes') : inteiro('ausente');
}

// ---------------------------------------------------------------------------------------------------------------------
// O project.qde

type CodigoLido = { id: string; nome: string; supercategoria: string };
/** Um comentário elegível como a ida o lê (o texto é o do banco; o do documento é `DocumentoQdpx.texto`). */
export type ComentarioLido = { video: VideoId; id: string; texto: string; posicao: Posicao | null; estado: EstadoRevisao | null };
type AplicacaoLida = { id: number; video: string; comentario: string; codigo: string; citacao: string; camada: string };
/**
 * Uma seleção: o trecho e, por código do QDPX (`<id>` ou `r17:<id>`), o menor `aplicacaoId` (o da `Coding`) e todas as
 * aplicações daquele código no trecho (`todas`, por id; a volta da Tarefa 9 retira cada uma).
 */
export type SelecaoQdpx = { ini: number; fim: number; codigos: Map<string, number>; todas: Map<string, number[]> };
/** Um código do QDPX: a chave da tabela de identidades (`codigo` + chave), o nome e se é codificável; os filhos. */
export type CodigoQdpx = { chave: string; nome: string; codificavel: boolean; filhos: CodigoQdpx[] };
/** Um documento da ida: o comentário, o texto do documento (`paraLF`) e as seleções, na ordem do arquivo. */
export type DocumentoQdpx = { c: ComentarioLido; texto: string; selecoes: SelecaoQdpx[] };
/** Um conjunto de documentos da ida (por vídeo, posição e estado). */
type ConjuntoQdpx = { chave: string; nome: string; documentos: DocumentoQdpx[] };

/**
 * O que a ida exporta, antes de escrever o XML (`planejarQdpx`): os documentos com as seleções, os códigos (as raízes,
 * todos em profundidade e as variantes R17), os conjuntos de documentos, os GUIDs já resolvidos e as contagens. A volta
 * (Tarefa 9) refaz o plano a partir do estado no evento da marca para saber o que foi exportado e com que GUID.
 */
export type PlanoQdpx = {
  marca: Marca;
  documentos: DocumentoQdpx[];
  raizes: CodigoQdpx[];
  todosOsCodigos: CodigoQdpx[];
  variantes: CodigoQdpx[];
  conjuntos: ConjuntoQdpx[];
  guids: GuidsResolvidos;
  contagens: ContagensQdpx;
};

/** A cada quantos documentos o montador avisa o progresso. */
const PASSO_PROGRESSO = 500;

/** Recusa se dois códigos do QDPX teriam o mesmo nome (sem espaços nas pontas, maiúsculas nem acentos; `chaveNome`). */
function conferirNomes(codigos: readonly CodigoQdpx[]): void {
  const vistos = new Map<string, string>();
  const visitar = (c: CodigoQdpx) => {
    const k = chaveNome(c.nome);
    const outro = vistos.get(k);
    if (outro !== undefined) {
      throw new ErroQdpx(`Dois códigos teriam o mesmo nome no ATLAS.ti (${outro} e ${c.chave}). Renomeie um deles antes de exportar. Nada foi exportado.`);
    }
    vistos.set(k, c.chave);
    c.filhos.forEach(visitar);
  };
  codigos.forEach(visitar);
}

/**
 * Monta o `project.qde` e os textos de `sources/` a partir do banco `b` (no app, a cópia instantânea), com a marca
 * `marca`. `o.avancar(feito, total)` recebe o progresso em documentos: `(0, total)` antes do primeiro e a cada 500; ele
 * pode lançar (cancelamento). Lança `ErroQdpx` (recusa) com id de código reservado, dois códigos com o mesmo nome ou
 * GUID calculado repetido.
 */
export function montarQdpx(b: Banco, marca: Marca, o: { avancar?: (feito: number, total: number) => void } = {}): ResultadoQdpx {
  return escreverQdpx(planejarQdpx(b, marca, o));
}

/**
 * O plano da ida (o que `montarQdpx` escreve), a partir do banco `b`, com a marca `marca`: o progresso e as recusas
 * como em `montarQdpx`.
 */
export function planejarQdpx(b: Banco, marca: Marca, o: { avancar?: (feito: number, total: number) => void } = {}): PlanoQdpx {
  // ---- o que vai: códigos ativos (sem SEM), na ordem do livro; comentários elegíveis; aplicações ativas deles
  const livro = (b.prepare("SELECT id, nome, supercategoria FROM codigo WHERE ativo = 1 AND id <> 'SEM' ORDER BY ordem, id").all() as CodigoLido[]).map((c) => ({
    id: String(c.id),
    nome: String(c.nome),
    supercategoria: String(c.supercategoria),
  }));
  const reservado = livro.find((c) => idDeCodigoReservado(c.id));
  if (reservado) {
    throw new ErroQdpx(`O código ${reservado.id} tem um id reservado pelo QDPX (os que começam com "super:" ou "r17:", e "pai-r17"). Nada foi exportado.`);
  }
  const ativos = new Set(livro.map((c) => c.id));
  const comentarios = b
    .prepare(
      `SELECT c.video, c.id, c.texto, e.posicao, e.estado
         FROM comentario c LEFT JOIN comentario_estado e ON e.video = c.video AND e.id = c.id
        WHERE c.exclusao = ''
        ORDER BY (c.video <> 'L'), c.id`,
    )
    .all() as ComentarioLido[];
  const porComentario = new Map<string, AplicacaoLida[]>();
  for (const a of b.prepare('SELECT id, video, comentario, codigo, citacao, camada FROM aplicacao WHERE ativa = 1 ORDER BY id').all() as AplicacaoLida[]) {
    if (!ativos.has(a.codigo)) continue;
    const k = `${a.video}:${a.comentario}`;
    const lista = porComentario.get(k);
    if (lista) lista.push(a);
    else porComentario.set(k, [a]);
  }

  const contagens: ContagensQdpx = {
    documentos: comentarios.length, documentosVazios: 0, codigos: 0, aplicacoes: 0, aplicacoesSemTexto: 0, citacoesVazias: 0, citacoesAusentes: 0,
    citacoesPorPartes: 0, citacoesFragmentoCurto: 0, selecoes: 0, selecoesTrecho: 0, selecoesInteiro: 0, codificacoes: 0, guidsGravadosIgnorados: 0,
  };
  const total = comentarios.length;
  o.avancar?.(0, total);

  // ---- documentos: o texto e as seleções, cada uma com os códigos e a menor aplicação de cada um
  const documentos: DocumentoQdpx[] = [];
  const comR17 = new Set<string>();
  comentarios.forEach((c, n) => {
    if (n > 0 && n % PASSO_PROGRESSO === 0) o.avancar?.(n, total);
    const texto = paraLF(String(c.texto)).texto;
    const aplicacoes = porComentario.get(`${c.video}:${c.id}`) ?? [];
    if (texto === '') {
      // sem texto não há trecho: nenhuma seleção (o ATLAS.ti não tem seleção vazia)
      contagens.documentosVazios++;
      contagens.aplicacoesSemTexto += aplicacoes.length;
      documentos.push({ c, texto, selecoes: [] });
      return;
    }
    const totalPontos = pontosAte(texto, texto.length);
    const selecoes = new Map<string, SelecaoQdpx>();
    for (const a of aplicacoes) {
      const t = trechoDaCitacao(texto, a.citacao, totalPontos);
      contagens.aplicacoes++;
      if (t.como === 'vazia') contagens.citacoesVazias++;
      else if (t.como === 'partes') contagens.citacoesPorPartes++;
      else if (t.inteiro) {
        contagens.citacoesAusentes++;
        if (t.como === 'curta') contagens.citacoesFragmentoCurto++;
      }
      const r17 = a.camada === 'r17';
      if (r17) comR17.add(a.codigo);
      const chave = `${t.ini}-${t.fim}`;
      let s = selecoes.get(chave);
      if (!s) selecoes.set(chave, (s = { ini: t.ini, fim: t.fim, codigos: new Map(), todas: new Map() }));
      // as aplicações vêm por id: a primeira de cada código no trecho é a de menor id
      const codigo = r17 ? `r17:${a.codigo}` : a.codigo;
      if (!s.codigos.has(codigo)) s.codigos.set(codigo, Number(a.id));
      const todas = s.todas.get(codigo);
      if (todas) todas.push(Number(a.id));
      else s.todas.set(codigo, [Number(a.id)]);
    }
    const ordenadas = [...selecoes.values()].sort((x, y) => x.ini - y.ini || x.fim - y.fim);
    for (const s of ordenadas) {
      contagens.selecoes++;
      if (s.ini === 0 && s.fim === totalPontos) contagens.selecoesInteiro++;
      else contagens.selecoesTrecho++;
      contagens.codificacoes += s.codigos.size;
    }
    documentos.push({ c, texto, selecoes: ordenadas });
  });

  // ---- códigos: as supercategorias (na ordem do livro) com os seus códigos; depois o pai R17 com as variantes usadas
  const raizes: CodigoQdpx[] = [];
  for (const s of [...new Set(livro.map((c) => c.supercategoria))]) {
    const filhos = livro.filter((c) => c.supercategoria === s).map((c): CodigoQdpx => ({ chave: c.id, nome: c.nome, codificavel: true, filhos: [] }));
    if (s === '') raizes.push(...filhos);
    else raizes.push({ chave: `super:${s}`, nome: s, codificavel: false, filhos });
  }
  const variantes = livro.filter((c) => comR17.has(c.id)).map((c): CodigoQdpx => ({ chave: `r17:${c.id}`, nome: `${c.nome}${SUFIXO_R17}`, codificavel: true, filhos: [] }));
  if (variantes.length) raizes.push({ chave: 'pai-r17', nome: NOME_PAI_R17, codificavel: false, filhos: variantes });
  conferirNomes(raizes);
  const todosOsCodigos: CodigoQdpx[] = [];
  const achatar = (c: CodigoQdpx) => (todosOsCodigos.push(c), c.filhos.forEach(achatar));
  raizes.forEach(achatar);
  contagens.codigos = todosOsCodigos.filter((c) => c.codificavel).length;

  // ---- os GUIDs de todos os objetos, resolvidos de uma vez (únicos; o guardado só onde a tabela deixa)
  const chaves: { tipo: TipoGuid; chave: string }[] = [{ tipo: 'usuario', chave: USUARIO_QDPX }];
  for (const c of todosOsCodigos) chaves.push({ tipo: 'codigo', chave: c.chave });
  for (const d of documentos) {
    chaves.push({ tipo: 'documento', chave: `${d.c.video}:${d.c.id}` });
    for (const s of d.selecoes) {
      chaves.push({ tipo: 'selecao', chave: `trecho:${d.c.video}:${d.c.id}:${s.ini}-${s.fim}` });
      for (const aplicacao of s.codigos.values()) chaves.push({ tipo: 'selecao', chave: `codificacao:${aplicacao}` });
    }
  }
  chaves.push({ tipo: 'nota', chave: 'sistemica' });
  const conjuntos: ConjuntoQdpx[] = [
    ...(['L', 'E'] as const).map((v) => ({ chave: `video:${v}`, nome: `Vídeo: ${ROTULO_VIDEO[v]}`, documentos: documentos.filter((d) => d.c.video === v) })),
    ...(Object.keys(ROTULO_POSICAO) as Posicao[]).map((p) => ({ chave: `posicao:${p}`, nome: `Posição: ${ROTULO_POSICAO[p]}`, documentos: documentos.filter((d) => d.c.posicao === p) })),
    ...(Object.keys(ROTULO_ESTADO) as EstadoRevisao[]).map((e) => ({
      chave: `estado:${e}`, nome: `Estado de revisão: ${ROTULO_ESTADO[e]}`, documentos: documentos.filter((d) => d.c.estado === e),
    })),
  ].filter((s) => s.documentos.length > 0);
  for (const s of conjuntos) chaves.push({ tipo: 'conjunto', chave: s.chave });
  if (variantes.length) chaves.push({ tipo: 'conjunto', chave: 'codigos:r17' });
  chaves.push({ tipo: 'conjunto', chave: 'codigos:sistemica' });
  const guids = resolverGuids(marca.idProjeto, chaves, lerGuidsGravados(b));
  contagens.guidsGravadosIgnorados = guids.ignorados;
  return { marca, documentos, raizes, todosOsCodigos, variantes, conjuntos, guids, contagens };
}

/** Escreve o `project.qde` e os textos de `sources/` de um plano da ida. */
function escreverQdpx(p: PlanoQdpx): ResultadoQdpx {
  const { marca, documentos, raizes, todosOsCodigos, variantes, conjuntos, guids, contagens } = p;
  const guid = (tipo: TipoGuid, chave: string) => guids.de(tipo, chave);
  const usuario = guid('usuario', USUARIO_QDPX);
  const guidDoDocumento = (c: ComentarioLido) => guid('documento', `${c.video}:${c.id}`);

  // ---- o XML
  const x = new EscritorXml();
  x.abrir('Project', [
    ['xmlns', NS_QDPX], ['xmlns:xsi', NS_XSI], ['xsi:schemaLocation', LOCAL_ESQUEMA], ['name', `Sistemica - e${marca.ultimoEvento}`], ['origin', 'Sistemica'],
    ['creatingUserGUID', usuario],
  ]);
  x.abrir('Users').vazio('User', [['guid', usuario], ['name', USUARIO_QDPX]]).fechar();

  x.abrir('CodeBook').abrir('Codes');
  const escreverCodigo = (c: CodigoQdpx) => {
    const a = [['guid', guid('codigo', c.chave)], ['name', c.nome], ['isCodable', c.codificavel ? 'true' : 'false']] as const;
    if (!c.filhos.length) {
      x.vazio('Code', a);
      return;
    }
    x.abrir('Code', a);
    c.filhos.forEach(escreverCodigo);
    x.fechar();
  };
  raizes.forEach(escreverCodigo);
  x.fechar().fechar();

  x.abrir('Sources');
  const fontes: FonteQdpx[] = [];
  for (const d of documentos) {
    const g = guidDoDocumento(d.c);
    fontes.push({ nome: `${g}.txt`, texto: d.texto });
    const a = [['guid', g], ['name', `${ROTULO_VIDEO[d.c.video]} ${d.c.id}`], ['plainTextPath', `internal://${g}.txt`], ['creatingUser', usuario]] as const;
    if (!d.selecoes.length) {
      x.vazio('TextSource', a);
      continue;
    }
    x.abrir('TextSource', a);
    for (const s of d.selecoes) {
      x.abrir('PlainTextSelection', [
        ['guid', guid('selecao', `trecho:${d.c.video}:${d.c.id}:${s.ini}-${s.fim}`)], ['startPosition', s.ini], ['endPosition', s.fim], ['creatingUser', usuario],
      ]);
      for (const [cod, aplicacao] of s.codigos) {
        x.abrir('Coding', [['guid', guid('selecao', `codificacao:${aplicacao}`)], ['creatingUser', usuario]])
          .vazio('CodeRef', [['targetGUID', guid('codigo', cod)]])
          .fechar();
      }
      x.fechar();
    }
    x.fechar();
  }
  x.fechar();

  // ---- a marca: na nota "Sistemica" e, de reserva, na descrição do conjunto de códigos "Sistemica" e na do Project [I13]
  const json = JSON.stringify({ v: VERSAO_MARCA_QDPX, idProjeto: marca.idProjeto, ultimoEvento: marca.ultimoEvento, hashUltimoEvento: marca.hashUltimoEvento });
  x.abrir('Notes')
    .abrir('Note', [['guid', guid('nota', 'sistemica')], ['name', NOME_MARCA_QDPX], ['creatingUser', usuario]])
    .comTexto('PlainTextContent', json)
    .fechar()
    .fechar();

  // ---- conjuntos: de documentos (vídeo, posição, estado; só os que têm membros), o R17 e o "Sistemica"
  x.abrir('Sets');
  for (const s of conjuntos) {
    x.abrir('Set', [['guid', guid('conjunto', s.chave)], ['name', s.nome]]);
    for (const d of s.documentos) x.vazio('MemberSource', [['targetGUID', guidDoDocumento(d.c)]]);
    x.fechar();
  }
  if (variantes.length) {
    x.abrir('Set', [['guid', guid('conjunto', 'codigos:r17')], ['name', NOME_PAI_R17]]);
    for (const v of variantes) x.vazio('MemberCode', [['targetGUID', guid('codigo', v.chave)]]);
    x.fechar();
  }
  x.abrir('Set', [['guid', guid('conjunto', 'codigos:sistemica')], ['name', NOME_MARCA_QDPX]]).comTexto('Description', json);
  for (const c of todosOsCodigos) x.vazio('MemberCode', [['targetGUID', guid('codigo', c.chave)]]);
  x.fechar().fechar();

  // o esquema do REFI-QDA põe a Description do Project depois de Sets (e de Graphs, que não usamos)
  x.comTexto('Description', json);
  x.fechar();
  return { qde: x.texto(), fontes, contagens };
}

// ---------------------------------------------------------------------------------------------------------------------
// O zip e o trabalho

/**
 * O `.qdpx`: `project.qde` e `sources/<GUID>.txt` (UTF-8 sem BOM), comprimidos, com a data `mtime` nas entradas.
 *
 * Uma entrada por vez (Etapa 5): o `addBuffer` do yazl comprime na hora, com um `zlib.deflateRaw` assíncrono por
 * entrada, e cada um tem a sua memória nativa (uns 256 KiB) e roda no pool da libuv, que é do processo inteiro. Com as
 * 4.336 entradas do projeto grande postas de uma vez, o processo pedia quase 1 GiB de memória nativa em um ou dois
 * segundos e ocupava o pool e os núcleos; no Windows de 2 núcleos do CI, o processo inteiro parava (o laço do principal,
 * de 0,7 a 2,4 s). Agora a entrada
 * seguinte só entra depois que a anterior saiu comprimida (o yazl escreve uma entrada só depois de comprimida, na ordem,
 * e nada antes disso): uma compressão por vez, e o arquivo é o mesmo, byte a byte.
 */
export async function zipQdpx(r: ResultadoQdpx, mtime: Date): Promise<Uint8Array> {
  const zip = new yazl.ZipFile();
  const partes: Buffer[] = [];
  let saiu: (() => void) | null = null;
  zip.outputStream.on('data', (p: Buffer) => {
    partes.push(p);
    saiu?.();
  });
  const fim = new Promise<void>((resolver, rejeitar) => {
    zip.outputStream.once('end', resolver);
    zip.outputStream.once('error', rejeitar);
  });
  const entradas: [string, string][] = [['project.qde', r.qde], ...r.fontes.map((f): [string, string] => [`${PASTA_FONTES}/${f.nome}`, f.texto])];
  for (const [nome, texto] of entradas) {
    const escrita = new Promise<void>((resolver) => (saiu = resolver));
    zip.addBuffer(Buffer.from(texto, 'utf8'), nome, { compress: true, mtime });
    await Promise.race([escrita, fim]);
    saiu = null;
  }
  zip.end();
  await fim;
  return Buffer.concat(partes);
}

/**
 * Gera os bytes do `.qdpx` a partir do banco `b` (no app, a cópia instantânea). Progresso em documentos (`(0, total)`, a
 * cada 500 e `(total, total)` depois do zip); o pedido de cancelar é olhado nos mesmos pontos (`ErroCancelado`). Uma
 * recusa (`ErroQdpx`) volta como dado, `{ recusa }`: da thread só atravessam a classe e o código de um erro.
 */
export async function exportarQdpxDoBanco(b: Banco, entrada: unknown, ctx: Pick<CtxTrabalho, 'progresso' | 'cancelado'>): Promise<Uint8Array | { recusa: string }> {
  const e = EntradaQdpxZ.parse(entrada);
  pararSeCancelado(ctx);
  let total = 0;
  let r: ResultadoQdpx;
  try {
    r = montarQdpx(b, lerMarca(b), {
      avancar: (feito, t) => {
        total = t;
        ctx.progresso(feito, t);
        pararSeCancelado(ctx);
      },
    });
  } catch (erro) {
    if (erro instanceof ErroQdpx) return { recusa: erro.message };
    throw erro;
  }
  const bytes = await zipQdpx(r, new Date(e.exportadoEm));
  pararSeCancelado(ctx);
  ctx.progresso(total, total);
  return bytes;
}

/** O trabalho: abre a cópia instantânea da pasta do trabalho só para leitura e gera o `.qdpx`. */
export async function trabalhoExportarQdpx(entrada: unknown, ctx: CtxTrabalho): Promise<Uint8Array | { recusa: string }> {
  const copia = abrirBanco(join(ctx.pastaTemp, NOME_COPIA_QDPX), { somenteLeitura: true });
  try {
    return await exportarQdpxDoBanco(copia, entrada, ctx);
  } finally {
    copia.fechar();
  }
}
