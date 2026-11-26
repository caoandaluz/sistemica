import { readFileSync } from 'node:fs';
import type { Marca, Segmento, VideoId } from './tipos';

const LINHA = /^\[(\d+):(\d{2}):(\d{2})–(\d+):(\d{2}):(\d{2})\]\s*(.*)$/;
const MARCA_RECUPERADO = '⟦recuperado⟧';
const MARCA_SO_LEGENDA = '⟦só na legenda do YouTube⟧';
const MARCA_LINGUA = /^\[([^\]\d]+)\]/;

function segundos(h: string, m: string, s: string): number {
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

function separarMarcas(resto: string): { texto: string; marcas: Marca[] } {
  const marcas: Marca[] = [];
  let texto = resto.trimStart();
  for (;;) {
    if (texto.startsWith(MARCA_RECUPERADO)) {
      marcas.push('recuperado');
      texto = texto.slice(MARCA_RECUPERADO.length).trimStart();
    } else if (texto.startsWith(MARCA_SO_LEGENDA)) {
      marcas.push('so-legenda');
      texto = texto.slice(MARCA_SO_LEGENDA.length).trimStart();
    } else {
      const lingua = MARCA_LINGUA.exec(texto);
      if (!lingua) break;
      marcas.push(`lingua:${lingua[1]!.trim()}`);
      texto = texto.slice(lingua[0].length).trimStart();
    }
  }
  return { texto: texto.trimEnd(), marcas };
}

/**
 * Lê só as linhas com tempo sob o título "## Transcrição" (até o próximo "## ").
 * Segmentos em segundos; id = posição na seção, a partir de 0.
 */
export function lerTranscricao(caminhoMd: string, _video: VideoId): Segmento[] {
  const linhas = readFileSync(caminhoMd, 'utf8').replace(/^﻿/, '').split(/\r?\n/);
  const inicioSecao = linhas.findIndex((l) => l.trim() === '## Transcrição');
  if (inicioSecao < 0) throw new Error(`Seção "## Transcrição" ausente em ${caminhoMd}`);

  const segmentos: Segmento[] = [];
  for (let i = inicioSecao + 1; i < linhas.length; i++) {
    const linha = linhas[i]!;
    if (linha.startsWith('## ')) break;
    if (linha.trim() === '') continue;
    const m = LINHA.exec(linha);
    if (!m) throw new Error(`Transcrição, linha ${i + 1}: formato de tempo inesperado`);
    const { texto, marcas } = separarMarcas(m[7]!);
    segmentos.push({
      id: segmentos.length,
      inicio: segundos(m[1]!, m[2]!, m[3]!),
      fim: segundos(m[4]!, m[5]!, m[6]!),
      texto,
      marcas,
    });
  }
  return segmentos;
}
