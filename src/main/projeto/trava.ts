// Trava de uso da pasta do projeto (contrato 1.7, v1.6): `projeto.trava` com o pid, a máquina (`os.hostname()`) e as
// datas de criação e de renovação. Renovada a cada 30 s e ao voltar de suspensão; velha quando a renovação passou de
// 2 min, ou quando a máquina é esta e o pid não existe mais. Trava velha não impede a abertura. Só a abertura para
// escrita grava a trava; a avaliação só lê.
import { closeSync, openSync, readFileSync, writeSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { removerComTentativas, renomearComTentativas } from '../backup/backups';

export const ARQUIVO_TRAVA = 'projeto.trava';
/** Sem renovação por mais que isto, a trava é velha. */
export const VALIDADE_TRAVA_MS = 2 * 60 * 1000;
/** Intervalo da renovação enquanto o projeto está aberto para escrita. */
export const RENOVAR_TRAVA_MS = 30 * 1000;

export const MENSAGEM_EM_USO = 'O projeto ainda está sendo fechado por outra janela. Tente de novo em alguns segundos.';
export const MENSAGEM_OUTRA_MAQUINA = 'O projeto está aberto em outra janela do Sistemica ou em outro computador.';

const TravaZ = z
  .object({
    formato: z.literal(1),
    pid: z.number().int().positive(),
    maquina: z.string(),
    criadaEm: z.string(),
    renovadaEm: z.string(),
  })
  .strict();
export type Trava = z.infer<typeof TravaZ>;

/** O processo `pid` existe (sinal 0). Sem permissão para sinalizá-lo (EPERM), ele existe. */
export function pidVivo(pid: number): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * Velha (não impede a abertura): renovada há mais de 2 min (ou com data ilegível), ou desta máquina com o pid morto.
 * Uma renovação no futuro (relógios diferentes) não envelhece a trava.
 */
export function travaVelha(t: Trava, agora: Date, vivo: (pid: number) => boolean, maquina: string): boolean {
  const renovada = Date.parse(t.renovadaEm);
  if (Number.isNaN(renovada) || agora.getTime() - renovada > VALIDADE_TRAVA_MS) return true;
  return t.maquina === maquina && !vivo(t.pid);
}

/** A trava da pasta; `null` quando não há arquivo ou ele é ilegível (que conta como velha). Erro de disco sobe. */
export function lerTrava(pasta: string): Trava | null {
  let texto: string;
  try {
    texto = readFileSync(join(pasta, ARQUIVO_TRAVA), 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
  try {
    const r = TravaZ.safeParse(JSON.parse(texto.replace(/^﻿/, '')));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

export type SituacaoTrava = 'livre' | 'em-uso' | 'outra-maquina';

export type OpcoesTrava = {
  agora?: Date;
  /** Padrão: `os.hostname()`. */
  maquina?: string;
  /** Padrão: `process.pid`. */
  pid?: number;
  /** Padrão: `pidVivo`. */
  vivo?: (pid: number) => boolean;
};

const opcoesPadrao = (o: OpcoesTrava) => ({ agora: o.agora ?? new Date(), maquina: o.maquina ?? hostname(), pid: o.pid ?? process.pid, vivo: o.vivo ?? pidVivo });

/**
 * Situação da trava sem gravar nada (contrato 1.8, c): `livre` sem trava, com trava velha ou com a nossa (mesmo pid
 * desta máquina); `em-uso` com trava viva de outro processo vivo desta máquina; `outra-maquina` com trava viva de
 * outra máquina (só leitura).
 */
export function avaliarTrava(pasta: string, o: OpcoesTrava = {}): SituacaoTrava {
  const { agora, maquina, pid, vivo } = opcoesPadrao(o);
  const t = lerTrava(pasta);
  if (!t || travaVelha(t, agora, vivo, maquina)) return 'livre';
  if (t.maquina !== maquina) return 'outra-maquina';
  return t.pid === pid ? 'livre' : 'em-uso';
}

/**
 * Grava a trava por provisório + rename (quem lê nunca vê o arquivo pela metade). Sem fsync: a renovação roda a cada
 * 30 s na thread principal, e uma trava perdida numa queda de energia vale como velha (ilegível ou sem renovação).
 */
function gravar(pasta: string, t: Trava): void {
  const destino = join(pasta, ARQUIVO_TRAVA);
  const parcial = `${destino}.parcial`;
  try {
    const fd = openSync(parcial, 'w');
    try {
      writeSync(fd, `${JSON.stringify(t)}\n`);
    } finally {
      closeSync(fd);
    }
    renomearComTentativas(parcial, destino);
  } catch (e) {
    try {
      removerComTentativas(parcial);
    } catch {
      /* o erro que importa é `e` */
    }
    throw e;
  }
}

const mesma = (a: Trava | null, b: Trava) => !!a && a.pid === b.pid && a.maquina === b.maquina && a.criadaEm === b.criadaEm;

export type TravaAdquirida = {
  ok: true;
  /** Renova `renovadaEm`; `false` (e nada gravado) se a trava da pasta não é mais a nossa. */
  renovar(agora?: Date): boolean;
  /** Apaga a trava, só se ela ainda é a nossa. Nunca lança. */
  soltar(): void;
};

/**
 * Grava a nossa trava se a pasta está livre (sem trava, com trava velha ou com a nossa). Com trava viva de outro
 * processo desta máquina, `em-uso`; de outra máquina, `outra-maquina`; nos dois casos o arquivo fica como estava. Erro
 * de disco sobe. Duas aberturas no mesmo instante em máquinas diferentes podem ambas gravar; a releitura logo depois
 * pega a maioria desses casos (o programa tem instância única, então isso só acontece entre computadores).
 */
export function adquirirTrava(
  pasta: string,
  agora: Date = new Date(),
  o: Omit<OpcoesTrava, 'agora'> = {},
): TravaAdquirida | { ok: false; situacao: Exclude<SituacaoTrava, 'livre'>; motivo: string } {
  const { maquina, pid, vivo } = opcoesPadrao(o);
  const situacao = avaliarTrava(pasta, { agora, maquina, pid, vivo });
  if (situacao === 'em-uso') return { ok: false, situacao, motivo: MENSAGEM_EM_USO };
  if (situacao === 'outra-maquina') return { ok: false, situacao, motivo: MENSAGEM_OUTRA_MAQUINA };
  const quando = agora.toISOString();
  let nossa: Trava = { formato: 1, pid, maquina, criadaEm: quando, renovadaEm: quando };
  gravar(pasta, nossa);
  const lida = lerTrava(pasta);
  if (!mesma(lida, nossa)) {
    // outra máquina gravou no mesmo instante: fica a dela
    return lida && lida.maquina !== maquina
      ? { ok: false, situacao: 'outra-maquina', motivo: MENSAGEM_OUTRA_MAQUINA }
      : { ok: false, situacao: 'em-uso', motivo: MENSAGEM_EM_USO };
  }
  return {
    ok: true,
    renovar(quandoRenova = new Date()) {
      if (!mesma(lerTrava(pasta), nossa)) return false;
      nossa = { ...nossa, renovadaEm: quandoRenova.toISOString() };
      gravar(pasta, nossa);
      return true;
    },
    soltar() {
      try {
        if (mesma(lerTrava(pasta), nossa)) removerComTentativas(join(pasta, ARQUIVO_TRAVA));
      } catch (e) {
        console.error(`[trava] não foi possível soltar a trava (${(e as NodeJS.ErrnoException).code ?? 'sem código'})`);
      }
    },
  };
}
