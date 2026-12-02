import { copyFileSync, cpSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { COLUNAS_NOVAS_CODIGOS, COLUNAS_NOVAS_COMENTARIOS } from '../../src/exportar/modelo';
import { exportarPlanilhaDoBanco, type EntradaPlanilha } from '../../src/exportar/planilha';
import { abrirBanco, copiaInstantanea, type Banco } from '../../src/main/db/abrir';
import { criarBancoDaOrigem } from '../../src/main/db/criar';
import { lerPlanilha, type CelulaLida, type PlanilhaLida } from '../unit/exportar/ler';
import { limparTemporarias, temporaria } from '../temporarias';

afterAll(limparTemporarias);

// Paridade com a planilha v1.4 entregue ao especialista (contrato 2.8, v1.9): célula a célula igual à v1.4 até a última
// coluna dela, as colunas novas no fim. A planilha sai pelo mesmo caminho do trabalho `exportar-planilha` (cópia
// instantânea e `exportarPlanilhaDoBanco`), com o tempo registrado. Só roda localmente (SISTEMICA_DADOS_REAIS), sobre
// cópias numa pasta temporária, e nunca imprime texto de comentário: só números.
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

  let n = 0;
  /** Exporta como o trabalho faz: cópia instantânea, aberta só para leitura, e os bytes; registra tempo e tamanho. */
  async function exportar(entrada: EntradaPlanilha, rotulo: string): Promise<Uint8Array> {
    const t0 = performance.now();
    const copiaArq = join(pasta, `copia-${++n}.sqlite`);
    copiaInstantanea(banco, copiaArq);
    const tCopia = performance.now() - t0;
    const copia = abrirBanco(copiaArq, { somenteLeitura: true });
    try {
      const r = await exportarPlanilhaDoBanco(copia, entrada, { progresso: () => undefined, cancelado: () => false });
      if (!(r instanceof Uint8Array)) throw new Error('recusou');
      console.log(`[desempenho] ${rotulo}: ${Math.round(performance.now() - t0)} ms (cópia ${Math.round(tCopia)} ms), ${Math.round(r.length / 1024)} KiB, rss ${Math.round(process.memoryUsage().rss / 1048576)} MiB`);
      return r;
    } finally {
      copia.fechar();
    }
  }

  beforeAll(async () => {
    pasta = join(temporaria(join(tmpdir(), 'sis-paridade-xlsx-')), 'projeto');
    cpSync(join(PROJETO, 'origem'), join(pasta, 'origem'), { recursive: true });
    copyFileSync(join(PROJETO, 'manifesto.json'), join(pasta, 'manifesto.json'));
    criarBancoDaOrigem(pasta);
    banco = abrirBanco(join(pasta, 'projeto.sqlite'), { somenteLeitura: true });
    gerado = lerPlanilha(await exportar({ formato: 'xlsx' }, 'xlsx'));
    ref = lerPlanilha(REFERENCIA);
  }, 300_000);

  test('mesmas abas, na mesma ordem (mais a _sistemica oculta no fim)', () => {
    expect(gerado.nomes).toEqual([...ref.nomes, '_sistemica']);
    expect(gerado.ocultas).toEqual(['_sistemica']);
  });

  test('Comentários igual à v1.4 (valor e tipo) até a última coluna dela; as 4 colunas novas no fim', () => {
    const ultima = ref.linhas('Comentários')[0]!.length;
    expect(ultima).toBe(57);
    expect(diferencas(gerado, ref, 'Comentários', ultima)).toEqual([]);
    expect(gerado.linhas('Comentários').length).toBe(ref.linhas('Comentários').length);
    const cab = gerado.linhas('Comentários')[0]!;
    expect(cab.slice(ultima)).toEqual(COLUNAS_NOVAS_COMENTARIOS);
    // sem esquema ativo (o banco criado da origem não tem): a coluna do grupo fica vazia
    const j = cab.indexOf('Grupos do esquema ativo');
    expect(gerado.linhas('Comentários').slice(1).every((l) => l[j] === null)).toBe(true);
  });

  test('Códigos igual à v1.4 até a última coluna dela; ID da aplicação, Grupo do esquema ativo e Retirar no fim', () => {
    const ultima = ref.linhas('Códigos')[0]!.length;
    expect(ultima).toBe(10);
    expect(diferencas(gerado, ref, 'Códigos', ultima)).toEqual([]);
    expect(gerado.linhas('Códigos').length).toBe(ref.linhas('Códigos').length);
    expect(gerado.linhas('Códigos')[0]!.slice(ultima)).toEqual(['ID da aplicação', ...COLUNAS_NOVAS_CODIGOS]);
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

  test('Leia primeiro: mesmos rótulos nas linhas da v1.4 (os valores variam); as linhas novas depois', () => {
    const rotulos = (p: PlanilhaLida) => p.linhas('Leia primeiro').map((l) => (l[1] === null ? null : l[0]));
    const v14 = rotulos(ref);
    expect(rotulos(gerado).slice(0, v14.length)).toEqual(v14);
    expect(rotulos(gerado).slice(v14.length)).toEqual([null, 'Projeto', 'Último evento', 'Hash do último evento', 'Esquema ativo']);
    expect(gerado.linhas('_sistemica').map((l) => l[0])).toEqual(['formato', 'idProjeto', 'ultimoEvento', 'hashUltimoEvento', 'vista']);
  });

  test('ods e csv do banco real exportam, e o tempo de cada formato fica registrado', async () => {
    const o = lerPlanilha(await exportar({ formato: 'ods' }, 'ods'));
    const csv = await exportar({ formato: 'csv', separador: ';' }, 'csv');
    expect(o.nomes).toEqual(gerado.nomes.filter((nome) => nome !== '_sistemica'));
    for (const aba of ['Comentários', 'Códigos', 'Livro de códigos', 'Excluídos']) expect(diferencas(o, gerado, aba, null), `ods x xlsx em ${aba}`).toEqual([]);
    expect(csv.length).toBeGreaterThan(1_000_000);
  }, 300_000);
});
