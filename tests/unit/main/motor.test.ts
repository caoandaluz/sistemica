import { afterAll, describe, expect, test } from 'vitest';
import type { Operacao } from '../../../src/compartilhado/operacoes';
import type { Banco } from '../../../src/main/db/abrir';
import { hashEvento } from '../../../src/main/db/eventos';
import { aplicarLote, ErroOperacao, ErroPermissao } from '../../../src/main/db/motor';
import { cadeiaQuebrada, conta, contexto, limparProjetos, novoProjeto, um } from './projeto-teste';

afterAll(limparProjetos);

const L = (id: string) => ({ video: 'L' as const, id });
const adicionar = (alvo: { video: 'L' | 'E'; id: string }, codigo: string, citacao = 'trecho'): Operacao => ({
  tipo: 'codigo.adicionar', alvo, codigo, citacao, fonte: 'especialista', camada: 'literal',
});
type Evento = { n: number; lote: number; classe: string; tipo: string; alvo: string; antes: string; depois: string; hash_anterior: string; hash: string };
const eventos = (b: Banco, lote: number) => b.prepare('SELECT * FROM evento WHERE lote = ? ORDER BY n').all(lote) as Evento[];
const estado = (b: Banco, id: string, col = 'estado') => um<Record<string, string>>(b, `SELECT ${col} AS v FROM comentario_estado WHERE video = 'L' AND id = ?`, id).v;
const ativas = (b: Banco, id: string) =>
  b.prepare("SELECT id, codigo FROM aplicacao WHERE video = 'L' AND comentario = ? AND ativa = 1 ORDER BY id").all(id) as { id: number; codigo: string }[];

