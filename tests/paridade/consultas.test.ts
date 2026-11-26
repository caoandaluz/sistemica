import { copyFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { abrirBanco, type Banco } from '../../src/main/db/abrir';
import { codigosComContagem, ficha, linhasTabela } from '../../src/main/db/consultas';
import { criarBancoDaOrigem } from '../../src/main/db/criar';
import { lerCsv } from '../../src/origem/csv';

// Consultas sobre o banco real, montado numa cópia da origem (nunca na pasta da pesquisa). Não imprime textos.
const R = process.env.SISTEMICA_DADOS_REAIS;
const PROJETO = R ? join(R, 'app', 'projeto-teste') : '';
const pronto = !!R && existsSync(join(PROJETO, 'origem', 'grupos-verificar.json'));

describe.skipIf(!pronto)('consultas no banco real', () => {
  const raiz = pronto ? mkdtempSync(join(tmpdir(), 'sis-paridade-consultas-')) : '';
  const pasta = join(raiz, 'projeto');
  let b: Banco;
  afterAll(() => {
    b?.fechar();
    if (raiz) rmSync(raiz, { recursive: true, force: true });
  });

  test('cria o banco numa cópia da origem', () => {
    cpSync(join(PROJETO, 'origem'), join(pasta, 'origem'), { recursive: true });
    copyFileSync(join(PROJETO, 'manifesto.json'), join(pasta, 'manifesto.json'));
    criarBancoDaOrigem(pasta);
    b = abrirBanco(join(pasta, 'projeto.sqlite'));
  });

  test('tabela: 4.335 linhas (L 2.227, E 2.108), regras iguais às do mestre.csv', () => {
    const t0 = performance.now();
    const linhas = linhasTabela(b);
    console.log(`linhasTabela: ${Math.round(performance.now() - t0)} ms`);
    expect(linhas).toHaveLength(4335);
    expect(linhas.filter((l) => l.video === 'L')).toHaveLength(2227);
    const [cab, ...csv] = lerCsv(readFileSync(join(pasta, 'origem', 'mestre.csv'), 'utf8'), ';');
    const iV = cab!.indexOf('video'), iI = cab!.indexOf('id'), iR = cab!.indexOf('regras_usadas');
    const esperado = new Map(csv.map((l) => [`${l[iV]}:${l[iI]}`, l[iR] ? l[iR]!.split('|') : []]));
    const diferentes = linhas.filter((l) => JSON.stringify(l.regras) !== JSON.stringify(esperado.get(`${l.video}:${l.id}`)));
    expect(diferentes.map((l) => `${l.video}:${l.id}`)).toEqual([]);
  });

  test('ficha em menos de 50 ms; livro com contagens', () => {
    const tempos: number[] = [];
    for (const alvo of [{ video: 'L', id: 'C0001' }, { video: 'E', id: 'C0001' }, { video: 'L', id: 'C0100' }] as const) {
      const t0 = performance.now();
      ficha(b, alvo);
      tempos.push(performance.now() - t0);
    }
    console.log(`ficha: ${tempos.map((t) => t.toFixed(1)).join(' / ')} ms`);
    expect(Math.max(...tempos)).toBeLessThan(50);
    const livro = codigosComContagem(b);
    expect(livro).toHaveLength(34);
    expect(livro.every((c) => c.comentarios >= 0)).toBe(true);
  });
});
