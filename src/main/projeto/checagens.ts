// Checagens ao abrir o projeto (contrato 1.8, v1.6): cadeia de hash dos eventos, SHA-256 da origem, vídeos pelo
// tamanho e pela data de `instalacao.json` (seção 1.6, com a conferência do SHA-256 em segundo plano) e a classificação
// dos erros do banco. A ordem das checagens fica em `abrirProjeto` (projetos.ts). Nenhuma mensagem leva texto de
// comentário nem caminho.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import { MOTIVO_CADEIA_QUEBRADA } from '../../compartilhado/rotulos';
import type { VideoId } from '../../compartilhado/tipos';
import type { Manifesto } from '../../origem/manifesto';
import { classificarFalhaDoBanco, MENSAGENS_BACKUP } from '../backup/backups';
import { sha256DoArquivoSync } from '../backup/conferir';
import type { Banco } from '../db/abrir';
import { hashEvento, HASH_INICIAL } from '../db/eventos';
import { ARQUIVOS_ORIGEM } from './pacote-formato';
import { gravarInstalacao, INSTALACAO_VAZIA, lerInstalacao, videoInstalado } from './instalacao';

export { gravarInstalacao, gravarVideoInstalado, lerInstalacao, videoInstalado, type Instalacao, type VideoInstalado } from './instalacao';

export const MENSAGEM_NUVEM =
  'O projeto está numa pasta sincronizada com a nuvem (OneDrive, Google Drive, iCloud Drive ou Dropbox), onde a sincronização pode estragar o banco. Ele abre só para leitura.';
export const MENSAGEM_CADEIA = MOTIVO_CADEIA_QUEBRADA;
export const MENSAGEM_ORIGEM = 'Os arquivos de origem do projeto não conferem com o manifesto.';
export const MENSAGEM_SEM_ACESSO = MENSAGENS_BACKUP.semAcesso;
export const MENSAGEM_VERSAO_NOVA = 'Este projeto foi gravado por uma versão mais nova do Sistemica.';

const VIDEOS: readonly VideoId[] = ['L', 'E'];

// --- (d) erros do banco -------------------------------------------------------------------------------------------

/**
 * Por que o banco não abriu ou não se leu (contrato 1.8, d), pela mesma tabela de `classificarFalhaDoBanco`:
 * `SQLITE_BUSY`, `SQLITE_LOCKED` e "database is locked" são `em-uso`; `SQLITE_CANTOPEN`, `SQLITE_IOERR`,
 * `SQLITE_PERM`, `EACCES`, `EPERM` e `EBUSY` são `sem-acesso`; só `SQLITE_CORRUPT` e `SQLITE_NOTADB` são
 * `banco-danificado`. O diário quente que uma conexão só de leitura não desfaz (`SQLITE_READONLY_ROLLBACK`) quase
 * sempre é de outro programa gravando agora: `em-uso`, nunca a restauração guiada. O resto (disco cheio, erro sem
 * código) é `sem-acesso` ("tente de novo"), nunca `banco-danificado`.
 */
export function classificarErroAbertura(e: unknown): 'em-uso' | 'sem-acesso' | 'banco-danificado' {
  const x = e as { errcode?: unknown; code?: unknown } | null;
  if (Number(x?.errcode) === 776 || x?.code === 'SQLITE_READONLY_ROLLBACK') return 'em-uso';
  switch (classificarFalhaDoBanco(e)) {
    case 'danificado':
      return 'banco-danificado';
    case 'em-uso':
      return 'em-uso';
    default:
      return 'sem-acesso';
  }
}

// --- (g) cadeia de hash -------------------------------------------------------------------------------------------

type LinhaEvento = {
  n: number; lote: number; classe: string; tipo: string; versao: number; alvo: string; antes: string; depois: string; motivo: string;
  hash_anterior: string; hash: string; autor: string | null; criado_em: string | null; desfaz_lote: number | null; tem_lote: number | null;
};

/**
 * Cadeia de eventos (contrato 3.1): `n` contíguo desde 1, `hash_anterior` igual ao `hash` do anterior (o primeiro com
 * `HASH_INICIAL`) e `hash` recalculado com os campos do evento e do lote igual ao guardado. Devolve o primeiro evento
 * que não confere. Erro do SQLite ao ler sobe (quem chama classifica). `aoAvancar` é chamado a cada `cada` eventos
 * (revisão dos Steps 4 a 6, Opus M2: zera o prazo de inatividade da thread).
 */
