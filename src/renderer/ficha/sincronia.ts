// Sincronia entre o vídeo e a transcrição: funções puras, sem DOM.
import type { Ficha, Segmento } from '../../compartilhado/tipos';

/**
 * Id do segmento em que o instante `t` (segundos) cai. Busca binária pelo último segmento que começa em `t` ou antes:
 * entre dois segmentos (buraco), o anterior; antes do primeiro, nulo. Os segmentos vêm em ordem de início.
 */
export function segmentoNoInstante(segs: Segmento[], t: number): number | null {
  let lo = 0;
  let hi = segs.length - 1;
  let achado = -1;
  while (lo <= hi) {
    const meio = (lo + hi) >> 1;
    if (segs[meio]!.inicio <= t) {
      achado = meio;
      lo = meio + 1;
    } else {
      hi = meio - 1;
    }
  }
  return achado < 0 ? null : segs[achado]!.id;
}

/** Instante em que o vídeo é posto para um momento: início do primeiro segmento casado; sem segmento, o início do momento. */
export function inicioDoMomento(m: Ficha['momentos'][number], segs: Segmento[]): number {
  const primeiro = m.segmentos[0];
  if (primeiro === undefined) return m.inicio;
  return segs.find((s) => s.id === primeiro)?.inicio ?? m.inicio;
}

/**
 * Acompanha o instante do vídeo e avisa qual segmento deve ficar à vista, só quando ele muda. Quando o usuário rola a
 * transcrição, o aviso é suspenso (E3) até `voltarASeguir`, que reavisa o segmento do instante atual.
 */
export class Seguidor {
  private _seguindo = true;
  private instante = 0;
  private avisado: number | null | undefined = undefined;

  constructor(
    private readonly aoMudar: (id: number | null) => void,
    private segs: Segmento[] = [],
  ) {}

  get seguindo(): boolean {
    return this._seguindo;
  }

  definirSegmentos(segs: Segmento[]): void {
    this.segs = segs;
    this.avisarSeSeguindo();
  }

  tempo(t: number): void {
    this.instante = t;
    this.avisarSeSeguindo();
  }

  usuarioRolou(): void {
    this._seguindo = false;
  }

  voltarASeguir(): void {
    this._seguindo = true;
    this.avisado = undefined;
    this.avisarSeSeguindo();
  }

  private avisarSeSeguindo(): void {
    if (!this._seguindo) return;
    const id = segmentoNoInstante(this.segs, this.instante);
    if (id === this.avisado) return;
    this.avisado = id;
    this.aoMudar(id);
  }
}
