// Pastas temporárias dos trabalhos fora da janela (contrato 4, v1.9). Cada trabalho tem a sua, `sistemica-trabalho-
// <pid>-<sorteio>` na pasta temporária do sistema, onde o principal põe a cópia instantânea do banco; o principal a
// apaga, com novas tentativas, depois que a thread sai, mesmo em falha ou cancelamento. Na partida e na saída,
// `varrerTemporarios` apaga as que sobraram (de uma queda, ou presas por um instante) e também as da reconstrução
// (`sistemica-reconstruir-`), que têm uma cópia da origem: as deste processo e as de um processo que já saiu; uma de
// nome sem pid (de uma versão anterior), só com mais de uma hora. As de outro processo vivo ficam (testes de ponta a
// ponta com duas instâncias e pastas de dados diferentes usam a mesma pasta temporária), salvo com mais de 24 h: no
// Windows o pid de uma instância que caiu pode ser reusado por outro processo, e a pasta guarda texto de comentário.
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const PREFIXO_TRABALHO = 'sistemica-trabalho-';
/** Pasta temporária da reconstrução (`conferirReconstrucao`): `<prefixo><pid>-<sorteio>`. */
export const PREFIXO_RECONSTRUIR = 'sistemica-reconstruir-';
const UMA_HORA = 60 * 60 * 1000;
/** Pasta de um processo vivo com mais que isto sai: nenhum trabalho fica tanto tempo, e o pid pode ser de outro programa. */
export const IDADE_MAXIMA_COM_PID_MS = 24 * UMA_HORA;
const COM_PID = /^(\d+)-/;

/** Cria a pasta de um trabalho deste processo em `base` (padrão: a pasta temporária do sistema). */
export function pastaDoTrabalho(base: string = tmpdir()): string {
  return mkdtempSync(join(base, `${PREFIXO_TRABALHO}${process.pid}-`));
}

/** O processo `pid` ainda existe (sem permissão para sinalizar também conta como vivo). */
function vivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * Apaga, em `pasta` (padrão: a temporária do sistema), as pastas `sistemica-trabalho-*` e `sistemica-reconstruir-*`
 * deste processo, de um processo que já saiu ou com mais de 24 h, e as de nome sem pid com mais de uma hora. Devolve quantas apagou; nunca lança (uma presa
 * fica para a próxima varredura).
 */
export function varrerTemporarios(agora: number = Date.now(), pasta: string = tmpdir()): number {
  let nomes: string[];
  try {
    nomes = readdirSync(pasta);
  } catch {
    return 0;
  }
  let apagadas = 0;
  for (const nome of nomes) {
    const prefixo = [PREFIXO_TRABALHO, PREFIXO_RECONSTRUIR].find((p) => nome.startsWith(p));
    if (!prefixo) continue;
    const caminho = join(pasta, nome);
    try {
      const info = statSync(caminho);
      if (!info.isDirectory()) continue;
      const pid = COM_PID.exec(nome.slice(prefixo.length))?.[1];
      const dono = pid === undefined ? null : Number(pid);
      // a de um processo vivo fica (ela pode estar em uso), salvo com mais de 24 h (pid reusado); sem pid, mais de 1 h
      const idade = agora - info.mtimeMs;
      const sobra = dono !== null ? dono === process.pid || idade >= IDADE_MAXIMA_COM_PID_MS || !vivo(dono) : idade >= UMA_HORA;
      if (!sobra) continue;
      rmSync(caminho, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
      apagadas++;
    } catch {
      /* presa ou já apagada: a próxima varredura tenta de novo */
    }
  }
  return apagadas;
}
