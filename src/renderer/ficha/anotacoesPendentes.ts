import { chaveAlvo, type Alvo } from '../../compartilhado/tipos';

/** Grava (cria, se `anotacaoId` é nulo) e devolve o id da anotação gravada, ou `null` se não gravou. */
export type GravarAnotacao = (alvo: Alvo, anotacaoId: number | null, texto: string) => Promise<number | null>;

type Caixa = { alvo: Alvo; anotacaoId: number | null; texto: string; timer: ReturnType<typeof setTimeout> | null; sujo: boolean };

/**
 * Proteção contra queda do programa: sem sair do campo, a anotação parada há este tempo é gravada. Longa de propósito:
 * cada gravação é um lote (um passo de desfazer), e uma pausa curta na digitação não deve virar um passo.
 */
export const ESPERA_OCIOSA_MS = 15_000;

/**
 * Anotação em digitação: grava ao sair do campo (`gravarAgora`), ao trocar de comentário e ao fechar a janela
 * (`descarregar`), e, como proteção contra queda, depois de `espera` ms sem tecla. Uma caixa de anotação nova, depois da
 * primeira gravação, passa a editar a anotação criada (não cria outra). `descarregar` grava tudo o que falta e espera.
 */
export class AnotacoesPendentes {
  private caixas = new Map<string, Caixa>();
  private criadas = new Map<string, number>();
  private fila: Promise<void> = Promise.resolve();
  private ouvintes = new Set<() => void>();

  constructor(
    private readonly gravar: GravarAnotacao,
    private readonly espera = ESPERA_OCIOSA_MS,
  ) {}

  private chave(alvo: Alvo, anotacaoId: number | null): string {
    return `${chaveAlvo(alvo)}#${anotacaoId ?? 'nova'}`;
  }

  agendar(alvo: Alvo, anotacaoId: number | null, texto: string): void {
    const k = this.chave(alvo, anotacaoId);
    let c = this.caixas.get(k);
    if (!c) this.caixas.set(k, (c = { alvo, anotacaoId, texto, timer: null, sujo: false }));
    c.texto = texto;
    c.sujo = true;
    if (c.timer) clearTimeout(c.timer);
    c.timer = setTimeout(() => void this.gravarAgora(alvo, anotacaoId), this.espera);
  }

  /** Grava já o que esta caixa tem de pendente (ao sair do campo). */
  gravarAgora(alvo: Alvo, anotacaoId: number | null): Promise<void> {
    const k = this.chave(alvo, anotacaoId);
    const c = this.caixas.get(k);
    if (c?.timer) {
      clearTimeout(c.timer);
      c.timer = null;
    }
    this.fila = this.fila.then(() => this.executar(k));
    return this.fila;
  }

  private async executar(k: string): Promise<void> {
    const c = this.caixas.get(k);
    if (!c || !c.sujo) return;
    c.sujo = false;
    const id = c.anotacaoId ?? this.criadas.get(chaveAlvo(c.alvo)) ?? null;
    if (c.texto.trim() === '') return; // anotação vazia não se grava (para tirar uma anotação existe o botão Remover)
    try {
      const gravada = await this.gravar(c.alvo, id, c.texto);
      if (c.anotacaoId === null && gravada !== null) {
        this.criadas.set(chaveAlvo(c.alvo), gravada);
        for (const f of [...this.ouvintes]) f();
      }
    } catch {
      c.sujo = true; // a próxima tentativa (ou o fechar) grava de novo
    }
  }

  /** Avisa quando uma caixa de anotação nova passa a ter anotação criada (a tela precisa se redesenhar). */
  assinar(fn: () => void): () => void {
    this.ouvintes.add(fn);
    return () => {
      this.ouvintes.delete(fn);
    };
  }

  /** Id da anotação que a caixa de anotação nova já criou, se criou. */
  idCriada(alvo: Alvo): number | null {
    return this.criadas.get(chaveAlvo(alvo)) ?? null;
  }

  /** Solta a caixa de anotação nova (depois de gravar): a próxima digitação cria outra anotação. */
  esquecer(alvo: Alvo): void {
    const k = this.chave(alvo, null);
    const c = this.caixas.get(k);
    if (c?.sujo) return;
    if (c?.timer) clearTimeout(c.timer);
    this.caixas.delete(k);
    this.criadas.delete(chaveAlvo(alvo));
  }

  /** Grava o que falta e espera. Chamado ao fechar a janela e ao sair da ficha. */
  async descarregar(): Promise<void> {
    for (let volta = 0; volta < 5; volta++) {
      const sujas = [...this.caixas.values()].filter((c) => c.sujo);
      if (sujas.length === 0) break;
      await Promise.all(sujas.map((c) => this.gravarAgora(c.alvo, c.anotacaoId)));
    }
    await this.fila;
  }
}
