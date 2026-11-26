import { describe, expect, it } from 'vitest';
import type { Operacao } from '../../../src/compartilhado/operacoes';
import { OperacaoZ } from '../../../src/compartilhado/operacoes';
import { chaveAlvo, type Alvo, type LinhaTabela } from '../../../src/compartilhado/tipos';
import { descricaoDoLote, operacoesDeCodigos, operacoesEmSelecao, substituirEm } from '../../../src/renderer/tabela/edicao';
import { aplic, linha } from './linhas-teste';

const alvoDe = (l: LinhaTabela): Alvo => ({ video: l.video, id: l.id });
const mapa = (ls: LinhaTabela[]) => new Map(ls.map((l) => [chaveAlvo(l), l]));

describe('operacoesDeCodigos', () => {
  it('marcar um código novo gera codigo.adicionar com citação vazia e fonte especialista', () => {
    const l = linha({ id: 'C0001', video: 'L', codigos: [aplic('APOIO-OBRA')] });
    const ops = operacoesDeCodigos(l, new Set(['APOIO-OBRA', 'IMIGRACAO']));
    expect(ops).toEqual([{ tipo: 'codigo.adicionar', alvo: { video: 'L', id: 'C0001' }, codigo: 'IMIGRACAO', citacao: '', fonte: 'especialista', camada: 'literal' }]);
    for (const o of ops) expect(OperacaoZ.safeParse(o).success).toBe(true);
  });

  it('desmarcar remove só aplicações literais', () => {
    const l = linha({ id: 'C0002', codigos: [aplic('APOIO-OBRA', 'literal', 11), aplic('DEMORA-OBRA', 'r17', 12)] });
    expect(operacoesDeCodigos(l, new Set())).toEqual([{ tipo: 'codigo.remover', alvo: alvoDe(l), aplicacaoId: 11 }]);
  });

  it('código com duas aplicações literais desmarcado gera dois codigo.remover', () => {
    const l = linha({ id: 'C0003', codigos: [aplic('APOIO-OBRA', 'literal', 21), aplic('APOIO-OBRA', 'literal', 22)] });
    const ops = operacoesDeCodigos(l, new Set());
    expect(ops.map((o) => (o.tipo === 'codigo.remover' ? o.aplicacaoId : null))).toEqual([21, 22]);
  });

  it('R17 e SEM nunca entram', () => {
    const l = linha({ id: 'C0004', codigos: [aplic('SEM', 'literal', 31), aplic('DEMORA-OBRA', 'r17', 32), aplic('APOIO-OBRA', 'literal', 33)] });
    // desmarcar tudo: só o literal comum sai; SEM e R17 ficam
    expect(operacoesDeCodigos(l, new Set())).toEqual([{ tipo: 'codigo.remover', alvo: alvoDe(l), aplicacaoId: 33 }]);
    // marcar SEM não gera nada
    expect(operacoesDeCodigos(l, new Set(['SEM', 'APOIO-OBRA']))).toEqual([]);
    // marcar um código que a linha só tem em R17 acrescenta uma aplicação literal
    expect(operacoesDeCodigos(l, new Set(['APOIO-OBRA', 'DEMORA-OBRA'])).map((o) => o.tipo)).toEqual(['codigo.adicionar']);
  });

  it('sem mudança, nenhuma operação', () => {
    const l = linha({ id: 'C0005', codigos: [aplic('APOIO-OBRA')] });
    expect(operacoesDeCodigos(l, new Set(['APOIO-OBRA']))).toEqual([]);
  });
});

describe('operacoesEmSelecao', () => {
  const doze = Array.from({ length: 12 }, (_, i) => linha({ id: `C${String(i + 1).padStart(4, '0')}`, video: i % 2 ? 'L' : 'E' }));
  const alvos = doze.map(alvoDe);

  it('estado em 12 alvos gera 12 operações (as já no estado final voltam como aviso do principal)', () => {
    const ops = operacoesEmSelecao(alvos, { tipo: 'estado', valor: 'analisar' }, mapa(doze));
    expect(ops).toHaveLength(12);
    expect(ops.every((o) => o.tipo === 'estado.mudar' && o.valor === 'analisar')).toBe(true);
  });

  it('adicionar código pula quem já o tem em aplicação literal', () => {
    const com = linha({ id: 'C0100', codigos: [aplic('APOIO-OBRA')] });
    const sem = linha({ id: 'C0101' });
    const r17 = linha({ id: 'C0102', codigos: [aplic('APOIO-OBRA', 'r17')] });
    const ops = operacoesEmSelecao([com, sem, r17].map(alvoDe), { tipo: 'adicionarCodigo', codigo: 'APOIO-OBRA' }, mapa([com, sem, r17]));
    expect(ops.map((o) => (o.tipo === 'codigo.adicionar' ? o.alvo.id : null))).toEqual(['C0101', 'C0102']);
    expect(ops[0]).toMatchObject({ citacao: '', fonte: 'especialista', camada: 'literal' });
  });

  it('remover código tira todas as aplicações literais, uma operação por aplicação, e deixa R17', () => {
    const a = linha({ id: 'C0200', codigos: [aplic('APOIO-OBRA', 'literal', 41), aplic('APOIO-OBRA', 'literal', 42)] });
    const b = linha({ id: 'C0201', codigos: [aplic('APOIO-OBRA', 'r17', 43)] });
    const c = linha({ id: 'C0202' });
    const ops = operacoesEmSelecao([a, b, c].map(alvoDe), { tipo: 'removerCodigo', codigo: 'APOIO-OBRA' }, mapa([a, b, c]));
    expect(ops.map((o) => (o.tipo === 'codigo.remover' ? o.aplicacaoId : null))).toEqual([41, 42]);
  });

  it('SEM nunca é adicionado nem removido', () => {
    const l = linha({ id: 'C0300', codigos: [aplic('SEM', 'literal', 51)] });
    expect(operacoesEmSelecao([alvoDe(l)], { tipo: 'adicionarCodigo', codigo: 'SEM' }, mapa([l]))).toEqual([]);
    expect(operacoesEmSelecao([alvoDe(l)], { tipo: 'removerCodigo', codigo: 'SEM' }, mapa([l]))).toEqual([]);
  });

  it('anotar cria uma anotação por alvo', () => {
    const ops = operacoesEmSelecao(alvos.slice(0, 3), { tipo: 'anotar', texto: 'conferir' }, mapa(doze));
    expect(ops).toHaveLength(3);
    expect(ops.every((o) => o.tipo === 'anotacao.criar' && o.texto === 'conferir')).toBe(true);
  });
});

