// `instalacao.json` (contrato 1.6, v1.6): tamanho e data dos vídeos instalados, para a conferência rápida ao abrir.
// Toda gravação é por provisório + rename. Só a instalação e a abertura para escrita gravam.
import { closeSync, fsyncSync, openSync, readFileSync, statSync, writeSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { VideoId } from '../../compartilhado/tipos';
import { removerAssinc, removerComTentativas, renomearAssinc, renomearComTentativas } from '../tentativas';

export const ARQUIVO_INSTALACAO = 'instalacao.json';

const VideoInstaladoZ = z.object({ bytes: z.number().int().nonnegative(), mtimeMs: z.number().nonnegative() }).strict();
const InstalacaoZ = z.object({ formato: z.literal(1), videos: z.object({ L: VideoInstaladoZ.nullable(), E: VideoInstaladoZ.nullable() }).strict() }).strict();
export type Instalacao = z.infer<typeof InstalacaoZ>;
export type VideoInstalado = z.infer<typeof VideoInstaladoZ>;

export const INSTALACAO_VAZIA: Instalacao = { formato: 1, videos: { L: null, E: null } };

/** `instalacao.json` da pasta (contrato 1.6); `null` quando não existe ou é ilegível (vale como as duas entradas `null`). */
export function lerInstalacao(pasta: string): Instalacao | null {
  try {
    const r = InstalacaoZ.safeParse(JSON.parse(readFileSync(join(pasta, ARQUIVO_INSTALACAO), 'utf8').replace(/^﻿/, '')));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** Grava `instalacao.json` por provisório + rename (contrato 1.6). */
export function gravarInstalacao(pasta: string, dados: Instalacao): void {
  const destino = join(pasta, ARQUIVO_INSTALACAO);
  const parcial = `${destino}.parcial`;
  try {
    const fd = openSync(parcial, 'w');
    try {
      writeSync(fd, `${JSON.stringify(InstalacaoZ.parse(dados), null, 2)}\n`);
      fsyncSync(fd);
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

/** Como `gravarInstalacao`, sem segurar o laço do principal (a instalação de um pacote). */
export async function gravarInstalacaoAssinc(pasta: string, dados: Instalacao): Promise<void> {
  const destino = join(pasta, ARQUIVO_INSTALACAO);
  const parcial = `${destino}.parcial`;
  try {
    const f = await open(parcial, 'w');
    try {
      await f.writeFile(`${JSON.stringify(InstalacaoZ.parse(dados), null, 2)}\n`);
      await f.sync();
    } finally {
      await f.close();
    }
    await renomearAssinc(parcial, destino);
  } catch (e) {
    try {
      await removerAssinc(parcial);
    } catch {
      /* o erro que importa é `e` */
    }
    throw e;
  }
}

/** Tamanho e data atuais do vídeo `v` instalado; `null` se ele não existe ou não é arquivo. */
export function videoInstalado(pasta: string, v: VideoId): VideoInstalado | null {
  try {
    const s = statSync(join(pasta, 'midia', `video-${v}.mp4`));
    return s.isFile() ? { bytes: s.size, mtimeMs: s.mtimeMs } : null;
  } catch {
    return null;
  }
}

/** Grava em `instalacao.json` o tamanho e a data de `v`, mantendo a outra entrada como está. */
export function gravarVideoInstalado(pasta: string, v: VideoId, dados: VideoInstalado): void {
  const atual = lerInstalacao(pasta) ?? INSTALACAO_VAZIA;
  gravarInstalacao(pasta, { formato: 1, videos: { ...atual.videos, [v]: dados } });
}