describe('aplicarLote', () => {
  test('mudar estado grava um lote, um evento, e muda o estado', () => {
    const { banco: b } = novoProjeto();
    const r = aplicarLote(b, { descricao: 'Marcar confiável', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }] }, contexto());
    expect(r).toEqual({ lote: 2, avisos: [], alvos: [L('C0001')], mudou: [] });
    expect(estado(b, 'C0001')).toBe('confiavel');
    const [e, ...resto] = eventos(b, 2);
    expect(resto).toEqual([]);
    expect(e).toMatchObject({ n: 2, classe: 'dados', tipo: 'estado.mudar', alvo: 'L:C0001', antes: '"nao_revisado"', depois: '"confiavel"' });
    expect(um(b, 'SELECT * FROM lote WHERE n = 2')).toEqual({
      n: 2, autor: 'Pesquisador Teste', criado_em: '2026-11-26T13:00:00.000Z', descricao: 'Marcar confiável', desfazivel: 1, desfaz_lote: null,
    });
  });

  test('hash encadeado continua do evento 1', () => {
    const { banco: b } = novoProjeto();
    aplicarLote(b, { descricao: 'x', operacoes: [{ tipo: 'posicao.mudar', alvo: L('C0001'), valor: 'C' }] }, contexto());
    const e1 = um<Evento>(b, 'SELECT * FROM evento WHERE n = 1');
    const e2 = eventos(b, 2)[0]!;
    const lote = um<{ autor: string; criado_em: string }>(b, 'SELECT * FROM lote WHERE n = 2');
    expect(e2.hash_anterior).toBe(e1.hash);
    expect(
      hashEvento(e1.hash, {
        n: 2, lote: 2, autor: lote.autor, criado_em: lote.criado_em, desfaz_lote: null, classe: 'dados', tipo: 'posicao.mudar', versao: 1,
        alvo: 'L:C0001', antes: '"A"', depois: '"C"', motivo: '',
      }),
    ).toBe(e2.hash);
    expect(cadeiaQuebrada(b)).toBeNull();
  });

  test('operação já no estado final é pulada e volta em avisos', () => {
    const { banco: b } = novoProjeto();
    const r = aplicarLote(
      b,
      { descricao: 'x', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'nao_revisado' }, { tipo: 'estado.mudar', alvo: L('C0002'), valor: 'confiavel' }] },
      contexto(),
    );
    expect(r.avisos).toEqual(['L C0001 já estava como não revisado']);
    expect(r.alvos).toEqual([L('C0002')]);
    expect(eventos(b, r.lote).map((e) => e.alvo)).toEqual(['L:C0002']);

    const tudo = aplicarLote(b, { descricao: 'y', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0002'), valor: 'confiavel' }] }, contexto());
    expect(tudo).toEqual({ lote: 0, avisos: ['L C0002 já estava como confiável'], alvos: [], mudou: [] });
    expect(conta(b, 'SELECT count(*) n FROM lote')).toBe(2);
    expect(conta(b, 'SELECT count(*) n FROM evento')).toBe(2);
  });

  test('códigos exigem modo administrador', () => {
    const { banco: b } = novoProjeto();
    const ctx = contexto(false);
    const ops: Operacao[] = [
      adicionar(L('C0001'), 'SEG'),
      { tipo: 'codigo.remover', alvo: L('C0001'), aplicacaoId: 1 },
      { tipo: 'codigo.reativar', alvo: L('C0001'), aplicacaoId: 1 },
      { tipo: 'codigo.criar', id: 'NOVO', nome: 'Novo', supercategoria: 'S' },
      { tipo: 'categoria.renomear', codigo: 'SEG', nome: 'Outro' },
    ];
    for (const op of ops) expect(() => aplicarLote(b, { descricao: 'x', operacoes: [op] }, ctx), op.tipo).toThrow(ErroPermissao);
    // misturada com operação comum, o lote inteiro é recusado
    expect(() =>
      aplicarLote(b, { descricao: 'x', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' }, ops[0]!] }, ctx),
    ).toThrow(ErroPermissao);
    expect(conta(b, 'SELECT count(*) n FROM evento')).toBe(1);
    // as operações comuns não pedem o modo
    expect(aplicarLote(b, { descricao: 'x', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' }] }, ctx).lote).toBe(2);
  });

  test('código novo recebe id a partir de 1.000.000', () => {
    const { banco: b } = novoProjeto();
    const r = aplicarLote(b, { descricao: 'x', operacoes: [adicionar(L('C0001'), 'SEG', 'um'), adicionar(L('C0002'), 'SEG', 'dois')] }, contexto());
    const novas = b.prepare('SELECT * FROM aplicacao WHERE id >= 1000000 ORDER BY id').all();
    const [e1, e2] = eventos(b, r.lote);
    expect(novas).toEqual([
      { id: 1000000, video: 'L', comentario: 'C0001', codigo: 'SEG', citacao: 'um', fonte: 'especialista', regra: '', trecho_video: '', camada: 'literal', proveniencia: `evento:${e1!.n}`, ativa: 1 },
      { id: 1000001, video: 'L', comentario: 'C0002', codigo: 'SEG', citacao: 'dois', fonte: 'especialista', regra: '', trecho_video: '', camada: 'literal', proveniencia: `evento:${e2!.n}`, ativa: 1 },
    ]);
    expect(e1).toMatchObject({ tipo: 'codigo.adicionar', alvo: 'L:C0001', antes: 'null' });
    expect(JSON.parse(e1!.depois)).toEqual({ aplicacaoId: 1000000, codigo: 'SEG', citacao: 'um', fonte: 'especialista', regra: '', trecho_video: '', camada: 'literal' });
    expect(r.alvos).toEqual([L('C0001'), L('C0002')]);
  });

  test('adicionar o mesmo código com a mesma citação é pulado; com outra citação, não', () => {
    const { banco: b } = novoProjeto();
    aplicarLote(b, { descricao: 'x', operacoes: [adicionar(L('C0001'), 'SEG', 'um')] }, contexto());
    const r = aplicarLote(b, { descricao: 'x', operacoes: [adicionar(L('C0001'), 'SEG', 'um'), adicionar(L('C0001'), 'SEG', 'outro')] }, contexto());
    expect(r.avisos).toEqual(['L C0001 já tinha o código SEG com essa citação']);
    expect(ativas(b, 'C0001').map((a) => a.codigo)).toEqual(['ELOGIO-VIDEO', 'SEG', 'SEG']);
  });

  test('SEM sai ao acrescentar o primeiro tema (qualquer camada)', () => {
    const { banco: b } = novoProjeto();
    expect(ativas(b, 'C0016')).toEqual([{ id: 18, codigo: 'SEM' }]);
    const r = aplicarLote(b, { descricao: 'x', operacoes: [adicionar(L('C0016'), 'SEG')] }, contexto());
    const evs = eventos(b, r.lote);
    expect(evs.map((e) => [e.tipo, e.alvo])).toEqual([['codigo.adicionar', 'L:C0016'], ['codigo.remover', 'L:C0016']]);
    expect(JSON.parse(evs[1]!.antes)).toMatchObject({ aplicacaoId: 18, codigo: 'SEM' });
    expect(evs[1]!.depois).toBe('null');
    expect(ativas(b, 'C0016')).toEqual([{ id: 1000000, codigo: 'SEG' }]);
    expect(conta(b, 'SELECT count(*) n FROM lote')).toBe(2);
  });

  test('SEM volta ao remover a última aplicação ativa, reativando a antiga', () => {
    const { banco: b } = novoProjeto();
    aplicarLote(b, { descricao: 'x', operacoes: [adicionar(L('C0016'), 'SEG')] }, contexto());
    const r = aplicarLote(b, { descricao: 'y', operacoes: [{ tipo: 'codigo.remover', alvo: L('C0016'), aplicacaoId: 1000000 }] }, contexto());
    const evs = eventos(b, r.lote);
    expect(evs.map((e) => e.tipo)).toEqual(['codigo.remover', 'codigo.adicionar']);
    expect(JSON.parse(evs[1]!.depois)).toMatchObject({ aplicacaoId: 18, codigo: 'SEM' });
    expect(ativas(b, 'C0016')).toEqual([{ id: 18, codigo: 'SEM' }]);
    expect(conta(b, "SELECT count(*) n FROM aplicacao WHERE codigo = 'SEM'")).toBe(1);
  });

  test('SEM novo com fonte programa quando nunca houve SEM', () => {
    const { banco: b } = novoProjeto();
    const r = aplicarLote(b, { descricao: 'x', operacoes: [{ tipo: 'codigo.remover', alvo: L('C0001'), aplicacaoId: 1 }] }, contexto());
    const evs = eventos(b, r.lote);
    expect(evs.map((e) => e.tipo)).toEqual(['codigo.remover', 'codigo.adicionar']);
    expect(um(b, 'SELECT * FROM aplicacao WHERE id = 1000000')).toEqual({
      id: 1000000, video: 'L', comentario: 'C0001', codigo: 'SEM', citacao: '', fonte: 'programa', regra: '', trecho_video: '', camada: 'literal',
      proveniencia: `evento:${evs[1]!.n}`, ativa: 1,
    });
    expect(um(b, 'SELECT ativa FROM aplicacao WHERE id = 1')).toEqual({ ativa: 0 });
  });

  test('comentário só com R17: remover uma das duas não traz SEM; remover as duas traz', () => {
    const { banco: b } = novoProjeto();
    const r1 = aplicarLote(b, { descricao: 'x', operacoes: [{ tipo: 'codigo.remover', alvo: L('C0021'), aplicacaoId: 23 }] }, contexto());
    expect(eventos(b, r1.lote).map((e) => e.tipo)).toEqual(['codigo.remover']);
    const r2 = aplicarLote(b, { descricao: 'y', operacoes: [{ tipo: 'codigo.remover', alvo: L('C0021'), aplicacaoId: 24 }] }, contexto());
    expect(eventos(b, r2.lote).map((e) => e.tipo)).toEqual(['codigo.remover', 'codigo.adicionar']);
    expect(ativas(b, 'C0021')).toEqual([{ id: 1000000, codigo: 'SEM' }]);
  });

  test('o SEM só é composto em comentários cujas aplicações o lote mexeu', () => {
    const { banco: b } = novoProjeto();
    // L C0020 vem da origem sem tema e sem SEM: mudar o estado não normaliza
    aplicarLote(b, { descricao: 'x', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0020'), valor: 'analisar' }] }, contexto());
    expect(ativas(b, 'C0020')).toEqual([]);
    // tirar e pôr de volta no mesmo lote não deixa SEM
    const r = aplicarLote(
      b,
      { descricao: 'y', operacoes: [{ tipo: 'codigo.remover', alvo: L('C0001'), aplicacaoId: 1 }, { tipo: 'codigo.reativar', alvo: L('C0001'), aplicacaoId: 1 }] },
      contexto(),
    );
    expect(eventos(b, r.lote).map((e) => e.tipo)).toEqual(['codigo.remover', 'codigo.adicionar']);
    expect(ativas(b, 'C0001')).toEqual([{ id: 1, codigo: 'ELOGIO-VIDEO' }]);
  });

  test('codigo.reativar grava codigo.adicionar com o id existente', () => {
    const { banco: b } = novoProjeto();
    aplicarLote(b, { descricao: 'x', operacoes: [{ tipo: 'codigo.remover', alvo: L('C0021'), aplicacaoId: 23 }] }, contexto());
    const r = aplicarLote(b, { descricao: 'y', operacoes: [{ tipo: 'codigo.reativar', alvo: L('C0021'), aplicacaoId: 23 }] }, contexto());
    const [e] = eventos(b, r.lote);
    expect(e).toMatchObject({ tipo: 'codigo.adicionar', antes: 'null' });
    expect(JSON.parse(e!.depois)).toMatchObject({ aplicacaoId: 23, codigo: 'APOIO-OBRA', fonte: 'video', regra: 'R17', camada: 'r17' });
    expect(um(b, 'SELECT ativa, proveniencia FROM aplicacao WHERE id = 23')).toEqual({ ativa: 1, proveniencia: 'origem:ficticio/lote-L-002.jsonl' });
    const de_novo = aplicarLote(b, { descricao: 'z', operacoes: [{ tipo: 'codigo.reativar', alvo: L('C0021'), aplicacaoId: 23 }] }, contexto());
    expect(de_novo).toEqual({ lote: 0, avisos: ['L C0021: a aplicação 23 já estava ativa'], alvos: [], mudou: [] });
  });

  test('operação direta sobre SEM é recusada', () => {
    const { banco: b } = novoProjeto();
    const ops: Operacao[] = [
      adicionar(L('C0001'), 'SEM'),
      { tipo: 'codigo.remover', alvo: L('C0016'), aplicacaoId: 18 },
      { tipo: 'codigo.criar', id: 'SEM', nome: 'x', supercategoria: 'y' },
      { tipo: 'categoria.renomear', codigo: 'SEM', nome: 'Outro' },
    ];
    for (const op of ops) expect(() => aplicarLote(b, { descricao: 'x', operacoes: [op] }, contexto()), op.tipo).toThrow(ErroOperacao);
    expect(conta(b, 'SELECT count(*) n FROM evento')).toBe(1);
  });

  test('entradas inválidas são recusadas com ErroOperacao', () => {
    const { banco: b } = novoProjeto();
    const ops: unknown[] = [
      { tipo: 'anotacao.editar', alvo: L('C0001'), anotacaoId: 1 },
      adicionar(L('C0001'), ''),
      adicionar(L('C0001'), 'NAO-EXISTE'),
      adicionar(L('C0019'), 'SEG'), // excluído: sem estado
      { tipo: 'codigo.criar', id: ' ', nome: 'x', supercategoria: 'y' },
      { tipo: 'codigo.criar', id: 'K1', nome: '', supercategoria: 'y' },
      { tipo: 'codigo.criar', id: 'SEG', nome: 'x', supercategoria: 'y' },
      { tipo: 'categoria.renomear', codigo: 'SEG', nome: '' },
      { tipo: 'categoria.renomear', codigo: 'NAO-EXISTE', nome: 'x' },
      { tipo: 'codigo.remover', alvo: L('C0001'), aplicacaoId: 0 },
      { tipo: 'codigo.remover', alvo: L('C0001'), aplicacaoId: -1 },
      { tipo: 'codigo.remover', alvo: L('C0001'), aplicacaoId: 2 }, // é de L C0002
      { tipo: 'codigo.reativar', alvo: L('C0001'), aplicacaoId: 999999 },
      { tipo: 'anotacao.remover', alvo: L('C0001'), anotacaoId: 0 },
      { tipo: 'anotacao.remover', alvo: L('C0001'), anotacaoId: 77 },
      { tipo: 'estado.mudar', alvo: L('C0001'), valor: 'outro' },
      { tipo: 'tudo.apagar', alvo: L('C0001') },
    ];
    for (const op of ops)
      expect(() => aplicarLote(b, { descricao: 'x', operacoes: [op as Operacao] }, contexto()), JSON.stringify(op)).toThrow(ErroOperacao);
    expect(() => aplicarLote(b, { descricao: '', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'analisar' }] }, contexto())).toThrow(ErroOperacao);
    expect(() => aplicarLote(b, { descricao: 'x', operacoes: [] }, contexto())).toThrow(ErroOperacao);
    expect(conta(b, 'SELECT count(*) n FROM evento')).toBe(1);
  });

  test('anotação de outro comentário é recusada', () => {
    const { banco: b } = novoProjeto();
    aplicarLote(b, { descricao: 'x', operacoes: [{ tipo: 'anotacao.criar', alvo: L('C0002'), texto: 'nota' }] }, contexto());
    expect(() => aplicarLote(b, { descricao: 'x', operacoes: [{ tipo: 'anotacao.remover', alvo: L('C0001'), anotacaoId: 1 }] }, contexto())).toThrow(ErroOperacao);
  });

  test('atores.mudar troca a lista inteira, com ordem e regra', () => {
    const { banco: b } = novoProjeto();
    const valor = [{ ator: 'Ana Exemplo', regra: '' }, { ator: 'Novo Ator', regra: 'R10-H4' }, { ator: 'Vereadora Ficticia', regra: 'R10-H4' }];
    const r = aplicarLote(b, { descricao: 'x', operacoes: [{ tipo: 'atores.mudar', alvo: L('C0023'), valor }] }, contexto());
    expect(b.prepare("SELECT ordem, ator, regra FROM ator_comentario WHERE video = 'L' AND id = 'C0023' ORDER BY ordem").all()).toEqual(
      valor.map((a, ordem) => ({ ordem, ...a })),
    );
    const [e] = eventos(b, r.lote);
    expect(JSON.parse(e!.antes)).toEqual([{ ator: 'Vereadora Ficticia', regra: 'R10-H4' }, { ator: 'Ana Exemplo', regra: 'R10-H4' }]);
    expect(JSON.parse(e!.depois)).toEqual(valor);
    aplicarLote(b, { descricao: 'y', operacoes: [{ tipo: 'atores.mudar', alvo: L('C0023'), valor: [] }] }, contexto());
    expect(conta(b, "SELECT count(*) n FROM ator_comentario WHERE video = 'L' AND id = 'C0023'")).toBe(0);
    expect(aplicarLote(b, { descricao: 'z', operacoes: [{ tipo: 'atores.mudar', alvo: L('C0023'), valor: [] }] }, contexto()).lote).toBe(0);
  });

  test('posição, ironia, origem e comentário rápido', () => {
    const { banco: b } = novoProjeto();
    aplicarLote(
      b,
      {
        descricao: 'x',
        operacoes: [
          { tipo: 'posicao.mudar', alvo: L('C0001'), valor: 'I' },
          { tipo: 'ironia.mudar', alvo: L('C0001'), valor: 'contra' },
          { tipo: 'origem.mudar', alvo: L('C0001'), valor: 'BR' },
          { tipo: 'comentario_rapido.mudar', alvo: L('C0001'), valor: 'ver de novo' },
        ],
      },
      contexto(),
    );
    expect(um(b, "SELECT posicao, ironia, origem_declarada, comentario_rapido FROM comentario_estado WHERE video = 'L' AND id = 'C0001'")).toEqual({
      posicao: 'I', ironia: 'contra', origem_declarada: 'BR', comentario_rapido: 'ver de novo',
    });
  });

  test('anotação: criar, editar, remover (ativa = 0)', () => {
    const { banco: b } = novoProjeto();
    const r1 = aplicarLote(b, { descricao: 'x', operacoes: [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'primeira' }] }, contexto());
    const linha = um<Record<string, unknown>>(b, 'SELECT * FROM anotacao');
    expect(linha).toEqual({ id: 1, video: 'L', comentario: 'C0001', autor: 'Pesquisador Teste', criada_em: '2026-11-26T13:00:00.000Z', texto: 'primeira', ativa: 1 });
    expect(JSON.parse(eventos(b, r1.lote)[0]!.depois)).toEqual({ anotacaoId: 1, autor: 'Pesquisador Teste', criada_em: '2026-11-26T13:00:00.000Z', texto: 'primeira' });

    const r2 = aplicarLote(b, { descricao: 'y', operacoes: [{ tipo: 'anotacao.editar', alvo: L('C0001'), anotacaoId: 1, texto: 'segunda' }] }, contexto());
    const e2 = eventos(b, r2.lote)[0]!;
    expect([JSON.parse(e2.antes).texto, JSON.parse(e2.depois).texto]).toEqual(['primeira', 'segunda']);
    expect(um(b, 'SELECT texto FROM anotacao WHERE id = 1')).toEqual({ texto: 'segunda' });
    expect(aplicarLote(b, { descricao: 'y', operacoes: [{ tipo: 'anotacao.editar', alvo: L('C0001'), anotacaoId: 1, texto: 'segunda' }] }, contexto()).lote).toBe(0);

    const r3 = aplicarLote(b, { descricao: 'z', operacoes: [{ tipo: 'anotacao.remover', alvo: L('C0001'), anotacaoId: 1 }] }, contexto());
    expect(eventos(b, r3.lote)[0]!.depois).toBe('null');
    expect(um(b, 'SELECT ativa FROM anotacao WHERE id = 1')).toEqual({ ativa: 0 });
    // anotação removida não se edita
    expect(() => aplicarLote(b, { descricao: 'w', operacoes: [{ tipo: 'anotacao.editar', alvo: L('C0001'), anotacaoId: 1, texto: 'x' }] }, contexto())).toThrow(ErroOperacao);
    // o id segue do maior, mesmo de removida
    aplicarLote(b, { descricao: 'w', operacoes: [{ tipo: 'anotacao.criar', alvo: L('C0002'), texto: 'outra' }] }, contexto());
    expect(conta(b, "SELECT id n FROM anotacao WHERE comentario = 'C0002'")).toBe(2);
  });

  test('codigo.criar e categoria.renomear', () => {
    const { banco: b } = novoProjeto();
    const maxOrdem = conta(b, 'SELECT max(ordem) n FROM codigo');
    const r = aplicarLote(b, { descricao: 'x', operacoes: [{ tipo: 'codigo.criar', id: 'NOVO', nome: 'Novo código', supercategoria: 'Outros' }] }, contexto());
    const e = eventos(b, r.lote)[0]!;
    expect(e).toMatchObject({ tipo: 'codigo.criar', alvo: 'codigo:NOVO', antes: 'null' });
    expect(JSON.parse(e.depois)).toEqual({ id: 'NOVO', nome: 'Novo código', supercategoria: 'Outros', ordem: maxOrdem + 1, definicao: '' });
    expect(um(b, "SELECT * FROM codigo WHERE id = 'NOVO'")).toEqual({
      id: 'NOVO', nome: 'Novo código', supercategoria: 'Outros', ordem: maxOrdem + 1, definicao: '', inclui: '', nao_inclui: '', criado_por: `evento:${e.n}`, ativo: 1,
    });
    expect(r.alvos).toEqual([]);

    const r2 = aplicarLote(b, { descricao: 'y', operacoes: [{ tipo: 'categoria.renomear', codigo: 'NOVO', nome: 'Renomeado' }] }, contexto());
    expect(eventos(b, r2.lote)[0]).toMatchObject({ tipo: 'categoria.renomear', alvo: 'codigo:NOVO', antes: '"Novo código"', depois: '"Renomeado"' });
    expect(um(b, "SELECT nome FROM codigo WHERE id = 'NOVO'")).toEqual({ nome: 'Renomeado' });
    // o código novo já pode ser aplicado
    aplicarLote(b, { descricao: 'z', operacoes: [adicionar(L('C0001'), 'NOVO')] }, contexto());
    expect(ativas(b, 'C0001').map((a) => a.codigo)).toEqual(['ELOGIO-VIDEO', 'NOVO']);
  });

  test('erro no meio do lote não grava nada', () => {
    const { banco: b } = novoProjeto();
    expect(() =>
      aplicarLote(
        b,
        {
          descricao: 'x',
          operacoes: [
            { tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' },
            adicionar(L('C0002'), 'SEG'),
            { tipo: 'estado.mudar', alvo: L('C9999'), valor: 'confiavel' },
          ],
        },
        contexto(),
      ),
    ).toThrow(ErroOperacao);
    expect(estado(b, 'C0001')).toBe('nao_revisado');
    expect(conta(b, 'SELECT count(*) n FROM aplicacao WHERE id >= 1000000')).toBe(0);
    expect(conta(b, 'SELECT count(*) n FROM evento')).toBe(1);
    expect(conta(b, 'SELECT count(*) n FROM lote')).toBe(1);
    // e o banco segue utilizável
    expect(aplicarLote(b, { descricao: 'y', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }] }, contexto()).lote).toBe(2);
  });

  test('lote de 500 operações em seleção é um lote só', () => {
    const { banco: b } = novoProjeto();
    const alvos = (b.prepare('SELECT video, id FROM comentario_estado ORDER BY video, id').all() as { video: 'L' | 'E'; id: string }[]).map((a) => ({ ...a }));
    const operacoes: Operacao[] = Array.from({ length: 500 }, (_, i) => ({ tipo: 'comentario_rapido.mudar', alvo: alvos[i % alvos.length]!, valor: `nota ${i}` }));
    const r = aplicarLote(b, { descricao: 'Comentário rápido em 500', operacoes }, contexto());
    expect(r.lote).toBe(2);
    expect(r.alvos).toHaveLength(alvos.length);
    expect(conta(b, 'SELECT count(*) n FROM lote')).toBe(2);
    expect(conta(b, 'SELECT count(*) n FROM evento WHERE lote = 2')).toBe(500);
    expect(cadeiaQuebrada(b)).toBeNull();
  });
});

describe('categoria.renomear (contrato 3.2, v1.9) e mudou: livro', () => {
  const renomear = (codigo: string, nome: string): Operacao => ({ tipo: 'categoria.renomear', codigo, nome });
  const nomeDe = (b: Banco, id: string) => um<{ nome: string }>(b, 'SELECT nome FROM codigo WHERE id = ?', id).nome;
  const aplicar = (b: Banco, op: Operacao) => aplicarLote(b, { descricao: 'Renomear', operacoes: [op] }, contexto());

  test('vazio, só espaços, 81 grafemas e nome de outro código sem maiúsculas nem acentos: recusados, nada gravado', () => {
    const { banco: b } = novoProjeto();
    const outro = nomeDe(b, 'CUSTO-OBRA'); // "Custo da obra"
    const recusados = [
      renomear('SEG', ''),
      renomear('SEG', '   '),
      renomear('SEG', 'é'.repeat(81)),
      renomear('SEG', '👍🏽'.repeat(81)),
      renomear('SEG', outro),
      renomear('SEG', ` ${outro.toUpperCase()} `),
      renomear('SEG', 'CÚSTO DA ÓBRA'),
    ];
    for (const op of recusados) expect(() => aplicar(b, op), JSON.stringify(op)).toThrow(ErroOperacao);
    expect(conta(b, 'SELECT count(*) n FROM evento')).toBe(1);
    expect(nomeDe(b, 'SEG')).toBe('Segurança');
  });

  test('80 grafemas (emoji com tom de pele conta um) passam, com trim; a mensagem diz o motivo', () => {
    const { banco: b } = novoProjeto();
    const longo = '👍🏽'.repeat(80);
    expect(aplicar(b, renomear('SEG', `  ${longo}  `)).lote).toBe(2);
    expect(nomeDe(b, 'SEG')).toBe(longo);
    expect(() => aplicar(b, renomear('PRESO', 'custo da obra'))).toThrow(/Já existe outro código com esse nome \(CUSTO-OBRA\)/);
    expect(() => aplicar(b, renomear('PRESO', 'x'.repeat(81)))).toThrow('O nome do código precisa ter de 1 a 80 caracteres.');
    expect(() => aplicar(b, { tipo: 'codigo.criar', id: 'K9', nome: 'x'.repeat(81), supercategoria: 'S' })).toThrow('O nome do código precisa ter de 1 a 80 caracteres.');
  });

  test('o próprio código não conta: só mudar maiúsculas ou acentos do próprio nome vale; igual ao atual é pulado', () => {
    const { banco: b } = novoProjeto();
    const r = aplicar(b, renomear('SEG', 'SEGURANÇA'));
    expect(r.mudou).toEqual(['livro']);
    expect(nomeDe(b, 'SEG')).toBe('SEGURANÇA');
    const igual = aplicar(b, renomear('SEG', ' SEGURANÇA '));
    expect(igual).toEqual({ lote: 0, avisos: ['o código SEG já se chamava SEGURANÇA'], alvos: [], mudou: [] });
  });

  test('um código inativo conta como colisão; supercategoria e grupo de esquema não contam', () => {
    const { banco: b } = novoProjeto();
    aplicar(b, { tipo: 'codigo.criar', id: 'NOVO', nome: 'Código novo', supercategoria: 'Outros' });
    b.prepare("UPDATE codigo SET ativo = 0 WHERE id = 'NOVO'").run(); // como um codigo.criar desfeito
    expect(() => aplicar(b, renomear('SEG', 'codigo novo'))).toThrow(ErroOperacao);
    // nome de supercategoria ("Risco", a do próprio SEG; "Custo", de outros) não colide
    expect(aplicar(b, renomear('SEG', 'Risco')).lote).toBeGreaterThan(0);
    expect(aplicar(b, renomear('PRESO', 'Custo')).lote).toBeGreaterThan(0);
  });

  test('nome de um código desativado: a recusa diz que é desativado, sem o id que o livro não lista; o ativo tem prioridade', () => {
    const { banco: b } = novoProjeto();
    aplicar(b, { tipo: 'codigo.criar', id: 'ATLAS-7', nome: 'Código antigo', supercategoria: 'Outros' });
    b.prepare("UPDATE codigo SET ativo = 0 WHERE id = 'ATLAS-7'").run();
    let erro: unknown;
    try {
      aplicar(b, renomear('SEG', 'CÓDIGO ANTIGO'));
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(ErroOperacao);
    expect((erro as Error).message).toBe('Já existe um código desativado com esse nome, que o livro não mostra. Escolha outro nome.');
    expect((erro as Error).message).not.toContain('ATLAS-7');
    // dois com o mesmo nome (um ativo e um desativado): a mensagem cita o ativo
    b.prepare("UPDATE codigo SET nome = 'Duplo' WHERE id IN ('ATLAS-7', 'PRESO')").run();
    expect(() => aplicar(b, renomear('SEG', 'duplo'))).toThrow('Já existe outro código com esse nome (PRESO). Escolha outro nome.');
  });

  test('codigo.criar passa pela mesma validação do nome', () => {
    const { banco: b } = novoProjeto();
    const criar = (id: string, nome: string): Operacao => ({ tipo: 'codigo.criar', id, nome, supercategoria: 'Outros' });
    for (const op of [criar('K1', 'Segurança'), criar('K2', 'segurança'), criar('K3', 'x'.repeat(81))]) expect(() => aplicar(b, op), JSON.stringify(op)).toThrow(ErroOperacao);
    const r = aplicar(b, criar('K4', '  Nome novo  '));
    expect(r.mudou).toEqual(['livro']);
    expect(nomeDe(b, 'K4')).toBe('Nome novo');
  });

  test("mudou: ['livro'] ao renomear, ao desfazer e ao refazer; o esquema ativo continua igual e com o código", async () => {
    const { banco: b } = novoProjeto();
    const { salvarEsquema, ativarEsquema, esquemaAtivo, valorAtivo } = await import('../../../src/main/db/esquemas');
    const { Pilha } = await import('../../../src/main/db/pilha');
    const { id } = salvarEsquema(b, { conteudo: { formato: 1, nome: 'E', grupos: [{ id: 'g1', nome: 'Riscos', modo: 'agrupar', codigos: ['SEG', 'PRESO'] }] } }, '2026-11-27T10:00:00.000Z');
    await ativarEsquema(b, id, contexto(), async () => undefined);
    const ativoAntes = valorAtivo(b);
    const pilha = new Pilha();
    const r = aplicar(b, renomear('SEG', 'Riscos')); // igual ao nome do grupo: vale
    pilha.registrar(r.lote, 'Renomear', b);
    expect(r.mudou).toEqual(['livro']);
    expect(valorAtivo(b)).toBe(ativoAntes);
    expect(esquemaAtivo(b)!.grupos[0]!.codigos).toEqual(['SEG', 'PRESO']);
    const d = pilha.desfazer(b, contexto());
    expect(d).toMatchObject({ mudou: ['livro'] });
    expect(nomeDe(b, 'SEG')).toBe('Segurança');
    const f = pilha.refazer(b, contexto());
    expect(f).toMatchObject({ mudou: ['livro'] });
    expect(nomeDe(b, 'SEG')).toBe('Riscos');
    expect(valorAtivo(b)).toBe(ativoAntes);
    // um lote com esquema, atores e livro lista os três, nessa ordem
    const { mudouDosTipos } = await import('../../../src/main/db/eventos');
    expect(mudouDosTipos(['categoria.renomear', 'atores.mudar', 'esquema.ativar'])).toEqual(['esquema', 'atores', 'livro']);
  });
});

describe('codigo.criar reaproveita um código desativado que não é da origem (contrato 3.2, v1.9; Tarefa 9)', () => {
  const criar = (id: string, nome: string, supercategoria = 'Novos do ATLAS.ti'): Operacao => ({ tipo: 'codigo.criar', id, nome, supercategoria });
  const linha = (b: Banco, id: string) => um<{ nome: string; supercategoria: string; ativo: number; criado_por: string }>(b, 'SELECT nome, supercategoria, ativo, criado_por FROM codigo WHERE id = ?', id);

  test('criar, desfazer e criar de novo o mesmo id: reativa a linha com o nome e a supercategoria novos, antes null; reconstruir igual', async () => {
    const { pasta, banco: b } = novoProjeto();
    const { Pilha } = await import('../../../src/main/db/pilha');
    const { conferirReconstrucao } = await import('../../../src/main/db/reconstruir');
    const pilha = new Pilha();
    const r1 = aplicarLote(b, { descricao: 'Criar', operacoes: [criar('ATLAS-1', 'Teste reajuste')] }, contexto());
    pilha.registrar(r1.lote, 'Criar', b);
    const criadoPor = linha(b, 'ATLAS-1').criado_por;
    pilha.desfazer(b, contexto());
    expect(linha(b, 'ATLAS-1').ativo).toBe(0);
    const r2 = aplicarLote(b, { descricao: 'Criar de novo', operacoes: [criar('ATLAS-1', 'Teste reajuste outro', 'Custo')] }, contexto());
    expect(r2.lote).toBeGreaterThan(0);
    expect(r2.mudou).toEqual(['livro']);
    const e = eventos(b, r2.lote)[0]!;
    expect(e).toMatchObject({ tipo: 'codigo.criar', alvo: 'codigo:ATLAS-1', antes: 'null' });
    expect(linha(b, 'ATLAS-1')).toEqual({ nome: 'Teste reajuste outro', supercategoria: 'Custo', ativo: 1, criado_por: criadoPor });
    // o reativado se desfaz e se refaz como um código criado
    pilha.registrar(r2.lote, 'Criar de novo', b);
    pilha.desfazer(b, contexto());
    expect(linha(b, 'ATLAS-1').ativo).toBe(0);
    pilha.refazer(b, contexto());
    expect(linha(b, 'ATLAS-1')).toMatchObject({ nome: 'Teste reajuste outro', ativo: 1 });
    expect(conferirReconstrucao(pasta, b)).toEqual({ igual: true, diferencas: [] });
    expect(cadeiaQuebrada(b)).toBeNull();
  });

  test('o nome do reativado passa pela validação (o próprio não conta; outro código ativo ou desativado conta)', () => {
    const { banco: b } = novoProjeto();
    aplicarLote(b, { descricao: 'x', operacoes: [criar('ATLAS-1', 'Primeiro'), criar('ATLAS-2', 'Segundo')] }, contexto());
    b.prepare("UPDATE codigo SET ativo = 0 WHERE id IN ('ATLAS-1', 'ATLAS-2')").run(); // como um codigo.criar desfeito
    expect(() => aplicarLote(b, { descricao: 'x', operacoes: [criar('ATLAS-1', 'segundo')] }, contexto())).toThrow(ErroOperacao);
    expect(() => aplicarLote(b, { descricao: 'x', operacoes: [criar('ATLAS-1', 'Segurança')] }, contexto())).toThrow(/Já existe outro código com esse nome \(SEG\)/);
    expect(aplicarLote(b, { descricao: 'x', operacoes: [criar('ATLAS-1', ' PRIMEIRO ')] }, contexto()).lote).toBeGreaterThan(0);
    expect(linha(b, 'ATLAS-1')).toMatchObject({ nome: 'PRIMEIRO', ativo: 1 });
  });

  test('código ativo com o mesmo id, código da origem desativado e id reservado: recusados, nada gravado', () => {
    const { banco: b } = novoProjeto();
    aplicarLote(b, { descricao: 'x', operacoes: [criar('ATLAS-1', 'Primeiro')] }, contexto());
    const eventosAntes = conta(b, 'SELECT count(*) n FROM evento');
    expect(() => aplicarLote(b, { descricao: 'x', operacoes: [criar('ATLAS-1', 'Outro nome')] }, contexto())).toThrow('o código ATLAS-1 já existe');
    b.prepare("UPDATE codigo SET ativo = 0 WHERE id = 'SEG'").run();
    expect(() => aplicarLote(b, { descricao: 'x', operacoes: [criar('SEG', 'Outro nome')] }, contexto())).toThrow('o código SEG já existe');
    expect(() => aplicarLote(b, { descricao: 'x', operacoes: [criar('super:Custo', 'Outro nome')] }, contexto())).toThrow(/reservado/);
    expect(conta(b, 'SELECT count(*) n FROM evento')).toBe(eventosAntes);
  });
});
