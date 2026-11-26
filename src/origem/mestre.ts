import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { RegistroMestre } from './tipos';

const texto = z.string().nullish().transform((v) => v ?? '');

const Aplicacao = z.object({
  codigo: z.string(),
  citacao: texto,
  fonte: texto,
  regra: texto,
  trecho_video: texto,
});

const Momento = z.object({ tempo: z.string(), texto, base: texto });

// Tolerante: os registros do padrão-especialista não têm momento_video nem duvida
// (em alguns casos duvida é null); campos extras são aceitos e ignorados.
const Registro = z.looseObject({
  video: z.enum(['L', 'E']),
  id: z.string().min(1),
  codigos: z.array(Aplicacao).nullish().transform((v) => v ?? []),
  atores: z.array(z.string()).nullish().transform((v) => v ?? []),
  posicao: texto,
  ironia: texto,
  origem: texto,
  regra_posicao: texto,
  trecho_video_posicao: texto,
  nota: texto,
  momento_video: z.array(Momento).nullish().transform((v) => v ?? []),
  duvida: texto,
  historico: z.array(z.unknown()).nullish().transform((v) => v ?? []),
  origem_registro: texto,
  atores_por_regra: z.record(z.string(), z.string()).nullish().transform((v) => v ?? undefined),
  harmonizacao: z.unknown().optional(),
  extracheck: z.unknown().optional(),
  texto: z.string().nullish().transform((v) => v ?? undefined),
  rodada: z.unknown().optional(),
});

export function lerMestre(caminhoJsonl: string): RegistroMestre[] {
  const linhas = readFileSync(caminhoJsonl, 'utf8').replace(/^﻿/, '').split(/\r?\n/);
  const registros: RegistroMestre[] = [];
  linhas.forEach((linha, i) => {
    if (linha.trim() === '') return;
    let bruto: unknown;
    try {
      bruto = JSON.parse(linha);
    } catch {
      throw new Error(`mestre.jsonl, linha ${i + 1}: JSON inválido`);
    }
    const r = Registro.safeParse(bruto);
    if (!r.success) {
      throw new Error(`mestre.jsonl, linha ${i + 1}: ${r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`);
    }
    registros.push(r.data as RegistroMestre);
  });
  return registros;
}
