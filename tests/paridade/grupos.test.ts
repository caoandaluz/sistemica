// Paridade dos grupos de Verificar, dos códigos e da numeração com os dados reais. Pulado quando
// SISTEMICA_DADOS_REAIS não está definida (CI). Só confere números; nenhum dado real é impresso.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { lerCodigos, ORDEM_CODIGOS } from '../../src/origem/codigos';
import { lerCorpus } from '../../src/origem/corpus';
import { gerarGrupos, type GrupoVerificar } from '../../src/origem/grupos';
import { lerMestre } from '../../src/origem/mestre';
import { numerarAplicacoes } from '../../src/origem/numerar';
import { caminhosDaPesquisa } from '../../src/origem/preparar';
import type { Comentario, RegistroMestre } from '../../src/origem/tipos';

const R = process.env.SISTEMICA_DADOS_REAIS;

describe.skipIf(!R)('paridade de grupos e códigos com os dados reais', () => {
  const c = caminhosDaPesquisa(R ?? '');
  // Leitura preguiçosa: sem SISTEMICA_DADOS_REAIS o corpo do describe ainda roda (só os testes são pulados).
  const cache: { v?: { registros: RegistroMestre[]; corpus: Comentario[]; grupos: GrupoVerificar[] } } = {};
  const dados = () =>
    (cache.v ??= (() => {
      const registros = lerMestre(c.mestre);
      const corpus = lerCorpus(c.corpus);
      const divergencias = JSON.parse(readFileSync(c.divergencias, 'utf8'));
      return { registros, corpus, grupos: gerarGrupos(registros, corpus, divergencias) };
    })());

  const ESPERADOS: Record<string, number> = {
    duvidas: 472,
    'r10-h4': 24,
    'r13-h3': 47,
    divergencias: 73,
    r17: 216,
    'video-r8-r9-r16': 222,
    ironia: 128,
    contrario: 159,
    raros: 391,
    'seis-ou-mais': 118,
    coordenada: 147,
  };

  for (const [id, n] of Object.entries(ESPERADOS)) {
    test(`grupo ${id}: ${n} membros`, () => {
      expect(dados().grupos.find((g) => g.id === id)!.membros).toHaveLength(n);
    });
  }

  test('só os 11 grupos, sem pergunta-N', () => {
    expect(dados().grupos.map((g) => g.id).sort()).toEqual(Object.keys(ESPERADOS).sort());
  });

  test('membros de cada grupo existem no corpus', () => {
    const chaves = new Set(dados().corpus.map((x) => `${x.video} ${x.id}`));
    for (const g of dados().grupos) for (const m of g.membros) expect(chaves.has(`${m.video} ${m.id}`)).toBe(true);
  });

  test('codigos.json: 34 códigos, na ordem de ORDEM_CODIGOS, com SEM', () => {
    const codigos = lerCodigos(readFileSync(c.livro, 'utf8'));
    expect(codigos).toHaveLength(34);
    expect(codigos.map((x) => x.id)).toEqual([...ORDEM_CODIGOS]);
    expect(codigos.every((x) => x.nome !== '' && x.definicao !== '' && x.supercategoria !== '')).toBe(true);
  });

  test('todo código usado no mestre existe no livro', () => {
    const ids = new Set(lerCodigos(readFileSync(c.livro, 'utf8')).map((x) => x.id));
    for (const r of dados().registros) for (const a of r.codigos) expect(ids.has(a.codigo)).toBe(true);
  });

  test('numerarAplicacoes dá 7.937 ids, de 1 a 7.937', () => {
    const ids = numerarAplicacoes(dados().registros).flat();
    expect(ids).toHaveLength(7937);
    expect(ids[0]).toBe(1);
    expect(ids.at(-1)).toBe(7937);
  });

  test('respostas só nos dois grupos e com ids dentro da numeração', () => {
    const maximo = numerarAplicacoes(dados().registros).flat().length;
    for (const g of dados().grupos) expect(g.respostas !== undefined).toBe(g.id === 'r10-h4' || g.id === 'r13-h3');
    for (const g of dados().grupos.filter((x) => x.respostas)) {
      expect(g.respostas!.sim).toEqual([]);
      for (const o of g.respostas!.nao) {
        if (o.tipo !== 'codigo.remover') continue;
        expect(o.aplicacaoId).toBeGreaterThanOrEqual(1);
        expect(o.aplicacaoId).toBeLessThanOrEqual(maximo);
      }
    }
  });
});
