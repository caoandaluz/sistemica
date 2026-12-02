// As regras de aplicação do livro de códigos (contrato 4, `livro.regras`, v1.9): as linhas `| Rn | … |` da tabela
// "Regras de aplicação" do `livro-de-codigos.md` do projeto. Sem a seção (ou sem linhas `Rn` nela), nenhuma regra.
// Sem import de Node nem de Electron.
import type { RegraLivro } from '../compartilhado/tipos';

/** Sem acentos, sem diferença de maiúsculas e com espaços simples, para achar o título da seção. */
const chave = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * O título abre a seção das regras quando começa com "Regras de aplicação" (sem diferenciar maiúsculas nem acentos),
 * depois de tirar o negrito ou o itálico e a numeração (`3.`, `3a.`, `3)`, `3.1`, `3.1.`). "Exceções às regras de
 * aplicação" não abre.
 */
const abreRegras = (titulo: string) =>
  chave(titulo.replace(/^[*_]+|[*_]+$/g, '').replace(/^\d+[a-z]?(?:\.\d+)*(?:[.)]\s*|\s+)/i, '').replace(/^[*_]+/, '')).startsWith('regras de aplicacao');

const TITULO = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const ID_REGRA = /^R\d{1,3}$/;

/** As células de uma linha de tabela markdown: `\|` é uma barra dentro da célula, não uma divisão. */
function celulas(linha: string): string[] {
  const corpo = linha.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  return corpo.split(/(?<!\\)\|/).map((c) => c.replaceAll('\\|', '|').trim());
}

/** O id da regra na primeira célula, tirado o negrito ou o itálico (`**R1**`), ou `null`. */
function idDaRegra(celula: string): string | null {
  const id = celula.replace(/^[*_`]+|[*_`]+$/g, '').trim();
  return ID_REGRA.test(id) ? id : null;
}

/**
 * As regras da seção cujo título (de qualquer nível) começa com "Regras de aplicação" (`abreRegras`), até o próximo
 * título. Cada linha de tabela cuja primeira célula é `Rn` vira uma regra: com três ou mais
 * células, a segunda é o título e as demais, juntas por " | ", o texto; com duas, o título fica vazio e a segunda é o
 * texto. Cabeçalho, separador e outras linhas ficam de fora.
 */
export function lerRegras(md: string): RegraLivro[] {
  const regras: RegraLivro[] = [];
  let naSecao = false;
  for (const linha of md.replace(/^﻿/, '').split(/\r?\n/)) {
    const t = TITULO.exec(linha);
    if (t) {
      naSecao = abreRegras(t[2]!);
      continue;
    }
    if (!naSecao || !linha.trim().startsWith('|')) continue;
    const c = celulas(linha);
    const id = idDaRegra(c[0] ?? '');
    if (!id || c.length < 2) continue;
    if (c.length === 2) regras.push({ id, titulo: '', texto: c[1]! });
    else regras.push({ id, titulo: c[1]!, texto: c.slice(2).join(' | ') });
  }
  return regras;
}