describe('substituirEm', () => {
  const a = linha({ id: 'C0001', comentarioRapido: 'falta Europa e Europa' });
  const b = linha({ id: 'C0002', comentarioRapido: 'nada' });
  const c = linha({ id: 'C0003', comentarioRapido: 'Europa', nAnotacoes: 2 });
  const anotacoes = new Map([[chaveAlvo(c), [{ anotacaoId: 7, texto: 'ver Europa' }, { anotacaoId: 8, texto: 'sem' }]]]);

  it('conta ocorrências e gera comentario_rapido.mudar e anotacao.editar', () => {
    const r = substituirEm([a, b, c], anotacoes, 'Europa', 'EUR', { comentarioRapido: true, anotacoes: true });
    expect(r.ocorrencias).toBe(4);
    expect(r.operacoes).toEqual<Operacao[]>([
      { tipo: 'comentario_rapido.mudar', alvo: alvoDe(a), valor: 'falta EUR e EUR' },
      { tipo: 'comentario_rapido.mudar', alvo: alvoDe(c), valor: 'EUR' },
      { tipo: 'anotacao.editar', alvo: alvoDe(c), anotacaoId: 7, texto: 'ver EUR' },
    ]);
    for (const o of r.operacoes) expect(OperacaoZ.safeParse(o).success).toBe(true);
  });

  it('respeita onde: só comentário rápido, só anotações', () => {
    const so = substituirEm([a, b, c], anotacoes, 'Europa', 'X', { comentarioRapido: true, anotacoes: false });
    expect(so.ocorrencias).toBe(3);
    expect(so.operacoes.every((o) => o.tipo === 'comentario_rapido.mudar')).toBe(true);
    const an = substituirEm([a, b, c], anotacoes, 'Europa', 'X', { comentarioRapido: false, anotacoes: true });
    expect(an.ocorrencias).toBe(1);
    expect(an.operacoes.map((o) => o.tipo)).toEqual(['anotacao.editar']);
  });

  it('texto a localizar vazio não faz nada; igual ao novo também não', () => {
    expect(substituirEm([a], anotacoes, '', 'X', { comentarioRapido: true, anotacoes: true })).toEqual({ operacoes: [], ocorrencias: 0 });
    expect(substituirEm([a], anotacoes, 'Europa', 'Europa', { comentarioRapido: true, anotacoes: true })).toEqual({ operacoes: [], ocorrencias: 0 });
  });

  it('é literal: caracteres de expressão regular valem como texto, e $ no novo texto não é especial', () => {
    const l = linha({ id: 'C0009', comentarioRapido: 'a.b (c) a.b' });
    const r = substituirEm([l], new Map(), 'a.b', '$&', { comentarioRapido: true, anotacoes: false });
    expect(r.ocorrencias).toBe(2);
    expect(r.operacoes).toEqual([{ tipo: 'comentario_rapido.mudar', alvo: alvoDe(l), valor: '$& (c) $&' }]);
  });
});

describe('descricaoDoLote', () => {
  it('um comentário: vídeo e id', () => {
    expect(descricaoDoLote({ tipo: 'estado', valor: 'confiavel' }, [{ video: 'L', id: 'C0474' }])).toBe('Estado de L C0474: confiável');
    expect(descricaoDoLote({ tipo: 'codigos' }, [{ video: 'E', id: 'C0536' }])).toBe('Códigos de E C0536');
  });

  it('vários: a contagem', () => {
    const doze = Array.from({ length: 12 }, (_, i) => ({ video: 'E' as const, id: `C${String(i + 1).padStart(4, '0')}` }));
    expect(descricaoDoLote({ tipo: 'estado', valor: 'analisar' }, doze)).toBe('Estado de 12 comentários: analisar');
    expect(descricaoDoLote({ tipo: 'adicionarCodigo', nome: 'Europa' }, doze)).toBe('Códigos de 12 comentários: adicionar Europa');
    expect(descricaoDoLote({ tipo: 'anotar' }, doze)).toBe('Anotação em 12 comentários');
  });

  it('substituir cabe em 300 caracteres mesmo com textos longos', () => {
    const d = descricaoDoLote({ tipo: 'substituir', de: 'x'.repeat(400), para: 'y', ocorrencias: 3 }, [{ video: 'L', id: 'C0001' }]);
    expect(d.length).toBeLessThanOrEqual(300);
    expect(d.length).toBeGreaterThan(0);
  });
});
