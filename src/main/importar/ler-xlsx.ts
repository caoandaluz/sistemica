// Leitor da planilha exportada (contrato 2.8 e 2.9, v1.9) [C3] [I7]. No app, roda num processo isolado (revisão da
// Tarefa 7, Critical: `ler-arquivo.ts`), e devolve as células das abas que a importação usa (Leia primeiro, Comentários,
// Códigos e _sistemica), já pelo normalizador único, e a marca da exportação. O arquivo é entrada não confiável:
// 1. o zip é lido por `lerZip` (tetos nos bytes reais, lista conferida, nenhum XML com DTD); só o XML volta (os binários
//    nem são descompactados), e o UTF-8 é conferido nas partes que a leitura usa;
// 2. o livro e as relações dizem qual parte é cada aba (pelo nome), e onde estão os textos compartilhados e os estilos;
// 3. uma passada em fluxo (SAX, em pedaços de 1 MiB) por cada parte usada para no primeiro teto passado (o tamanho da
//    parte; as linhas, colunas e células; todo elemento aberto; as mesclagens; o texto de cada célula e de cada fórmula;
//    os trechos de cada texto; os textos compartilhados; os formatos, fontes, preenchimentos e bordas dos estilos;
//    referência fora da planilha; nome de XML com prefixo) e **reescreve a parte só com o que a leitura usa**: as células
//    com conteúdo (`row`, `c`, `v`, `f`, `is`/`r`/`t`), os textos (sem formatação nem fonética) e, dos estilos, só os
//    formatos de número. O que fica fora de `sheetData`, os estilos inteiros e tudo o que não é célula nunca chega ao
//    ExcelJS;
// 4. o ExcelJS lê um zip remontado só com essas partes reescritas (o livro e as relações escritos aqui);
// 5. cada célula passa pelo `normalizarCelula` (a decodificação de `_xHHHH_` é a do ExcelJS, uma vez só); as de tipo
//    data (`t="d"`) e de tipo desconhecido viram erro do item (data; valor que não é texto).
// Recusa (teto, zip hostil, sem marca) volta como dado (`{ recusa }`, em português, sem conteúdo do arquivo); XML que não
// se lê é `ErroLeituraXml` e planilha que o ExcelJS não lê é `ErroLeituraXlsx`, com mensagens fixas (do processo isolado
// só atravessam a classe e o código, e o principal os registra em `diario/erros.log`) [I14].
import ExcelJS from 'exceljs';
import { SaxesParser, type SaxesTagPlain } from 'saxes';
import type { MarcaExportacao } from '../../compartilhado/tipos';
import { letraDaColuna } from '../../exportar/modelo';
import { MENSAGEM_OUTRO_PROJETO } from './analisar-entrada';
import { normalizarCelula, type CelulaNormalizada } from './normalizar';
import { conferirUtf8, ehXml, lerZip, RecusaZip, remontarZip, TETOS_XLSX } from './zip-seguro';

/** Um XML do arquivo não é XML bem formado. Mensagem fixa: a do analisador pode citar o conteúdo [I14]. */
export class ErroLeituraXml extends Error {
  override name = 'ErroLeituraXml';
  readonly code = 'EXML';
  constructor() {
    super('Um XML do arquivo não se lê.');
  }
}
/** O ExcelJS não leu a planilha (ou faltam o livro e as relações dele). Mensagem fixa. */
export class ErroLeituraXlsx extends Error {
  override name = 'ErroLeituraXlsx';
  readonly code = 'EXLSX';
  constructor() {
    super('O arquivo não se lê como planilha.');
  }
}

/** As abas que a importação lê, pelo nome com que a exportação as grava (contrato 2.8). */
export const ABAS = { leia: 'Leia primeiro', comentarios: 'Comentários', codigos: 'Códigos', sistemica: '_sistemica' } as const;
type ChaveAba = keyof typeof ABAS;

const MiB = 1024 * 1024;

/**
 * Tetos de cada aba lida (contrato 2.9) [I7]. Linhas: as preenchidas, sem o cabeçalho (as vazias não contam). Leia
 * primeiro e _sistemica: 1.000 linhas, muito acima das ~20 que a exportação grava.
 */
export const TETOS_ABA = {
  linhas: { leia: 1_000, comentarios: 5_000, codigos: 30_000, sistemica: 1_000 } satisfies Record<ChaveAba, number>,
  colunas: 200,
  mesclagens: 1_000,
  /** Uma mesclagem só, em células: acima disto (ou de 200 colunas), é "gigante". */
  celulasPorMesclagem: 10_000,
  /** Unidades UTF-16 numa célula (o limite do Excel). */
  celula: 32_767,
} as const;

/**
 * Tetos da leitura (revisão da Tarefa 7): uma defesa a mais, junto com o processo isolado. Sem eles, um arquivo de poucas
 * centenas de KiB faz o ExcelJS montar gigabytes (estilos com milhões de formatos, milhões de trechos num texto, uma
 * parte enorme virando um texto só). Com eles e a reescrita das partes, o que o ExcelJS recebe é limitado pelas células
 * (cerca de 220 bytes por célula) e pelos textos; o processo isolado tem 1 GiB.
 */
