import { copyFileSync, cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { abrirBanco, type Banco } from '../../src/main/db/abrir';
import { criarBancoDaOrigem } from '../../src/main/db/criar';
import { aplicarLote } from '../../src/main/db/motor';
import { Pilha } from '../../src/main/db/pilha';
import { conferirReconstrucao } from '../../src/main/db/reconstruir';
import { acoesAleatorias } from '../unit/main/acoes-aleatorias';
import { cadeiaQuebrada, contexto } from '../unit/main/projeto-teste';

// Motor sobre o banco real, montado numa cópia da origem (nunca na pasta da pesquisa). Não imprime textos.
const R = process.env.SISTEMICA_DADOS_REAIS;
const PROJETO = R ? join(R, 'app', 'projeto-teste') : '';
const pronto = !!R && existsSync(join(PROJETO, 'origem', 'grupos-verificar.json'));

describe.skipIf(!pronto)('motor no banco real', () => {
  const raiz = pronto ? mkdtempSync(join(tmpdir(), 'sis-paridade-motor-')) : '';
  const pasta = join(raiz, 'projeto');
  let b: Banco;
  afterAll(() => {
    b?.fechar();
    if (raiz) rmSync(raiz, { recursive: true, force: true });
  });

  test('cria o banco numa cópia da origem', () => {
    cpSync(join(PROJETO, 'origem'), join(pasta, 'origem'), { recursive: true });
    copyFileSync(join(PROJETO, 'manifesto.json'), join(pasta, 'manifesto.json'));
    expect(criarBancoDaOrigem(pasta).aplicacoes).toBe(7937);
    b = abrirBanco(join(pasta, 'projeto.sqlite'));
  });

  test('aplicarLote de 1 operação em menos de 50 ms', () => {
    const ctx = contexto();
    const tempos: number[] = [];
    for (const [i, valor] of (['confiavel', 'analisar', 'nao_revisado'] as const).entries()) {
      const t0 = performance.now();
      const r = aplicarLote(b, { descricao: `tempo ${i}`, operacoes: [{ tipo: 'estado.mudar', alvo: { video: 'L', id: 'C0001' }, valor }] }, ctx);
      tempos.push(performance.now() - t0);
      expect(r.lote).toBeGreaterThan(1);
    }
    console.log(`aplicarLote (1 operação): ${tempos.map((t) => t.toFixed(1)).join(' / ')} ms`);
    for (const t of tempos) expect(t).toBeLessThan(50);
  });

  test('50 ações sorteadas com desfazer e refazer: reconstrução igual', () => {
    const c = acoesAleatorias(b, new Pilha(), contexto(), 50, 20261126);
    expect(c.lotes).toBeGreaterThan(20);
    expect(cadeiaQuebrada(b)).toBeNull();
    const t0 = performance.now();
    const r = conferirReconstrucao(pasta, b);
    const ms = performance.now() - t0;
    console.log(`conferirReconstrucao: ${(ms / 1000).toFixed(2)} s (${c.lotes} lotes, ${c.desfeitos} desfeitos, ${c.refeitos} refeitos)`);
    expect(r.igual, `${r.diferencas.length} diferenças`).toBe(true);
  });
});
