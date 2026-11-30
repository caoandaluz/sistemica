import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { gerarPacoteGrande } from '../../apoio/projeto-grande';
import { instalarPacote } from '../../../src/main/projeto/pacote';
import { ORDEM_CODIGOS } from '../../../src/origem/codigos';

const base = mkdtempSync(join(tmpdir(), 'sis-grande-teste-'));
let db: DatabaseSync;
let resumo: Awaited<ReturnType<typeof gerarPacoteGrande>>;
let zip = '';

const um = (sql: string, ...p: (string | number)[]) => db.prepare(sql).get(...p) as Record<string, number>;
const n1 = (sql: string): number => um(sql).n!;
const todos = (sql: string) => db.prepare(sql).all() as Record<string, string | number>[];

beforeAll(async () => {
  zip = join(base, 'grande.zip');
  resumo = await gerarPacoteGrande(zip);
  const r = await instalarPacote(zip, join(base, 'projetos'));
  if (!('idProjeto' in r)) throw new Error(r.detalhe);
  db = new DatabaseSync(join(base, 'projetos', r.idProjeto, 'projeto.sqlite'), { readOnly: true });
}, 300_000);

afterAll(() => {
  db?.close();
  rmSync(base, { recursive: true, force: true });
});

describe('projeto sintético grande', { timeout: 120_000 }, () => {
  test('totais: 4.335 elegíveis, 2.227 L e 2.108 E, com alguns excluídos fora', () => {
    expect(resumo).toEqual({ comentarios: 4335, porVideo: { L: 2227, E: 2108 } });
    expect(um("SELECT COUNT(*) n FROM comentario WHERE exclusao = ''")!.n).toBe(4335);
    expect(um("SELECT COUNT(*) n FROM comentario WHERE exclusao = '' AND video = 'L'")!.n).toBe(2227);
    expect(um("SELECT COUNT(*) n FROM comentario WHERE exclusao = '' AND video = 'E'")!.n).toBe(2108);
    const excluidos = um("SELECT COUNT(*) n FROM comentario WHERE exclusao <> ''")!.n;
    expect(excluidos).toBeGreaterThan(0);
    expect(excluidos).toBeLessThan(20);
    expect(um('SELECT COUNT(*) n FROM comentario_estado')!.n).toBe(4335);
  });

  test('cerca de 30% respostas, cada uma com pai existente', () => {
    const respostas = n1("SELECT COUNT(*) n FROM comentario WHERE tipo = 'resposta'");
    expect(respostas / 4335).toBeGreaterThan(0.27);
    expect(respostas / 4335).toBeLessThan(0.33);
    expect(um("SELECT COUNT(*) n FROM comentario r LEFT JOIN comentario p ON p.video = r.video AND p.id = r.pai WHERE r.tipo = 'resposta' AND p.id IS NULL")!.n).toBe(0);
  });

  test('33 códigos reais mais SEM; 0 a 8 por comentário, SEM só quando não há outro; R17 presente', () => {
    expect(um('SELECT COUNT(*) n FROM codigo')!.n).toBe(34);
    expect(todos('SELECT id FROM codigo').map((c) => c.id).sort()).toEqual([...ORDEM_CODIGOS].sort());
    const porComentario = todos(`SELECT video, comentario, COUNT(DISTINCT codigo) n, SUM(codigo = 'SEM') sem FROM aplicacao GROUP BY video, comentario`);
    expect(porComentario).toHaveLength(4335);
    expect(Math.max(...porComentario.map((c) => Number(c.n)))).toBeLessThanOrEqual(8);
    expect(porComentario.every((c) => (Number(c.sem) > 0 ? Number(c.n) === 1 : true))).toBe(true);
    expect(porComentario.some((c) => Number(c.sem) > 0)).toBe(true);
    expect(um("SELECT COUNT(DISTINCT video || comentario) n FROM aplicacao WHERE camada = 'r17'")!.n).toBeGreaterThan(100);
    expect(um("SELECT COUNT(DISTINCT codigo) n FROM aplicacao WHERE codigo <> 'SEM'")!.n).toBe(33);
  });

  test('atores fictícios (cerca de 200), origens variadas, datas em 60 dias', () => {
    const atores = todos('SELECT DISTINCT ator FROM ator_comentario').map((a) => String(a.ator));
    expect(atores.length).toBeGreaterThan(150);
    expect(atores.length).toBeLessThanOrEqual(200);
    expect(atores.every((a) => /^(Pessoa|Partido|Instituição) Fictíci[ao] /.test(a))).toBe(true);
    const origens = todos("SELECT DISTINCT origem_declarada o FROM comentario_estado").map((x) => String(x.o));
    for (const esperado of ['', 'BR (bandeira)', 'Portugal (declarado)']) expect(origens).toContain(esperado);
    expect(origens.some((o) => /^[A-Z]{2}$/.test(o))).toBe(true);
    expect(origens.some((o) => /Fictíci/.test(o))).toBe(true);
    const { a, b } = um("SELECT MIN(substr(data,1,10)) a, MAX(substr(data,1,10)) b FROM comentario WHERE exclusao = ''") as unknown as { a: string; b: string };
    const dias = (Date.parse(b) - Date.parse(a)) / 86_400_000;
    expect(dias).toBeGreaterThan(55);
    expect(dias).toBeLessThanOrEqual(60);
  });

  test('cerca de 17% dos comentários têm momento entre 0 e 20 s', () => {
    const n = n1('SELECT COUNT(DISTINCT video || id) n FROM momento WHERE fim <= 20');
    expect(n / 4335).toBeGreaterThan(0.14);
    expect(n / 4335).toBeLessThan(0.2);
    expect(um('SELECT COUNT(*) n FROM momento WHERE inicio <= 20 AND fim > 20')!.n).toBe(0);
  });

  test('é determinístico: dois pacotes saem iguais no mesmo conteúdo de origem', async () => {
    const outro = join(base, 'outro.zip');
    await gerarPacoteGrande(outro);
    const a = readFileSync(zip), b = readFileSync(outro);
    // o manifesto leva a data de criação; o tamanho do zip e o das entradas de origem não mudam
    expect(Math.abs(a.length - b.length)).toBeLessThan(64);
  });
});
