// Preferências do aplicativo (contrato 2.4), fora do banco: `<userData>/preferencias.json`, validadas por zod,
// gravadas por arquivo provisório + rename. Arquivo ilegível vira o padrão e o original fica como `.invalido`.
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs';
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
  })
  .strict() satisfies z.ZodType<Preferencias>;

function padrao(): Preferencias {
  return { formato: 1, nome: '', modoAdministrador: false, tamanhoFonte: 'normal', tema: 'claro', ultimoProjeto: null, abertoEm: {}, filtrosSalvos: {} };
}

function guardarInvalido(arquivo: string): void {
  try {
    renameSync(arquivo, `${arquivo}.invalido`); // substitui um `.invalido` anterior
  } catch {
    /* nem renomear deu: segue com o padrão, a próxima gravação substitui o arquivo */
  }
}

export function lerPreferencias(arquivo: string): Preferencias {
  let texto: string;
  try {
    texto = readFileSync(arquivo, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') guardarInvalido(arquivo);
    return padrao();
  }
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

/** Muda uma preferência, validando o valor; valor fora do esquema é recusado (exceção) e nada é gravado. */
export function mudarPreferencia(arquivo: string, chave: keyof Preferencias, valor: unknown): Preferencias {
  const atual = lerPreferencias(arquivo);
  if (!Object.hasOwn(atual, chave)) throw new Error(`Preferência desconhecida: ${String(chave)}.`);
  const r = PreferenciasZ.safeParse({ ...atual, [chave]: valor });
  if (!r.success) throw new Error(`Valor inválido para ${String(chave)}.`);
  gravarPreferencias(arquivo, r.data);
  return r.data;
}
