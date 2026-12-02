// Confere que o texto embutido das decisões de harmonização (src/origem/harmonizacao.ts) não traz nenhum trecho entre
// aspas do arquivo original (decisão D3 da Etapa 4). Uso: `npx tsx scripts/conferir-harmonizacao.ts <original.md>`.
// O original fica fora do repositório. Imprime só duas contagens; nunca o texto de um trecho.
import { readFileSync } from 'node:fs';
import { HARMONIZACAO, HARMONIZACAO_CRITERIO } from '../src/origem/harmonizacao';

const JANELA = 4;

export function normalizar(s: string): string[] {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/**
 * Trechos citados: entre "…", “…”, «…», ‘…’, „…“ e '…' (podem atravessar linhas, até 600 caracteres), entre crases,
 * em itálico (`*…*`, `_…_`) e linhas de citação em bloco (`> …`).
 */
export function trechosEntreAspas(original: string): string[] {
  const padroes = [
    /"([^"]{1,600})"/g,
    /“([^”]{1,600})”/g,
    /«([^»]{1,600})»/g,
    /‘([^’]{1,600})’/g,
    /„([^“”]{1,600})[“”]/g,
    /(?<![\p{L}])'([^'\n]{1,600})'(?![\p{L}])/gu,
    /`([^`\n]{1,600})`/g,
    /(?<![*\p{L}])\*([^*\n]{1,600})\*(?![*\p{L}])/gu,
    /(?<![_\p{L}])_([^_\n]{1,600})_(?![_\p{L}])/gu,
    /^>\s?(.+)$/gm,
  ];
  const saida: string[] = [];
  for (const p of padroes) for (const m of original.matchAll(p)) if (m[1]) saida.push(m[1]);
  return saida;
}

function contem(palavras: string[], trecho: string[]): boolean {
  outer: for (let i = 0; i + trecho.length <= palavras.length; i++) {
    for (let j = 0; j < trecho.length; j++) if (palavras[i + j] !== trecho[j]) continue outer;
    return true;
  }
  return false;
}

export interface Conferencia {
  /** Trechos citados com 4 palavras ou mais. */
  trechos: number;
  /** Sequências de 4 palavras desses trechos que aparecem no texto embutido (tem de ser 0). */
  coincidencias: number;
  /** Trechos citados de 1 a 3 palavras que aparecem inteiros no texto embutido (só informativo: apelidos e rótulos). */
  curtosPresentes: number;
}

export function conferir(original: string, embutido: string): Conferencia {
  const palavras = normalizar(embutido);
  const janelas = new Set<string>();
  for (let i = 0; i + JANELA <= palavras.length; i++) janelas.add(palavras.slice(i, i + JANELA).join(' '));
  let trechos = 0;
  let coincidencias = 0;
  let curtosPresentes = 0;
  for (const t of trechosEntreAspas(original)) {
    const p = normalizar(t);
    if (p.length === 0) continue;
    if (p.length < JANELA) {
      if (contem(palavras, p)) curtosPresentes++;
      continue;
    }
    trechos++;
    for (let i = 0; i + JANELA <= p.length; i++) if (janelas.has(p.slice(i, i + JANELA).join(' '))) coincidencias++;
  }
  return { trechos, coincidencias, curtosPresentes };
}

export function textoEmbutido(): string {
  return [HARMONIZACAO_CRITERIO, ...HARMONIZACAO.flatMap((h) => [h.titulo, h.texto])].join('\n');
}

const arquivo = process.argv[2];
if (arquivo && process.argv[1]?.replace(/\\/g, '/').endsWith('conferir-harmonizacao.ts')) {
  const r = conferir(readFileSync(arquivo, 'utf8'), textoEmbutido());
  console.log(`trechos entre aspas com ${JANELA}+ palavras: ${r.trechos}`);
  console.log(`sequências de ${JANELA} palavras encontradas no texto embutido: ${r.coincidencias}`);
  console.log(`trechos citados de 1 a 3 palavras presentes no texto embutido (informativo): ${r.curtosPresentes}`);
  if (r.coincidencias !== 0) process.exit(1);
}
