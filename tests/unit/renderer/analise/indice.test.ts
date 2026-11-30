import { expect, test } from 'vitest';
import type { LinhaTabela } from '../../../../src/compartilhado/tipos';
import { atoresMaisCitados, atoresPorPais } from '../../../../src/renderer/analise/atores';
import { paresMaisFrequentes, matriz } from '../../../../src/renderer/analise/coocorrencia';
import { numerosChave, porCategoria, porEstado, porSupercategoria, posicaoPorVideo } from '../../../../src/renderer/analise/contagens';
import { contagemPorComentario, cruzar } from '../../../../src/renderer/analise/cruzamentos';
import { indexar } from '../../../../src/renderer/analise/indice';
import { origemPorVideo } from '../../../../src/renderer/analise/origem';
import { linhaDoTempoDoVideo, porData } from '../../../../src/renderer/analise/tempo';
import { aplic, linha } from '../linhas-teste';
import { cod, esquema, LIVRO, linhasBase, recorte } from './apoio';

test('indexar não muda as linhas nem o livro', () => {
  const linhas = linhasBase();
  const antes = JSON.stringify(linhas);
  const livro = structuredClone(LIVRO);
  indexar(linhas, livro, recorte({ esquema: esquema([{ id: 'g', nome: 'G', modo: 'fundir', codigos: ['A1', 'B1'] }]) }));
  expect(JSON.stringify(linhas)).toBe(antes);
  expect(livro).toEqual(LIVRO);
});

/** 4.335 linhas sintéticas (2.227 + 2.108) com 33 códigos, até 8 por comentário, atores, origens, momentos e datas. */
function linhasGrandes(): { linhas: LinhaTabela[]; livro: ReturnType<typeof cod>[] } {
  let s = 42;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const livro = Array.from({ length: 33 }, (_, i) => cod(`K${i}`, `Categoria ${i}`, `Super ${i % 8}`, i + 1));
  livro.push(cod('SEM', 'Sem tema', 'Sem tema', 99));
  const origens = ['', '', '', 'BR (bandeira)', 'Argentina (declarado); AR (bandeira)', 'Lugar (declarado)', 'MX (bandeira)'];
  const linhas = Array.from({ length: 4335 }, (_, i) => {
    const n = Math.floor(rnd() * 9);
    const codigos = n === 0 ? [aplic('SEM')] : Array.from({ length: n }, () => aplic(`K${Math.floor(rnd() * 33)}`, rnd() < 0.05 ? 'r17' : 'literal'));
    return linha({
      video: i < 2227 ? 'L' : 'E',
      id: `C${i}`,
      codigos,
      posicao: (['A', 'C', 'I'] as const)[i % 3]!,
      atores: rnd() < 0.3 ? [`Ator ${Math.floor(rnd() * 200)}`, `Ator ${Math.floor(rnd() * 200)}`] : [],
      origem: origens[i % origens.length]!,
      momentosSeg: rnd() < 0.17 ? [{ inicio: rnd() * 2800, fim: rnd() * 2800 + 30 }] : [],
      data: new Date(Date.UTC(2025, 0, 1) + Math.floor(rnd() * 400 * 86400000)).toISOString().replace('.000Z', 'Z'),
      grupos: i % 5 === 0 ? ['g'] : [],
    });
  });
  return { linhas, livro };
}

test('desempenho: indexar e todas as contas do Painel e das janelas com 4.335 linhas', () => {
  const { linhas, livro } = linhasGrandes();
  const info = Array.from({ length: 200 }, (_, i) => ({ ator: `Ator ${i}`, pais: `País ${i % 12}`, tipo: 'pessoa' as const, fonte: 'sugestao' as const }));
  const e = esquema([
    { id: 'a', nome: 'Agrupado', modo: 'agrupar', codigos: ['K1', 'K2', 'K3', 'K9'] },
    { id: 'f', nome: 'Fundido', modo: 'fundir', codigos: ['K4', 'K5', 'K20'] },
  ]);
  const tudo = (r: ReturnType<typeof recorte>) => {
    const ix = indexar(linhas, livro, r);
    numerosChave(ix);
    porCategoria(ix);
    porSupercategoria(ix);
    porEstado(ix);
    posicaoPorVideo(ix);
    atoresMaisCitados(ix, 8);
    return ix;
  };
  tudo(recorte()); // aquecimento
  const t0 = performance.now();
  const ix = tudo(recorte({ esquema: e }));
  const painel = performance.now() - t0;
  const t1 = performance.now();
  for (const l of ['categoria', 'supercategoria'] as const) for (const c of ['video', 'posicao', 'ironia', 'camada'] as const) cruzar(ix, l, c);
  contagemPorComentario(ix);
  matriz(ix);
  paresMaisFrequentes(ix, 20);
  atoresPorPais(ix, info);
  origemPorVideo(ix);
  linhaDoTempoDoVideo(ix, 'L');
  linhaDoTempoDoVideo(ix, 'E');
  porData(ix, 'dia');
  porData(ix, 'semana');
  const janelas = performance.now() - t1;
  console.log(`indexar + Painel: ${painel.toFixed(1)} ms; demais contas: ${janelas.toFixed(1)} ms`);
  expect(numerosChave(ix).comentarios).toBe(4335);
  expect(painel).toBeLessThan(300);
  expect(janelas).toBeLessThan(1000);
});
