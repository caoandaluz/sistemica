// Projetos instalados: listar, abrir e fechar (contrato 1). Abrir passa pelas checagens da seção 1.8 (v1.6), nesta
// ordem, e a primeira que decide encerra: (a) manifesto, (b) pasta em nuvem, (c) trava, (d) banco ausente ou que não
// abre, (e) user_version, (f) quick_check, (g) cadeia de hash, (h) SHA-256 da origem, (i) vídeos. O resultado é abrir
// para escrita (com a trava), abrir só para leitura (sem gravar nada na pasta) ou um erro, com os backups quando cabe a
// restauração guiada. `abrirComMigracao` (v1.8) é a abertura do programa: aberto para escrita um banco v1, migra para a
// v2 com o backup `antes-migracao` antes; se não dá, solta a trava e reabre só para leitura, com o motivo do contrato.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { BackupInfo, Preferencias, VideoId } from '../../compartilhado/tipos';
import { Manifesto } from '../../origem/manifesto';
import { listarBackups, recuperarRestauracaoInterrompida, type OpcoesBackup } from '../backup/backups';
import { abrirBanco, ESPERA_OCUPADO_MS, type Banco } from '../db/abrir';
import { MENSAGEM_MIGRACAO_FALHOU, migrarComBackup, VERSAO_BANCO, type ResultadoMigracao } from '../db/migracoes';
import { Pilha } from '../db/pilha';
import { limparRegistro, registrarMidia, removerMidia } from '../midia-registro';
import {
  classificarErroAbertura, conferirCadeia, conferirOrigem, conferirVideoEmSegundoPlano, conferirVideos, gravarVideoInstalado, MENSAGEM_CADEIA,
  MENSAGEM_NUVEM, MENSAGEM_ORIGEM, MENSAGEM_SEM_ACESSO, MENSAGEM_VERSAO_NOVA, videoInstalado,
} from './checagens';
import { pastaEmNuvem } from './nuvem';
import { adquirirTrava, avaliarTrava, MENSAGEM_EM_USO, MENSAGEM_OUTRA_MAQUINA } from './trava';

export type ProjetoAberto = {
  idProjeto: string;
  pasta: string;
  banco: Banco;
  somenteLeitura: boolean;
  motivo?: string;
  /** Muda quando a conferência em segundo plano desliga um vídeo. */
  videoDisponivel: Record<VideoId, boolean>;
  pilha: Pilha;
  /** A trava da pasta (só aberto para escrita); renovada a cada 30 s por quem abriu, solta ao fechar. */
  trava: { renovar(agora?: Date): boolean; soltar(): void } | null;
  /** Só leitura por cadeia de hash quebrada: os backups para a restauração guiada. */
  backups?: BackupInfo[];
  /** Conferência do SHA-256 dos vídeos em segundo plano (contrato 1.8, i): resolve com os vídeos desligados. */
  conferenciaVideos: Promise<VideoId[]>;
  /** O banco v1 foi migrado nesta abertura (`abrirComMigracao`): o backup `antes-migracao` e o aviso do espelho. */
  migracao?: { backup: BackupInfo; avisoEspelho?: string };
};

/** Por que o projeto não abriu; `detalhe` só vai para o registro do console, nunca para a interface. */
export type ErroAbertura =
  | { erro: 'banco-danificado' | 'banco-ausente'; backups: BackupInfo[]; detalhe?: string }
  | { erro: 'em-uso' | 'sem-acesso' | 'versao-nova' | 'manifesto-invalido'; detalhe?: string };

export type ProjetoListado = { idProjeto: string; titulo: string; ultimaAbertura: string | null };

const ID_PROJETO = /^[a-z0-9-]{8,64}$/;
const VIDEOS: readonly VideoId[] = ['L', 'E'];

