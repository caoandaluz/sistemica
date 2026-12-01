// Livro de códigos (contrato 4, v1.9): `livro.regras` (as regras do livro do projeto e as decisões de harmonização
// embutidas) e `livro.exemplos` (até 3 citações de aplicações ativas do código, as literais antes, pela ordem do id).
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import type { Operacao } from '../../../src/compartilhado/operacoes';
import { aplicarEvento } from '../../../src/main/db/aplicar';
import { gravarLote } from '../../../src/main/db/eventos';
import { codigosComContagem, linhasTabela } from '../../../src/main/db/consultas';
import { exemplosDoCodigo, regrasDoLivro } from '../../../src/main/db/livro';
import { aplicarLote } from '../../../src/main/db/motor';
import { HARMONIZACAO, HARMONIZACAO_CRITERIO } from '../../../src/origem/harmonizacao';
import { contexto, limparProjetos, novoProjeto, um } from './projeto-teste';

afterAll(limparProjetos);

const L = (id: string) => ({ video: 'L' as const, id });
const adicionar = (id: string, citacao: string): Operacao => ({ tipo: 'codigo.adicionar', alvo: L(id), codigo: 'SEG', citacao, fonte: 'especialista', camada: 'literal' });

describe('regrasDoLivro', () => {
  test('as regras do livro do projeto (R1 a R3 no fictício), H1 a H9 e o critério', () => {
    const { pasta } = novoProjeto();
    const r = regrasDoLivro(pasta);
    expect(r.regras.map((x) => x.id)).toEqual(['R1', 'R2', 'R3']);
    expect(r.regras[0]).toMatchObject({ id: 'R1', titulo: 'Literal primeiro' });
    expect(r.harmonizacao).toEqual(HARMONIZACAO.map((h) => ({ id: h.id, titulo: h.titulo, texto: h.texto })));
    expect(r.harmonizacao.map((h) => h.id)).toEqual(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8', 'H9']);
    expect(r.criterioHarmonizacao).toBe(HARMONIZACAO_CRITERIO);
  });

  test('livro sem a tabela de regras: nenhuma regra, a harmonização continua', () => {
    const { pasta } = novoProjeto();
    writeFileSync(join(pasta, 'origem', 'livro-de-codigos.md'), '# Livro\n\n### 1. Tema\n\n| Código | Definição |\n|---|---|\n| SEG — Segurança | x |\n');
    const r = regrasDoLivro(pasta);
    expect(r.regras).toEqual([]);
    expect(r.harmonizacao).toHaveLength(9);
  });

  test('livro que não se lê: lança (o canal responde com a mensagem genérica)', () => {
    const { pasta } = novoProjeto();
    rmSync(join(pasta, 'origem', 'livro-de-codigos.md'));
    expect(() => regrasDoLivro(pasta)).toThrow();
  });
});

describe('exemplosDoCodigo', () => {
  test('citações das aplicações ativas: literais antes, pela ordem do id; até o limite (3 por padrão)', () => {
    const { banco: b } = novoProjeto();
    const original = um<{ id: number; comentario: string; citacao: string }>(b, "SELECT id, comentario, citacao FROM aplicacao WHERE codigo = 'SEG' AND ativa = 1");
    expect(exemplosDoCodigo(b, 'SEG')).toEqual([{ alvo: L(original.comentario), citacao: original.citacao, camada: 'literal' }]);

    aplicarLote(b, { descricao: 'x', operacoes: [adicionar('C0002', 'segunda'), adicionar('C0001', 'primeira'), adicionar('C0004', '')] }, contexto());
    // uma aplicação R17 (camada própria), com id menor que as novas literais
    const r17 = { aplicacaoId: 999_000, codigo: 'SEG', citacao: 'do vídeo', fonte: 'video', regra: 'R17', trecho_video: '', camada: 'r17' };
    const g = gravarLote(b, { autor: 'programa', criadoEm: '2026-11-27T10:00:00.000Z', descricao: 'r17', desfazivel: true, desfazLote: null }, [
      { classe: 'dados', tipo: 'codigo.adicionar', alvo: 'L:C0005', antes: 'null', depois: JSON.stringify(r17) },
    ]);
    aplicarEvento(b, { n: g.primeiroEvento, tipo: 'codigo.adicionar', classe: 'dados', alvo: 'L:C0005', antes: 'null', depois: JSON.stringify(r17) }, 'frente');

    // a citação vazia não é exemplo; a R17 vem depois das literais, mesmo com id menor
    expect(exemplosDoCodigo(b, 'SEG', 10)).toEqual([
      { alvo: L(original.comentario), citacao: original.citacao, camada: 'literal' },
      { alvo: L('C0002'), citacao: 'segunda', camada: 'literal' },
      { alvo: L('C0001'), citacao: 'primeira', camada: 'literal' },
      { alvo: L('C0005'), citacao: 'do vídeo', camada: 'r17' },
    ]);
    expect(exemplosDoCodigo(b, 'SEG').map((e) => e.citacao)).toEqual([original.citacao, 'segunda', 'primeira']);

    // aplicação removida sai
    aplicarLote(b, { descricao: 'y', operacoes: [{ tipo: 'codigo.remover', alvo: L(original.comentario), aplicacaoId: original.id }] }, contexto());
    expect(exemplosDoCodigo(b, 'SEG').map((e) => e.citacao)).toEqual(['segunda', 'primeira', 'do vídeo']);
  });

  test('código sem aplicações ou que não existe: lista vazia', () => {
    const { banco: b } = novoProjeto();
    expect(exemplosDoCodigo(b, 'PRESO')).toEqual([]);
    expect(exemplosDoCodigo(b, 'NAO-EXISTE')).toEqual([]);
  });
});

describe('comentário excluído com aplicação ativa', () => {
  test('não conta no livro, não vira exemplo e não está nas linhas da Tabela: as três consultas concordam', () => {
    const { banco: b } = novoProjeto();
    const original = um<{ comentario: string }>(b, "SELECT comentario FROM aplicacao WHERE codigo = 'SEG' AND ativa = 1");
    const antes = codigosComContagem(b).find((c) => c.id === 'SEG')!.comentarios;
    expect(antes).toBe(1);
    expect(exemplosDoCodigo(b, 'SEG')).toHaveLength(1);
    expect(linhasTabela(b).some((l) => l.id === original.comentario && l.codigos.some((c) => c.codigo === 'SEG'))).toBe(true);

    // o comentário passa a excluído, mas a aplicação continua ativa no banco
    b.prepare("UPDATE comentario SET exclusao = 'teste' WHERE video = 'L' AND id = ?").run(original.comentario);
    expect(um<{ n: number }>(b, "SELECT count(*) AS n FROM aplicacao WHERE codigo = 'SEG' AND ativa = 1").n).toBe(1);

    expect(codigosComContagem(b).find((c) => c.id === 'SEG')!.comentarios).toBe(0);
    expect(exemplosDoCodigo(b, 'SEG')).toEqual([]);
    expect(linhasTabela(b).some((l) => l.id === original.comentario)).toBe(false);
    // a soma das linhas da Tabela com o código é a contagem do livro, para todos os códigos
    const linhas = linhasTabela(b);
    for (const c of codigosComContagem(b)) expect(linhas.filter((l) => l.codigos.some((x) => x.codigo === c.id)).length, c.id).toBe(c.comentarios);
  });
});
