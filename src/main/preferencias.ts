// Preferências do aplicativo (contrato 2.4), fora do banco: `<userData>/preferencias.json`, validadas por zod,
// gravadas por arquivo provisório + rename. Arquivo ilegível (JSON quebrado ou fora do esquema) vira o padrão e o
// original fica como `.invalido` (ou `.invalido-<data>`, se já houver um). Erro de leitura do disco não é ilegível: sobe.
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import type { ColunaId, FiltroTabela, Preferencias } from '../compartilhado/tipos';
import { sincronizarPasta } from './db/abrir';

const COLUNAS = [
  'video', 'id', 'tipo', 'autor', 'data', 'curtidas', 'texto', 'codigos', 'posicao', 'ironia',
  'estado', 'comentarioRapido', 'atores', 'origem', 'regras', 'duvida', 'momentos', 'nAnotacoes', 'grupos',
] as const satisfies readonly ColunaId[];
// todas as colunas de ColunaId estão na lista (o `satisfies` acima confere o outro lado)
const _todasAsColunas: [Exclude<ColunaId, (typeof COLUNAS)[number]>] extends [never] ? true : never = true;
void _todasAsColunas;

const CondicaoZ = z.discriminatedUnion('tipo', [
  z.object({ coluna: z.enum(COLUNAS), tipo: z.literal('valores'), valores: z.array(z.string()) }).strict(),
  z.object({ coluna: z.enum(COLUNAS), tipo: z.literal('contem'), texto: z.string() }).strict(),
]);

const FiltroTabelaZ = z.object({ modo: z.enum(['e', 'ou']), condicoes: z.array(CondicaoZ) }).strict() satisfies z.ZodType<FiltroTabela>;

export const PreferenciasZ = z
  .object({
    formato: z.literal(1),
    nome: z.string(),
    modoAdministrador: z.boolean(),
    tamanhoFonte: z.enum(['normal', 'grande']),
    tema: z.enum(['claro', 'escuro']),
    ultimoProjeto: z.string().nullable(),
    abertoEm: z.record(z.string(), z.string()),
    filtrosSalvos: z.record(z.string(), z.array(z.object({ nome: z.string(), filtro: FiltroTabelaZ }).strict())),
    // v1.6: arquivo sem o campo continua válido e vale null
    pastaCopias: z.string().min(1).nullable().default(null),
    // v1.9: pasta inicial dos diálogos de salvar das exportações; só exportar.escolherPasta grava; sem o campo, null
    pastaExportacao: z.string().min(1).nullable().default(null),
    // v1.9: minutos do backup periódico, só 15, 30 ou 60 (não há "desligado"); sem o campo, 30
    intervaloBackup: z.union([z.literal(15), z.literal(30), z.literal(60)]).default(30),
  })
  .strict() satisfies z.ZodType<Preferencias>;

function padrao(): Preferencias {
  return { formato: 1, nome: '', modoAdministrador: false, tamanhoFonte: 'normal', tema: 'claro', ultimoProjeto: null, abertoEm: {}, filtrosSalvos: {}, pastaCopias: null, pastaExportacao: null, intervaloBackup: 30 };
}

/** Nome livre para guardar o arquivo ilegível: `.invalido`, ou com data e hora se já houver um (nunca substitui). */
function nomeDoInvalido(arquivo: string): string {
  const simples = `${arquivo}.invalido`;
  if (!existsSync(simples)) return simples;
  const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
  for (let n = 0; ; n++) {
    const nome = `${arquivo}.invalido-${carimbo}${n === 0 ? '' : `-${n}`}`;
    if (!existsSync(nome)) return nome;
  }
}

function guardarInvalido(arquivo: string): void {
  try {
    renameSync(arquivo, nomeDoInvalido(arquivo));
  } catch {
    /* nem renomear deu: segue com o padrão, a próxima gravação substitui o arquivo */
  }
}

