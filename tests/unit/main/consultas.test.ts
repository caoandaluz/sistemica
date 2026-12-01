import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, test } from 'vitest';
import type { Alvo } from '../../../src/compartilhado/tipos';
import type { Banco } from '../../../src/main/db/abrir';
import { codigosComContagem, ficha, historicoDoAlvo, linhasTabela } from '../../../src/main/db/consultas';
import { aplicarLote, ErroOperacao } from '../../../src/main/db/motor';
import { Pilha } from '../../../src/main/db/pilha';
import { lerCsv } from '../../../src/origem/csv';
import { lerTempoMomento } from '../../../src/origem/momentos';
import { fixture } from '../origem/fixture';
import { contexto, limparProjetos, novoProjeto } from './projeto-teste';

afterAll(limparProjetos);

const L = (id: string): Alvo => ({ video: 'L', id });
const E = (id: string): Alvo => ({ video: 'E', id });
const chave = (a: Alvo) => `${a.video}:${a.id}`;

/** `regras_usadas` do mestre.csv (prova de paridade das regras, contrato 1). */
function regrasDoMestreCsv(): Map<string, string[]> {
  const [cab, ...linhas] = lerCsv(readFileSync(fixture('mestre.csv'), 'utf8'), ';');
  const iV = cab!.indexOf('video'), iI = cab!.indexOf('id'), iR = cab!.indexOf('regras_usadas');
  return new Map(linhas.map((l) => [`${l[iV]}:${l[iI]}`, l[iR] ? l[iR]!.split('|') : []]));
}

const pontos = (texto: string, f: { inicio: number; fim: number }) => Array.from(texto).slice(f.inicio, f.fim).join('');

