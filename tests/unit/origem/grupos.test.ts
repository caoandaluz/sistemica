import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { lerCorpus } from '../../../src/origem/corpus';
import { gerarGrupos } from '../../../src/origem/grupos';
import { lerMestre } from '../../../src/origem/mestre';
import { numerarAplicacoes } from '../../../src/origem/numerar';
import { fixture } from './fixture';

const registros = lerMestre(fixture('mestre.jsonl'));
const corpus = lerCorpus(fixture('corpus_comentarios.csv'));
const divergencias = JSON.parse(readFileSync(fixture('divergencias-concordancia.json'), 'utf8'));
const grupos = gerarGrupos(registros, corpus, divergencias);
const grupo = (id: string) => grupos.find((g) => g.id === id)!;
const ids = (id: string) => grupo(id).membros.map((m) => `${m.video} ${m.id}`).sort();

// Tabela "Grupos de Verificar esperados" do LEIA-ME do projeto fictício.
const ESPERADOS: Record<string, string[]> = {
  duvidas: ['L C0014', 'L C0027', 'E C0014'],
  'r10-h4': ['L C0018', 'L C0023', 'L C0024', 'E C0017'],
  'r13-h3': ['L C0024'],
  divergencias: ['L C0005', 'E C0005', 'L C0017'],
  r17: ['L C0017', 'L C0021'],
  'video-r8-r9-r16': ['L C0001', 'L C0003', 'L C0006', 'L C0025', 'E C0001', 'E C0003', 'E C0006', 'E C0020'],
  ironia: ['L C0007', 'L C0015', 'L C0018', 'E C0007', 'E C0015'],
  contrario: ['L C0005', 'L C0005.R01', 'L C0006', 'L C0007', 'L C0014', 'L C0015', 'L C0022', 'L C0023', 'L C0024', 'L C0026', 'E C0004', 'E C0005.R01', 'E C0007', 'E C0009', 'E C0014', 'E C0015', 'E C0018', 'E C0021'],
  raros: ['L C0026'],
  'seis-ou-mais': ['L C0022'],
  coordenada: ['L C0027'],
};

describe('gerarGrupos (fictício)', () => {
  test('11 grupos, sem pergunta-N', () => {
    expect(grupos.map((g) => g.id).sort()).toEqual(Object.keys(ESPERADOS).sort());
  });
  for (const [id, esperado] of Object.entries(ESPERADOS)) {
    test(`membros de ${id}`, () => expect(ids(id)).toEqual([...esperado].sort()));
  }
  test('todo grupo tem título e explicação; só r10-h4 e r13-h3 têm respostas', () => {
    for (const g of grupos) {
      expect(g.titulo).not.toBe('');
      expect(g.explicacao).not.toBe('');
      expect(g.respostas !== undefined).toBe(g.id === 'r10-h4' || g.id === 'r13-h3');
    }
  });
  test('membros sem repetição', () => {
    for (const g of grupos) expect(new Set(ids(g.id)).size).toBe(g.membros.length);
  });
});

describe('respostas (fictício)', () => {
  const numeros = numerarAplicacoes(registros);
  const indice = (video: string, id: string) => registros.findIndex((r) => r.video === video && r.id === id);
  const posicoes = (video: string, id: string, regra: string) =>
    registros[indice(video, id)]!.codigos.flatMap((a, i) => (a.regra === regra ? [i] : []));

  test('sim = nenhuma operação', () => {
    expect(grupo('r10-h4').respostas!.sim).toEqual([]);
    expect(grupo('r13-h3').respostas!.sim).toEqual([]);
  });
  test('r13-h3 nao: remove a aplicação de L C0024 com R13-H3, pelo id de numerarAplicacoes', () => {
    const pos = posicoes('L', 'C0024', 'R13-H3');
    expect(pos.length).toBe(1);
    expect(grupo('r13-h3').respostas!.nao).toEqual([
      { tipo: 'codigo.remover', alvo: { video: 'L', id: 'C0024' }, aplicacaoId: numeros[indice('L', 'C0024')]![pos[0]!]! },
    ]);
  });
  test('r10-h4 nao: remove as aplicações R10-H4 e tira os atores R10-H4, mantendo a regra dos demais', () => {
    const nao = grupo('r10-h4').respostas!.nao;
    const removidos = nao.filter((o) => o.tipo === 'codigo.remover');
    const esperados = registros.flatMap((r, k) =>
      r.codigos.flatMap((a, i) =>
        a.regra === 'R10-H4' ? [{ tipo: 'codigo.remover', alvo: { video: r.video, id: r.id }, aplicacaoId: numeros[k]![i]! }] : [],
      ),
    );
    expect(esperados.length).toBeGreaterThan(0);
    expect(removidos).toEqual(esperados);

    const atoresOps = nao.filter((o) => o.tipo === 'atores.mudar');
    expect(atoresOps.length).toBeGreaterThan(0);
    for (const op of atoresOps) {
      if (op.tipo !== 'atores.mudar') throw new Error('tipo inesperado');
      const r = registros.find((x) => x.video === op.alvo.video && x.id === op.alvo.id)!;
      const regras = r.atores_por_regra ?? {};
      expect(op.valor).toEqual(r.atores.filter((a) => regras[a] !== 'R10-H4').map((a) => ({ ator: a, regra: regras[a] ?? '' })));
      expect(r.atores.length).toBeGreaterThan(op.valor.length);
    }
  });
});
