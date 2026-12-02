// Escrita do XML do QDPX (contrato 2.10): um escritor pequeno, determinístico (atributos na ordem dada, indentação de
// dois espaços, só LF), com o escape do XML 1.0. Nos atributos saem escapados `& < > " '` e também a tabulação e as
// quebras (`&#9;`, `&#10;`, `&#13;`), que a normalização de atributos de um leitor trocaria por espaço; no texto de um
// elemento, `& < >` e o CR (`&#13;`), que a normalização de fim de linha trocaria por LF (as aspas ficam como estão:
// a marca em JSON se lê igual no arquivo). Caracteres que o XML 1.0
// não aceita (controles fora tabulação, LF e CR; U+FFFE e U+FFFF) saem; metade de surrogate sem par vira U+FFFD.

/** Metade de surrogate sem par. */
const SURROGATE_SOZINHO = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
/** Fora do XML 1.0: controles (menos tabulação, LF e CR), U+FFFE e U+FFFF. */
const FORA_DO_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

/** O texto só com caracteres que o XML 1.0 aceita. */
export function textoXmlValido(s: string): string {
  return s.replace(SURROGATE_SOZINHO, '\uFFFD').replace(FORA_DO_XML, '');
}

const NO_ATRIBUTO: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;', '\t': '&#9;', '\n': '&#10;', '\r': '&#13;' };
const NO_TEXTO: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\r': '&#13;' };

/** Um valor de atributo escapado (sem as aspas em volta). */
export function escaparAtributo(s: string): string {
  return textoXmlValido(s).replace(/[&<>"'\t\n\r]/g, (c) => NO_ATRIBUTO[c]!);
}

/** O texto de um elemento escapado. */
export function escaparTexto(s: string): string {
  return textoXmlValido(s).replace(/[&<>\r]/g, (c) => NO_TEXTO[c]!);
}

/** Atributos na ordem em que saem; `undefined` não sai. */
export type Atributos = readonly (readonly [string, string | number | undefined])[];

const atributos = (a: Atributos): string =>
  a
    .filter((x): x is readonly [string, string | number] => x[1] !== undefined)
    .map(([nome, v]) => ` ${nome}="${escaparAtributo(String(v))}"`)
    .join('');

/** Escritor de XML: abre e fecha elementos com indentação de dois espaços; `texto()` dá o documento inteiro. */
export class EscritorXml {
  private readonly partes: string[] = ['<?xml version="1.0" encoding="utf-8"?>\n'];
  private readonly abertos: string[] = [];

  private recuo(): string {
    return '  '.repeat(this.abertos.length);
  }

  /** `<nome ...>`, com filhos a seguir (fechado por `fechar()`). */
  abrir(nome: string, a: Atributos = []): this {
    this.partes.push(`${this.recuo()}<${nome}${atributos(a)}>\n`);
    this.abertos.push(nome);
    return this;
  }

  /** `<nome .../>`. */
  vazio(nome: string, a: Atributos = []): this {
    this.partes.push(`${this.recuo()}<${nome}${atributos(a)}/>\n`);
    return this;
  }

  /** `<nome ...>texto</nome>`, com o texto exatamente como veio (escapado). */
  comTexto(nome: string, conteudo: string, a: Atributos = []): this {
    this.partes.push(`${this.recuo()}<${nome}${atributos(a)}>${escaparTexto(conteudo)}</${nome}>\n`);
    return this;
  }

  /** Fecha o último elemento aberto. */
  fechar(): this {
    const nome = this.abertos.pop();
    if (nome === undefined) throw new Error('nenhum elemento aberto');
    this.partes.push(`${this.recuo()}</${nome}>\n`);
    return this;
  }

  /** O documento inteiro (todos os elementos fechados). */
  texto(): string {
    if (this.abertos.length) throw new Error(`elemento sem fechar: ${this.abertos.at(-1)}`);
    return this.partes.join('');
  }
}
