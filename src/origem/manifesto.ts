import { createHash, randomUUID } from 'node:crypto';
import { closeSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { estatisticas } from './estatisticas';
import { lerMestre } from './mestre';

// Esquema do contrato 1.1 (docs/contratos.md).
export const Manifesto = z
  .object({
    formato: z.literal(1),
    idProjeto: z.string().regex(/^[a-z0-9-]{8,64}$/),
    criadoEm: z.string().datetime(),
    videos: z.object({ L: z.object({ idYoutube: z.literal('eQu9JgSWQkQ') }), E: z.object({ idYoutube: z.literal('uZIhM5ARXNs') }) }),
    origem: z.record(z.string(), z.object({ sha256: z.string().regex(/^[0-9a-f]{64}$/), bytes: z.number().int().nonnegative() })),
    midia: z.record(
      z.enum(['L', 'E']),
      z.object({ arquivo: z.string(), bytes: z.number().int().positive(), sha256: z.string().regex(/^[0-9a-f]{64}$/) }),
    ),
    numeros: z.object({
      comentarios: z.number().int(),
      aplicacoes: z.number().int(),
      paresDistintos: z.number().int(),
      segmentos: z.object({ L: z.number().int(), E: z.number().int() }),
    }),
  })
  .strict();

export type Manifesto = z.infer<typeof Manifesto>;

export function sha256DoArquivo(arquivo: string): string {
  const hash = createHash('sha256');
  const buffer = Buffer.allocUnsafe(1 << 20);
  const fd = openSync(arquivo, 'r');
  try {
    for (;;) {
      const lidos = readSync(fd, buffer, 0, buffer.length, null);
      if (lidos === 0) break;
      hash.update(buffer.subarray(0, lidos));
    }
  } finally {
    closeSync(fd);
  }
  return hash.digest('hex');
}

function contarSegmentos(arquivo: string): number {
  const lista: unknown = JSON.parse(readFileSync(arquivo, 'utf8'));
  if (!Array.isArray(lista)) throw new Error(`${arquivo}: esperava uma lista de segmentos`);
  return lista.length;
}

/**
 * Calcula o manifesto de uma pasta de projeto (a pasta que contém `origem/` e `midia/`).
 * Hash e tamanho de cada arquivo direto de `origem/` e dos vídeos `midia/video-L.mp4` e `video-E.mp4`.
 */
export function calcularManifesto(pastaProjeto: string, opcoes: { idProjeto?: string; criadoEm?: string } = {}): Manifesto {
  const pastaOrigem = path.join(pastaProjeto, 'origem');
  const origem: Manifesto['origem'] = {};
  for (const nome of readdirSync(pastaOrigem).sort()) {
    const arquivo = path.join(pastaOrigem, nome);
    const info = statSync(arquivo);
    if (!info.isFile()) continue;
    origem[nome] = { sha256: sha256DoArquivo(arquivo), bytes: info.size };
  }

  const midia: Manifesto['midia'] = {} as Manifesto['midia'];
  for (const video of ['L', 'E'] as const) {
    const nome = `video-${video}.mp4`;
    const arquivo = path.join(pastaProjeto, 'midia', nome);
    let tamanho: number;
    try {
      tamanho = statSync(arquivo).size;
    } catch {
      throw new Error(`Vídeo ausente: ${nome}`);
    }
    if (tamanho === 0) throw new Error(`Vídeo vazio: ${nome}`);
    midia[video] = { arquivo: nome, bytes: tamanho, sha256: sha256DoArquivo(arquivo) };
  }

  const e = estatisticas(lerMestre(path.join(pastaOrigem, 'mestre.jsonl')));
  return Manifesto.parse({
    formato: 1,
    idProjeto: opcoes.idProjeto ?? randomUUID(),
    criadoEm: opcoes.criadoEm ?? new Date().toISOString(),
    videos: { L: { idYoutube: 'eQu9JgSWQkQ' }, E: { idYoutube: 'uZIhM5ARXNs' } },
    origem,
    midia,
    numeros: {
      comentarios: e.comentarios,
      aplicacoes: e.aplicacoes,
      paresDistintos: e.paresDistintos,
      segmentos: {
        L: contarSegmentos(path.join(pastaOrigem, 'transcricao-L.json')),
        E: contarSegmentos(path.join(pastaOrigem, 'transcricao-E.json')),
      },
    },
  });
}