export function conferirCadeia(banco: Banco, aoAvancar?: () => void, cada = 5000): { ok: true } | { ok: false; evento: number } {
  const linhas = banco
    .prepare(
      `SELECT e.n, e.lote, e.classe, e.tipo, e.versao, e.alvo, e.antes, e.depois, e.motivo, e.hash_anterior, e.hash,
              l.autor, l.criado_em, l.desfaz_lote, l.n AS tem_lote
         FROM evento e LEFT JOIN lote l ON l.n = e.lote ORDER BY e.n`,
    )
    .iterate() as Iterable<LinhaEvento>;
  let anterior = HASH_INICIAL;
  let esperado = 1;
  for (const e of linhas) {
    const n = Number(e.n);
    if (n !== esperado || e.tem_lote === null || e.hash_anterior !== anterior) return { ok: false, evento: n };
    let h: string;
    try {
      h = hashEvento(anterior, {
        n, lote: Number(e.lote), autor: String(e.autor), criado_em: String(e.criado_em), desfaz_lote: e.desfaz_lote === null ? null : Number(e.desfaz_lote),
        classe: e.classe as 'dados' | 'registro', tipo: String(e.tipo), versao: Number(e.versao), alvo: String(e.alvo), antes: String(e.antes),
        depois: String(e.depois), motivo: String(e.motivo),
      });
    } catch {
      return { ok: false, evento: n }; // campo fora do formato (número que não é inteiro)
    }
    if (h !== e.hash) return { ok: false, evento: n };
    anterior = h;
    // um banco grande (o trazido num pacote) não fica sem avisar o prazo de inatividade da thread
    if (aoAvancar && esperado % cada === 0) aoAvancar();
    esperado++;
  }
  return { ok: true };
}

// --- (h) origem ---------------------------------------------------------------------------------------------------

/**
 * Arquivos de `origem/` que não conferem com o manifesto (SHA-256 ou tamanho diferente, ausente, ilegível), na ordem
 * da lista fechada do pacote; um nome do manifesto fora da lista também diverge. Nomes vêm só da lista fechada.
 */
export function conferirOrigem(pasta: string, m: Manifesto): string[] {
  const divergentes: string[] = [];
  for (const nome of ARQUIVOS_ORIGEM) {
    const esperado = Object.hasOwn(m.origem, nome) ? m.origem[nome] : undefined;
    if (!esperado) {
      divergentes.push(nome);
      continue;
    }
    try {
      const r = sha256DoArquivoSync(join(pasta, 'origem', nome));
      if (r.sha256 !== esperado.sha256 || r.bytes !== esperado.bytes) divergentes.push(nome);
    } catch {
      divergentes.push(nome);
    }
  }
  const lista = new Set<string>(ARQUIVOS_ORIGEM);
  for (const nome of Object.keys(m.origem)) if (!lista.has(nome)) divergentes.push(nome);
  return divergentes;
}

// --- (i) vídeos e instalacao.json ---------------------------------------------------------------------------------

/**
 * Conferência rápida dos vídeos (contrato 1.8, i): tamanho diferente do manifesto (ou ausente) → indisponível; tamanho
 * igual com a data e o tamanho de `instalacao.json` → disponível; tamanho igual e data diferente, entrada `null` ou
 * `instalacao.json` ausente → disponível e em `conferirDepois` (SHA-256 em segundo plano). Com `escrever`, um
 * `instalacao.json` ausente ou ilegível é criado com as duas entradas `null`; sem, nada é gravado.
 */
export function conferirVideos(pasta: string, m: Manifesto, o: { escrever: boolean }): { disponivel: Record<VideoId, boolean>; conferirDepois: VideoId[] } {
  const inst = lerInstalacao(pasta);
  if (!inst && o.escrever) gravarInstalacao(pasta, INSTALACAO_VAZIA);
  const disponivel: Record<VideoId, boolean> = { L: false, E: false };
  const conferirDepois: VideoId[] = [];
  for (const v of VIDEOS) {
    const atual = videoInstalado(pasta, v);
    if (!atual || atual.bytes !== m.midia[v].bytes) continue;
    disponivel[v] = true;
    const gravado = inst?.videos[v] ?? null;
    if (!gravado || gravado.bytes !== atual.bytes || gravado.mtimeMs !== atual.mtimeMs) conferirDepois.push(v);
  }
  return { disponivel, conferirDepois };
}

/**
 * SHA-256 do vídeo `v` contra o manifesto, lido em blocos (sem segurar o processo principal). `false` também quando
 * o arquivo some, muda de tamanho ou não se lê. `sinal` interrompe a leitura (projeto fechado) e dá `false`.
 */
export function conferirVideoEmSegundoPlano(pasta: string, m: Manifesto, v: VideoId, sinal?: AbortSignal): Promise<boolean> {
  return new Promise<boolean>((resolver) => {
    if (sinal?.aborted) {
      resolver(false);
      return;
    }
    const h = createHash('sha256');
    let bytes = 0;
    const fluxo = createReadStream(join(pasta, 'midia', `video-${v}.mp4`), { highWaterMark: 1 << 20, ...(sinal ? { signal: sinal } : {}) });
    fluxo.on('data', (c: Buffer | string) => {
      const b = typeof c === 'string' ? Buffer.from(c) : c;
      bytes += b.length;
      h.update(b);
    });
    fluxo.on('error', () => resolver(false));
    fluxo.on('end', () => resolver(bytes === m.midia[v].bytes && h.digest('hex') === m.midia[v].sha256));
  });
}
