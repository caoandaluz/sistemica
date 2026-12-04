// Voltas sintéticas do ATLAS.ti para os testes da importação do QDPX (Tarefa 9): o `ida-ficticio.qdpx` da Tarefa 8
// (fictício) mexido por script, como o ATLAS.ti faria (acrescentar, retirar, renomear, código novo, memo, documento
// sumido, texto trocado...). O `project.qde` da ida sai do montador do programa com indentação de 2 espaços e um
// elemento por linha, então as mexidas trabalham por linha. Sem dados da pesquisa.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guidCalculado, type TipoGuid } from '../../src/exportar/guid';
import { paraLF, pontosAte } from '../../src/exportar/qdpx';
import { lerZip } from '../../src/main/importar/zip-seguro';
import { ID_PROJETO_QDPX } from './fazer-qdpx';
import { zipNaMemoria } from './zip-hostil';

const AQUI = dirname(fileURLToPath(import.meta.url));
/** O fixture da ida (Tarefa 8). */
export const IDA_FICTICIO = join(AQUI, '..', 'fixtures', 'qdpx', 'ida-ficticio.qdpx');
/** Os fixtures da volta real do ATLAS.ti (o roteiro do Step 5); os testes que os usam pulam sem eles. */
export const VOLTA_SEM_MUDANCA = join(AQUI, '..', 'fixtures', 'qdpx', 'volta-sem-mudanca.qdpx');
export const VOLTA_COM_MUDANCAS = join(AQUI, '..', 'fixtures', 'qdpx', 'volta-com-mudancas.qdpx');

/** O GUID da ida (maiúsculas, sem chaves, como no arquivo) de (tipo, chave) no projeto fictício do QDPX. */
export const G = (tipo: TipoGuid, chave: string): string => guidCalculado(ID_PROJETO_QDPX, tipo, chave).toUpperCase();
/** Um GUID novo, como o ATLAS.ti criaria (maiúsculas), determinístico pelo `n`. */
export const guidNovo = (n: number): string => guidCalculado('atlas-ti-de-teste', 'selecao', String(n)).toUpperCase();
/** O usuário "Sistemica" da ida. */
export const USUARIO_IDA = G('usuario', 'Sistemica');

/** O trecho (em pontos de código do texto do documento) da primeira ocorrência de `pedaco` no texto `texto` do comentário. */
export function trechoDe(texto: string, pedaco: string): { ini: number; fim: number } {
  const lf = paraLF(texto).texto;
  const i = lf.indexOf(pedaco);
  if (i < 0) throw new Error('pedaço não está no texto');
  const ini = pontosAte(lf, i);
  return { ini, fim: ini + pontosAte(pedaco, pedaco.length) };
}

/** Uma `PlainTextSelection` com as `Coding` dadas (cada uma: o GUID da codificação, o do código e o do usuário). */
export function selecaoXml(guid: string, ini: number, fim: number, codificacoes: { guid: string; codigo: string; usuario?: string }[], extra = ''): string[] {
  if (!codificacoes.length) return [`<PlainTextSelection guid="${guid}" startPosition="${ini}" endPosition="${fim}"${extra}/>`];
  return [
    `<PlainTextSelection guid="${guid}" startPosition="${ini}" endPosition="${fim}"${extra}>`,
    ...codificacoes.flatMap((c) => codificacaoXml(c.guid, c.codigo, c.usuario).map((l) => `  ${l}`)),
    '</PlainTextSelection>',
  ];
}
/** Uma `Coding` com o `CodeRef`. */
export function codificacaoXml(guid: string, codigo: string, usuario = USUARIO_IDA): string[] {
  return [`<Coding guid="${guid}" creatingUser="${usuario}">`, `  <CodeRef targetGUID="${codigo}"/>`, '</Coding>'];
}

/** O `.qdpx` da ida aberto na memória, para mexer como o ATLAS.ti faria e zipar de novo. */
export class VoltaQdpx {
  private constructor(readonly entradas: Map<string, Buffer>) {}

  /** A ida (ou outros bytes de um `.qdpx`) aberta: as entradas com o nome original. */
  static async de(bytes: Buffer = readFileSync(IDA_FICTICIO)): Promise<VoltaQdpx> {
    return new VoltaQdpx(await lerZip(bytes, { entradas: 20_000, porArquivo: 64 * 1024 * 1024, total: 512 * 1024 * 1024 }));
  }

  get qde(): string {
    return this.entradas.get('project.qde')!.toString('utf8');
  }
  set qde(s: string) {
    this.entradas.set('project.qde', Buffer.from(s, 'utf8'));
  }
  private get linhas(): string[] {
    return this.qde.split('\n');
  }
  private set linhas(ls: string[]) {
    this.qde = ls.join('\n');
  }

  /** Troca a primeira ocorrência (ou todas, com uma expressão global); lança se não achar. */
  trocar(de: string | RegExp, para: string): this {
    const antes = this.qde;
    const depois = typeof de === 'string' ? antes.replace(de, () => para) : antes.replace(de, para);
    if (depois === antes) throw new Error(`nada a trocar: ${String(de)}`);
    this.qde = depois;
    return this;
  }