describe('linhasTabela', () => {
  const { banco: b } = novoProjeto();
  const linhas = linhasTabela(b);

  test('48 linhas elegíveis, sem os excluídos, uma por comentário', () => {
    expect(linhas).toHaveLength(48);
    expect(new Set(linhas.map(chave)).size).toBe(48);
    expect(linhas.some((l) => chave(l) === 'L:C0019' || chave(l) === 'E:C0019')).toBe(false);
    expect(linhas.filter((l) => l.video === 'L')).toHaveLength(27);
    // L antes de E; resposta logo depois do pai
    expect(linhas[0]).toMatchObject({ video: 'L', id: 'C0001' });
    const ids = linhas.filter((l) => l.video === 'L').map((l) => l.id);
    expect(ids.indexOf('C0005.R01')).toBe(ids.indexOf('C0005') + 1);
  });

  test('colunas da linha vêm do estado e do comentário', () => {
    const r = linhas.find((l) => chave(l) === 'L:C0005.R01')!;
    expect(r).toMatchObject({ tipo: 'resposta', pai: 'C0005', estado: 'nao_revisado', comentarioRapido: '', nAnotacoes: 0 });
    expect(r.texto.startsWith('@')).toBe(true);
    expect(linhas.find((l) => chave(l) === 'L:C0027')).toMatchObject({ coordenada: true });
    expect(linhas.find((l) => chave(l) === 'L:C0001')).toMatchObject({ coordenada: false, posicao: 'A' });
    expect(linhas.find((l) => chave(l) === 'L:C0018')).toMatchObject({ ironia: 'a favor' });
    expect(linhas.find((l) => chave(l) === 'L:C0027')!.duvida).not.toBe('');
    // atores na ordem da origem (L C0023 tem atores fora da ordem alfabética)
    const atores = linhas.find((l) => chave(l) === 'L:C0023')!.atores;
    const daOrigem = (b.prepare("SELECT ator FROM ator_comentario WHERE video = 'L' AND id = 'C0023' ORDER BY ordem").all() as { ator: string }[]).map(
      (x) => x.ator,
    );
    expect(atores).toEqual(daOrigem);
    expect([...atores].sort()).not.toEqual(atores);
  });

  test('regras = regras das aplicações ativas e da posição, ordenadas (igual ao mestre.csv)', () => {
    const esperado = regrasDoMestreCsv();
    expect(esperado.size).toBe(48);
    for (const l of linhas) expect(l.regras, chave(l)).toEqual(esperado.get(chave(l)));
    expect(linhas.find((l) => chave(l) === 'L:C0024')!.regras).toEqual(expect.arrayContaining(['R10-H4', 'R13-H3']));
  });

  test('grupos de grupo_membro', () => {
    const membros = b.prepare('SELECT grupo, video, id FROM grupo_membro').all() as { grupo: string; video: string; id: string }[];
    expect(membros.length).toBeGreaterThan(0);
    for (const l of linhas) {
      const deles = membros.filter((m) => m.video === l.video && m.id === l.id).map((m) => m.grupo);
      expect([...l.grupos].sort(), chave(l)).toEqual(deles.sort());
    }
    expect(linhas.find((l) => chave(l) === 'L:C0017')!.grupos).toEqual(expect.arrayContaining(['divergencias', 'r17']));
    expect(linhas.find((l) => chave(l) === 'L:C0022')!.grupos).toContain('seis-ou-mais');
  });

  test('momentos em rótulos [hh:mm:ss–hh:mm:ss]', () => {
    const m = linhas.find((l) => chave(l) === 'L:C0013')!.momentos;
    expect(m).toHaveLength(16);
    expect(m[0]).toBe('[00:00:00–00:00:04]');
    for (const r of m) expect(lerTempoMomento(r)).not.toBeNull();
    expect(linhas.find((l) => chave(l) === 'L:C0004')!.momentos).toEqual([]);
  });

  test('momentosSeg: os mesmos momentos em segundos, na ordem, da tabela momento', () => {
    const l = linhas.find((x) => chave(x) === 'L:C0013')!;
    const doBanco = b.prepare("SELECT inicio, fim FROM momento WHERE video = 'L' AND id = 'C0013' ORDER BY ordem").all() as { inicio: number; fim: number }[];
    expect(l.momentosSeg).toEqual(doBanco.map((m) => ({ inicio: m.inicio, fim: m.fim })));
    expect(l.momentosSeg).toHaveLength(l.momentos.length);
    l.momentosSeg.forEach((m, i) => expect(lerTempoMomento(l.momentos[i]!)).toEqual({ inicio: Math.floor(m.inicio), fim: Math.floor(m.fim) }));
    expect(linhas.find((x) => chave(x) === 'L:C0004')!.momentosSeg).toEqual([]);
  });

  test('códigos só ativos; linhasTabela(banco, [alvo]) devolve só aquela linha depois de um lote', () => {
    const { banco } = novoProjeto();
    const antes = linhasTabela(banco, [L('C0018')])[0]!;
    expect(antes.codigos.map((c) => c.codigo)).toEqual(['PLAN-IRONIA', 'APOIO-OBRA']);
    const removida = antes.codigos[0]!.aplicacaoId;
    const r = aplicarLote(
      banco,
      {
        descricao: 'Tirar código e marcar',
        operacoes: [
          { tipo: 'codigo.remover', alvo: L('C0018'), aplicacaoId: removida },
          { tipo: 'estado.mudar', alvo: L('C0018'), valor: 'analisar' },
        ],
      },
      contexto(),
    );
    const depois = linhasTabela(banco, r.alvos);
    expect(depois).toHaveLength(1);
    expect(depois[0]).toMatchObject({ video: 'L', id: 'C0018', estado: 'analisar' });
    expect(depois[0]!.codigos.map((c) => c.aplicacaoId)).not.toContain(removida);
    expect(depois[0]!.codigos.map((c) => c.codigo)).toEqual(['APOIO-OBRA']);
    expect(linhasTabela(banco).find((l) => chave(l) === 'L:C0018')!.codigos).toHaveLength(1);
    expect(linhasTabela(banco, [])).toEqual([]);
    expect(linhasTabela(banco, [L('C0019'), L('C9999')])).toEqual([]);
  });

  test('nAnotacoes conta só as ativas', () => {
    const { banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'a', operacoes: [{ tipo: 'anotacao.criar', alvo: E('C0001'), texto: 'um' }, { tipo: 'anotacao.criar', alvo: E('C0001'), texto: 'dois' }] }, contexto());
    expect(linhasTabela(banco, [E('C0001')])[0]!.nAnotacoes).toBe(2);
    aplicarLote(banco, { descricao: 'b', operacoes: [{ tipo: 'anotacao.remover', alvo: E('C0001'), anotacaoId: 1 }] }, contexto());
    expect(linhasTabela(banco, [E('C0001')])[0]!.nAnotacoes).toBe(1);
  });
});

