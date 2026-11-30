// Classificação de atores (contrato 2.7, 3.2 e 4, v1.8) sobre o projeto fictício, com nomes fictícios e a sugestão
// injetada (nunca a lista real): classificar, reclassificar, limpar (volta à sugestão), desfazer com `mudou`; o lote da
// sugestão na abertura só para atores sem correção do pesquisador e com sugestão diferente, fora da pilha; versão nova
// da sugestão não toca correções (Review Focus 5); `atores.listar` com `fonte`, também no banco v1 sem `ator_info`; e as
// gravações da abertura na ordem do contrato 1.8, com as falhas no `diario/erros.log`.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { gravarNaAbertura } from '../../../src/main/db/abertura';
import { abrirBanco, type Banco } from '../../../src/main/db/abrir';
import {
  classificarAtor, DESCRICAO_SUGESTAO, gravarSugestaoAtores, listarAtores, MapaSugestaoZ, MENSAGEM_ATOR_DESCONHECIDO, type MapaSugestao,
} from '../../../src/main/db/atores';
import { DESCRICAO_PROPOSTO, listarEsquemas } from '../../../src/main/db/esquemas';
import { aplicarLote, ErroOperacao } from '../../../src/main/db/motor';
import { Pilha } from '../../../src/main/db/pilha';
import { criarPonto, restaurarPonto } from '../../../src/main/db/pontos';
import { conferirReconstrucao } from '../../../src/main/db/reconstruir';
import { SUGESTAO_ATORES } from '../../../src/origem/atores-sugestao';
import { cadeiaQuebrada, conta, contexto, limparProjetos, novoProjeto, um } from './projeto-teste';

// Pasta temporária própria deste arquivo (projetos e reconstruções), como em pontos.test.ts: o teste da Etapa 1 que
// confere que a reconstrução não deixa pasta em tmpdir() olha a pasta da rodada, dividida pelos arquivos em paralelo.
const VARIAVEIS = ['TMP', 'TEMP', 'TMPDIR'] as const;
const ambienteAntes = new Map<string, string | undefined>();
let propria = '';
beforeAll(() => {
  propria = mkdtempSync(join(tmpdir(), 'sis-atores-'));
  for (const v of VARIAVEIS) {
    ambienteAntes.set(v, process.env[v]);
    process.env[v] = propria;
  }
});
afterAll(() => {
  limparProjetos();
  for (const v of VARIAVEIS) {
    const antes = ambienteAntes.get(v);
    if (antes === undefined) delete process.env[v];
    else process.env[v] = antes;
  }
  if (propria) rmSync(propria, { recursive: true, force: true });
});

const AGORA = '2026-11-29T12:00:00.000Z';
// os atores do projeto fictício: Ana Exemplo, Concejal Ejemplo, Prefeito Fictício, Vereadora Ficticia
const SUGESTAO: MapaSugestao = {
  'Ana Exemplo': { pais: 'Brasil', tipo: 'pessoa' },
  'Concejal Ejemplo': { pais: 'Argentina', tipo: 'governo' },
  'Vereadora Ficticia': { pais: 'Internacional', tipo: 'outro' },
  'Ator Sem Comentário': { pais: 'Chile', tipo: 'partido' },
};
const ctxSug = { versao: '9.9.9', agora: () => AGORA };

const info = (b: Banco) => b.prepare('SELECT ator, pais, tipo, fonte FROM ator_info ORDER BY ator').all() as Record<string, string>[];
const eventos = (b: Banco) => conta(b, 'SELECT count(*) AS n FROM evento');
const fazer = (b: Banco, entrada: unknown, sugestao: MapaSugestao = SUGESTAO, pilha?: Pilha) => {
  const r = classificarAtor(b, entrada, contexto(false), sugestao);
  pilha?.registrar(r.lote, r.descricao, b);
  return r;
};

