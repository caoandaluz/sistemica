// Destino das exportações (contrato 4, "Nome de arquivo exportado", v1.9): todo arquivo de saída passa por um
// `.parcial` e um rename com novas tentativas assíncronas em `EPERM`/`EBUSY` (5 × 200 ms), sem segurar o laço do
// principal; numa falha, o `.parcial` sai e o arquivo anterior com o mesmo nome fica intacto. O rename e a remoção são
// os de `node:fs/promises`, trocados aqui por versões que falham quando o teste pede.
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { limparTemporarias, temporaria } from '../../temporarias';

const falhas = vi.hoisted(() => ({ rename: [] as string[], rm: [] as string[] }));

vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  const falhar = (fila: string[]) => {
    const code = fila.shift();
    if (code) throw Object.assign(new Error(`${code}: simulado`), { code });
  };
  return {
    ...real,
    default: real,
    rename: async (...a: Parameters<typeof real.rename>) => {
      falhar(falhas.rename);
      return real.rename(...a);
    },
    rm: async (...a: Parameters<typeof real.rm>) => {
      falhar(falhas.rm);
      return real.rm(...a);
    },
  };
});

const { gravarBytes, gravarComParcial, pastaInicialDoDialogo } = await import('../../../src/main/exportar/destino');

afterEach(() => {
  falhas.rename.length = 0;
  falhas.rm.length = 0;
});
afterAll(limparTemporarias);

const pasta = () => temporaria(join(tmpdir(), 'sis-destino-'));

/** Conta as batidas de um `setInterval` de 50 ms enquanto `fn` roda e devolve também o maior intervalo entre elas. */
async function comRelogio<T>(fn: () => Promise<T>): Promise<{ r: T | unknown; batidas: number; maiorIntervalo: number }> {
  let batidas = 0;
  let ultima = performance.now();
  let maiorIntervalo = 0;
  const relogio = setInterval(() => {
    const agora = performance.now();
    maiorIntervalo = Math.max(maiorIntervalo, agora - ultima);
    ultima = agora;
    batidas++;
  }, 50);
  try {
    let r: T | unknown;
    try {
      r = await fn();
    } catch (e) {
      r = e;
    }
    return { r, batidas, maiorIntervalo };
  } finally {
    clearInterval(relogio);
  }
}

