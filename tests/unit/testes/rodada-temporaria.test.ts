import { mkdirSync, mkdtempSync, rmSync, utimesSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { abrirRodada, PREFIXO_RODADA, varrerRodadasAntigas } from '../../rodada-temporaria';

const criadas: string[] = [];
afterEach(() => {
  for (const p of criadas.splice(0)) rmSync(p, { recursive: true, force: true });
});

function base(): string {
  const p = mkdtempSync(join(tmpdir(), 'varredura-'));
  criadas.push(p);
  return p;
}

describe('pasta temporária da rodada de testes', () => {
  it('a varredura apaga só as rodadas com mais de uma hora e nada que não tenha o prefixo', () => {
    const b = base();
    const agora = Date.now();
    const velha = join(b, `${PREFIXO_RODADA}velha`);
    const nova = join(b, `${PREFIXO_RODADA}nova`);
    const alheia = join(b, 'outra-coisa');
    for (const p of [velha, nova, alheia]) mkdirSync(p);
    writeFileSync(join(velha, 'sobra.txt'), 'x');
    const duasHorasAtras = new Date(agora - 2 * 60 * 60 * 1000);
    utimesSync(velha, duasHorasAtras, duasHorasAtras);
    utimesSync(alheia, duasHorasAtras, duasHorasAtras);

    expect(varrerRodadasAntigas(b, agora)).toBe(1);
    expect(existsSync(velha)).toBe(false);
    expect(existsSync(nova)).toBe(true);
    expect(existsSync(alheia)).toBe(true);
  });

  it('pasta inexistente: a varredura devolve 0 sem lançar', () => {
    expect(varrerRodadasAntigas(join(base(), 'nao-existe'))).toBe(0);
  });

  it('abrirRodada aponta TMP, TEMP e TMPDIR para a pasta nova; o encerramento apaga a pasta e devolve as variáveis', () => {
    const antes = { TMP: process.env.TMP, TEMP: process.env.TEMP, TMPDIR: process.env.TMPDIR };
    const encerrar = abrirRodada();
    const rodada = process.env.TMP!;
    try {
      expect(rodada).toContain(PREFIXO_RODADA);
      expect(process.env.TEMP).toBe(rodada);
      expect(process.env.TMPDIR).toBe(rodada);
      expect(existsSync(rodada)).toBe(true);
      writeFileSync(join(rodada, 'arquivo.txt'), 'x');
    } finally {
      encerrar();
    }
    expect(existsSync(rodada)).toBe(false);
    expect({ TMP: process.env.TMP, TEMP: process.env.TEMP, TMPDIR: process.env.TMPDIR }).toEqual(antes);
  });
});