  /** A linha (índice) que abre o elemento `nome` com o `guid`. */
  private abre(nome: string, guid: string): number {
    const i = this.linhas.findIndex((l) => l.trimStart().startsWith(`<${nome} guid="${guid}"`));
    if (i < 0) throw new Error(`elemento ${nome} ${guid} não está no arquivo`);
    return i;
  }
  /** A faixa de linhas [ini, fim] do elemento `nome` com o `guid` (com o que tem dentro). */
  private faixa(nome: string, guid: string): [number, number] {
    const ls = this.linhas;
    const i = this.abre(nome, guid);
    if (ls[i]!.trimEnd().endsWith('/>')) return [i, i];
    const recuo = ls[i]!.length - ls[i]!.trimStart().length;
    const fecha = `${' '.repeat(recuo)}</${nome}>`;
    const j = ls.findIndex((l, k) => k > i && l === fecha);
    if (j < 0) throw new Error(`fim de ${nome} não achado`);
    return [i, j];
  }

  /** Tira o elemento (com o que tem dentro). */
  remover(nome: string, guid: string): this {
    const ls = this.linhas;
    const [i, j] = this.faixa(nome, guid);
    ls.splice(i, j - i + 1);
    this.linhas = ls;
    return this;
  }

  /** As linhas do elemento (com o que tem dentro), sem o recuo. */
  elemento(nome: string, guid: string): string[] {
    const ls = this.linhas;
    const [i, j] = this.faixa(nome, guid);
    const recuo = ls[i]!.length - ls[i]!.trimStart().length;
    return ls.slice(i, j + 1).map((l) => l.slice(recuo));
  }

  /** Põe `filhas` (sem recuo) dentro do elemento, no fim (um elemento vazio `<x/>` vira `<x>…</x>`). */
  dentro(nome: string, guid: string, filhas: string[]): this {
    const ls = this.linhas;
    const [i, j] = this.faixa(nome, guid);
    const recuo = ' '.repeat(ls[i]!.length - ls[i]!.trimStart().length);
    const novas = filhas.map((l) => `${recuo}  ${l}`);
    if (i === j) ls.splice(i, 1, ls[i]!.replace(/\s*\/>\s*$/, '>'), ...novas, `${recuo}</${nome}>`);
    else ls.splice(j, 0, ...novas);
    this.linhas = ls;
    return this;
  }

  /** Põe `irmas` (sem recuo) logo depois do elemento, no mesmo nível. */
  depois(nome: string, guid: string, irmas: string[]): this {
    const ls = this.linhas;
    const [i, j] = this.faixa(nome, guid);
    const recuo = ' '.repeat(ls[i]!.length - ls[i]!.trimStart().length);
    ls.splice(j + 1, 0, ...irmas.map((l) => `${recuo}${l}`));
    this.linhas = ls;
    return this;
  }

  /** Põe `linhas` (sem recuo) logo antes da linha que fecha a seção (`</Codes>`, `</Users>`, `</Sets>`...). */
  naSecao(fecha: string, linhas: string[]): this {
    const ls = this.linhas;
    const j = ls.findIndex((l) => l.trim() === `</${fecha}>`);
    if (j < 0) throw new Error(`seção ${fecha} não está no arquivo`);
    const recuo = ' '.repeat(ls[j]!.length - ls[j]!.trimStart().length);
    ls.splice(j, 0, ...linhas.map((l) => `${recuo}  ${l}`));
    this.linhas = ls;
    return this;
  }

  /** Troca um atributo na linha que abre o elemento `nome` com o `guid`. */
  atributo(nome: string, guid: string, atributo: string, valor: string): this {
    const ls = this.linhas;
    const i = this.abre(nome, guid);
    const re = new RegExp(`\\s${atributo}="[^"]*"`);
    ls[i] = re.test(ls[i]!) ? ls[i]!.replace(re, ` ${atributo}="${valor}"`) : ls[i]!.replace(/(\/?>)\s*$/, ` ${atributo}="${valor}"$1`);
    this.linhas = ls;
    return this;
  }

  /** O nome da entrada do `.txt` de um documento (pelo GUID do documento, como a ida grava). */
  static fonte(guidDoc: string): string {
    return `sources/${guidDoc}.txt`;
  }
  texto(guidDoc: string): string {
    return this.entradas.get(VoltaQdpx.fonte(guidDoc))!.toString('utf8');
  }
  mudarTexto(guidDoc: string, texto: string | Buffer): this {
    this.entradas.set(VoltaQdpx.fonte(guidDoc), Buffer.isBuffer(texto) ? texto : Buffer.from(texto, 'utf8'));
    return this;
  }

  /** O zip, com as entradas na ordem em que estão (mais as `extras`). */
  bytes(extras: { nome: string; dados: Buffer | string; comprimir?: boolean }[] = []): Promise<Buffer> {
    return zipNaMemoria([...[...this.entradas].map(([nome, dados]) => ({ nome, dados })), ...extras]);
  }
}