/**
 * Lê `manifesto.json`. Só arquivo ausente (`ENOENT`), JSON inválido e esquema inválido são manifesto ruim (`invalido`);
 * qualquer outro erro de leitura (antivírus segurando o arquivo, permissão) é `sem-acesso`, para tentar de novo.
 */
function lerManifesto(pasta: string): { manifesto: Manifesto } | { erro: 'invalido' | 'sem-acesso'; detalhe: string } {
  let texto: string;
  try {
    texto = readFileSync(join(pasta, 'manifesto.json'), 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { erro: 'invalido', detalhe: 'O projeto não tem manifesto.json.' };
    return { erro: 'sem-acesso', detalhe: `manifesto.json não se lê (${codigoDe(e)})` };
  }
  let dados: unknown;
  try {
    dados = JSON.parse(texto.replace(/^﻿/, ''));
  } catch {
    return { erro: 'invalido', detalhe: 'manifesto.json não é JSON válido.' };
  }
  const r = Manifesto.safeParse(dados);
  return r.success ? { manifesto: r.data } : { erro: 'invalido', detalhe: 'manifesto.json fora do formato.' };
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

const fechamentos = new WeakMap<ProjetoAberto, AbortController>();
/**
 * `busy_timeout` durante as checagens do banco: outro processo no meio de uma transação vira `em-uso` em poucos segundos
 * (no Windows a espera real passa ~1,5× do pedido: 3 s viram ~4,8 s, e os 5 s do contrato, ~7,7 s). Depois das
 * checagens, a conexão volta para os 5 s do contrato 2.
 */
const ESPERA_ABERTURA_MS = 3000;
const caminhoDoVideo = (pasta: string, v: VideoId) => join(pasta, 'midia', `video-${v}.mp4`);

/** Backups da pasta, ou lista vazia se `backups/` não se lê (contrato 1.8, a). */
function backupsDaPasta(pasta: string): BackupInfo[] {
  try {
    return listarBackups(pasta);
  } catch (e) {
    console.error(`[projeto.abrir] backups ilegíveis (${codigoDe(e)})`);
    return [];
  }
}

/** Só o código do erro (nunca a mensagem, que pode citar caminho ou conteúdo). */
function codigoDe(e: unknown): string {
  const x = e as { code?: unknown; errcode?: unknown } | null;
  return `${typeof x?.code === 'string' ? x.code : 'sem código'}${typeof x?.errcode === 'number' ? `/${x.errcode}` : ''}`;
}

function fecharSemErro(b: Banco | null): void {
  try {
    b?.fechar();
  } catch {
    /* o erro que importa é o da abertura */
  }
}

export type OpcoesAbertura = {
  /**
   * Abre só para leitura com este motivo, decidido por quem chama, depois da nuvem e da trava (que decidem antes): a
   * reabertura depois de uma migração que não deu (contrato 1.8).
   */
  somenteLeitura?: string;
};

/**
 * Abre o projeto `<raiz>/<idProjeto>` pelas checagens do contrato 1.8. Para escrita: conexão de escrita, trava
 * gravada, `instalacao.json` criado se faltar. Só leitura (nuvem, trava viva de outra máquina, pedida em
 * `opcoes.somenteLeitura`, cadeia quebrada, origem que não confere): conexão só de leitura e nada gravado na pasta. Uma
 * restauração de backup interrompida se resolve depois das checagens de nuvem e trava e antes de qualquer conexão abrir
 * o banco; em só leitura ela não pode ser resolvida e a abertura recusa com `sem-acesso`. Os vídeos que precisam do
 * SHA-256 ficam disponíveis enquanto ele é conferido em segundo plano (`conferenciaVideos`). Não migra o banco v1 (é o
 * passo seguinte, em `abrirComMigracao`). Recusa (exceção) `idProjeto` fora do formato, sem tocar o disco.
 */
export function abrirProjeto(raiz: string, idProjeto: string, opcoes: OpcoesAbertura = {}): ProjetoAberto | ErroAbertura {
  if (!ID_PROJETO.test(idProjeto)) throw new Error('idProjeto fora do formato.');
  const pasta = resolve(raiz, idProjeto);

  // (a) manifesto: ausente ou inválido não se conserta restaurando o banco (sem backups); erro de leitura é sem-acesso
  const lido = lerManifesto(pasta);
  if ('erro' in lido) return lido.erro === 'invalido' ? { erro: 'manifesto-invalido', detalhe: lido.detalhe } : { erro: 'sem-acesso', detalhe: lido.detalhe };
  if (lido.manifesto.idProjeto !== idProjeto) return { erro: 'manifesto-invalido', detalhe: 'O manifesto é de outro projeto.' };
  const m = lido.manifesto;

  // (b) nuvem e (c) trava decidem só leitura (ou em-uso) antes de qualquer gravação
  let motivo: string | undefined = pastaEmNuvem(pasta) ? MENSAGEM_NUVEM : undefined;
  if (!motivo) {
    let situacao: ReturnType<typeof avaliarTrava>;
    try {
      situacao = avaliarTrava(pasta);
    } catch (e) {
      return { erro: 'sem-acesso', detalhe: `trava não se lê (${codigoDe(e)})` };
    }
    if (situacao === 'em-uso') return { erro: 'em-uso', detalhe: 'trava viva de outro processo desta máquina' };
    if (situacao === 'outra-maquina') motivo = MENSAGEM_OUTRA_MAQUINA;
  }
  if (!motivo && opcoes.somenteLeitura) motivo = opcoes.somenteLeitura;
  const leitura = motivo !== undefined;

  // sobra de uma restauração morta no meio: antes de qualquer conexão abrir o banco (o diário posto de lado só pode
  // voltar para um banco fechado); só leitura não grava, então recusa
  if (!recuperarRestauracaoInterrompida(pasta, leitura ? 'leitura' : 'escrita')) {
    return { erro: 'sem-acesso', detalhe: 'restauração de backup interrompida que não pôde ser concluída' };
  }

  // (d) a (h)
  const arquivoBanco = join(pasta, 'projeto.sqlite');
  if (!existsSync(arquivoBanco)) return { erro: 'banco-ausente', backups: backupsDaPasta(pasta), detalhe: 'sem projeto.sqlite' };
  let banco: Banco | null = null;
  let backupsCadeia: BackupInfo[] | undefined;
  try {
    banco = abrirBanco(arquivoBanco, { somenteLeitura: leitura, esperaMs: ESPERA_ABERTURA_MS });
    // (e) v1.8: maior que a v2; o banco v1 segue e é migrado depois (abrirComMigracao) ou aberto como está
    if (Number(banco.pragma('user_version')) > VERSAO_BANCO) {
      fecharSemErro(banco);
      return { erro: 'versao-nova', detalhe: MENSAGEM_VERSAO_NOVA };
    }
    // (f)
    const qc = banco.prepare('PRAGMA quick_check').all() as { quick_check?: unknown }[];
    if (qc.length !== 1 || qc[0]?.quick_check !== 'ok') {
      fecharSemErro(banco);
      return { erro: 'banco-danificado', backups: backupsDaPasta(pasta), detalhe: 'quick_check diferente de ok' };
    }
    // (g) e (h), só quando nada decidiu ainda (a primeira que decide encerra)
    if (!motivo) {
      const cadeia = conferirCadeia(banco);
      if (!cadeia.ok) {
        console.error(`[projeto.abrir] cadeia de hash quebrada no evento ${cadeia.evento}`);
        motivo = MENSAGEM_CADEIA;
        backupsCadeia = backupsDaPasta(pasta);
      }
    }
    if (!motivo) {
      const divergentes = conferirOrigem(pasta, m);
      if (divergentes.length > 0) {
        console.error(`[projeto.abrir] origem que não confere com o manifesto: ${divergentes.join(', ')}`);
        motivo = MENSAGEM_ORIGEM;
      }
    }
    // só leitura decidida depois de abrir para escrita: a conexão passa a ser só de leitura
    if (motivo && !leitura) {
      fecharSemErro(banco);
      banco = null;
      banco = abrirBanco(arquivoBanco, { somenteLeitura: true, esperaMs: ESPERA_ABERTURA_MS });
    }
    banco.exec(`PRAGMA busy_timeout=${ESPERA_OCUPADO_MS}`);
  } catch (e) {
    fecharSemErro(banco);
    const tipo = classificarErroAbertura(e);
    const detalhe = `banco não abre (${codigoDe(e)})`;
    return tipo === 'banco-danificado' ? { erro: tipo, backups: backupsDaPasta(pasta), detalhe } : { erro: tipo, detalhe };
  }

  // a trava, só para escrita e só com tudo decidido: só leitura nunca grava a trava
  let trava: ProjetoAberto['trava'] = null;
  if (!motivo) {
    let t: ReturnType<typeof adquirirTrava>;
    try {
      t = adquirirTrava(pasta);
    } catch (e) {
      fecharSemErro(banco);
      return { erro: 'sem-acesso', detalhe: `${MENSAGEM_SEM_ACESSO} (trava: ${codigoDe(e)})` };
    }
    if (t.ok) trava = t;
    else if (t.situacao === 'em-uso') {
      fecharSemErro(banco);
      return { erro: 'em-uso', detalhe: MENSAGEM_EM_USO };
    } else {
      // outra máquina gravou a trava no meio da abertura: reabre só para leitura; uma falha nessa reabertura é
      // classificada como as da abertura (em uso, danificado, sem acesso), nunca como falha da trava
      motivo = t.motivo;
      fecharSemErro(banco);
      let soLeitura: Banco | null = null;
      try {
        soLeitura = abrirBanco(arquivoBanco, { somenteLeitura: true, esperaMs: ESPERA_ABERTURA_MS });
        soLeitura.exec(`PRAGMA busy_timeout=${ESPERA_OCUPADO_MS}`);
        banco = soLeitura;
      } catch (e) {
        fecharSemErro(soLeitura);
        const tipo = classificarErroAbertura(e);
        const detalhe = `banco não abre (${codigoDe(e)})`;
        return tipo === 'banco-danificado' ? { erro: tipo, backups: backupsDaPasta(pasta), detalhe } : { erro: tipo, detalhe };
      }
    }
  }
  const somenteLeitura = motivo !== undefined;

  // (i) vídeos
  let videos: ReturnType<typeof conferirVideos>;
  try {
    videos = conferirVideos(pasta, m, { escrever: !somenteLeitura });
  } catch (e) {
    console.error(`[projeto.abrir] instalacao.json não foi gravado (${codigoDe(e)})`);
    videos = conferirVideos(pasta, m, { escrever: false });
  }
  limparRegistro(); // um projeto aberto por vez
  for (const v of VIDEOS) if (videos.disponivel[v]) registrarMidia(v, caminhoDoVideo(pasta, v));

  const fechamento = new AbortController();
  const p: ProjetoAberto = {
    idProjeto, pasta, banco, somenteLeitura, ...(motivo ? { motivo } : {}), videoDisponivel: videos.disponivel, pilha: new Pilha(), trava,
    ...(backupsCadeia ? { backups: backupsCadeia } : {}), conferenciaVideos: Promise.resolve([]),
  };
  fechamentos.set(p, fechamento);
  if (videos.conferirDepois.length > 0) p.conferenciaVideos = conferirEmSegundoPlano(p, m, videos.conferirDepois, fechamento.signal);
  return p;
}

/**
 * SHA-256 dos vídeos `lista` contra o manifesto, sem segurar o processo principal. Confere: em escrita, grava o tamanho
 * e a data atuais em `instalacao.json` (se o arquivo não mudou durante a leitura). Não confere: o vídeo é desligado e
 * sai do registro de mídia. Projeto fechado no meio: nada muda. Resolve com os vídeos desligados; nunca rejeita.
 */
async function conferirEmSegundoPlano(p: ProjetoAberto, m: Manifesto, lista: VideoId[], sinal: AbortSignal): Promise<VideoId[]> {
  const desligados = new Set<VideoId>();
  await Promise.all(
    lista.map(async (v) => {
      try {
        const antes = videoInstalado(p.pasta, v);
        const confere = await conferirVideoEmSegundoPlano(p.pasta, m, v, sinal);
        if (sinal.aborted) return;
        if (confere) {
          const depois = videoInstalado(p.pasta, v);
          const igual = !!antes && !!depois && antes.bytes === depois.bytes && antes.mtimeMs === depois.mtimeMs;
          if (igual && depois && !p.somenteLeitura) gravarVideoInstalado(p.pasta, v, depois);
          return;
        }
        console.error(`[projeto.abrir] vídeo ${v} não confere com o manifesto (SHA-256); desligado`);
        p.videoDisponivel[v] = false;
        removerMidia(v, caminhoDoVideo(p.pasta, v));
        desligados.add(v);
      } catch (e) {
        console.error(`[projeto.abrir] conferência do vídeo ${v} falhou (${codigoDe(e)})`);
      }
    }),
  );
  return VIDEOS.filter((v) => desligados.has(v));
}

/**
 * A abertura do programa (contrato 1.8, v1.8): `abrirProjeto` e, aberto para escrita um banco v1, a migração para a v2,
 * depois de decidida a escrita e tomada a trava e antes de tudo o mais que a abertura grava (o backup de abertura é de
 * quem chama, depois). Migração que não deu (backup que falha, erro na transação): fecha o projeto, o que solta a
 * trava, e reabre só para leitura com o motivo do contrato; o banco fica v1. Só leitura por qualquer outro motivo não
 * migra. Nunca lança por causa da migração (só o que `abrirProjeto` lança).
 */
export async function abrirComMigracao(
  raiz: string,
  idProjeto: string,
  opcoes: { backup?: OpcoesBackup; agora?: () => string } = {},
): Promise<ProjetoAberto | ErroAbertura> {
  const p = abrirProjeto(raiz, idProjeto);
  if ('erro' in p || p.somenteLeitura) return p;
  let m: ResultadoMigracao;
  try {
    m = await migrarComBackup(p.banco, p.pasta, {
      idProjeto, ...(opcoes.agora ? { agora: opcoes.agora } : {}), backup: { idProjeto, ...opcoes.backup },
    });
  } catch (e) {
    console.error(`[projeto.abrir] migração falhou (${codigoDe(e)})`);
    m = { erro: MENSAGEM_MIGRACAO_FALHOU };
  }
  if (!('erro' in m)) {
    if (m.migrou) p.migracao = m.avisoEspelho ? { backup: m.backup, avisoEspelho: m.avisoEspelho } : { backup: m.backup };
    return p;
  }
  console.error('[projeto.abrir] o banco v1 não foi migrado; o projeto reabre só para leitura');
  try {
    fecharProjeto(p);
  } catch (e) {
    console.error(`[projeto.abrir] fechar depois da migração falhou (${codigoDe(e)})`);
  }
  return abrirProjeto(raiz, idProjeto, { somenteLeitura: m.erro });
}

/** Fecha o banco, solta a trava, interrompe a conferência dos vídeos e limpa a pilha e o registro de mídia. */
export function fecharProjeto(p: ProjetoAberto): void {
  const f = fechamentos.get(p);
  if (f?.signal.aborted) return; // já fechado
  f?.abort();
  try {
    p.banco.fechar();
  } finally {
    p.trava?.soltar();
    p.pilha.zerar();
    limparRegistro();
  }
}
