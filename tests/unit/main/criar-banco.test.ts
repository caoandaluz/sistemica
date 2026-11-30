import { copyFileSync, cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { abrirBanco, type Banco } from '../../../src/main/db/abrir';
import { criarBancoDaOrigem } from '../../../src/main/db/criar';
import { HASH_INICIAL, hashEvento } from '../../../src/main/db/eventos';
import { lerMestre } from '../../../src/origem/mestre';
import { numerarAplicacoes } from '../../../src/origem/numerar';
import { prepararProjeto } from '../../../src/origem/preparar';
import { fixture, RAIZ_FICTICIO, VIDEO_TESTE } from '../origem/fixture';
import { limparTemporarias, temporaria } from '../../temporarias';

afterAll(limparTemporarias);

const um = <T>(b: Banco, sql: string, ...p: (string | number | null)[]) => b.prepare(sql).get(...p) as T;
const conta = (b: Banco, sql: string, ...p: (string | number | null)[]) => um<{ n: number }>(b, sql, ...p).n;

describe('criarBancoDaOrigem (fictício)', () => {
  const pasta = join(temporaria(join(tmpdir(), 'sis-banco-')), "Projeto D'Ávila – teste");
  let b: Banco;
  beforeAll(() => {
    prepararProjeto(
      {
        pesquisa: RAIZ_FICTICIO,
        caminhos: {
          corpus: fixture('corpus_comentarios.csv'),
          mestre: fixture('mestre.jsonl'),
          mapa: fixture('mapa-dos-videos.json'),
          mestreCsv: fixture('mestre.csv'),
          livro: fixture('livro-de-codigos.md'),
          divergencias: fixture('divergencias-concordancia.json'),
          transcricao: { L: fixture('transcricoes/L.md'), E: fixture('transcricoes/E.md') },
          video: { L: VIDEO_TESTE, E: VIDEO_TESTE },
        },
      },
      pasta,
    );
    criarBancoDaOrigem(pasta, '2026-11-26T12:00:00.000Z');
    b = abrirBanco(join(pasta, 'projeto.sqlite'), { somenteLeitura: true });
  });
  afterAll(() => b.fechar()); // banco aberto prende o arquivo no Windows e a pasta não sai

  test('user_version 2 (v1.8), com ator_info vazia, e todos os comentários do corpus, inclusive excluídos', () => {
    expect(b.pragma('user_version')).toBe(2);
    expect(conta(b, 'SELECT count(*) n FROM ator_info')).toBe(0);
    expect(conta(b, "SELECT count(*) n FROM pragma_table_info('esquema_agrupamento') WHERE name = 'atualizado_em'")).toBe(1);
    expect(conta(b, 'SELECT count(*) n FROM comentario')).toBe(50);
    expect(conta(b, "SELECT count(*) n FROM comentario WHERE exclusao <> ''")).toBe(2);
    expect(conta(b, 'SELECT count(*) n FROM comentario_estado')).toBe(48);
  });

  test('ids de aplicação 1..N na ordem do mestre, iguais a numerarAplicacoes', () => {
    const regs = lerMestre(fixture('mestre.jsonl'));
    const ids = numerarAplicacoes(regs);
    const linhas = b.prepare('SELECT id, video, comentario, codigo FROM aplicacao ORDER BY id').all();
    const esperado = regs.flatMap((r, i) => r.codigos.map((a, j) => ({ id: ids[i]![j]!, video: r.video, comentario: r.id, codigo: a.codigo })));
    expect(linhas).toEqual(esperado);
    expect(linhas.map((l) => l.id)).toEqual(linhas.map((_, i) => i + 1));
  });

  test('ids das respostas de Verificar existem no banco com a regra certa', () => {
    type G = { id: string; respostas?: { nao: { tipo: string; aplicacaoId?: number }[] } };
    const grupos = JSON.parse(readFileSync(join(pasta, 'origem', 'grupos-verificar.json'), 'utf8')) as G[];
    let n = 0;
    for (const g of grupos.filter((x) => x.respostas))
      for (const op of g.respostas!.nao.filter((o) => o.tipo === 'codigo.remover')) {
        const regra = g.id === 'r10-h4' ? 'R10-H4' : 'R13-H3';
        expect(um<{ regra: string }>(b, 'SELECT regra FROM aplicacao WHERE id = ?', op.aplicacaoId!).regra).toBe(regra);
        n++;
      }
    expect(n).toBeGreaterThan(0);
  });

  test('fonte sem acento e camada r17 só para vídeo + R17', () => {
    const fontes = b.prepare('SELECT DISTINCT fonte FROM aplicacao').all().map((r) => r.fonte);
    expect(fontes).toEqual(expect.arrayContaining(['comentario', 'video']));
    expect(fontes.every((f) => ['comentario', 'video', 'pai'].includes(String(f)))).toBe(true);
    expect(conta(b, "SELECT count(*) n FROM aplicacao WHERE camada = 'r17' AND NOT (fonte = 'video' AND regra = 'R17')")).toBe(0);
    expect(conta(b, "SELECT count(*) n FROM aplicacao WHERE camada = 'r17'")).toBe(3);
  });

  test('origem não normalizada: SEM preservado e comentário sem código algum preservado', () => {
    expect(conta(b, "SELECT count(*) n FROM aplicacao WHERE codigo = 'SEM'")).toBeGreaterThan(0);
    expect(conta(b, "SELECT count(*) n FROM aplicacao WHERE video = 'L' AND comentario = 'C0020'")).toBe(0);
    expect(conta(b, "SELECT count(*) n FROM comentario_estado WHERE video = 'L' AND id = 'C0020'")).toBe(1);
  });

  test('ordem dos atores preservada, com a regra de cada um', () => {
    expect(b.prepare("SELECT ator, regra FROM ator_comentario WHERE video = 'L' AND id = 'C0023' ORDER BY ordem").all()).toEqual([
      { ator: 'Vereadora Ficticia', regra: 'R10-H4' },
      { ator: 'Ana Exemplo', regra: 'R10-H4' },
    ]);
  });

  test('momentos com segmentos e grupos com membros', () => {
    const regs = lerMestre(fixture('mestre.jsonl'));
    expect(conta(b, 'SELECT count(*) n FROM momento')).toBe(regs.reduce((s, r) => s + r.momento_video.length, 0));
    expect(conta(b, 'SELECT count(*) n FROM grupo_verificar')).toBe(11);
    expect(conta(b, "SELECT count(*) n FROM grupo_membro WHERE grupo = 'seis-ou-mais'")).toBe(1);
    expect(conta(b, 'SELECT count(*) n FROM codigo')).toBe(34);
  });

  test('evento 1 projeto.criar com hash recalculável', () => {
    const e = um<Record<string, string | number | null>>(
      b,
      'SELECT e.*, l.autor, l.criado_em, l.desfaz_lote, l.desfazivel FROM evento e JOIN lote l ON l.n = e.lote WHERE e.n = 1',
    );
    expect(e).toMatchObject({ tipo: 'projeto.criar', classe: 'registro', hash_anterior: HASH_INICIAL, desfazivel: 0, autor: 'programa', desfaz_lote: null });
    const h = hashEvento(HASH_INICIAL, {
      n: 1, lote: 1, autor: String(e.autor), criado_em: String(e.criado_em), desfaz_lote: null, classe: 'registro', tipo: 'projeto.criar',
      versao: Number(e.versao), alvo: String(e.alvo), antes: String(e.antes), depois: String(e.depois), motivo: String(e.motivo),
    });
    expect(e.hash).toBe(h);
    expect(conta(b, 'SELECT count(*) n FROM evento')).toBe(1);
  });

  test('chaves estrangeiras recusam comentário inexistente', () => {
    const w = abrirBanco(join(pasta, 'projeto.sqlite'));
    for (const sql of [
      "INSERT INTO ator_comentario VALUES ('L','C9999',0,'X','')",
      "INSERT INTO anotacao (video,comentario,autor,criada_em,texto) VALUES ('L','C9999','a','d','t')",
      "INSERT INTO grupo_membro VALUES ('ironia','L','C9999')",
    ])
      expect(() => w.exec(sql), sql).toThrow(/FOREIGN KEY/);
    w.fechar();
  });

  test('recusa criar de novo por cima', () => expect(() => criarBancoDaOrigem(pasta)).toThrow(/já existe/));

  test('sem sobras do arquivo provisório', () => {
    expect(existsSync(join(pasta, 'projeto.sqlite.criando'))).toBe(false);
    expect(existsSync(join(pasta, 'projeto.sqlite.criando-journal'))).toBe(false);
  });

  test('falha no meio não deixa banco e não impede nova tentativa', () => {
    const outra = join(temporaria(join(tmpdir(), 'sis-banco-falha-')), 'p');
    cpSync(join(pasta, 'origem'), join(outra, 'origem'), { recursive: true });
    copyFileSync(join(pasta, 'manifesto.json'), join(outra, 'manifesto.json'));
    // sobra de uma tentativa anterior interrompida
    writeFileSync(join(outra, 'projeto.sqlite.criando'), 'lixo');
    // grupo com membro inexistente: a chave estrangeira derruba a criação no meio
    const g = JSON.parse(readFileSync(join(outra, 'origem', 'grupos-verificar.json'), 'utf8')) as { membros: unknown[] }[];
    g[0]!.membros.push({ video: 'L', id: 'C9999' });
    writeFileSync(join(outra, 'origem', 'grupos-verificar.json'), JSON.stringify(g));
    expect(() => criarBancoDaOrigem(outra)).toThrow(/FOREIGN KEY/);
    expect(existsSync(join(outra, 'projeto.sqlite'))).toBe(false);
    expect(existsSync(join(outra, 'projeto.sqlite.criando'))).toBe(false);
    g[0]!.membros.pop();
    writeFileSync(join(outra, 'origem', 'grupos-verificar.json'), JSON.stringify(g));
    expect(criarBancoDaOrigem(outra).eventos).toBe(1);
  });
});
