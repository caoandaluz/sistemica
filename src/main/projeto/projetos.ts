// Projetos instalados: listar, abrir e fechar (contrato 1). Na Etapa 1, abrir confere só o manifesto, o banco e os
// vídeos (presença e tamanho do manifesto); trava de pasta, SHA-256 da origem e pasta em nuvem ficam para a Etapa 2.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Preferencias, VideoId } from '../../compartilhado/tipos';
import { Manifesto } from '../../origem/manifesto';
import { recuperarRestauracaoInterrompida } from '../backup/backups';
import { abrirBanco, type Banco } from '../db/abrir';
import { Pilha } from '../db/pilha';
import { limparRegistro, registrarMidia } from '../midia-registro';

export type ProjetoAberto = {
  idProjeto: string;
  pasta: string;
  banco: Banco;
  somenteLeitura: boolean;
  motivo?: string;
  videoDisponivel: Record<VideoId, boolean>;
  pilha: Pilha;
};

export type ProjetoListado = { idProjeto: string; titulo: string; ultimaAbertura: string | null };

const ID_PROJETO = /^[a-z0-9-]{8,64}$/;
const VIDEOS: readonly VideoId[] = ['L', 'E'];

function lerManifesto(pasta: string): { manifesto: Manifesto } | { erro: string } {
  let texto: string;
  try {
    texto = readFileSync(join(pasta, 'manifesto.json'), 'utf8');
  } catch {
    return { erro: 'O projeto não tem manifesto.json.' };
  }
  let dados: unknown;
  try {
    dados = JSON.parse(texto.replace(/^﻿/, ''));
  } catch {
    return { erro: 'manifesto.json não é JSON válido.' };
  }
  const r = Manifesto.safeParse(dados);
  return r.success ? { manifesto: r.data } : { erro: 'manifesto.json fora do formato.' };
}

/** O manifesto não tem título: o nome mostrado vem dos vídeos (fixos) e da data de preparação. */
function titulo(m: Manifesto): string {
  const [ano, mes, dia] = m.criadoEm.slice(0, 10).split('-');
  return `Laje e Eduardo (preparado em ${dia}/${mes}/${ano})`;
}

/** Projetos instalados em `raiz`, abertos mais recentemente primeiro; pastas sem manifesto válido ficam de fora. */
export function listarProjetos(raiz: string, prefs: Preferencias): ProjetoListado[] {
  let nomes: string[];
  try {
    nomes = readdirSync(raiz);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
  const lista: (ProjetoListado & { criadoEm: string })[] = [];
  for (const nome of nomes) {
    if (!ID_PROJETO.test(nome)) continue; // inclui as `.instalando`
    const lido = lerManifesto(join(raiz, nome));
    if ('erro' in lido || lido.manifesto.idProjeto !== nome) continue;
    const ultimaAbertura = Object.hasOwn(prefs.abertoEm, nome) ? (prefs.abertoEm[nome] ?? null) : null;
    lista.push({ idProjeto: nome, titulo: titulo(lido.manifesto), ultimaAbertura, criadoEm: lido.manifesto.criadoEm });
  }
  const desc = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);
  lista.sort((a, b) => {
    if (a.ultimaAbertura !== b.ultimaAbertura) {
      if (a.ultimaAbertura === null) return 1;
      if (b.ultimaAbertura === null) return -1;
      return desc(a.ultimaAbertura, b.ultimaAbertura);
    }
    return desc(a.criadoEm, b.criadoEm) || desc(b.idProjeto, a.idProjeto);
  });
  return lista.map(({ criadoEm: _, ...p }) => p);
}

function tamanhoConfere(arquivo: string, bytes: number): boolean {
  try {
    const info = statSync(arquivo);
    return info.isFile() && info.size === bytes;
  } catch {
    return false;
  }
}

/**
 * Abre o projeto `<raiz>/<idProjeto>` com a conexão de escrita, registra os vídeos presentes (ids `L` e `E`) e cria a
 * pilha de desfazer da sessão. Vídeo ausente ou com tamanho diferente do manifesto: `videoDisponivel` false, o
 * projeto abre do mesmo jeito. Recusa (exceção) `idProjeto` fora do formato, sem tocar o disco.
 */
export function abrirProjeto(
  raiz: string,
  idProjeto: string,
): ProjetoAberto | { erro: 'banco-ausente' | 'manifesto-invalido' | 'sem-acesso'; detalhe: string } {
  if (!ID_PROJETO.test(idProjeto)) throw new Error('idProjeto fora do formato.');
  const pasta = resolve(raiz, idProjeto);
  const lido = lerManifesto(pasta);
  if ('erro' in lido) return { erro: 'manifesto-invalido', detalhe: lido.erro };
  if (lido.manifesto.idProjeto !== idProjeto) return { erro: 'manifesto-invalido', detalhe: 'O manifesto é de outro projeto.' };
  // uma restauração de backup morta no meio se resolve antes de qualquer conexão abrir o banco (contrato 3.1): o
  // diário posto de lado só pode voltar para um banco fechado. Esta abertura é sempre para escrita; a abertura só
  // para leitura (Tarefa 3) chama com 'leitura' e recusa com sem-acesso se houver sobra pendente.
  if (!recuperarRestauracaoInterrompida(pasta, 'escrita')) {
    return { erro: 'sem-acesso', detalhe: 'A restauração de backup interrompida não pôde ser concluída.' };
  }
  const arquivoBanco = join(pasta, 'projeto.sqlite');
  if (!existsSync(arquivoBanco)) return { erro: 'banco-ausente', detalhe: 'O projeto não tem banco (projeto.sqlite).' };

  const banco = abrirBanco(arquivoBanco);
  limparRegistro(); // um projeto aberto por vez
  const videoDisponivel: Record<VideoId, boolean> = { L: false, E: false };
  for (const v of VIDEOS) {
    const arquivo = join(pasta, 'midia', `video-${v}.mp4`);
    videoDisponivel[v] = tamanhoConfere(arquivo, lido.manifesto.midia[v].bytes);
    if (videoDisponivel[v]) registrarMidia(v, arquivo);
  }
  return { idProjeto, pasta, banco, somenteLeitura: false, videoDisponivel, pilha: new Pilha() };
}

export function fecharProjeto(p: ProjetoAberto): void {
  try {
    p.banco.fechar();
  } finally {
    p.pilha.zerar();
    limparRegistro();
  }
}
