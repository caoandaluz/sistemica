// Canais de exportar (contrato 4, v1.8). `exportar.tabela` grava um xlsx ou um csv a partir da tabela que a interface
// manda (título e rodapé com o recorte); `exportar.grafico` grava um PNG a partir do base64 que a interface manda. A
// interface nunca manda caminho: o `nome` é saneado aqui (regra "Nome de arquivo exportado" do contrato 4) e o destino vem
// de `EscolherDestino` (no app, o diálogo de salvar do principal ou o gancho de teste `SISTEMICA_EXPORTAR_PARA`). Este
// módulo não importa o Electron: a decodificação do PNG (`nativeImage`) entra por `DecodificarPng`.
import { closeSync, existsSync, mkdirSync, openSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import type { CelulaExportada, EntradaExportarGrafico, EntradaExportarTabela, ResultadoExportar } from '../../compartilhado/tipos';
import { campo } from '../../exportar/csv';
import { removerComTentativas, renomearComTentativas } from '../backup/backups';

export type Formato = 'xlsx' | 'csv' | 'png';
export type EntradaTabela = EntradaExportarTabela;
export type EntradaGrafico = EntradaExportarGrafico;

// ---------------------------------------------------------------------------------------------------------------------
// Entrada (zod estrito; contrato 4)

const CelulaZ = z.union([z.string().max(500), z.number(), z.null()]);
/** O `nome` antes do saneamento (que corta em 80 grafemas): até 1.000 caracteres. */
const NomeZ = z.string().max(1000);

export const ExportarTabelaZ = z
  .object({
    nome: NomeZ,
    formato: z.enum(['xlsx', 'csv']),
    titulo: z.string().max(300),
    rodape: z.string().max(300),
    colunas: z.array(z.string().max(200)).max(100),
    linhas: z.array(z.array(CelulaZ).max(100)).max(5000),
  })
  .strict()
  .refine((t) => t.linhas.every((l) => l.length === t.colunas.length), { path: ['linhas'], message: 'linha com número de células diferente das colunas' })
  // o z.number() do zod 4 já recusa NaN e infinito; a conferência fica explícita
  .refine((t) => t.linhas.every((l) => l.every((c) => typeof c !== 'number' || Number.isFinite(c))), { path: ['linhas'] }) satisfies z.ZodType<EntradaTabela>;

/** O `png` só é conferido (tamanho, alfabeto, assinatura) em `prepararPng`, antes de qualquer decodificação. */
export const ExportarGraficoZ = z.object({ nome: NomeZ, png: z.string() }).strict() satisfies z.ZodType<EntradaGrafico>;

// ---------------------------------------------------------------------------------------------------------------------
// Nome do arquivo e da aba (contrato 4, "Nome de arquivo exportado")

const PROIBIDO = /[\\/:*?"<>|\x00-\x1f]/g;
const PROIBIDO_ABA = /[\\/:*?"<>|\x00-\x1f[\]]/g;
/** Com os dígitos sobrescritos `¹²³`, que o Windows também trata como `COM1`… e `LPT1`…. */
const RESERVADO = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/i;
/** O Excel recusa uma aba chamada "History" (sem diferenciar maiúsculas); o ExcelJS lança ao reler. */
const RESERVADO_ABA = /^history$/i;
const PADRAO = 'Sistemica-exportacao';
const PADRAO_ABA = 'Dados';
/** Grafemas do nome do arquivo (antes da extensão). */
export const GRAFEMAS_NOME = 80;
/** Teto em unidades UTF-16 do nome antes da extensão: o NTFS aceita até 255 por nome, e um grafema pode ter muitas. */
export const UNIDADES_NOME = 240;
/** O Excel aceita até 31 caracteres (unidades UTF-16) no nome da aba. */
export const LIMITE_ABA = 31;

const segmentador = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Os primeiros `grafemas` grafemas de `s`, sem passar de `unidades` unidades UTF-16 e sem partir grafema. */
function cortar(s: string, grafemas: number, unidades: number): string {
  let fim = 0;
  let n = 0;
  for (const { segment, index } of segmentador.segment(s)) {
    if (n === grafemas || index + segment.length > unidades) break;
    fim = index + segment.length;
    n++;
  }
  return s.slice(0, fim);
}

/** Nome reservado do Windows, sozinho ou antes do primeiro ponto (`NUL.txt` vale `NUL`). */
function reservado(s: string): boolean {
  const raiz = s.split('.')[0]!.replace(/ +$/, '');
  return RESERVADO.test(raiz);
}

/**
 * O nome do arquivo exportado: troca `[\\/:*?"<>|\x00-\x1f]` por `_`; corta em 80 grafemas (e 240 unidades UTF-16, sem
 * partir grafema); tira pontos e espaços das pontas; põe `_` na frente de nome reservado do Windows; vazio vira
 * `Sistemica-exportacao`; força a extensão do formato (a mesma extensão já no fim, em qualquer caixa, não se repete).
 * Cortar antes de aparar e de pôr o `_` garante que o corte não deixa ponto ou espaço no fim nem cria nome reservado.
 */
export function sanearNome(nome: string, formato: Formato): string {
  let s = cortar(nome.replace(PROIBIDO, '_'), GRAFEMAS_NOME, UNIDADES_NOME);
  s = s.replace(/^[. ]+|[. ]+$/g, '');
  if (reservado(s)) s = `_${s}`;
  if (!s) s = PADRAO;
  const ext = `.${formato}`;
  if (s.toLowerCase().endsWith(ext)) s = s.slice(0, -ext.length);
  return `${s}${ext}`;
}

/**
 * O nome da aba do xlsx: a mesma troca, mais `[` e `]`; corta em 31 (grafemas e unidades UTF-16, sem partir grafema);
 * tira pontos, espaços e apóstrofos das pontas; `_` na frente de nome reservado (o do Windows e "History"), cortando de
 * novo em 31 se o `_` fizer passar; sem extensão; vazio vira `Dados`.
 */
export function nomeAba(nome: string): string {
  let s = cortar(nome.replace(PROIBIDO_ABA, '_'), LIMITE_ABA, LIMITE_ABA);
  s = s.replace(/^['. ]+|['. ]+$/g, '');
  if (reservado(s) || RESERVADO_ABA.test(s)) {
    s = `_${s}`;
    if (s.length > LIMITE_ABA) s = cortar(s, LIMITE_ABA, LIMITE_ABA).replace(/['. ]+$/, '');
  }
  return s || PADRAO_ABA;
}

/** O caminho escolhido no diálogo com a extensão do formato (a que já está, em qualquer caixa, fica). */
export function forcarExtensao(caminho: string, formato: Formato): string {
  return extname(caminho).toLowerCase() === `.${formato}` ? caminho : `${caminho}.${formato}`;
}

/**
 * O destino a partir do caminho escolhido no diálogo: com a extensão forçada. Se a extensão mudou o caminho e o novo já
 * existe, o diálogo não pediu para substituir esse arquivo: pergunta (`perguntarSubstituir`); não substituir é `null`.
 */
export async function destinoDoDialogo(
  escolhido: string,
  formato: Formato,
  perguntarSubstituir: () => Promise<boolean>,
  existe: (caminho: string) => boolean = existsSync,
): Promise<string | null> {
  const destino = forcarExtensao(escolhido, formato);
  if (destino !== escolhido && existe(destino) && !(await perguntarSubstituir())) return null;
  return destino;
}

// ---------------------------------------------------------------------------------------------------------------------
// Destino

/**
 * Onde gravar `nomeArquivo` (já saneado e com a extensão): o caminho escolhido, ou `null` se o diálogo foi fechado sem
 * escolher.
 */
export type EscolherDestino = (nomeArquivo: string, formato: Formato) => Promise<string | null>;

/** Gancho de teste `SISTEMICA_EXPORTAR_PARA` (contrato 4.1): o arquivo vai para `pasta`, com o nome saneado. */
export function destinoNaPasta(pasta: string): EscolherDestino {
  return async (nomeArquivo) => join(pasta, nomeArquivo);
}

/** Filtro do diálogo de salvar por formato. */
export const FILTROS: Record<Formato, { name: string; extensions: string[] }> = {
  xlsx: { name: 'Planilha do Excel', extensions: ['xlsx'] },
  csv: { name: 'Texto separado por ponto e vírgula', extensions: ['csv'] },
  png: { name: 'Imagem PNG', extensions: ['png'] },
};

/**
 * Grava `escrever(parcial)` num `.parcial` ao lado e só então dá o nome final, com novas tentativas em `EPERM`/`EBUSY`
 * (contrato 3.5). Numa falha, tenta apagar o parcial (sem deixar essa limpeza esconder o erro) e relança o erro original.
 */
export async function gravarComParcial(destino: string, escrever: (parcial: string) => void | Promise<void>): Promise<void> {
  mkdirSync(dirname(destino), { recursive: true });
  const parcial = `${destino}.parcial`;
  removerComTentativas(parcial);
  try {
    await escrever(parcial);
    renomearComTentativas(parcial, destino);
  } catch (e) {
    try {
      removerComTentativas(parcial);
    } catch {
      /* a limpeza é o melhor esforço: vale o erro original */
    }
    throw e;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Tabela

const ARIAL: Partial<ExcelJS.Font> = { name: 'Arial', size: 10 };
const TITULO: Partial<ExcelJS.Font> = { name: 'Arial', size: 12, bold: true };
const CABECALHO: Partial<ExcelJS.Font> = { name: 'Arial', size: 10, bold: true };
const RODAPE: Partial<ExcelJS.Font> = { name: 'Arial', size: 9, italic: true };
const FUNDO_CABECALHO: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8E6DF' } };

/**
 * xlsx: título (linha 1), cabeçalho (linha 2), as linhas e o rodapé (última linha). Toda célula é texto ou número, nunca
 * `{ formula }`, com o texto intacto, sem apóstrofo (decisão da Etapa 0, `docs/decisoes/xlsx.md`): o ExcelJS só trata
 * como fórmula um objeto `{ formula }`. Célula vazia (`null` ou `''`) não é gravada.
 */
async function gravarXlsx(arquivo: string, t: EntradaTabela): Promise<void> {
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: arquivo, useStyles: true, useSharedStrings: true });
  const ws = wb.addWorksheet(nomeAba(t.nome), { views: [{ state: 'frozen', xSplit: 0, ySplit: 2 }] });
  ws.columns = t.colunas.map(() => ({ width: 18 }));
  let n = 0;
  const linha = (valores: CelulaExportada[], fonte: Partial<ExcelJS.Font>, cabecalho = false) => {
    const r = ws.getRow(++n);
    valores.forEach((v, j) => {
      if (v === null || v === '') return;
      const c = r.getCell(j + 1);
      c.value = v; // string ou number: nunca { formula }
      c.font = fonte;
      if (cabecalho) {
        c.fill = FUNDO_CABECALHO;
        c.alignment = { wrapText: true, vertical: 'middle' };
      } else if (fonte === ARIAL) c.alignment = { wrapText: true, vertical: 'top' };
    });
    r.commit();
  };
  linha([t.titulo], TITULO);
  linha(t.colunas, CABECALHO, true);
  for (const l of t.linhas) linha(l, ARIAL);
  linha([t.rodape], RODAPE);
  ws.commit();
  await wb.commit();
}

/**
 * csv: UTF-8 com BOM, separador `;`, linhas em CRLF, e o apóstrofo de `PERIGOSO` (`src/exportar/csv.ts`) em toda célula
 * de texto: título, cabeçalhos, linhas e rodapé.
 */
function gravarCsv(arquivo: string, t: EntradaTabela): void {
  // linha a linha: no limite do contrato (5.000 × 100 células de 500 caracteres) o texto inteiro passaria de 250 milhões
  // de caracteres numa cadeia só
  const fd = openSync(arquivo, 'w');
  try {
    writeSync(fd, '﻿', null, 'utf8');
    const escrever = (l: CelulaExportada[]) => writeSync(fd, `${l.map((v) => campo(v, ';', true)).join(';')}\r\n`, null, 'utf8');
    escrever([t.titulo]);
    escrever(t.colunas);
    for (const l of t.linhas) escrever(l);
    escrever([t.rodape]);
  } finally {
    closeSync(fd);
  }
}

/** Grava a tabela em `destino`, no formato pedido. */
export async function gravarTabela(destino: string, t: EntradaTabela): Promise<void> {
  await gravarComParcial(destino, (parcial) => (t.formato === 'xlsx' ? gravarXlsx(parcial, t) : gravarCsv(parcial, t)));
}

/** `exportar.tabela`: saneia o nome, pede o destino e grava. `{ erro: 'cancelado' }` se o diálogo foi fechado. */
export async function exportarTabela(t: EntradaTabela, escolher: EscolherDestino): Promise<ResultadoExportar> {
  const destino = await escolher(sanearNome(t.nome, t.formato), t.formato);
  if (!destino) return { erro: 'cancelado' };
  await gravarTabela(destino, t);
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------------------------------
// Gráfico

/** O que o principal usa de `NativeImage`. */
export type ImagemDecodificada = { isEmpty(): boolean; getSize(): { width: number; height: number }; toPNG(): Buffer };
/** No app, `(b) => nativeImage.createFromBuffer(b)`. */
export type DecodificarPng = (bytes: Buffer) => ImagemDecodificada;

/** Caracteres do base64 do `png`, conferidos antes de decodificar. */
export const LIMITE_PNG = 8_000_000;
/** Pixels por lado. */
export const LADO_PNG = 8000;
const ASSINATURA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

export const MENSAGENS_GRAFICO = {
  grande: 'A imagem do gráfico é grande demais para exportar.',
  formato: 'A imagem do gráfico não veio no formato esperado.',
  naoPng: 'A imagem do gráfico não é um PNG válido.',
  lados: `A imagem do gráfico passa de ${LADO_PNG.toLocaleString('pt-BR')} px num dos lados.`,
} as const;

/**
 * Confere e regrava o PNG: até `LIMITE_PNG` caracteres e alfabeto base64 estrito (sem prefixo `data:`, sem espaço,
 * com o preenchimento certo), conferidos antes de decodificar; os bytes começam com a assinatura PNG e o IHDR, com cada
 * lado até 8.000 px (lido do IHDR, antes de decodificar a imagem); a imagem decodificada não pode ser vazia e também tem
 * cada lado até 8.000 px; os bytes devolvidos são os de `toPNG()`, nunca os recebidos.
 */
export function prepararPng(b64: string, decodificar: DecodificarPng): { bytes: Buffer } | { erro: string } {
  if (b64.length > LIMITE_PNG) return { erro: MENSAGENS_GRAFICO.grande };
  if (b64.length % 4 !== 0 || !BASE64.test(b64)) return { erro: MENSAGENS_GRAFICO.formato };
  const bytes = Buffer.from(b64, 'base64');
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(ASSINATURA_PNG) || bytes.toString('latin1', 12, 16) !== 'IHDR') {
    return { erro: MENSAGENS_GRAFICO.naoPng };
  }
  const largura = bytes.readUInt32BE(16);
  const altura = bytes.readUInt32BE(20);
  if (largura === 0 || altura === 0) return { erro: MENSAGENS_GRAFICO.naoPng };
  if (largura > LADO_PNG || altura > LADO_PNG) return { erro: MENSAGENS_GRAFICO.lados };
  let imagem: ImagemDecodificada;
  try {
    imagem = decodificar(bytes);
  } catch {
    return { erro: MENSAGENS_GRAFICO.naoPng };
  }
  if (imagem.isEmpty()) return { erro: MENSAGENS_GRAFICO.naoPng };
  const { width, height } = imagem.getSize();
  if (width > LADO_PNG || height > LADO_PNG) return { erro: MENSAGENS_GRAFICO.lados };
  if (width < 1 || height < 1) return { erro: MENSAGENS_GRAFICO.naoPng };
  const regravado = imagem.toPNG();
  if (regravado.length === 0) return { erro: MENSAGENS_GRAFICO.naoPng };
  return { bytes: regravado };
}

/**
 * `exportar.grafico`: confere e regrava o PNG (recusa antes de abrir o diálogo), saneia o nome, pede o destino e grava.
 * `{ erro: 'cancelado' }` se o diálogo foi fechado.
 */
export async function exportarGrafico(g: EntradaGrafico, escolher: EscolherDestino, decodificar: DecodificarPng): Promise<ResultadoExportar> {
  const png = prepararPng(g.png, decodificar);
  if ('erro' in png) return png;
  const destino = await escolher(sanearNome(g.nome, 'png'), 'png');
  if (!destino) return { erro: 'cancelado' };
  await gravarComParcial(destino, (parcial) => writeFileSync(parcial, png.bytes));
  return { ok: true };
}
