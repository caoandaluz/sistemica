// A conferência da reconstrução guardada no principal (contrato 4, `reconstruir.conferir` e `reconstruir.substituir`,
// v1.9) [I12]. Uma conferência substituível deixa o banco montado numa pasta `sistemica-reconstruir-<pid>-*` da pasta
// temporária do sistema; só uma fica guardada por vez, com o `idConferencia`, o projeto, o último evento (número e hash)
// e o SHA-256 do banco montado, anotados ao fim da conferência. Ela sai (a pasta é apagada) numa conferência nova, ao
// fechar o projeto (também na saída do programa) e depois do prazo (1 h). Uma conferência que termina depois de outra
// ter começado, ou depois de o projeto fechar, não é guardada (a geração dela ficou velha). Sem Electron.
import { randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removerPastaAssinc } from '../tentativas';
import { PREFIXO_RECONSTRUIR } from '../trabalho/temporarios';

/** Quanto tempo uma conferência guardada vale (contrato 4: 1 h). */
export const VALIDADE_CONFERENCIA_MS = 60 * 60 * 1000;

/** As recusas de `reconstruir.substituir` ligadas à conferência, em português, sem texto de comentário. */
export const MENSAGENS_RECONSTRUCAO = {
  vencida: 'A conferência com a origem não vale mais (outra conferência começou, passou de uma hora ou o projeto foi fechado). Confira de novo.',
  outra: 'Esta não é a última conferência com a origem. Confira de novo.',
  projetoMudou: 'O projeto mudou depois da conferência com a origem. Confira de novo.',
  montadoMudou: 'O banco reconstruído não confere mais com a conferência. Confira de novo.',
} as const;

export type Guardada = {
  id: string;
  /** O projeto aberto da conferência (a identidade do objeto: reabrir o mesmo projeto já é outro). */
  projeto: object;
  /** A pasta `sistemica-reconstruir-*` e o banco montado dentro dela. */
  pasta: string;
  arquivo: string;
  /** O último evento da cópia conferida (número e hash). */
  evento: number;
  hash: string;
  /**
   * `total_changes()` da conexão do projeto logo depois da cópia instantânea (revisão da Tarefa 5, Fable C1): pega também
   * o que muda sem evento (esquemas salvos e apagados). Um `VACUUM INTO` (backup) não o move; uma escrita desfeita, sim.
   */
  mudancas: number;
  /** SHA-256 do banco montado, anotado ao fim da conferência. */
  sha256: string;
  criadaEm: number;
};

/** Cria a pasta de uma conferência (o nome leva o pid, para a varredura da partida e da saída). */
export function pastaDaConferencia(): Promise<string> {
  return mkdtemp(join(tmpdir(), `${PREFIXO_RECONSTRUIR}${process.pid}-`));
}

/** Apaga a pasta de uma conferência; presa, fica para a varredura da saída ou da próxima partida. */
export async function apagarPastaDaConferencia(pasta: string): Promise<void> {
  try {
    await removerPastaAssinc(pasta);
  } catch (e) {
    const code = (e as { code?: unknown }).code;
    console.error(`[reconstruir] a pasta da conferência não saiu agora${typeof code === 'string' ? ` (${code})` : ''}`);
  }
}

export class ConferenciaGuardada {
  private atual: Guardada | null = null;
  private geracao = 0;
  private relogio: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly validadeMs: number = VALIDADE_CONFERENCIA_MS,
    private readonly agora: () => number = Date.now,
  ) {}

  /** Uma conferência nova começa: a guardada sai, e as que ainda estão em andamento deixam de valer. Devolve a geração dela. */
  async comecar(): Promise<number> {
    const g = ++this.geracao;
    await this.descartar();
    return g;
  }

  /**
   * Guarda o banco montado da conferência da geração `geracao` e devolve o `idConferencia`; se outra conferência começou
   * ou o projeto fechou depois dela, apaga a pasta e devolve `null`.
   */
  async guardar(geracao: number, dados: Omit<Guardada, 'id' | 'criadaEm'>): Promise<string | null> {
    if (geracao !== this.geracao) {
      await apagarPastaDaConferencia(dados.pasta);
      return null;
    }
    const anterior = this.atual;
    this.pararRelogio();
    const id = randomUUID();
    this.atual = { ...dados, id, criadaEm: this.agora() };
    this.relogio = setTimeout(() => void this.descartarSe(id), this.validadeMs);
    this.relogio.unref?.();
    if (anterior) await apagarPastaDaConferencia(anterior.pasta);
    return id;
  }

  /** A guardada, se `id` é dela, do projeto `projeto` e ainda vale; senão, a recusa (e se a guardada deve sair). */
  conferir(id: string, projeto: object): { guardada: Guardada } | { recusa: string } {
    const g = this.atual;
    if (!g || g.projeto !== projeto || this.agora() - g.criadaEm >= this.validadeMs) return { recusa: MENSAGENS_RECONSTRUCAO.vencida };
    if (g.id !== id) return { recusa: MENSAGENS_RECONSTRUCAO.outra };
    return { guardada: g };
  }

  /** A guardada sai (a pasta é apagada); as conferências em andamento continuam valendo. */
  async descartar(): Promise<void> {
    this.pararRelogio();
    const g = this.atual;
    this.atual = null;
    if (g) await apagarPastaDaConferencia(g.pasta);
  }

  /** O projeto fechou (ou o programa vai sair): a guardada sai e as conferências em andamento deixam de valer. */
  async fechar(): Promise<void> {
    this.geracao++;
    await this.descartar();
  }

  private async descartarSe(id: string): Promise<void> {
    if (this.atual?.id === id) await this.descartar();
  }

  private pararRelogio(): void {
    if (this.relogio) clearTimeout(this.relogio);
    this.relogio = null;
  }
}
