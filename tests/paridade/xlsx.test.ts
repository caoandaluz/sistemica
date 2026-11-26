import { copyFileSync, cpSync, existsSync, mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { beforeAll, describe, expect, test } from 'vitest';
import { exportarCsv } from '../../src/exportar/csv';
import { exportarOds } from '../../src/exportar/ods';
import { exportarXlsx } from '../../src/exportar/xlsx';
import { abrirBanco, type Banco } from '../../src/main/db/abrir';
import { criarBancoDaOrigem } from '../../src/main/db/criar';
import { lerPlanilha, type CelulaLida, type PlanilhaLida } from '../unit/exportar/ler';

// Paridade com a planilha v1.4 entregue ao especialista. Só roda localmente (SISTEMICA_DADOS_REAIS) e nunca imprime texto de comentário.
const R = process.env.SISTEMICA_DADOS_REAIS;
const PROJETO = R ? join(R, 'app', 'projeto-teste') : '';
const REFERENCIA = R ? join(dirname(R), 'contexto rafael', 'Analise dos comentarios - Laje e Eduardo - v1.4.xlsx') : '';
const pronto = !!R && existsSync(join(PROJETO, 'origem', 'grupos-verificar.json')) && existsSync(REFERENCIA);


/** Descreve a diferença sem revelar o conteúdo (só tipos, tamanhos e a posição do primeiro caractere diferente). */
function descrever(a: CelulaLida, b: CelulaLida): string | null {
  if (a.formula === null && a.tipo !== b.tipo) return `tipo ${a.tipo} (gerado) x ${b.tipo} (v1.4)`;
  if (a.formula !== b.formula) return 'fórmula diferente';
  // a v1.4 não guarda o resultado das fórmulas (o Excel recalcula ao abrir); o gerado guarda, e outro teste confere o resultado
  if (a.formula !== null) return null;
  if (a.valor === b.valor) return null;
  if (typeof a.valor === 'string' && typeof b.valor === 'string') {
    let i = 0;
    while (i < a.valor.length && a.valor[i] === b.valor[i]) i++;
    return `texto diferente (tamanhos ${a.valor.length} x ${b.valor.length}, primeira diferença na posição ${i})`;
  }
  return `valor diferente (${String(a.valor)} x ${String(b.valor)})`;
}

function diferencas(gerado: PlanilhaLida, ref: PlanilhaLida, aba: string, colunasComparadas: number | null): string[] {
  const g = gerado.celulas(aba);
  const r = ref.celulas(aba);
  const vazia: CelulaLida = { tipo: 'vazio', valor: null, formula: null };
  const saida: string[] = [];
  const refs = new Set([...r.keys()]);
  // células do gerado dentro da faixa comparada também entram (para pegar célula a mais)
  const dentro = (k: string) => {
    if (colunasComparadas === null) return true;
    const col = /^[A-Z]+/.exec(k)![0];
    const n = [...col].reduce((s, ch) => s * 26 + ch.charCodeAt(0) - 64, 0);
    return n <= colunasComparadas;
  };
  for (const k of g.keys()) if (dentro(k)) refs.add(k);
  for (const k of refs) {
    if (!dentro(k)) continue;
    const d = descrever(g.get(k) ?? vazia, r.get(k) ?? vazia);
    if (d) saida.push(`${aba}!${k}: ${d}`);
    if (saida.length >= 40) break;
  }
  return saida;
}

describe.skipIf(!pronto)('exportação do banco real contra a v1.4', () => {
  let banco: Banco;
  let pasta: string;
  let ref: PlanilhaLida;
  let gerado: PlanilhaLida;
  let xlsx: string;

  beforeAll(async () => {
    pasta = join(mkdtempSync(join(tmpdir(), 'sis-paridade-xlsx-')), 'projeto');
    cpSync(join(PROJETO, 'origem'), join(pasta, 'origem'), { recursive: true });
    copyFileSync(join(PROJETO, 'manifesto.json'), join(pasta, 'manifesto.json'));
    criarBancoDaOrigem(pasta);
    banco = abrirBanco(join(pasta, 'projeto.sqlite'), { somenteLeitura: true });
    const ev = banco.prepare('SELECT n, hash, (SELECT alvo FROM evento WHERE n = 1) AS id FROM evento ORDER BY n DESC LIMIT 1').get() as { n: number; hash: string; id: string };
    xlsx = join(pasta, 'saida.xlsx');
    const t0 = performance.now();
    await exportarXlsx(banco, xlsx, { idProjeto: ev.id, ultimoEvento: ev.n, hashUltimoEvento: ev.hash });
    console.log(`[desempenho] xlsx: ${Math.round(performance.now() - t0)} ms, ${Math.round(statSync(xlsx).size / 1024)} KiB, rss ${Math.round(process.memoryUsage().rss / 1048576)} MiB`);
    gerado = lerPlanilha(xlsx);
    ref = lerPlanilha(REFERENCIA);
  }, 300_000);

  test('mesmas abas, na mesma ordem (mais a _sistemica oculta no fim)', () => {
    expect(gerado.nomes).toEqual([...ref.nomes, '_sistemica']);
    expect(gerado.ocultas).toEqual(['_sistemica']);
  });

  test('Comentários igual à v1.4 (valor e tipo), exceto as 3 colunas novas', () => {
    expect(ref.linhas('Comentários')[0]!.length).toBe(57);
    expect(diferencas(gerado, ref, 'Comentários', 57)).toEqual([]);
    expect(gerado.linhas('Comentários').length).toBe(ref.linhas('Comentários').length);
    const cab = gerado.linhas('Comentários')[0]!;
    expect(cab.slice(-3)).toEqual(['Estado de revisão', 'Comentário rápido', 'Anotações']);
    expect(cab).toHaveLength(60);
  });

  test('Códigos igual à v1.4, exceto "ID da aplicação"', () => {
    expect(diferencas(gerado, ref, 'Códigos', 10)).toEqual([]);
    expect(gerado.linhas('Códigos').length).toBe(ref.linhas('Códigos').length);
    expect(gerado.linhas('Códigos')[0]![10]).toBe('ID da aplicação');
  });

  test('Livro de códigos e Excluídos iguais à v1.4', () => {
    expect(diferencas(gerado, ref, 'Livro de códigos', null)).toEqual([]);
    expect(diferencas(gerado, ref, 'Excluídos', null)).toEqual([]);
  });

  test('Contagens: as mesmas fórmulas, célula a célula', () => {
    expect(diferencas(gerado, ref, 'Contagens', null)).toEqual([]);
    const f = [...ref.celulas('Contagens').values()].filter((c) => c.formula !== null).length;
    expect(f).toBe(168);
  });

  test('Contagens: o resultado guardado de cada fórmula bate com a contagem refeita sobre a aba Comentários gerada', () => {
    const l = gerado.linhas('Comentários');
    const cab = l[0]!;
    const dados = l.slice(1);
    const cont = gerado.linhas('Contagens');
    const total = (v: string) => dados.filter((x) => x[0] === v).length;
    expect(cont[1]![3]).toBe(total('Laje'));
    expect(cont[1]![4]).toBe(total('Eduardo'));
    let conferidos = 0;
    for (const linha of cont.slice(2)) {
      const cod = linha[0];
      if (typeof cod !== 'string' || !cab.includes(cod)) continue;
      const j = cab.indexOf(cod);
      const n = (v: string) => dados.filter((x) => x[0] === v && x[j] === 1).length;
      expect([linha[3], linha[4], linha[5]]).toEqual([n('Laje'), n('Eduardo'), n('Laje') + n('Eduardo')]);
      conferidos++;
    }
    expect(conferidos).toBe(33);
  });

  test('Leia primeiro: mesmos rótulos nas linhas da v1.4 (os valores variam)', () => {
    const rotulos = (p: PlanilhaLida) => p.linhas('Leia primeiro').map((l) => (l[1] === null ? null : l[0]));
    expect(rotulos(gerado).slice(0, 13)).toEqual(rotulos(ref));
  });

  test('ods e csv do banco real exportam, e o tempo de cada formato fica registrado', async () => {
    const ods = join(pasta, 'saida.ods');
    let t0 = performance.now();
    await exportarOds(banco, ods);
    console.log(`[desempenho] ods: ${Math.round(performance.now() - t0)} ms, ${Math.round(statSync(ods).size / 1024)} KiB, rss ${Math.round(process.memoryUsage().rss / 1048576)} MiB`);
    const csv = join(pasta, 'saida.csv');
    t0 = performance.now();
    await exportarCsv(banco, csv, { separador: ';' });
    console.log(`[desempenho] csv: ${Math.round(performance.now() - t0)} ms, ${Math.round(statSync(csv).size / 1024)} KiB, rss ${Math.round(process.memoryUsage().rss / 1048576)} MiB`);
    const o = lerPlanilha(ods);
    expect(o.nomes).toEqual(gerado.nomes);
    for (const aba of ['Comentários', 'Códigos', 'Livro de códigos', 'Excluídos']) {
      const colunas = aba === 'Comentários' ? 60 : aba === 'Códigos' ? 11 : null;
      expect(diferencas(o, gerado, aba, colunas), `ods x xlsx em ${aba}`).toEqual([]);
    }
    expect(statSync(csv).size).toBeGreaterThan(1_000_000);
  }, 300_000);
});