describe('ficha', () => {
  const { banco: b } = novoProjeto();

  test('de uma resposta traz o pai', () => {
    const f = ficha(b, L('C0005.R01'));
    const pai = b.prepare("SELECT id, autor, texto FROM comentario WHERE video = 'L' AND id = 'C0005'").get();
    expect(f.pai).toEqual(pai);
    expect(f.linha).toMatchObject({ video: 'L', id: 'C0005.R01', tipo: 'resposta' });
    expect(ficha(b, L('C0005')).pai).toBeNull();
  });

  test('faixas da citação em pontos de código (comentário com bandeira)', () => {
    const f = ficha(b, E('C0002'));
    const a = f.aplicacoes[0]!;
    expect(a).toMatchObject({ codigo: 'DEMORA-OBRA', citacaoLocalizada: true, fonte: 'comentario', camada: 'literal' });
    expect(a.faixas).toHaveLength(1);
    expect(pontos(f.linha.texto, a.faixas[0]!)).toBe(a.citacao);
    // a bandeira vem antes: em unidades UTF-16 o início seria 2 a mais
    expect(f.linha.texto.indexOf(a.citacao)).toBe(a.faixas[0]!.inicio + 2);
    // citação com " ... ": uma faixa por parte
    const partes = ficha(b, L('C0018')).aplicacoes.find((x) => x.codigo === 'PLAN-IRONIA')!;
    expect(partes.faixas).toHaveLength(2);
  });

  test('citação vazia: citacaoLocalizada false e sem faixas', () => {
    const video = ficha(b, L('C0006')).aplicacoes.find((x) => x.codigo === 'CAMINHOES')!;
    expect(video).toMatchObject({ citacao: '', fonte: 'video', citacaoLocalizada: false, faixas: [] });
    expect(video.trechoVideo).not.toBe('');

    // o SEM posto pelo programa não tem citação
    const { banco } = novoProjeto();
    const [apl] = ficha(banco, L('C0002')).aplicacoes;
    aplicarLote(banco, { descricao: 'tirar', operacoes: [{ tipo: 'codigo.remover', alvo: L('C0002'), aplicacaoId: apl!.aplicacaoId }] }, contexto());
    const f = ficha(banco, L('C0002'));
    expect(f.aplicacoes).toHaveLength(1);
    expect(f.aplicacoes[0]).toMatchObject({ codigo: 'SEM', fonte: 'programa', citacao: '', citacaoLocalizada: false, faixas: [] });
    expect(f.linha.codigos).toEqual([{ aplicacaoId: f.aplicacoes[0]!.aplicacaoId, codigo: 'SEM', camada: 'literal' }]);
  });

  test('citação que não está no texto: citacaoLocalizada false', () => {
    const { banco } = novoProjeto();
    aplicarLote(
      banco,
      { descricao: 'x', operacoes: [{ tipo: 'codigo.adicionar', alvo: L('C0001'), codigo: 'APOIO-OBRA', citacao: 'isto não está no texto', fonte: 'especialista', camada: 'literal' }] },
      contexto(),
    );
    const nova = ficha(banco, L('C0001')).aplicacoes.find((x) => x.fonte === 'especialista')!;
    expect(nova).toMatchObject({ citacaoLocalizada: false, faixas: [] });
  });

  test('momentos com segmentos', () => {
    const casado = ficha(b, E('C0009')).momentos;
    expect(casado).toHaveLength(1);
    expect(casado[0]).toMatchObject({ ordem: 0, inicio: 68, fim: 75 });
    expect(casado[0]!.segmentos.length).toBeGreaterThan(0);
    expect(casado[0]!.segmentos.every(Number.isInteger)).toBe(true);
    expect(ficha(b, L('C0014')).momentos[0]!.segmentos).toEqual([]);
    const varios = ficha(b, L('C0013'));
    expect(varios.momentos.map((m) => m.ordem)).toEqual([...Array(16).keys()]);
    // rótulo da linha e tempos da ficha contam a mesma coisa
    varios.momentos.forEach((m, i) => expect(lerTempoMomento(varios.linha.momentos[i]!)).toEqual({ inicio: m.inicio, fim: m.fim }));
  });

  test('atores com regra, detalhe e anotações ativas', () => {
    const f = ficha(b, L('C0023'));
    expect(f.atores.length).toBeGreaterThan(0);
    expect(f.atores.map((a) => a.ator)).toEqual(f.linha.atores);
    expect(f.atores.some((a) => a.regra === 'R10-H4')).toBe(true);
    expect(ficha(b, E('C0003')).detalhe.trechoVideoPosicao).not.toBe('');
    expect(ficha(b, E('C0020')).detalhe.regraPosicao).toBe('R9');

    const { banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'a', operacoes: [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'primeira' }, { tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'segunda' }] }, contexto());
    aplicarLote(banco, { descricao: 'b', operacoes: [{ tipo: 'anotacao.remover', alvo: L('C0001'), anotacaoId: 1 }] }, contexto());
    expect(ficha(banco, L('C0001')).anotacoes).toEqual([{ anotacaoId: 2, autor: 'Pesquisador Teste', criadaEm: expect.any(String), texto: 'segunda' }]);
  });

  test('comentário excluído ou inexistente é recusado', () => {
    expect(() => ficha(b, L('C0019'))).toThrow(ErroOperacao);
    expect(() => ficha(b, L('C9999'))).toThrow(ErroOperacao);
  });
});

