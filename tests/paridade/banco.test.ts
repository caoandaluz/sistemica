import { cpSync, copyFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { abrirBanco, type Banco } from '../../src/main/db/abrir';
import { criarBancoDaOrigem } from '../../src/main/db/criar';
import { limparTemporarias, temporaria } from '../temporarias';

afterAll(limparTemporarias);

// Paridade lida do banco, a partir da pasta de projeto gerada por scripts/preparar-projeto.ts (fora do repositório).
const R = process.env.SISTEMICA_DADOS_REAIS;
const PROJETO = R ? join(R, 'app', 'projeto-teste') : '';
const pronto = !!R && existsSync(join(PROJETO, 'origem', 'grupos-verificar.json'));

describe.skipIf(!pronto)('banco criado da origem real', () => {
  let b: Banco;
  const n = (sql: string) => (b.prepare(sql).get() as { n: number }).n;

  test('cria o banco (cópia da origem, sem os vídeos)', () => {
    const pasta = join(temporaria(join(tmpdir(), 'sis-paridade-')), 'projeto');
    cpSync(join(PROJETO, 'origem'), join(pasta, 'origem'), { recursive: true });
    copyFileSync(join(PROJETO, 'manifesto.json'), join(pasta, 'manifesto.json'));
    const r = criarBancoDaOrigem(pasta);
    expect(r.aplicacoes).toBe(7937);
    b = abrirBanco(join(pasta, 'projeto.sqlite'), { somenteLeitura: true });
  });

  test('comentários: 4.590 no total, 4.335 elegíveis (L 2.227, E 2.108)', () => {
    expect(n('SELECT count(*) n FROM comentario')).toBe(4590);
    expect(n("SELECT count(*) n FROM comentario WHERE exclusao = ''")).toBe(4335);
    expect(n('SELECT count(*) n FROM comentario_estado')).toBe(4335);
    expect(n("SELECT count(*) n FROM comentario_estado WHERE video = 'L'")).toBe(2227);
    expect(n("SELECT count(*) n FROM comentario_estado WHERE video = 'E'")).toBe(2108);
  });

  test('aplicações: 7.937, 7.916 pares distintos, fontes 7.425 / 492 / 20, camada r17 387', () => {
    expect(n('SELECT count(*) n FROM aplicacao WHERE ativa = 1')).toBe(7937);
    expect(n('SELECT count(*) n FROM (SELECT DISTINCT video, comentario, codigo FROM aplicacao)')).toBe(7916);
    expect(n("SELECT count(*) n FROM aplicacao WHERE fonte = 'comentario'")).toBe(7425);
    expect(n("SELECT count(*) n FROM aplicacao WHERE fonte = 'video'")).toBe(492);
    expect(n("SELECT count(*) n FROM aplicacao WHERE fonte = 'pai'")).toBe(20);
    expect(n("SELECT count(*) n FROM aplicacao WHERE camada = 'r17'")).toBe(387);
    expect(n("SELECT count(*) n FROM aplicacao WHERE codigo = 'SEM'")).toBe(559);
  });

  test('216 com R17, 472 com dúvida, 735 com momento, 1.066 momentos, 118 com 6 ou mais códigos', () => {
    expect(n("SELECT count(DISTINCT video || ':' || comentario) n FROM aplicacao WHERE regra = 'R17'")).toBe(216);
    expect(n("SELECT count(*) n FROM comentario_estado WHERE duvida <> ''")).toBe(472);
    expect(n("SELECT count(DISTINCT video || ':' || id) n FROM momento")).toBe(735);
    expect(n('SELECT count(*) n FROM momento')).toBe(1066);
    expect(n("SELECT count(*) n FROM momento WHERE segmentos = '[]'")).toBe(2);
    expect(
      n("SELECT count(*) n FROM (SELECT video, comentario FROM aplicacao WHERE codigo <> 'SEM' GROUP BY video, comentario HAVING count(DISTINCT codigo) >= 6)"),
    ).toBe(118);
  });

  test('34 códigos, 11 grupos, evento 1 e chaves estrangeiras íntegras', () => {
    expect(n('SELECT count(*) n FROM codigo')).toBe(34);
    expect(n('SELECT count(*) n FROM grupo_verificar')).toBe(11);
    expect(n('SELECT count(*) n FROM evento')).toBe(1);
    expect(b.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(b.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
    b.fechar();
  });
});