describe('gravarComParcial', () => {
  it('grava pelo .parcial e dá o nome final; nada de .parcial fica', async () => {
    const p = pasta();
    const destino = join(p, 'saida.csv');
    let visto = '';
    await gravarComParcial(destino, async (parcial) => {
      visto = parcial;
      writeFileSync(parcial, 'novo');
    });
    expect(visto).toBe(`${destino}.parcial`);
    expect(readFileSync(destino, 'utf8')).toBe('novo');
    expect(readdirSync(p)).toEqual(['saida.csv']);
  });

  it('cria a pasta do destino e apaga um .parcial que sobrou de antes', async () => {
    const p = pasta();
    const destino = join(p, 'sub', 'saida.csv');
    await gravarComParcial(destino, async (parcial) => writeFileSync(parcial, 'x'));
    writeFileSync(`${destino}.parcial`, 'sobra');
    await gravarComParcial(destino, async (parcial) => {
      expect(existsSync(parcial)).toBe(false);
      writeFileSync(parcial, 'y');
    });
    expect(readdirSync(join(p, 'sub'))).toEqual(['saida.csv']);
    expect(readFileSync(destino, 'utf8')).toBe('y');
  });

  it('EPERM nas 3 primeiras tentativas do rename: grava, e o laço continua batendo durante as esperas', async () => {
    const p = pasta();
    const destino = join(p, 'saida.xlsx');
    writeFileSync(destino, 'anterior');
    falhas.rename.push('EPERM', 'EBUSY', 'EPERM');
    const { r, batidas, maiorIntervalo } = await comRelogio(() => gravarComParcial(destino, async (parcial) => writeFileSync(parcial, 'novo')));
    expect(r).toBeUndefined();
    expect(falhas.rename).toEqual([]);
    expect(readFileSync(destino, 'utf8')).toBe('novo');
    expect(readdirSync(p)).toEqual(['saida.xlsx']);
    // três esperas de 200 ms, assíncronas: o relógio de 50 ms bate umas 12 vezes e nunca fica preso
    console.log(`EPERM 3×: ${batidas} batidas do relógio de 50 ms; maior intervalo ${maiorIntervalo.toFixed(1)} ms`);
    expect(batidas).toBeGreaterThanOrEqual(8);
    expect(maiorIntervalo).toBeLessThan(150);
  });

  it('EPERM persistente: falha com o erro do rename, apaga o .parcial e não toca o destino anterior; o laço continua batendo', async () => {
    const p = pasta();
    const destino = join(p, 'saida.xlsx');
    writeFileSync(destino, 'anterior');
    falhas.rename.push(...Array<string>(20).fill('EPERM'));
    const { r, batidas, maiorIntervalo } = await comRelogio(() => gravarComParcial(destino, async (parcial) => writeFileSync(parcial, 'novo')));
    expect(r).toMatchObject({ code: 'EPERM' });
    // 5 tentativas no total (e nenhuma a mais)
    expect(falhas.rename).toHaveLength(15);
    expect(readFileSync(destino, 'utf8')).toBe('anterior');
    expect(readdirSync(p)).toEqual(['saida.xlsx']);
    console.log(`EPERM persistente: ${batidas} batidas do relógio de 50 ms; maior intervalo ${maiorIntervalo.toFixed(1)} ms`);
    expect(batidas).toBeGreaterThanOrEqual(12);
    expect(maiorIntervalo).toBeLessThan(150);
  });

  it('erro que não é EPERM/EBUSY no rename: sobe na hora, sem novas tentativas', async () => {
    const p = pasta();
    const destino = join(p, 'saida.csv');
    falhas.rename.push('ENOSPC', 'EPERM');
    await expect(gravarComParcial(destino, async (parcial) => writeFileSync(parcial, 'x'))).rejects.toMatchObject({ code: 'ENOSPC' });
    expect(falhas.rename).toEqual(['EPERM']);
    expect(readdirSync(p)).toEqual([]);
  });

  it('falha no meio da escrita: nem o destino nem o .parcial ficam, e o erro original sobe (a limpeza com EBUSY tenta de novo)', async () => {
    const p = pasta();
    const destino = join(p, 'tabela.xlsx');
    const erro = new Error('falhou no meio');
    await expect(
      gravarComParcial(destino, async (parcial) => {
        writeFileSync(parcial, 'metade');
        falhas.rm.push('EBUSY');
        throw erro;
      }),
    ).rejects.toBe(erro);
    expect(existsSync(destino)).toBe(false);
    expect(readdirSync(p)).toEqual([]);
  });

  it('a limpeza do .parcial que não dá não esconde o erro original', async () => {
    const p = pasta();
    const destino = join(p, 'tabela.xlsx');
    const erro = new Error('falhou no meio');
    await expect(
      gravarComParcial(destino, async (parcial) => {
        writeFileSync(parcial, 'metade');
        falhas.rm.push(...Array<string>(10).fill('EPERM'));
        throw erro;
      }),
    ).rejects.toBe(erro);
    falhas.rm.length = 0;
  });
});

describe('gravarBytes', () => {
  it('grava os bytes pelo .parcial, por cima do anterior', async () => {
    const p = pasta();
    const destino = join(p, 'saida.qdpx');
    writeFileSync(destino, 'anterior');
    await gravarBytes(destino, new Uint8Array([1, 2, 3]));
    expect([...readFileSync(destino)]).toEqual([1, 2, 3]);
    expect(readdirSync(p)).toEqual(['saida.qdpx']);
  });
});

describe('pastaInicialDoDialogo', () => {
  const documentos = join(mkdtempSync(join(tmpdir(), 'sis-docs-')), 'Documentos');
  it('com pastaExportacao, ela', () => {
    expect(pastaInicialDoDialogo({ pastaExportacao: 'D:\\Exportacoes' }, documentos)).toBe('D:\\Exportacoes');
  });
  it('sem ela (null ou ausente), Documentos/Sistemica', () => {
    expect(pastaInicialDoDialogo({ pastaExportacao: null }, documentos)).toBe(join(documentos, 'Sistemica'));
    expect(pastaInicialDoDialogo({}, documentos)).toBe(join(documentos, 'Sistemica'));
  });
});