describe('codigosComContagem', () => {
  test('todos os códigos, na ordem, com o nº de comentários distintos com o código ativo', () => {
    const { banco } = novoProjeto();
    const contar = (b: Banco) => {
      const n = new Map<string, number>();
      for (const l of linhasTabela(b)) for (const c of new Set(l.codigos.map((x) => x.codigo))) n.set(c, (n.get(c) ?? 0) + 1);
      return n;
    };
    const cods = codigosComContagem(banco);
    expect(cods).toHaveLength(34);
    expect(cods.map((c) => c.ordem)).toEqual([...cods.map((c) => c.ordem)].sort((a, b) => a - b));
    const esperado = contar(banco);
    for (const c of cods) expect(c.comentarios, c.id).toBe(esperado.get(c.id) ?? 0);
    // L C0017 tem o mesmo código duas vezes (literal e R17): conta um comentário só
    const custo = cods.find((c) => c.id === 'CUSTO-OBRA')!;
    const aplicacoes = (banco.prepare("SELECT count(*) AS n FROM aplicacao WHERE codigo = 'CUSTO-OBRA' AND ativa = 1").get() as { n: number }).n;
    expect(custo.comentarios).toBeLessThan(aplicacoes);
    expect(cods.find((c) => c.id === 'SEM')).toMatchObject({ ativo: true, criadoPor: 'origem' });

    // removido o código de um comentário, a contagem desce
    const apl = ficha(banco, L('C0026')).aplicacoes.find((a) => a.codigo === 'SEG')!;
    const antes = cods.find((c) => c.id === 'SEG')!.comentarios;
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'codigo.remover', alvo: L('C0026'), aplicacaoId: apl.aplicacaoId }] }, contexto());
    expect(codigosComContagem(banco).find((c) => c.id === 'SEG')!.comentarios).toBe(antes - 1);
  });
});

