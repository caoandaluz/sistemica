// Agenda dos backups do projeto aberto para escrita (contrato 3.5): periódico a cada `intervaloBackup` minutos (15, 30
// ou 60; padrão 30; v1.9), só se houve lote desde o último backup; `reprogramar` troca o intervalo na hora (a
// preferência mudou); `fazerAgora` para o de abertura. Um backup por vez. Falha avisa uma vez por motivo (o código do
// `ErroBackup`, ou falha genérica) nesta sessão do projeto; o trabalho continua. `parar()` espera o backup em andamento.
import type { MotivoBackup } from '../../compartilhado/tipos';
import { ErroBackup } from './backups';

export const INTERVALO_BACKUP_MS = 30 * 60 * 1000;

const MENSAGEM_FALHA = 'Não foi possível fazer o backup automático. O trabalho continua, e o programa tenta de novo mais tarde.';

export type OpcoesAgenda = {
  /** Padrão: 30 min. */
  intervaloMs?: number;
  /** Faz o backup (e o espelho). Rejeitar conta como falha (aviso). */
  fazer: (motivo: MotivoBackup) => Promise<void>;
  /** Houve lote gravado desde o último backup que deu certo. */
  houveLoteDesde: () => boolean;
};

export class AgendaBackup {
  #intervaloMs: number;
  readonly #fazer: (motivo: MotivoBackup) => Promise<void>;
  readonly #houveLoteDesde: () => boolean;
  #relogio: ReturnType<typeof setInterval> | null = null;
  #emAndamento: Promise<void> | null = null;
  #parada = false;
  readonly #ouvintes: ((msg: string) => void)[] = [];
  readonly #avisados = new Set<string>();

  constructor(o: OpcoesAgenda) {
    this.#intervaloMs = o.intervaloMs ?? INTERVALO_BACKUP_MS;
    this.#fazer = o.fazer;
    this.#houveLoteDesde = o.houveLoteDesde;
  }

  iniciar(): void {
    if (this.#relogio || this.#parada) return;
    this.#relogio = setInterval(() => this.#tique(), this.#intervaloMs);
  }

  /** O intervalo do backup periódico agora, em ms. */
  get intervaloMs(): number {
    return this.#intervaloMs;
  }

  /**
   * Troca o intervalo (a preferência `intervaloBackup` mudou; contrato 2.4, v1.9). Com o relógio ligado, ele recomeça
   * a contar agora com o intervalo novo; antes de `iniciar()`, só guarda o valor; depois de `parar()`, não religa.
   */
  reprogramar(intervaloMs: number): void {
    this.#intervaloMs = intervaloMs;
    if (!this.#relogio || this.#parada) return;
    clearInterval(this.#relogio);
    this.#relogio = setInterval(() => this.#tique(), this.#intervaloMs);
  }

  /** Backup fora do relógio (abertura); espera o que estiver em andamento. Depois de `parar()`, não faz nada. */
  fazerAgora(motivo: MotivoBackup): Promise<void> {
    if (this.#parada) return Promise.resolve();
    return this.#executar(motivo);
  }

  /** Desliga o relógio e espera o backup em andamento terminar (nunca rejeita). */
  parar(): Promise<void> {
    this.#parada = true;
    if (this.#relogio) clearInterval(this.#relogio);
    this.#relogio = null;
    return this.#emAndamento ?? Promise.resolve();
  }

  aoAvisar(fn: (msg: string) => void): void {
    this.#ouvintes.push(fn);
  }

  #tique(): void {
    if (this.#parada || this.#emAndamento) return; // um backup por vez: o tique seguinte vê de novo
    let houve = false;
    try {
      houve = this.#houveLoteDesde();
    } catch {
      houve = false;
    }
    if (houve) void this.#executar('periodico');
  }

  #executar(motivo: MotivoBackup): Promise<void> {
    const anterior = this.#emAndamento ?? Promise.resolve();
    const p: Promise<void> = anterior.then(async () => {
      if (this.#parada) return; // ficou na fila e a agenda parou: o projeto está fechando
      try {
        await this.#fazer(motivo);
      } catch (e) {
        this.#avisar(motivo, e);
      }
    });
    this.#emAndamento = p;
    void p.then(() => {
      if (this.#emAndamento === p) this.#emAndamento = null;
    });
    return p;
  }

  #avisar(motivo: MotivoBackup, e: unknown): void {
    const erro = e instanceof ErroBackup ? e : null;
    if (!erro) {
      const x = e instanceof Error ? `${e.name}${typeof (e as { code?: unknown }).code === 'string' ? ` (${String((e as { code?: unknown }).code)})` : ''}` : 'falha sem classe';
      console.error(`[backup] ${motivo}: ${x}`);
    }
    const chave = erro?.codigo ?? 'falha';
    if (this.#avisados.has(chave)) return;
    this.#avisados.add(chave);
    const msg = erro?.message ?? MENSAGEM_FALHA;
    for (const fn of this.#ouvintes) {
      try {
        fn(msg);
      } catch {
        /* um ouvinte com defeito não impede os outros */
      }
    }
  }
}