export const TETOS_LEITURA = {
  /** Cada parte usada (as abas lidas, os textos compartilhados, os estilos, o livro e as relações), em bytes. */
  parte: 48 * MiB,
  /** Elementos `<c>` nas abas lidas, somados (também os vazios). */
  celulas: 1_000_000,
  /** Elementos `<row>` nas abas lidas, somados (também os vazios). */
  linhas: 200_000,
  /** Todo elemento aberto nas abas lidas, somados. */
  elementosDasAbas: 5_000_000,
  /** Textos compartilhados (`<si>`). */
  textos: 500_000,
  /** Elementos dentro dos textos compartilhados, somados. */
  elementosDosTextos: 1_000_000,
  /** Elementos dentro de um texto só (compartilhado ou em linha): trechos de texto rico, formatação. */
  elementosPorTexto: 2_000,
  /** Caracteres numa fórmula (o limite do Excel). */
  formula: 8_192,
  /** Formatos de célula (`<xf>`) em cada lista dos estilos (o limite do Excel é 64.000). */
  formatos: 64_000,
  /** Fontes, preenchimentos, bordas, formatos de número e formatos diferenciais, cada um. */
  estilosCada: 4_000,
  /** Todo elemento aberto nos estilos. */
  elementosDosEstilos: 1_000_000,
  /**
   * Caracteres (unidades UTF-16) somados nas células lidas das abas Comentários e Códigos (revisão R1). Um texto
   * compartilhado que muitas células apontam custa uma cópia na leitura, mas o resultado gravado para a thread da análise
   * o leva uma vez por célula: sem este teto, um arquivo de 50 KiB dava um resultado de 1,2 GiB.
   */
  texto: 64_000_000,
  /** As abas e as relações do livro. */
  abasDoLivro: 1_000,
  relacoes: 10_000,
} as const;

const milhar = (n: number) => n.toLocaleString('pt-BR');

/** Os nomes das partes nas recusas (no singular: "<parte> passa de…", "<parte> usa nomes…"). */
const PARTE_TEXTOS = 'A parte dos textos compartilhados';
const PARTE_ESTILOS = 'A parte dos estilos';

/** As recusas da leitura (contrato 2.9): em português, sem conteúdo do arquivo. */
export const MENSAGENS_XLSX = {
  semMarca:
    'O arquivo não tem a marca da exportação do Sistemica (a aba _sistemica e as linhas Projeto, Último evento e Hash do último evento da Leia primeiro). Só a planilha exportada pelo Sistemica pode ser importada.',
  linhas: (aba: string, teto: number) => `A aba ${aba} passa de ${milhar(teto)} linhas preenchidas.`,
  colunas: (aba: string) => `A aba ${aba} passa de ${TETOS_ABA.colunas} colunas.`,
  mesclagens: (aba: string) => `A aba ${aba} passa de ${milhar(TETOS_ABA.mesclagens)} mesclagens.`,
  mesclagemGrande: (aba: string) =>
    `A aba ${aba} tem uma mesclagem grande demais (mais de ${TETOS_ABA.colunas} colunas ou ${milhar(TETOS_ABA.celulasPorMesclagem)} células).`,
  celula: (aba: string, ref: string) => `A aba ${aba} tem uma célula com mais de ${milhar(TETOS_ABA.celula)} caracteres (${ref}).`,
  formula: (aba: string, ref: string) => `A aba ${aba} tem uma fórmula com mais de ${milhar(TETOS_LEITURA.formula)} caracteres (${ref}).`,
  referencia: (aba: string) => `A aba ${aba} tem uma célula fora dos limites de uma planilha.`,
  celulasDemais: `As abas lidas passam de ${milhar(TETOS_LEITURA.celulas)} células. Provavelmente há um intervalo grande de células vazias formatadas: limpe a formatação das linhas e colunas sem dados e salve de novo.`,
  linhasDemais: `As abas lidas passam de ${milhar(TETOS_LEITURA.linhas)} linhas.`,
  elementosDemais: (aba: string) => `A aba ${aba} tem elementos de XML demais para a leitura.`,
  textosDemais: `O arquivo passa de ${milhar(TETOS_LEITURA.textos)} textos.`,
  textoComTrechosDemais: 'O arquivo tem um texto com trechos de formatação demais.',
  estilosDemais: 'Os estilos do arquivo passam dos limites da leitura (formatos de célula, fontes, preenchimentos ou bordas demais).',
  parteGrande: (qual: string) => `${qual} passa de ${milhar(TETOS_LEITURA.parte / MiB)} MiB.`,
  prefixo: (qual: string) =>
    `${qual} usa nomes de XML com prefixo (por exemplo, x:row), que a leitura não reconhece. Abra o arquivo no Excel ou no LibreOffice e salve de novo.`,
  semTexto: (aba: string, ref: string) => `A aba ${aba} usa um texto compartilhado que não está no arquivo (${ref}).`,
  livroDemais: 'O livro do arquivo tem abas ou relações demais.',
  textoDemais: `A planilha tem texto demais para ser lida com segurança: as abas Comentários e Códigos somam mais de ${milhar(TETOS_LEITURA.texto / 1_000_000)} milhões de caracteres.`,
};

/** Uma célula lida: o valor normalizado (nunca vazio) ou o erro (data, fórmula, booleano, célula de erro). */
export type CelulaLida = CelulaNormalizada;
/** Uma linha com alguma célula não vazia: a coluna (1 = A) → a célula. */
export type LinhaLida = { numero: number; celulas: Map<number, CelulaLida> };
/** Uma faixa de células (uma mesclagem), com `de` no canto de cima à esquerda. */
export type Faixa = { de: { col: number; linha: number }; ate: { col: number; linha: number } };
/** As linhas não vazias de uma aba, em ordem (a 1 é o cabeçalho), e as mesclagens dela. */
export type AbaLida = { linhas: LinhaLida[]; mesclas: Faixa[] };
export type PlanilhaLida = {
  marca: MarcaExportacao;
  /** A marca diz que a exportação foi de uma vista filtrada. */
  vista: boolean;
  /** A marca veio da Leia primeiro (a _sistemica faltou ou não conferiu). */
  daReserva: boolean;
  comentarios: AbaLida | null;
  codigos: AbaLida | null;
};

