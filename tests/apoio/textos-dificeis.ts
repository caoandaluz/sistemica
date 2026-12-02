// Textos fictícios difíceis para os campos importáveis da planilha (contrato 2.8 e 2.9, [C3]): comentário rápido,
// anotações e citação de código novo. Têm CR, CRLF, LF, emoji com ZWJ, bandeira, URL, caracteres de controle, metades
// de surrogate sozinhas e começam com os caracteres que o Excel trataria como fórmula. Inventados para teste; nenhum
// vem da pesquisa. Sem `import.meta`: servem também aos testes de ponta a ponta (carregador CommonJS do Playwright).
import type { Alvo } from '../../src/compartilhado/tipos';

export const TEXTOS_DIFICEIS = {
  /** Começa com `=` e tem CRLF no meio. */
  formula: '=1+1\r\nsegunda linha depois de CRLF',
  /** Começa com `@`, tem CR sozinho e uma URL. */
  arroba: '@x olhe https://exemplo.invalid/caminho?a=1&b=2\rdepois do CR',
  /** Emoji com ZWJ (família e astronauta com tom de pele), bandeira e LF. */
  emoji: '👨‍👩‍👧 família e 👨🏽‍🚀 astronauta\n🇧🇷 bandeira na linha de baixo',
  /** Começa com `-` e com `+`, numa anotação de várias linhas. */
  sinais: '-3 contra\n+55 a favor\r\nfim',
  /** Caracteres de controle: U+0001, U+000B, U+001F e U+007F saem no xlsx e no ods; a tabulação fica. */
  controle: 'antes\u0001 meio\u000B tab\tfica\u001F e\u007F fim',
  /** Metades de surrogate sozinhas (viram U+FFFD no xlsx e no ods); o par de verdade fica. */
  surrogate: 'alta \uD800 sozinha, baixa \uDC00 sozinha, par 😀 inteiro',
  /**
   * Escapes `_xHHHH_` literais (revisão da Tarefa 7, Opus M3): o xlsx os grava com `_x005F_` na frente, o leitor do ExcelJS
   * os decodifica uma vez só, e a volta tem de dar o mesmo texto. Fora de `operacoesDificeis` (o SheetJS, que os testes do
   * ods usam, decodifica até no ods).
   */
  escapes: 'literal _x0041_ e _x000D_ e _x005F_ no meio, e _x005F_x0041_ junto',
} as const;

/** As operações que gravam os textos difíceis em três comentários: comentário rápido e anotações. */
export function operacoesDificeis(alvos: readonly [Alvo, Alvo, Alvo]): { descricao: string; operacoes: unknown[] } {
  const [a, b, c] = alvos;
  return {
    descricao: 'Textos difíceis de teste',
    operacoes: [
      { tipo: 'comentario_rapido.mudar', alvo: a, valor: TEXTOS_DIFICEIS.formula },
      { tipo: 'comentario_rapido.mudar', alvo: b, valor: TEXTOS_DIFICEIS.arroba },
      { tipo: 'comentario_rapido.mudar', alvo: c, valor: TEXTOS_DIFICEIS.emoji },
      { tipo: 'anotacao.criar', alvo: a, texto: TEXTOS_DIFICEIS.emoji },
      { tipo: 'anotacao.criar', alvo: a, texto: TEXTOS_DIFICEIS.sinais },
      { tipo: 'anotacao.criar', alvo: b, texto: TEXTOS_DIFICEIS.arroba },
      { tipo: 'anotacao.criar', alvo: c, texto: TEXTOS_DIFICEIS.controle },
      { tipo: 'anotacao.criar', alvo: b, texto: TEXTOS_DIFICEIS.surrogate },
    ],
  };
}

/** Os textos como a planilha os mostra depois da regra única de normalização (contrato 2.9): CRLF e CR viram LF. */
export const emLf = (s: string): string => s.replace(/\r\n?/g, '\n');

/**
 * O texto como o xlsx e o ods o levam (contrato 2.9, Tarefa 3), escrito de novo aqui, sem o código do programa: CRLF e
 * CR viram LF, os controles U+0000 a U+001F (menos tabulação e LF) e U+007F saem, metade de surrogate vira U+FFFD.
 */
export const comoNoXml = (s: string): string =>
  emLf(s)
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '�');
