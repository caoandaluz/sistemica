// Pasta temporária de uma rodada de testes (vitest e Playwright, pelo globalSetup de cada um). Tudo o que os testes e
// o próprio app criam com `os.tmpdir()` cai numa pasta só, `sistemica-teste-*`, apagada no fim da rodada; uma rodada
// interrompida (processo morto, Ctrl+C) deixa a pasta para trás, e a rodada seguinte a apaga depois de uma hora.
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const PREFIXO_RODADA = 'sistemica-teste-';
const UMA_HORA = 60 * 60 * 1000;
const VARIAVEIS = ['TMP', 'TEMP', 'TMPDIR'] as const;

/** Apaga as pastas de rodadas antigas (mais de uma hora); devolve quantas apagou e nunca lança. */
export function varrerRodadasAntigas(pasta: string = tmpdir(), agora: number = Date.now()): number {
  let nomes: string[];
  try {
    nomes = readdirSync(pasta);
  } catch {
    return 0;
  }
  let apagadas = 0;
  for (const nome of nomes) {
    if (!nome.startsWith(PREFIXO_RODADA)) continue;
    const caminho = join(pasta, nome);
    try {
      const info = statSync(caminho);
      if (!info.isDirectory() || agora - info.mtimeMs < UMA_HORA) continue;
      rmSync(caminho, { recursive: true, force: true, maxRetries: 3 });
      apagadas++;
    } catch {
      /* presa por um processo que ainda não saiu: a próxima rodada tenta de novo */
    }
  }
  return apagadas;
}

/**
 * Abre a rodada: varre as sobras antigas, cria a pasta e aponta TMP, TEMP e TMPDIR para ela (os processos dos testes
 * e o Electron lançado por eles herdam as variáveis). Devolve o encerramento, que apaga a pasta e devolve as variáveis.
 */
export function abrirRodada(): () => void {
  const base = tmpdir();
  varrerRodadasAntigas(base);
  const rodada = mkdtempSync(join(base, PREFIXO_RODADA));
  const anteriores = VARIAVEIS.map((v) => [v, process.env[v]] as const);
  for (const v of VARIAVEIS) process.env[v] = rodada;
  return () => {
    for (const [v, valor] of anteriores) {
      if (valor === undefined) delete process.env[v];
      else process.env[v] = valor;
    }
    try {
      rmSync(rodada, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* algum arquivo preso: a varredura da próxima rodada apaga */
    }
  };
}

/** globalSetup do vitest e do Playwright: a função devolvida é o encerramento. */
export default function configurarRodada(): () => void {
  return abrirRodada();
}
