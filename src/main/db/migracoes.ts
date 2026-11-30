// Versões do banco (contrato 2 e 1.8, v1.8). O esquema cresce só para frente, por migrações numeradas: a v1 é
// `esquema.sql` (o banco das Etapas 0 a 2) e a v2 é `esquema-v2.sql` (`ator_info` e `esquema_agrupamento.atualizado_em`).
// Um banco novo roda todas (nasce v2); um banco v1 aberto para escrita é migrado por `migrarComBackup`: primeiro o
// backup `antes-migracao` (protegido pelo nome), depois, numa transação, o DDL da v2, `user_version = 2` e o lote do
// evento de registro `projeto.migrar`. Backup que falha não migra; erro na transação desfaz tudo e o banco fica v1. Em
// só leitura nada migra: quem lê um banco v1 confere as tabelas e colunas da v2 com `tabelaExiste` e `colunaExiste`.
// Nenhuma mensagem leva texto de comentário.
import type { BackupInfo } from '../../compartilhado/tipos';
import { criarBackup, type OpcoesBackup } from '../backup/backups';
import type { Banco } from './abrir';
import ESQUEMA_V1 from './esquema.sql?raw';
import ESQUEMA_V2 from './esquema-v2.sql?raw';
import { gravarLote } from './eventos';

/** A versão do banco deste programa (`user_version`, contrato 2). */
export const VERSAO_BANCO = 2;

/** O DDL que leva o banco à versão `para` (a partir de `para - 1`), na ordem. */
const MIGRACOES: readonly { para: number; ddl: string }[] = [
  { para: 1, ddl: ESQUEMA_V1 },
  { para: 2, ddl: ESQUEMA_V2 },
];

/** Motivo do só leitura quando o backup antes da migração falha (contrato 1.8). */
export const MENSAGEM_MIGRACAO_BACKUP = 'Não foi possível fazer a cópia de segurança antes de atualizar o banco. Libere espaço e abra de novo.';
/** Motivo do só leitura quando a transação da migração falha (contrato 1.8). */
export const MENSAGEM_MIGRACAO_FALHOU =
  'Não foi possível atualizar o banco deste projeto. Ele foi aberto só para leitura; a cópia de segurança feita antes ficou guardada.';
/** Descrição do lote da migração (contrato 1.8). */
export const DESCRICAO_MIGRACAO = 'Atualização do banco para a versão 2';

/** `user_version` do banco. */
export function versaoDoBanco(banco: Banco): number {
  return Number(banco.pragma('user_version'));
}

/**
 * Leva o banco da versão em que está até `ate`, rodando as migrações que faltam, cada uma seguida do seu
 * `user_version`, tudo numa transação (aninhada, vira ponto de salvamento): erro no meio desfaz tudo, e o banco fica
 * na versão de antes. Só DDL: não grava evento (o `projeto.migrar` é de `migrarComBackup`). Banco já em `ate` não muda.
 * Recusa `ate` fora de 1..`VERSAO_BANCO` e banco numa versão acima de `ate` (o esquema nunca volta).
 */
export function aplicarMigracoes(banco: Banco, ate: number): void {
  if (!Number.isSafeInteger(ate) || ate < 1 || ate > VERSAO_BANCO) throw new Error(`versão de banco desconhecida: ${String(ate)}`);
  banco.transacao(() => {
    const de = versaoDoBanco(banco);
    if (!Number.isSafeInteger(de) || de < 0) throw new Error(`user_version fora do formato: ${String(de)}`);
    if (de > ate) throw new Error(`o banco está na versão ${de}, acima de ${ate}`);
    for (const m of MIGRACOES) {
      if (m.para <= de || m.para > ate) continue;
      banco.exec(m.ddl);
      banco.exec(`PRAGMA user_version = ${m.para}`);
    }
  });
}

/** A tabela `nome` existe (só tabelas, não índices nem vistas). */
export function tabelaExiste(banco: Banco, nome: string): boolean {
  return banco.prepare("SELECT 1 AS x FROM sqlite_schema WHERE type = 'table' AND name = ?").get(nome) !== undefined;
}