describe('sugestão embutida', () => {
  test('a lista real respeita os limites de atores.classificar e não tem nome com espaço nas pontas', () => {
    expect(MapaSugestaoZ.safeParse(SUGESTAO_ATORES).success).toBe(true);
    expect(Object.keys(SUGESTAO_ATORES).length).toBeGreaterThan(0);
  });

  test('a lista real não tem pessoa sem país (a entrada não sugeriria nada; revisão final da Etapa 3)', () => {
    // só a contagem: nenhum nome vai para a saída do teste
    expect(Object.values(SUGESTAO_ATORES).filter((s) => s.pais === '' && s.tipo === 'pessoa').length).toBe(0);
  });

  test('o lote da abertura grava a sugestão dos atores que aparecem nos comentários, fora da pilha, uma vez só', () => {
    const { banco } = novoProjeto();
    const r = gravarSugestaoAtores(banco, SUGESTAO, ctxSug);
    expect(r.lote).toBeGreaterThan(0);
    expect(info(banco)).toEqual([
      { ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao' },
      { ator: 'Concejal Ejemplo', pais: 'Argentina', tipo: 'governo', fonte: 'sugestao' },
      { ator: 'Vereadora Ficticia', pais: 'Internacional', tipo: 'outro', fonte: 'sugestao' },
    ]);
    const lote = um<{ autor: string; descricao: string; desfazivel: number }>(banco, 'SELECT autor, descricao, desfazivel FROM lote WHERE n = ?', r.lote);
    expect(lote).toEqual({ autor: 'programa', descricao: `${DESCRICAO_SUGESTAO} (versão 9.9.9)`, desfazivel: 0 });
    expect(lote.descricao).toBe('Sugestão de atores (versão 9.9.9)');
    const evs = banco.prepare('SELECT tipo, classe, alvo, antes, depois FROM evento WHERE lote = ? ORDER BY n').all(r.lote);
    expect(evs).toEqual([
      { tipo: 'ator.classificar', classe: 'dados', alvo: 'ator:Ana Exemplo', antes: 'null', depois: JSON.stringify({ pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao' }) },
      { tipo: 'ator.classificar', classe: 'dados', alvo: 'ator:Concejal Ejemplo', antes: 'null', depois: JSON.stringify({ pais: 'Argentina', tipo: 'governo', fonte: 'sugestao' }) },
      { tipo: 'ator.classificar', classe: 'dados', alvo: 'ator:Vereadora Ficticia', antes: 'null', depois: JSON.stringify({ pais: 'Internacional', tipo: 'outro', fonte: 'sugestao' }) },
    ]);
    // nada mudou: nenhum lote
    const antes = eventos(banco);
    expect(gravarSugestaoAtores(banco, SUGESTAO, ctxSug).lote).toBe(0);
    expect(eventos(banco)).toBe(antes);
    // fora da pilha: não há o que desfazer
    const pilha = new Pilha();
    expect('recusado' in pilha.desfazer(banco, contexto())).toBe(true);
    expect(cadeiaQuebrada(banco)).toBeNull();
  });

  test('versão nova da sugestão: muda as linhas de sugestão diferentes e nunca toca a correção do pesquisador (Review Focus 5)', () => {
    const { banco } = novoProjeto();
    gravarSugestaoAtores(banco, SUGESTAO, ctxSug);
    fazer(banco, { ator: 'Ana Exemplo', pais: 'Uruguai', tipo: 'instituicao' });
    const nova: MapaSugestao = { ...SUGESTAO, 'Ana Exemplo': { pais: 'Peru', tipo: 'partido' }, 'Concejal Ejemplo': { pais: 'Espanha', tipo: 'governo' } };
    const r = gravarSugestaoAtores(banco, nova, { ...ctxSug, versao: '9.9.10' });
    const evs = banco.prepare('SELECT alvo, antes, depois FROM evento WHERE lote = ?').all(r.lote) as { alvo: string; antes: string; depois: string }[];
    expect(evs).toEqual([
      {
        alvo: 'ator:Concejal Ejemplo',
        antes: JSON.stringify({ pais: 'Argentina', tipo: 'governo', fonte: 'sugestao' }),
        depois: JSON.stringify({ pais: 'Espanha', tipo: 'governo', fonte: 'sugestao' }),
      },
    ]);
    expect(info(banco).find((l) => l.ator === 'Ana Exemplo')).toEqual({ ator: 'Ana Exemplo', pais: 'Uruguai', tipo: 'instituicao', fonte: 'pesquisador' });
  });

  test('ator sem entrada na sugestão não ganha linha; ator só da sugestão (sem comentário) também não', () => {
    const { banco } = novoProjeto();
    gravarSugestaoAtores(banco, SUGESTAO, ctxSug);
    expect(info(banco).map((l) => l.ator)).not.toContain('Prefeito Fictício');
    expect(info(banco).map((l) => l.ator)).not.toContain('Ator Sem Comentário');
  });
});

describe('atores.listar', () => {
  test('todos os atores dos comentários, com a linha de ator_info, a sugestão embutida ou nada', () => {
    const { banco } = novoProjeto();
    // antes do lote da sugestão: a sugestão aparece sem estar gravada
    expect(listarAtores(banco, SUGESTAO)).toEqual([
      { ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao', comSugestao: true },
      { ator: 'Concejal Ejemplo', pais: 'Argentina', tipo: 'governo', fonte: 'sugestao', comSugestao: true },
      { ator: 'Prefeito Fictício', pais: '', tipo: '', fonte: 'nenhuma', comSugestao: false },
      { ator: 'Vereadora Ficticia', pais: 'Internacional', tipo: 'outro', fonte: 'sugestao', comSugestao: true },
    ]);
    gravarSugestaoAtores(banco, SUGESTAO, ctxSug);
    fazer(banco, { ator: 'Prefeito Fictício', pais: 'México', tipo: 'pessoa' });
    expect(listarAtores(banco, {}).find((a) => a.ator === 'Prefeito Fictício')).toEqual({ ator: 'Prefeito Fictício', pais: 'México', tipo: 'pessoa', fonte: 'pesquisador', comSugestao: false });
    // a linha gravada vale mesmo que a sugestão embutida mude
    expect(listarAtores(banco, {}).find((a) => a.ator === 'Ana Exemplo')).toEqual({ ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao', comSugestao: false });
  });

  test('comSugestao diz se a lista embutida conhece o ator, venha o valor da correção, da sugestão gravada ou de nada (decide "Voltar à sugestão" ou "Limpar classificação")', () => {
    const { banco } = novoProjeto();
    gravarSugestaoAtores(banco, SUGESTAO, ctxSug);
    // confirmar a sugestão: os mesmos país e tipo, agora do pesquisador; a lista embutida continua conhecendo o ator
    fazer(banco, { ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa' });
    fazer(banco, { ator: 'Prefeito Fictício', pais: 'México', tipo: 'pessoa' });
    const lista = listarAtores(banco, SUGESTAO);
    expect(lista.find((a) => a.ator === 'Ana Exemplo')).toEqual({ ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa', fonte: 'pesquisador', comSugestao: true });
    expect(lista.find((a) => a.ator === 'Prefeito Fictício')).toMatchObject({ fonte: 'pesquisador', comSugestao: false });
    expect(lista.find((a) => a.ator === 'Concejal Ejemplo')).toMatchObject({ fonte: 'sugestao', comSugestao: true });
  });

  test('ator que saiu de todos os comentários continua na lista se tem linha em ator_info', () => {
    const { banco } = novoProjeto();
    fazer(banco, { ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa' });
    const alvo = um<{ video: 'L' | 'E'; id: string }>(banco, "SELECT video, id FROM ator_comentario WHERE ator = 'Ana Exemplo'");
    const r = aplicarLote(banco, { descricao: 'atores', operacoes: [{ tipo: 'atores.mudar', alvo, valor: [] }] }, contexto());
    expect(r.mudou).toEqual(['atores']);
    expect(listarAtores(banco, SUGESTAO).map((a) => a.ator)).toContain('Ana Exemplo');
  });

  test('banco v1 sem ator_info (só leitura): cada ator leva a sugestão embutida, e nada é gravado', () => {
    const { pasta, banco } = novoProjeto();
    banco.exec('DROP TABLE ator_info; PRAGMA user_version = 1');
    banco.fechar();
    const leitura = abrirBanco(join(pasta, 'projeto.sqlite'), { somenteLeitura: true });
    try {
      expect(listarAtores(leitura, SUGESTAO)).toEqual([
        { ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao', comSugestao: true },
        { ator: 'Concejal Ejemplo', pais: 'Argentina', tipo: 'governo', fonte: 'sugestao', comSugestao: true },
        { ator: 'Prefeito Fictício', pais: '', tipo: '', fonte: 'nenhuma', comSugestao: false },
        { ator: 'Vereadora Ficticia', pais: 'Internacional', tipo: 'outro', fonte: 'sugestao', comSugestao: true },
      ]);
    } finally {
      leitura.fechar();
    }
  });
});

describe('atores.classificar (evento ator.classificar)', () => {
  test('classificar, reclassificar, limpar (volta à sugestão) e desfazer, cada um um passo com mudou atores', () => {
    const { pasta, banco } = novoProjeto();
    const pilha = new Pilha();
    const ctx = contexto();
    gravarSugestaoAtores(banco, SUGESTAO, ctxSug);
    const sug = { ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa', fonte: 'sugestao' };

    const r1 = fazer(banco, { ator: 'Ana Exemplo', pais: '  Portugal ', tipo: 'pessoa' }, SUGESTAO, pilha);
    expect(r1.mudou).toEqual(['atores']);
    expect(r1.alvos).toEqual([]);
    expect(info(banco)[0]).toEqual({ ator: 'Ana Exemplo', pais: 'Portugal', tipo: 'pessoa', fonte: 'pesquisador' });
    fazer(banco, { ator: 'Ana Exemplo', pais: 'Portugal', tipo: 'partido' }, SUGESTAO, pilha);
    expect(info(banco)[0]).toMatchObject({ tipo: 'partido', fonte: 'pesquisador' });
    fazer(banco, { ator: 'Ana Exemplo', limpar: true }, SUGESTAO, pilha);
    expect(info(banco)[0]).toEqual(sug);

    const d = pilha.desfazer(banco, ctx);
    if ('recusado' in d) throw new Error(d.motivo);
    expect(d.mudou).toEqual(['atores']);
    expect(info(banco)[0]).toMatchObject({ tipo: 'partido', fonte: 'pesquisador' });
    pilha.desfazer(banco, ctx);
    pilha.desfazer(banco, ctx);
    expect(info(banco)[0]).toEqual(sug);
    expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
    expect(cadeiaQuebrada(banco)).toBeNull();
  });

  test('limpar sem sugestão apaga a linha; limpar o que já está como a sugestão é pulado com aviso', () => {
    const { banco } = novoProjeto();
    fazer(banco, { ator: 'Prefeito Fictício', pais: 'México', tipo: 'pessoa' });
    const r = fazer(banco, { ator: 'Prefeito Fictício', limpar: true });
    expect(um<{ depois: string }>(banco, 'SELECT depois FROM evento WHERE lote = ?', r.lote).depois).toBe('null');
    expect(info(banco)).toEqual([]);
    const pulado = fazer(banco, { ator: 'Prefeito Fictício', limpar: true });
    expect(pulado.lote).toBe(0);
    expect(pulado.avisos).toHaveLength(1);
    expect(pulado.mudou).toEqual([]);
    // sem linha gravada, limpar um ator com sugestão grava a sugestão
    const s = fazer(banco, { ator: 'Concejal Ejemplo', limpar: true });
    expect(s.lote).toBeGreaterThan(0);
    expect(info(banco)).toEqual([{ ator: 'Concejal Ejemplo', pais: 'Argentina', tipo: 'governo', fonte: 'sugestao' }]);
  });

  test('a mesma classificação é pulada com aviso', () => {
    const { banco } = novoProjeto();
    fazer(banco, { ator: 'Ana Exemplo', pais: 'Brasil', tipo: 'pessoa' });
    const r = fazer(banco, { ator: 'Ana Exemplo', pais: 'Brasil ', tipo: 'pessoa' });
    expect(r.lote).toBe(0);
    expect(r.avisos).toHaveLength(1);
  });

  test('ator desconhecido e entrada fora dos limites são recusados, sem gravar nada', () => {
    const { banco } = novoProjeto();
    const antes = eventos(banco);
    expect(() => fazer(banco, { ator: 'Ator Sem Comentário', pais: '', tipo: 'pessoa' })).toThrow(MENSAGEM_ATOR_DESCONHECIDO);
    for (const entrada of [
      { ator: '', pais: '', tipo: 'pessoa' },
      { ator: '   ', pais: '', tipo: 'pessoa' },
      { ator: 'x'.repeat(201), pais: '', tipo: 'pessoa' },
      { ator: 'Ana Exemplo', pais: 'p'.repeat(81), tipo: 'pessoa' },
      { ator: 'Ana Exemplo', pais: '', tipo: 'presidente' },
      { ator: 'Ana Exemplo', pais: '', tipo: 'pessoa', fonte: 'sugestao' },
      { ator: 'Ana Exemplo', limpar: false },
      { ator: 'Ana Exemplo' },
    ])
      expect(() => fazer(banco, entrada), JSON.stringify(entrada)).toThrow(ErroOperacao);
    // 80 caracteres depois do trim vale
    expect(fazer(banco, { ator: ' Ana Exemplo ', pais: ` ${'p'.repeat(80)} `, tipo: '' }).lote).toBeGreaterThan(0);
    expect(eventos(banco)).toBe(antes + 1);
  });

  test('restaurar um ponto de antes da classificação volta a sugestão, com mudou atores', () => {
    const { pasta, banco } = novoProjeto();
    const ctx = contexto();
    gravarSugestaoAtores(banco, SUGESTAO, ctxSug);
    criarPonto(banco, 'Antes de classificar', ctx);
    fazer(banco, { ator: 'Ana Exemplo', pais: 'Chile', tipo: 'pessoa' });
    const r = restaurarPonto(banco, 1, ctx);
    expect(r.mudou).toEqual(['atores']);
    expect(info(banco)[0]).toMatchObject({ pais: 'Brasil', fonte: 'sugestao' });
    expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
  });

  test('a reconstrução vê uma linha de ator_info que não veio de evento', () => {
    const { pasta, banco } = novoProjeto();
    gravarSugestaoAtores(banco, SUGESTAO, ctxSug);
    banco.exec("UPDATE ator_info SET pais = 'Mexido' WHERE ator = 'Ana Exemplo'");
    const r = conferirReconstrucao(pasta, banco);
    expect(r.igual).toBe(false);
    expect(r.diferencas.join('\n')).toMatch(/ator_info Ana Exemplo/);
  });
});

describe('gravações da abertura para escrita (contrato 1.8)', () => {
  const PROPOSTO = { formato: 1 as const, nome: 'Proposta fictícia', grupos: [{ id: 'obra', nome: 'Obra', modo: 'agrupar' as const, codigos: ['APOIO-OBRA'] }] };

  test('na ordem: sugestão de atores e depois o esquema proposto, ambos do programa', () => {
    const { pasta, banco } = novoProjeto();
    gravarNaAbertura(banco, pasta, 'id-projeto-teste', { sugestao: SUGESTAO, proposto: PROPOSTO, versao: '9.9.9', agora: () => AGORA });
    const lotes = banco.prepare('SELECT n, autor, descricao FROM lote WHERE n > 1 ORDER BY n').all() as { n: number; autor: string; descricao: string }[];
    expect(lotes.map((l) => [l.autor, l.descricao])).toEqual([
      ['programa', 'Sugestão de atores (versão 9.9.9)'],
      ['programa', DESCRICAO_PROPOSTO],
    ]);
    expect(listarEsquemas(banco).map((e) => e.nome)).toEqual(['Proposta fictícia']);
    expect(existsSync(join(pasta, 'diario', 'erros.log'))).toBe(false);
    // a segunda abertura não grava nada
    const antes = eventos(banco);
    gravarNaAbertura(banco, pasta, 'id-projeto-teste', { sugestao: SUGESTAO, proposto: PROPOSTO, versao: '9.9.9', agora: () => AGORA });
    expect(eventos(banco)).toBe(antes);
  });

  test('falhas vão para diario/erros.log (só classe e código, sem nomes) e não impedem o resto; a próxima abertura tenta de novo', () => {
    const { pasta, banco } = novoProjeto();
    const ruim = { 'Ana Exemplo': { pais: 'Brasil', tipo: 'presidente' } } as unknown as MapaSugestao;
    const propostoRuim = { formato: 2, nome: 'Proposta quebrada', grupos: [] } as never;
    gravarNaAbertura(banco, pasta, 'id-projeto-teste', { sugestao: ruim, proposto: propostoRuim, versao: '9.9.9', agora: () => AGORA });
    expect(conta(banco, 'SELECT count(*) AS n FROM lote')).toBe(1);
    const log = readFileSync(join(pasta, 'diario', 'erros.log'), 'utf8');
    const linhas = log.trim().split('\n');
    expect(linhas).toHaveLength(2);
    expect(linhas[0]).toMatch(/\tsugestão de atores\t/);
    expect(linhas[1]).toMatch(/\tesquema proposto\t/);
    expect(log).not.toContain('Ana Exemplo');
    expect(log).not.toContain('Proposta quebrada');
    // a próxima abertura, com dados bons, grava os dois
    gravarNaAbertura(banco, pasta, 'id-projeto-teste', { sugestao: SUGESTAO, proposto: PROPOSTO, versao: '9.9.9', agora: () => AGORA });
    expect(conta(banco, 'SELECT count(*) AS n FROM lote')).toBe(3);
  });

  test('com 50 esquemas salvos, o fato vai para o diario/erros.log', () => {
    const { pasta, banco } = novoProjeto();
    for (let i = 1; i <= 50; i++)
      banco.prepare("INSERT INTO esquema_agrupamento (nome, modo, conteudo, situacao) VALUES (?, 'agrupar', ?, 'rascunho')").run(`E${i}`, JSON.stringify({ formato: 1, nome: `E${i}`, grupos: [] }));
    gravarNaAbertura(banco, pasta, 'id-projeto-teste', { sugestao: {}, proposto: PROPOSTO, versao: '9.9.9', agora: () => AGORA });
    expect(readFileSync(join(pasta, 'diario', 'erros.log'), 'utf8')).toMatch(/50 esquemas/);
    expect(conta(banco, "SELECT count(*) AS n FROM evento WHERE tipo = 'esquema.propor'")).toBe(1);
  });
});