/** O que a passada em fluxo recusa: vira `{ recusa }`. */
class RecusaTeto extends Error {}
const recusar = (m: string): never => {
  throw new RecusaTeto(m);
};

const nomeLocal = (n: string) => n.slice(n.indexOf(':') + 1);
const comPrefixo = (n: string) => n.includes(':');

/**
 * Passa o XML pelo analisador SAX em pedaços de 1 MiB (sem montar o texto inteiro). Um manipulador pode lançar para parar
 * no meio (o resto do arquivo nunca é lido). XML mal formado vira `ErroLeituraXml`.
 */
function percorrer(xml: Buffer, h: { abre?(no: SaxesTagPlain): void; texto?(t: string): void; fecha?(nome: string): void }): void {
  const p = new SaxesParser({ xmlns: false, position: false });
  if (h.abre) p.on('opentag', (no) => h.abre!(no as SaxesTagPlain));
  if (h.texto) p.on('text', (t) => h.texto!(t));
  if (h.fecha) p.on('closetag', (no) => h.fecha!(no.name));
  const dec = new TextDecoder('utf-8');
  const PEDACO = 1 << 20;
  let inicio = xml[0] === 0xef && xml[1] === 0xbb && xml[2] === 0xbf ? 3 : 0;
  try {
    for (; inicio < xml.length; inicio += PEDACO) p.write(dec.decode(xml.subarray(inicio, inicio + PEDACO), { stream: true }));
    p.write(dec.decode());
    p.close();
  } catch (e) {
    if (e instanceof RecusaTeto) throw e;
    throw new ErroLeituraXml();
  }
}

/** `A1` → coluna e linha; `null` fora da planilha (XFD1048576 é a última célula do Excel). */
function referencia(ref: string): { col: number; linha: number } | null {
  const m = /^([A-Z]{1,3})([1-9][0-9]{0,6})$/.exec(ref);
  if (!m) return null;
  let col = 0;
  for (const ch of m[1]!) col = col * 26 + (ch.charCodeAt(0) - 64);
  const linha = Number(m[2]);
  return col <= 16_384 && linha <= 1_048_576 ? { col, linha } : null;
}

/** O ExcelJS decodifica `_xHHHH_` (hexadecimal maiúsculo) no texto de cada `<t>`: cada um vira um caractere. */
const ESCAPE = /_x[0-9A-F]{4}_/g;
const tamanhoLido = (t: string) => t.length - 6 * (t.match(ESCAPE)?.length ?? 0);
/** Texto bruto acima disto já passa do teto mesmo com todos os escapes (7 caracteres viram 1). */
const BRUTO_MAXIMO = 7 * TETOS_ABA.celula;

