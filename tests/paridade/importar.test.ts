// Paridade da importação (Tarefa 7, Step 4): o projeto real, copiado, exportado (o mesmo caminho do trabalho
// `exportar-planilha`) e reimportado sem mudança (o mesmo caminho do trabalho `analisar-importacao`) dá zero itens e zero
// erros (e zero avisos); o tempo da análise vai para a saída. Só roda com o
// gancho SISTEMICA_PROJETO_REAL_COPIA: uma pasta com `projeto.sqlite`, `manifesto.json` e `origem/` copiados do projeto
// real por cópia de arquivo (nunca o caminho de dados do programa). Só lê a cópia; o resto fica numa pasta temporária.
// Nunca imprime texto: só contagens e tempos. O SHA-256 do projeto real (contrato do plano) é conferido pelo principal,
// fora deste teste (o teste nunca abre a pasta de dados do programa).
import { copyFileSync, cpSync, existsSync, mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterAll, describe, expect, test } from 'vitest';
import { exportarPlanilhaDoBanco } from '../../src/exportar/planilha';
import { abrirBanco, copiaInstantanea } from '../../src/main/db/abrir';
import { analisarPlanilha } from '../../src/main/importar/analisar';
import { limparTemporarias, temporaria } from '../temporarias';

afterAll(limparTemporarias);

const P = process.env.SISTEMICA_PROJETO_REAL_COPIA ?? '';

/** O gancho nunca aponta para a pasta de dados do programa: conferido antes de tocar no caminho (nem `existsSync`). */
function dentroDosDadosDoPrograma(caminho: string): boolean {
  const alvo = resolve(caminho).toLowerCase().replace(/[\\/]+$/, '');
  const proibidas = [
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Sistemica') : null,
    join(homedir(), 'AppData', 'Local', 'Sistemica'),
    join(homedir(), 'Library', 'Application Support', 'Sistemica'),
  ].filter((p): p is string => !!p).map((p) => resolve(p).toLowerCase());
  return proibidas.some((p) => alvo === p || alvo.startsWith(`${p}${sep}`) || alvo.startsWith(`${p}/`));
}
if (P && dentroDosDadosDoPrograma(P))
  throw new Error('SISTEMICA_PROJETO_REAL_COPIA aponta para a pasta de dados do programa. Use uma cópia feita por cópia de arquivo, fora dela.');

const pronto = !!P && ['projeto.sqlite', 'manifesto.json', 'origem'].every((n) => existsSync(join(P, n)));

/** Uma pasta de projeto temporária (origem, manifesto) e a cópia instantânea do banco copiado (o atual da análise). */
function prepararCopia(): { pasta: string; copia: string; base: string } {
  const dir = temporaria(join(tmpdir(), 'sis-paridade-importar-'));
  const pasta = join(dir, 'projeto');
  mkdirSync(pasta);
  cpSync(join(P, 'origem'), join(pasta, 'origem'), { recursive: true });
  copyFileSync(join(P, 'manifesto.json'), join(pasta, 'manifesto.json'));
  const banco = abrirBanco(join(P, 'projeto.sqlite'), { somenteLeitura: true });
  try {
    copiaInstantanea(banco, join(dir, 'copia.sqlite'));
  } finally {
    banco.fechar();
  }
  return { pasta, copia: join(dir, 'copia.sqlite'), base: join(dir, 'base.sqlite') };
}

describe.skipIf(!pronto)('importar: o projeto real copiado (Tarefa 7, Step 4)', () => {
  test('exportado e reimportado sem mudança → zero itens, zero erros e zero avisos; o tempo da análise', { timeout: 300_000 }, async () => {
    const { pasta, copia, base } = prepararCopia();
    const banco = abrirBanco(copia, { somenteLeitura: true });
    let bytes: Uint8Array;
    const t0 = performance.now();
    try {
      const r = await exportarPlanilhaDoBanco(banco, { formato: 'xlsx' }, { progresso: () => undefined, cancelado: () => false });
      if (!(r instanceof Uint8Array)) throw new Error('a exportação recusou');
      bytes = r;
    } finally {
      banco.fechar();
    }
    const exportar = performance.now() - t0;

    const t1 = performance.now();
    const a = await analisarPlanilha({ bytes, nomeArquivo: 'real.xlsx', pastaProjeto: pasta, copiaViva: copia, destinoBase: base });
    const analisar = performance.now() - t1;
    if ('recusa' in a) throw new Error('a análise recusou');
    console.log(
      `[paridade importar] exportar ${Math.round(exportar)} ms; analisar ${Math.round(analisar)} ms; itens ${a.itens.length}; erros ${a.erros.length}; avisos ${a.avisos.length}${a.avisos.length ? ` (${a.avisos.map((x) => x.slice(0, x.indexOf('): ') + 1)).join(' | ')})` : ''}`,
    );
    // numa falha, só o id, o tipo e a situação de cada item (nunca base, arquivo e atual, que têm texto de comentário; Opus I2)
    expect(a.itens.map((i) => `${i.id} ${i.tipo} ${i.situacao}`)).toEqual([]);
    expect(a.erros.length).toBe(0);
    expect(a.avisos.length).toBe(0);
    // regravar com o ExcelJS (o gravador sem fluxo, `writeBuffer`) não entra aqui: ele parte um par de surrogates na
    // fronteira de um bloco interno (um emoji vira dois U+FFFD; visto no projeto sintético grande), o que é defeito do
    // gravador usado como "outro programa" nos testes, não da importação. A ida e volta pelos programas de verdade é o
    // Step 5 (tests/fixtures/xlsx/LEIA-ME.md).
  });
});