/** A coluna `coluna` existe na tabela `tabela` (tabela ausente: `false`). */
export function colunaExiste(banco: Banco, tabela: string, coluna: string): boolean {
  return banco.prepare('SELECT 1 AS x FROM pragma_table_info(?) WHERE name = ?').get(tabela, coluna) !== undefined;
}

export type ContextoMigracao = {
  /** O alvo do evento `projeto.migrar` (como o do `projeto.criar`). */
  idProjeto: string;
  /** Data do lote (padrão: agora, ISO). */
  agora?: () => string;
  /** Opções do backup `antes-migracao` (pasta de cópias; espaço livre medido, para os testes). */
  backup?: OpcoesBackup;
};

export type ResultadoMigracao =
  | { migrou: false }
  | { migrou: true; backup: BackupInfo; avisoEspelho?: string }
  | { erro: typeof MENSAGEM_MIGRACAO_BACKUP | typeof MENSAGEM_MIGRACAO_FALHOU };

/** Só a classe e o código do erro (nunca a mensagem, que pode citar caminho ou conteúdo). */
function registrar(onde: string, e: unknown): void {
  const x = e as { name?: unknown; code?: unknown; errcode?: unknown } | null;
  const nome = typeof x?.name === 'string' ? x.name : 'falha sem classe';
  const codigo = `${typeof x?.code === 'string' ? ` (${x.code})` : ''}${typeof x?.errcode === 'number' ? ` /${x.errcode}` : ''}`;
  console.error(`[migração] ${onde}: ${nome}${codigo}`);
}

/**
 * Migra para a v2 um banco v1 aberto para escrita (contrato 1.8, "Migração do banco v1"), na conexão de escrita e com
 * a trava já tomada por quem chama: `criarBackup('antes-migracao')` e então, numa transação, `aplicarMigracoes(2)` e o
 * lote (autor `'programa'`, `desfazivel = 0`) com o evento de registro `projeto.migrar` (`{ de: 1 }` / `{ para: 2 }`).
 * Banco que não é v1 (já v2, ou outra coisa) não migra. Backup que falha: nada mudou no banco, `erro` com o motivo do
 * contrato. Erro na transação: desfeita (o banco fica v1), o backup fica guardado, `erro` com o outro motivo. Nunca lança.
 */
export async function migrarComBackup(banco: Banco, pastaProjeto: string, ctx: ContextoMigracao): Promise<ResultadoMigracao> {
  let de: number;
  try {
    de = versaoDoBanco(banco);
  } catch (e) {
    registrar('user_version não se lê', e);
    return { erro: MENSAGEM_MIGRACAO_FALHOU };
  }
  if (de !== 1) return { migrou: false };

  let feito: Awaited<ReturnType<typeof criarBackup>>;
  try {
    feito = await criarBackup(banco, pastaProjeto, 'antes-migracao', ctx.backup);
  } catch (e) {
    registrar('backup antes-migracao', e); // criarBackup já registrou o detalhe
    return { erro: MENSAGEM_MIGRACAO_BACKUP };
  }

  try {
    banco.transacao(() => {
      // nada grava no banco durante o backup (o projeto ainda não está aberto para a interface); conferido de novo
      // dentro da transação, que é o que vale
      if (versaoDoBanco(banco) !== 1) throw new Error('o banco mudou de versão durante o backup');
      aplicarMigracoes(banco, 2);
      gravarLote(
        banco,
        { autor: 'programa', criadoEm: (ctx.agora ?? (() => new Date().toISOString()))(), descricao: DESCRICAO_MIGRACAO, desfazivel: false, desfazLote: null },
        [{ classe: 'registro', tipo: 'projeto.migrar', alvo: ctx.idProjeto, antes: JSON.stringify({ de: 1 }), depois: JSON.stringify({ para: 2 }) }],
      );
    });
  } catch (e) {
    registrar('transação da migração desfeita; o banco fica v1', e);
    return { erro: MENSAGEM_MIGRACAO_FALHOU };
  }
  return feito.avisoEspelho ? { migrou: true, backup: feito.info, avisoEspelho: feito.avisoEspelho } : { migrou: true, backup: feito.info };
}