/** Texto de elemento no XML reescrito: `&`, `<`, `>` e o CR (que a leitura do XML trocaria por LF). */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;');
const escAtr = (s: string) => esc(s).replace(/"/g, '&quot;').replace(/\n/g, '&#10;').replace(/\t/g, '&#9;');
const CABECALHO_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

/** Um texto (compartilhado ou em linha), como o leitor o reescreve: os `<t>` simples e os trechos `<r><t>`, na ordem. */
type Trecho = { rico: boolean; texto: string };
function textoReescrito(trechos: readonly Trecho[]): string {
  return trechos.map((t) => (t.rico ? `<r><t xml:space="preserve">${esc(t.texto)}</t></r>` : `<t xml:space="preserve">${esc(t.texto)}</t>`)).join('');
}

/**
 * Acompanha um texto (`<si>` ou `<is>`): os `<t>` diretos e os de cada `<r>`, sem a fonética (`<rPh>`) nem a formatação;
 * no máximo `elementosPorTexto` elementos dentro dele; o tamanho como o leitor o verá (por `<t>`, depois dos `_xHHHH_`).
 */
class Texto {
  trechos: Trecho[] = [];
  private elementos = 0;
  private emR = false;
  private emT = false;
  private fonetica = 0;
  private atual = '';
  private bruto = 0;
  /** Passou do teto bruto: o texto para de ser guardado (e conta como grande demais). */
  private excedeu = false;
  abre(local: string): void {
    if (++this.elementos > TETOS_LEITURA.elementosPorTexto) recusar(MENSAGENS_XLSX.textoComTrechosDemais);
    if (this.fonetica > 0 || local === 'rPh') {
      if (local === 'rPh' || this.fonetica > 0) this.fonetica++;
      return;
    }
    if (local === 'r') this.emR = true;
    else if (local === 't') {
      this.emT = true;
      this.atual = '';
    }
  }
  texto(t: string): void {
    if (!this.emT || this.fonetica > 0 || this.excedeu) return;
    this.bruto += t.length;
    if (this.bruto > BRUTO_MAXIMO) {
      this.excedeu = true;
      this.atual = '';
      this.trechos = [];
      return;
    }
    this.atual += t;
  }
  fecha(local: string): void {
    if (this.fonetica > 0) {
      this.fonetica--;
      return;
    }
    if (local === 't' && this.emT) {
      this.emT = false;
      if (!this.excedeu) this.trechos.push({ rico: this.emR, texto: this.atual });
      this.atual = '';
    } else if (local === 'r') this.emR = false;
  }
  /** O tamanho como o leitor o verá (por `<t>`, depois dos `_xHHHH_`); acima do teto bruto, infinito. */
  tamanho(): number {
    return this.excedeu ? Infinity : this.trechos.reduce((s, t) => s + tamanhoLido(t.texto), 0);
  }
}

/** Os textos compartilhados reescritos e, para cada índice, se passa de 32.767 caracteres (recusado se uma célula lida o usar). */
type TextosLidos = { xml: Buffer; total: number; grandes: Set<number> };

function passarTextos(xml: Buffer): TextosLidos {
  const saida: string[] = [`${CABECALHO_XML}<sst xmlns="${NS}">`];
  const grandes = new Set<number>();
  let elementos = 0;
  let raiz = true;
  let total = 0;
  let si: Texto | null = null;
  percorrer(xml, {
    abre(no) {
      if (++elementos > TETOS_LEITURA.elementosDosTextos + TETOS_LEITURA.textos + 1) recusar(MENSAGENS_XLSX.textosDemais);
      const local = nomeLocal(no.name);
      if (raiz) {
        raiz = false;
        if (no.name !== 'sst') recusar(MENSAGENS_XLSX.prefixo(PARTE_TEXTOS));
        return;
      }
      if (si) {
        if (comPrefixo(no.name) && (local === 't' || local === 'r')) recusar(MENSAGENS_XLSX.prefixo(PARTE_TEXTOS));
        si.abre(local);
        return;
      }
      if (no.name === 'si') {
        if (++total > TETOS_LEITURA.textos) recusar(MENSAGENS_XLSX.textosDemais);
        si = new Texto();
      } else if (local === 'si') recusar(MENSAGENS_XLSX.prefixo(PARTE_TEXTOS));
    },
    texto(t) {
      si?.texto(t);
    },
    fecha(nome) {
      if (!si) return;
      if (nome !== 'si') {
        si.fecha(nomeLocal(nome));
        return;
      }
      const i = total - 1;
      // o texto grande fica vazio aqui; a célula lida que o usar é recusada, com a aba e o endereço
      if (si.tamanho() > TETOS_ABA.celula) {
        grandes.add(i);
        saida.push('<si><t></t></si>');
      } else saida.push(`<si>${textoReescrito(si.trechos)}</si>`);
      si = null;
    },
  });
  saida.push('</sst>');
  return { xml: Buffer.from(saida.join(''), 'utf8'), total, grandes };
}

/** Os estilos reescritos: só os formatos de número e o de cada formato de célula (o que decide se um número é data). */
function passarEstilos(xml: Buffer): Buffer {
  const contas = new Map<string, number>();
  const formatos: { id: number; codigo: string }[] = [];
  const xfs: number[] = [];
  const pilha: string[] = [];
  let elementos = 0;
  const CADA = new Set(['font', 'fill', 'border', 'numFmt', 'dxf']);
  percorrer(xml, {
    abre(no) {
      if (++elementos > TETOS_LEITURA.elementosDosEstilos) recusar(MENSAGENS_XLSX.estilosDemais);
      if (pilha.length === 0 && no.name !== 'styleSheet') recusar(MENSAGENS_XLSX.prefixo(PARTE_ESTILOS));
      const local = nomeLocal(no.name);
      const pai = pilha.at(-1);
      pilha.push(local);
      if (local === 'xf' && (pai === 'cellXfs' || pai === 'cellStyleXfs')) {
        const n = (contas.get(pai) ?? 0) + 1;
        contas.set(pai, n);
        if (n > TETOS_LEITURA.formatos) recusar(MENSAGENS_XLSX.estilosDemais);
        if (pai === 'cellXfs') {
          const id = Number(no.attributes.numFmtId ?? 0);
          xfs.push(Number.isInteger(id) && id >= 0 && id <= 1_000_000 ? id : 0);
        }
        return;
      }
      if (CADA.has(local) && pilha.length === 3) {
        const n = (contas.get(local) ?? 0) + 1;
        contas.set(local, n);
        if (n > TETOS_LEITURA.estilosCada) recusar(MENSAGENS_XLSX.estilosDemais);
        if (local === 'numFmt' && pai === 'numFmts') {
          const id = Number(no.attributes.numFmtId);
          const codigo = no.attributes.formatCode ?? '';
          if (Number.isInteger(id) && id >= 0 && id <= 1_000_000 && codigo.length <= 1_000) formatos.push({ id, codigo });
        }
      }
    },
    fecha() {
      pilha.pop();
    },
  });
  if (xfs.length === 0) xfs.push(0);
  const numFmts = formatos.length
    ? `<numFmts count="${formatos.length}">${formatos.map((f) => `<numFmt numFmtId="${f.id}" formatCode="${escAtr(f.codigo)}"/>`).join('')}</numFmts>`
    : '';
  return Buffer.from(`${CABECALHO_XML}<styleSheet xmlns="${NS}">${numFmts}<cellXfs count="${xfs.length}">${xfs.map((id) => `<xf numFmtId="${id}"/>`).join('')}</cellXfs></styleSheet>`, 'utf8');
}

/** Tipos de célula (`t`) que o leitor conhece; `d` (data em texto) e os outros viram erro do item. */
const TIPOS = new Set(['s', 'str', 'inlineStr', 'b', 'e', 'n']);
const ELEMENTOS_DA_CELULA = new Set(['sheetData', 'row', 'c', 'v', 'f', 'is', 't', 'r']);

/** Uma aba lida pela passada em fluxo: a parte reescrita, as mesclagens e as células cujo tipo vira erro. */
type AbaPassada = { xml: Buffer; mesclas: Faixa[]; forcados: Map<string, 'data' | 'tipo'> };

/**
 * A passada em fluxo de uma aba [I7]: para no primeiro teto passado (linhas preenchidas, sem o cabeçalho; a maior coluna
 * preenchida; as mesclagens e o tamanho de cada uma; o texto de cada célula, como o leitor o verá; cada fórmula; os
 * trechos de cada texto em linha; e, somados nas abas lidas, as células, as linhas e todo elemento aberto), recusa
 * referência fora da planilha e nome com prefixo, e reescreve a aba só com as células que têm conteúdo.
 */
function passarAba(aba: string, xml: Buffer, tetoLinhas: number, textos: TextosLidos | null, soma: { celulas: number; linhas: number; elementos: number }): AbaPassada {
  const saida: string[] = [`${CABECALHO_XML}<worksheet xmlns="${NS}"><sheetData>`];
  const mesclas: Faixa[] = [];
  const forcados = new Map<string, 'data' | 'tipo'>();
  let raiz = true;
  let emDados = false;
  let linha = 0;
  let col = 0;
  let preenchidas = 0;
  let linhaAberta = false;
  let linhaSaida: string[] = [];
  // a célula em andamento
  let c: { s: string | null; t: string | null; v: string | null; f: { atr: string; texto: string } | null; is: Texto | null } | null = null;
  let em: 'v' | 'f' | null = null;
  // dentro do <is> da célula (os elementos dele vão para o texto)
  let emIs = false;
  let mesclagens = 0;
  const ref = () => `${letraDaColuna(col)}${linha}`;
  percorrer(xml, {
    abre(no) {
      if (++soma.elementos > TETOS_LEITURA.elementosDasAbas) recusar(MENSAGENS_XLSX.elementosDemais(aba));
      const local = nomeLocal(no.name);
      if (raiz) {
        raiz = false;
        if (no.name !== 'worksheet') recusar(MENSAGENS_XLSX.prefixo(`A aba ${aba}`));
        return;
      }
      if (comPrefixo(no.name) && ELEMENTOS_DA_CELULA.has(local) && (emDados || local === 'sheetData')) recusar(MENSAGENS_XLSX.prefixo(`A aba ${aba}`));
      if (emIs && c?.is) {
        c.is.abre(local);
        return;
      }
      if (no.name === 'mergeCell') {
        if (++mesclagens > TETOS_ABA.mesclagens) recusar(MENSAGENS_XLSX.mesclagens(aba));
        const [a, b] = (no.attributes.ref ?? '').split(':');
        const p = referencia(a ?? '');
        const q = b === undefined ? p : referencia(b);
        if (!p || !q) return recusar(MENSAGENS_XLSX.referencia(aba));
        const colunas = Math.abs(q.col - p.col) + 1;
        const linhas = Math.abs(q.linha - p.linha) + 1;
        if (Math.max(p.col, q.col) > TETOS_ABA.colunas || colunas * linhas > TETOS_ABA.celulasPorMesclagem) recusar(MENSAGENS_XLSX.mesclagemGrande(aba));
        mesclas.push({ de: { col: Math.min(p.col, q.col), linha: Math.min(p.linha, q.linha) }, ate: { col: Math.max(p.col, q.col), linha: Math.max(p.linha, q.linha) } });
        return;
      }
      if (no.name === 'sheetData') {
        emDados = true;
        return;
      }
      if (!emDados) return;
      switch (no.name) {
        case 'row': {
          if (++soma.linhas > TETOS_LEITURA.linhas) recusar(MENSAGENS_XLSX.linhasDemais);
          const r = no.attributes.r;
          linha = r === undefined ? linha + 1 : /^[1-9][0-9]{0,6}$/.test(r) ? Number(r) : 0;
          if (linha < 1 || linha > 1_048_576) recusar(MENSAGENS_XLSX.referencia(aba));
          col = 0;
          linhaAberta = true;
          linhaSaida = [];
          break;
        }
        case 'c': {
          if (++soma.celulas > TETOS_LEITURA.celulas) recusar(MENSAGENS_XLSX.celulasDemais);
          const r = no.attributes.r;
          if (r === undefined) col++;
          else col = referencia(r)?.col ?? recusar(MENSAGENS_XLSX.referencia(aba));
          if (col > 16_384) recusar(MENSAGENS_XLSX.referencia(aba));
          const s = no.attributes.s;
          c = { s: s !== undefined && /^[0-9]{1,6}$/.test(s) ? s : null, t: no.attributes.t ?? null, v: null, f: null, is: null };
          break;
        }
        case 'v':
          if (c) {
            em = 'v';
            c.v ??= '';
          }
          break;
        case 'f':
          if (c) {
            em = 'f';
            const a = no.attributes;
            const atr = [
              a.t && /^(shared|array|normal|dataTable)$/.test(a.t) ? ` t="${a.t}"` : '',
              a.si && /^[0-9]{1,7}$/.test(a.si) ? ` si="${a.si}"` : '',
              a.ref && /^[A-Z]{1,3}[1-9][0-9]{0,6}(:[A-Z]{1,3}[1-9][0-9]{0,6})?$/.test(a.ref) ? ` ref="${a.ref}"` : '',
            ].join('');
            c.f ??= { atr, texto: '' };
          }
          break;
        case 'is':
          if (c) {
            c.is = new Texto();
            emIs = true;
          }
          break;
      }
    },
    texto(t) {
      if (!c) return;
      if (emIs && c.is) {
        c.is.texto(t);
        return;
      }
      if (em === 'v') {
        c.v += t;
        if (c.v!.length > TETOS_ABA.celula) recusar(MENSAGENS_XLSX.celula(aba, ref()));
      } else if (em === 'f') {
        c.f!.texto += t;
        if (c.f!.texto.length > TETOS_LEITURA.formula) recusar(MENSAGENS_XLSX.formula(aba, ref()));
      }
    },
    fecha(nome) {
      const local = nomeLocal(nome);
      if (emIs && c?.is && local !== 'is') {
        c.is.fecha(local);
        return;
      }
      switch (local) {
        case 'v':
        case 'f':
          em = null;
          break;
        case 'is':
          emIs = false;
          if (c?.is && c.is.tamanho() > TETOS_ABA.celula) recusar(MENSAGENS_XLSX.celula(aba, ref()));
          break;
        case 'c': {
          const cel = c;
          c = null;
          em = null;
          emIs = false;
          if (!cel || !linhaAberta) break;
          const temValor = cel.f !== null || cel.is !== null || (cel.v !== null && cel.v !== '');
          if (!temValor) break;
          if (col > TETOS_ABA.colunas) recusar(MENSAGENS_XLSX.colunas(aba));
          const endereco = ref();
          let t = cel.t;
          if (t === 's' && cel.f === null) {
            const i = /^[0-9]{1,9}$/.test(cel.v ?? '') ? Number(cel.v) : -1;
            if (!textos || i < 0 || i >= textos.total) recusar(MENSAGENS_XLSX.semTexto(aba, endereco));
            if (textos!.grandes.has(i)) recusar(MENSAGENS_XLSX.celula(aba, endereco));
          }
          if (t !== null && !TIPOS.has(t)) {
            // data em texto (t="d") e tipo desconhecido: o ExcelJS os leria como número; viram erro do item
            forcados.set(`${linha}:${col}`, t === 'd' ? 'data' : 'tipo');
            t = null;
          }
          // texto de resultado sem fórmula vai como texto em linha (o ExcelJS decodificaria as entidades duas vezes)
          let corpo: string;
          if (cel.f) corpo = `<f${cel.f.atr}>${esc(cel.f.texto)}</f>${cel.v !== null ? `<v>${esc(cel.v)}</v>` : ''}`;
          else if (cel.is) {
            t = 'inlineStr';
            corpo = `<is>${textoReescrito(cel.is.trechos)}</is>`;
          } else if (t === 'str') {
            t = 'inlineStr';
            corpo = `<is><t xml:space="preserve">${esc(cel.v ?? '')}</t></is>`;
          } else corpo = `<v>${esc(cel.v ?? '')}</v>`;
          linhaSaida.push(`<c r="${endereco}"${cel.s ? ` s="${cel.s}"` : ''}${t ? ` t="${t}"` : ''}>${corpo}</c>`);
          break;
        }
        case 'row':
          if (!linhaAberta) break;
          linhaAberta = false;
          if (linhaSaida.length === 0) break;
          if (linha > 1 && ++preenchidas > tetoLinhas) recusar(MENSAGENS_XLSX.linhas(aba, tetoLinhas));
          saida.push(`<row r="${linha}">${linhaSaida.join('')}</row>`);
          linhaSaida = [];
          break;
        case 'sheetData':
          emDados = false;
          break;
      }
    },
  });
  saida.push('</sheetData></worksheet>');
  return { xml: Buffer.from(saida.join(''), 'utf8'), mesclas, forcados };
}

type Relacao = { alvo: string; tipo: string };
/** O nome de cada aba → a parte; e as partes dos textos compartilhados e dos estilos, pelo livro e pelas relações dele. */
function partesDoLivro(livro: Buffer, relacoes: Buffer): { abas: Map<string, string>; textos: string | null; estilos: string | null } {
  const porId = new Map<string, Relacao>();
  let textos: string | null = null;
  let estilos: string | null = null;
  percorrer(relacoes, {
    abre(no) {
      if (nomeLocal(no.name) !== 'Relationship') return;
      if (porId.size >= TETOS_LEITURA.relacoes) recusar(MENSAGENS_XLSX.livroDemais);
      const { Id: id, Target: alvo, Type: tipo } = no.attributes;
      if (id === undefined || alvo === undefined) return;
      porId.set(id, { alvo, tipo: tipo ?? '' });
      if (/\/sharedStrings$/.test(tipo ?? '')) textos ??= resolverAlvo(alvo);
      if (/\/styles$/.test(tipo ?? '')) estilos ??= resolverAlvo(alvo);
    },
  });
  const abas = new Map<string, string>();
  let n = 0;
  percorrer(livro, {
    abre(no) {
      if (nomeLocal(no.name) !== 'sheet') return;
      if (++n > TETOS_LEITURA.abasDoLivro) recusar(MENSAGENS_XLSX.livroDemais);
      const nome = no.attributes.name;
      // o atributo da relação vem com prefixo (r:id, ou outro): o nome local é "id"
      const rid = Object.entries(no.attributes).find(([k]) => k.includes(':') && nomeLocal(k) === 'id')?.[1];
      const rel = rid === undefined ? undefined : porId.get(rid);
      if (nome === undefined || rel === undefined) return;
      const chave = nome.normalize('NFC');
      if (!abas.has(chave)) abas.set(chave, resolverAlvo(rel.alvo));
    },
  });
  return { abas, textos, estilos };
}

/** O alvo de uma relação do livro (`worksheets/sheet1.xml` ou `/xl/worksheets/sheet1.xml`) → o nome da parte, em minúsculas. */
function resolverAlvo(alvo: string): string {
  const partes: string[] = alvo.startsWith('/') ? [] : ['xl'];
  for (const p of alvo.replace(/^\/+/, '').split('/')) {
    if (p === '' || p === '.') continue;
    if (p === '..') partes.pop();
    else partes.push(p);
  }
  return partes.join('/').toLowerCase();
}

/** O ExcelJS só monta as células (a parte reescrita já não tem o resto; isto é uma segunda guarda). */
const NOS_IGNORADOS = [
  'sheetPr', 'dimension', 'sheetViews', 'sheetFormatPr', 'cols', 'autoFilter', 'mergeCells', 'rowBreaks', 'hyperlinks', 'pageMargins', 'dataValidations',
  'pageSetup', 'headerFooter', 'printOptions', 'picture', 'drawing', 'sheetProtection', 'tableParts', 'conditionalFormatting', 'extLst',
];

/** O livro e as relações do zip remontado: as abas lidas, com nomes neutros (`s1`…). */
function livroRemontado(n: number): { livro: Buffer; relacoes: Buffer } {
  const nsR = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const folhas = Array.from({ length: n }, (_, i) => `<sheet name="s${i + 1}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('');
  const rels = Array.from({ length: n }, (_, i) => `<Relationship Id="rId${i + 1}" Type="${nsR}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('');
  return {
    livro: Buffer.from(`${CABECALHO_XML}<workbook xmlns="${NS}" xmlns:r="${nsR}"><sheets>${folhas}</sheets></workbook>`),
    relacoes: Buffer.from(`${CABECALHO_XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`),
  };
}

/** As linhas não vazias de uma aba lida pelo ExcelJS, cada célula pelo normalizador (o vazio não entra). */
function lerAba(ws: ExcelJS.Worksheet, passada: AbaPassada, texto?: { soma: number }): AbaLida {
  const linhas: LinhaLida[] = [];
  ws.eachRow({ includeEmpty: false }, (row, numero) => {
    const celulas = new Map<number, CelulaLida>();
    row.eachCell({ includeEmpty: false }, (cell, col) => {
      const forcado = passada.forcados.get(`${numero}:${col}`);
      const v: CelulaLida = forcado ? { erro: forcado } : normalizarCelula(cell.value);
      if ('valor' in v && v.valor === '') return;
      // o texto somado das abas de dados (revisão R1): é o que o resultado da leitura grava, uma vez por célula
      if (texto && 'valor' in v && (texto.soma += v.valor.length) > TETOS_LEITURA.texto) recusar(MENSAGENS_XLSX.textoDemais);
      celulas.set(col, v);
    });
    if (celulas.size > 0) linhas.push({ numero, celulas });
  });
  return { linhas, mesclas: passada.mesclas };
}

const ID_PROJETO = /^[a-z0-9-]{8,64}$/;
const HASH = /^[0-9a-f]{64}$/;
const valorDe = (c: CelulaLida | undefined): string | null => (c && 'valor' in c ? c.valor : null);

/** Chave (coluna A) → valor (coluna B), das linhas de uma aba de pares. */
function pares(aba: AbaLida | null): Map<string, string | null> {
  const m = new Map<string, string | null>();
  for (const l of aba?.linhas ?? []) {
    const k = valorDe(l.celulas.get(1));
    if (k !== null && !m.has(k)) m.set(k, valorDe(l.celulas.get(2)));
  }
  return m;
}

/** A marca, se os três campos conferem com a forma (contrato 2.9); senão, `null`. */
function marcaValida(idProjeto: string | null | undefined, ultimo: string | null | undefined, hash: string | null | undefined): MarcaExportacao | null {
  if (!idProjeto || !ID_PROJETO.test(idProjeto) || !ultimo || !/^[1-9][0-9]{0,14}$/.test(ultimo) || !hash || !HASH.test(hash)) return null;
  return { idProjeto, ultimoEvento: Number(ultimo), hashUltimoEvento: hash };
}

/** Uma parte usada: no máximo `TETOS_LEITURA.parte` bytes, em UTF-8. */
function parteUsada(nome: string, b: Buffer, qual: string): Buffer {
  if (b.length > TETOS_LEITURA.parte) recusar(MENSAGENS_XLSX.parteGrande(qual));
  conferirUtf8(nome, b);
  return b;
}

/**
 * Lê a planilha exportada (contrato 2.9). Devolve as células das abas lidas e a marca (da `_sistemica` ou, sem ela, da
 * Leia primeiro), ou `{ recusa }` (teto, zip hostil, sem marca). `avancar` é chamado entre as fases (progresso e pedido
 * de cancelar). Lança `ErroZip`, `ErroLeituraXml` ou `ErroLeituraXlsx` para o arquivo que não se lê.
 */
export async function lerPlanilhaExportada(
  bytes: Uint8Array,
  avancar: () => void = () => undefined,
  opcoes: { idProjeto?: string } = {},
): Promise<PlanilhaLida | { recusa: string }> {
  let partes: Map<string, Buffer>;
  try {
    // só o XML volta (as abas podem estar em qualquer parte que as relações do livro apontem); os binários (imagens,
    // impressão, macros) nem são descompactados; o UTF-8 é conferido só nas partes que a leitura usa
    partes = await lerZip(bytes, { ...TETOS_XLSX, caixa: 'minusculas', ignorar: (n) => !ehXml(n), utf8: false });
  } catch (e) {
    if (e instanceof RecusaZip) return { recusa: e.message };
    throw e;
  }
  avancar();

  let remontado: Buffer;
  let passadas: { chave: ChaveAba; passada: AbaPassada }[];
  try {
    const livro = partes.get('xl/workbook.xml');
    const relacoes = partes.get('xl/_rels/workbook.xml.rels');
    if (!livro || !relacoes) throw new ErroLeituraXlsx();
    const doLivro = partesDoLivro(parteUsada('xl/workbook.xml', livro, 'O livro'), parteUsada('xl/_rels/workbook.xml.rels', relacoes, 'A parte das relações do livro'));
    // as abas lidas que estão no arquivo, na ordem de ABAS
    const lidas = (Object.keys(ABAS) as ChaveAba[])
      .map((chave) => ({ chave, parte: doLivro.abas.get(ABAS[chave].normalize('NFC')) }))
      .filter((x): x is { chave: ChaveAba; parte: string } => x.parte !== undefined && partes.has(x.parte));
    const parteTextos = doLivro.textos ?? (partes.has('xl/sharedstrings.xml') ? 'xl/sharedstrings.xml' : null);
    const parteEstilos = doLivro.estilos ?? (partes.has('xl/styles.xml') ? 'xl/styles.xml' : null);
    const brutoTextos = parteTextos ? partes.get(parteTextos) : undefined;
    const brutoEstilos = parteEstilos ? partes.get(parteEstilos) : undefined;

    const textos = brutoTextos ? passarTextos(parteUsada(parteTextos!, brutoTextos, PARTE_TEXTOS)) : null;
    const estilos = brutoEstilos ? passarEstilos(parteUsada(parteEstilos!, brutoEstilos, PARTE_ESTILOS)) : null;
    const soma = { celulas: 0, linhas: 0, elementos: 0 };
    passadas = lidas.map(({ chave, parte }) => ({
      chave,
      passada: passarAba(ABAS[chave], parteUsada(parte, partes.get(parte)!, `A aba ${ABAS[chave]}`), TETOS_ABA.linhas[chave], textos, soma),
    }));
    partes.clear();
    avancar();

    // o zip remontado: o livro e as relações escritos aqui, as partes reescritas
    const { livro: livroNovo, relacoes: relacoesNovas } = livroRemontado(passadas.length);
    remontado = await remontarZip([
      ['xl/workbook.xml', livroNovo],
      ['xl/_rels/workbook.xml.rels', relacoesNovas],
      ...(textos ? [['xl/sharedStrings.xml', textos.xml] as const] : []),
      ...(estilos ? [['xl/styles.xml', estilos] as const] : []),
      ...passadas.map(({ passada }, i) => [`xl/worksheets/sheet${i + 1}.xml`, passada.xml] as const),
    ]);
  } catch (e) {
    if (e instanceof RecusaTeto || e instanceof RecusaZip) return { recusa: e.message };
    throw e;
  }
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(remontado as unknown as ExcelJS.Buffer, { ignoreNodes: NOS_IGNORADOS } as unknown as Parameters<typeof wb.xlsx.load>[1]);
  } catch {
    throw new ErroLeituraXlsx();
  }
  const lido: Partial<Record<ChaveAba, AbaLida>> = {};
  const ler = (dados: boolean, texto?: { soma: number }) =>
    passadas.forEach(({ chave, passada }, i) => {
      if ((chave === 'comentarios' || chave === 'codigos') !== dados) return;
      const ws = wb.getWorksheet(`s${i + 1}`);
      if (ws) lido[chave] = lerAba(ws, passada, texto);
    });

  // a marca primeiro (contrato 2.9): da _sistemica; sem ela (ou sem conferir), das linhas da Leia primeiro; sem as duas,
  // recusa. A marca de outro projeto (quando quem lê sabe o projeto aberto) é recusada antes das abas de dados.
  ler(false);
  const s = pares(lido.sistemica ?? null);
  const daSistemica = marcaValida(s.get('idProjeto'), s.get('ultimoEvento'), s.get('hashUltimoEvento'));
  const leia = pares(lido.leia ?? null);
  const daLeia = daSistemica ? null : marcaValida(leia.get('Projeto'), leia.get('Último evento'), leia.get('Hash do último evento'));
  const marca = daSistemica ?? daLeia;
  if (!marca) return { recusa: MENSAGENS_XLSX.semMarca };
  if (opcoes.idProjeto !== undefined && marca.idProjeto !== opcoes.idProjeto) return { recusa: MENSAGEM_OUTRO_PROJETO };
  try {
    ler(true, { soma: 0 });
  } catch (e) {
    if (e instanceof RecusaTeto) return { recusa: e.message };
    throw e;
  }
  avancar();
  return {
    marca,
    vista: daSistemica ? s.get('vista') === 'sim' : leia.has('Vista filtrada'),
    daReserva: !daSistemica,
    comentarios: lido.comentarios ?? null,
    codigos: lido.codigos ?? null,
  };
}
