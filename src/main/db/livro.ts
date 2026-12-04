// Livro de códigos (contrato 4, v1.9): `livro.regras` (as regras de aplicação do livro do projeto e as decisões de
// harmonização embutidas) e `livro.exemplos` (citações de aplicações do código). `livro.obter` continua em
// `consultas.ts`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { ExemploCodigo, RegraLivro } from '../../compartilhado/tipos';
import { HARMONIZACAO, HARMONIZACAO_CRITERIO } from '../../origem/harmonizacao';
import { lerRegras } from '../../origem/livro-md';
import type { Banco } from './abrir';
import { instrucao } from './aplicar';

/** Quantos exemplos `livro.exemplos` devolve (contrato 4). */
export const LIMITE_EXEMPLOS = 3;

/** Entrada de `livro.exemplos`, zod estrito. */
export const ExemplosZ = z.object({ codigo: z.string().min(1).max(100) }).strict();

/**
 * `livro.regras`: as linhas `| Rn | … |` da tabela "Regras de aplicação" do `origem/livro-de-codigos.md` do projeto
 * (vazia se a tabela não existe), as decisões H1 a H9 (`HARMONIZACAO`) e o critério delas. O livro é da origem, que a
 * abertura confere com o manifesto; se não se lê, lança.
 */
export function regrasDoLivro(pastaProjeto: string): { regras: RegraLivro[]; harmonizacao: RegraLivro[]; criterioHarmonizacao: string } {
  const md = readFileSync(join(pastaProjeto, 'origem', 'livro-de-codigos.md'), 'utf8');
  return {
    regras: lerRegras(md),
    harmonizacao: HARMONIZACAO.map((h) => ({ id: h.id, titulo: h.titulo, texto: h.texto })),
    criterioHarmonizacao: HARMONIZACAO_CRITERIO,
  };
}

/**
 * `livro.exemplos`: até `limite` citações de aplicações ativas do código, as da camada literal antes das R17, cada
 * camada pela ordem do id da aplicação (a ordem do programa: não são exemplos escolhidos pelo livro). Aplicação sem
 * citação não é exemplo, e comentário excluído não dá exemplo (como na contagem de `livro.obter` e nas linhas da Tabela).
 * Código sem aplicações, ou que não existe: lista vazia.
 */
export function exemplosDoCodigo(b: Banco, codigo: string, limite = LIMITE_EXEMPLOS): ExemploCodigo[] {
  const linhas = instrucao(
    b,
    `SELECT a.video, a.comentario, a.citacao, a.camada FROM aplicacao a JOIN comentario c ON c.video = a.video AND c.id = a.comentario
     WHERE a.codigo = ? AND a.ativa = 1 AND a.citacao <> '' AND c.exclusao = ''
     ORDER BY CASE a.camada WHEN 'literal' THEN 0 ELSE 1 END, a.id LIMIT ?`,
  ).all(codigo, limite) as { video: 'L' | 'E'; comentario: string; citacao: string; camada: 'literal' | 'r17' }[];
  return linhas.map((l) => ({ alvo: { video: l.video, id: l.comentario }, citacao: l.citacao, camada: l.camada }));
}
