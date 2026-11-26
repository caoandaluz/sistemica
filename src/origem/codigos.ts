/** Linha do codigos.json (contrato 1.4). */
export type CodigoOrigem = {
  id: string;
  nome: string;
  supercategoria: string;
  ordem: number;
  definicao: string;
  inclui: string;
  naoInclui: string;
};

/**
 * Ordem dos 34 códigos na aba "Livro de códigos" da planilha v1.4
 * ("Analise dos comentarios - Laje e Eduardo - v1.4.xlsx"). Só ids, que não são dado sensível.
 */
export const ORDEM_CODIGOS: readonly string[] = [
  'ESQ', 'AUTOR', 'CRIME', 'ECON', 'FORO', 'GLOB', 'GEO', 'INST', 'BATCULT', 'PUNIR',
  'REGIAO', 'DIR', 'LIB', 'EUA', 'PATRIA', 'MORAL',
  'ELEICAO-VOTO', 'ELEICAO-RES', 'ELEICAO-CAND', 'FRAUDE',
  'PRESO', 'EUROPA', 'ISLA', 'ISR', 'SEG', 'VIOL',
  'REL-FORM', 'REL-POL', 'BEMMAL',
  'APOIO', 'ATAQUE', 'ATAQUE-ID', 'META', 'SEM',
];

const LINHA_CODIGO = /^([A-Z][A-Z0-9-]*)\s+—\s+(.+)$/;

const celulas = (linha: string): string[] =>
  linha.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

/** "3. Eleição (categoria macro)" → "Eleição"; "3a. Caso Bolsonaro" → "Caso Bolsonaro". */
const limparSupercategoria = (titulo: string): string =>
  titulo.replace(/^\d+[a-z]?\.\s*/i, '').replace(/\s*\([^)]*\)\s*$/, '').trim();

/**
 * Lê o livro de códigos (formato do livro real, `Livro de codigos v1.3.md`): seções
 * `### N. Supercategoria` com tabelas cujas linhas são `ID — Nome | Definição | Inclui | Não inclui`
 * (as tabelas de algumas supercategorias têm só Código e Definição; a de posição tem uma coluna a mais,
 * ignorada). Só entram linhas cuja primeira célula é `ID — Nome`, dentro de uma seção `###`.
 *
 * Ordem: se todos os ids são os do livro real, saem na ordem de ORDEM_CODIGOS (a da planilha v1.4);
 * senão (projeto fictício, que usa outros ids) saem na ordem do livro. `ordem` é a posição, de 1 a N.
 */
export function lerCodigos(livroMd: string): CodigoOrigem[] {
  const lidos: Omit<CodigoOrigem, 'ordem'>[] = [];
  let supercategoria: string | null = null;
  for (const linha of livroMd.replace(/^﻿/, '').split(/\r?\n/)) {
    if (/^##\s/.test(linha)) supercategoria = null;
    const titulo = /^###\s+(.+)$/.exec(linha);
    if (titulo) {
      supercategoria = limparSupercategoria(titulo[1]!);
      continue;
    }
    if (supercategoria === null || !linha.trim().startsWith('|')) continue;
    const c = celulas(linha);
    const m = LINHA_CODIGO.exec(c[0] ?? '');
    if (!m) continue;
    lidos.push({
      id: m[1]!,
      nome: m[2]!,
      supercategoria,
      definicao: c[1] ?? '',
      inclui: c[2] ?? '',
      naoInclui: c[3] ?? '',
    });
  }
  const repetido = lidos.find((c, i) => lidos.findIndex((x) => x.id === c.id) !== i);
  if (repetido) throw new Error(`Livro de códigos: código repetido (${repetido.id})`);

  const reais = lidos.length > 0 && lidos.every((c) => ORDEM_CODIGOS.includes(c.id));
  const ordenados = reais
    ? [...lidos].sort((a, b) => ORDEM_CODIGOS.indexOf(a.id) - ORDEM_CODIGOS.indexOf(b.id))
    : lidos;
  return ordenados.map((c, i) => ({ ...c, ordem: i + 1 }));
}