describe('historicoDoAlvo', () => {
  test('eventos do alvo, mais recentes primeiro, com o lote; sem alvo, todos; 50 por página', () => {
    const { banco } = novoProjeto();
    const ctx = contexto();
    aplicarLote(banco, { descricao: 'Primeiro', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' }] }, ctx);
    aplicarLote(banco, { descricao: 'Outro', operacoes: [{ tipo: 'estado.mudar', alvo: E('C0001'), valor: 'analisar' }] }, ctx);
    aplicarLote(banco, { descricao: 'Segundo', operacoes: [{ tipo: 'posicao.mudar', alvo: L('C0001'), valor: 'C' }] }, ctx);
    const h = historicoDoAlvo(banco, L('C0001'), 0);
    expect(h.map((e) => [e.tipo, e.descricaoLote])).toEqual([
      ['posicao.mudar', 'Segundo'],
      ['estado.mudar', 'Primeiro'],
    ]);
    expect(h[0]).toMatchObject({ n: 4, lote: 4, autor: 'Pesquisador Teste', alvo: 'L:C0001', antes: '"A"', depois: '"C"' });
    expect(h[0]!.criadoEm).toMatch(/^2026-11-26T/);

    const todos = historicoDoAlvo(banco, undefined, 0);
    expect(todos.map((e) => e.n)).toEqual([4, 3, 2, 1]);
    expect(todos.at(-1)).toMatchObject({ tipo: 'projeto.criar', autor: 'programa' });

    // 60 eventos de dados num lote: duas páginas
    const ops = linhasTabela(banco).slice(0, 30).flatMap((l) => [
      { tipo: 'comentario_rapido.mudar' as const, alvo: { video: l.video, id: l.id }, valor: 'x' },
      { tipo: 'origem.mudar' as const, alvo: { video: l.video, id: l.id }, valor: 'y' },
    ]);
    aplicarLote(banco, { descricao: 'Muitos', operacoes: ops }, ctx);
    const p0 = historicoDoAlvo(banco, undefined, 0), p1 = historicoDoAlvo(banco, undefined, 1);
    expect(p0).toHaveLength(50);
    expect(p1).toHaveLength(14);
    expect(p0[0]!.n).toBe(64);
    expect(p1.at(-1)!.n).toBe(1);
    expect(historicoDoAlvo(banco, undefined, 2)).toEqual([]);
    expect(() => historicoDoAlvo(banco, undefined, -1)).toThrow(ErroOperacao);
    expect(() => historicoDoAlvo(banco, undefined, 1.5)).toThrow(ErroOperacao);
  });

  test('cada evento traz o desfazLote do seu lote (null no que não desfaz nem refaz), para a Ficha juntar um passo agrupado', () => {
    const { banco } = novoProjeto();
    const ctx = contexto();
    const p = new Pilha();
    const r = aplicarLote(banco, { descricao: 'Marcar', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' }] }, ctx);
    p.registrar(r.lote, 'Marcar', banco);
    const d = p.desfazer(banco, ctx);
    if ('recusado' in d) throw new Error(d.motivo);
    const h = historicoDoAlvo(banco, L('C0001'), 0);
    expect(h.map((e) => [e.lote, e.desfazLote])).toEqual([
      [d.lote, r.lote],
      [r.lote, null],
    ]);
  });

  test('cada evento traz quantos eventos o lote tem no todo (também os de outros comentários), para a Ficha não juntar um lote que toca dois', () => {
    const { banco } = novoProjeto();
    const ctx = contexto();
    const dois = aplicarLote(banco, { descricao: 'Dois', operacoes: [
      { tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'a' },
      { tipo: 'anotacao.criar', alvo: L('C0002'), texto: 'b' },
    ] }, ctx);
    const um = aplicarLote(banco, { descricao: 'Um', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' }] }, ctx);
    expect(historicoDoAlvo(banco, L('C0001'), 0).map((e) => [e.lote, e.eventosDoLote])).toEqual([
      [um.lote, 1],
      [dois.lote, 2],
    ]);
  });
});