/** Espera curta sem devolver o controle (o principal lê as preferências de forma síncrona). */
function pausa(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * Texto do arquivo, ou `null` se ele não existe. Outro erro de leitura (arquivo preso por antivírus ou sincronizador)
 * tenta mais uma vez e então sobe: não é arquivo ilegível, e trocá-lo pelo padrão perderia nome, modo e filtros.
 */
function lerTexto(arquivo: string): string | null {
  for (let tentativa = 0; ; tentativa++) {
    try {
      return readFileSync(arquivo, 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      if (tentativa >= 1) throw e;
      pausa(50);
    }
  }
}

/** Arquivo ausente vira o padrão; JSON quebrado ou fora do esquema vira o padrão e o original fica guardado. */
export function lerPreferencias(arquivo: string): Preferencias {
  const texto = lerTexto(arquivo);
  if (texto === null) return padrao();
  let dados: unknown;
  try {
    dados = JSON.parse(texto.replace(/^﻿/, ''));
  } catch {
    guardarInvalido(arquivo);
    return padrao();
  }
  const r = PreferenciasZ.safeParse(dados);
  if (!r.success) {
    guardarInvalido(arquivo);
    return padrao();
  }
  return r.data;
}

/** Valida e grava: provisório com fsync, depois rename (nunca deixa o arquivo pela metade). */
export function gravarPreferencias(arquivo: string, p: Preferencias): void {
  const valido = PreferenciasZ.parse(p);
  mkdirSync(dirname(arquivo), { recursive: true });
  const provisorio = `${arquivo}.provisorio`;
  const fd = openSync(provisorio, 'w');
  try {
    writeSync(fd, `${JSON.stringify(valido, null, 2)}\n`);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(provisorio, arquivo);
  sincronizarPasta(dirname(arquivo));
}

/** Preferência desconhecida ou valor fora do esquema (a mensagem só tem o nome da preferência). */
export class ErroPreferencia extends Error {}

/**
 * Muda uma preferência, validando o valor; valor fora do esquema é recusado (`ErroPreferencia`) e nada é gravado.
 * Erro de disco sobe como está.
 */
export function mudarPreferencia(arquivo: string, chave: keyof Preferencias, valor: unknown): Preferencias {
  // a pasta de cópias só vem do diálogo do principal (contrato 2.4, v1.6): a interface nunca manda caminho
  if (chave === 'pastaCopias') throw new ErroPreferencia('A pasta de cópias de segurança só pode ser escolhida pelo botão "Escolher…".');
  // a pasta das exportações também (contrato 2.4, v1.9): só pelo canal exportar.escolherPasta
  if (chave === 'pastaExportacao') throw new ErroPreferencia('A pasta das exportações só pode ser escolhida pelo botão "Escolher…".');
  const atual = lerPreferencias(arquivo);
  if (!Object.hasOwn(atual, chave)) throw new ErroPreferencia(`Preferência desconhecida: ${String(chave)}.`);
  const r = PreferenciasZ.safeParse({ ...atual, [chave]: valor });
  if (!r.success) throw new ErroPreferencia(`Valor inválido para ${String(chave)}.`);
  gravarPreferencias(arquivo, r.data);
  return r.data;
}

/** Grava a pasta de cópias de segurança escolhida no diálogo do principal (`backup.escolherPasta`). */
export function gravarPastaCopias(arquivo: string, pasta: string): Preferencias {
  // valida antes de gravar: caminho inválido sobe sem tocar o arquivo
  const p = PreferenciasZ.parse({ ...lerPreferencias(arquivo), pastaCopias: pasta });
  gravarPreferencias(arquivo, p);
  return p;
}

/**
 * Grava a pasta das exportações (`exportar.escolherPasta`, contrato 2.4, v1.9): a escolhida no diálogo do principal, ou
 * `null` para voltar ao padrão (Documentos/Sistemica).
 */
export function gravarPastaExportacao(arquivo: string, pasta: string | null): Preferencias {
  const p = PreferenciasZ.parse({ ...lerPreferencias(arquivo), pastaExportacao: pasta });
  gravarPreferencias(arquivo, p);
  return p;
}
