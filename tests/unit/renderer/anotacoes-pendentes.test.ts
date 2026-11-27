import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Alvo } from '../../../src/compartilhado/tipos';
import { AnotacoesPendentes, ESPERA_OCIOSA_MS } from '../../../src/renderer/ficha/anotacoesPendentes';

const alvo: Alvo = { video: 'L', id: 'C0001' };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function criar() {
  const chamadas: { id: number | null; texto: string }[] = [];
  let proximoId = 10;
  const gravar = vi.fn(async (_a: Alvo, id: number | null, texto: string) => {
    chamadas.push({ id, texto });
    return id ?? proximoId++;
  });
  return { p: new AnotacoesPendentes(gravar), chamadas, gravar };
}

describe('AnotacoesPendentes', () => {
  it('pausas curtas na digitação não gravam: cada gravação seria um passo de desfazer', async () => {
    const { p, chamadas } = criar();
    for (const texto of ['a', 'ab', 'abc', 'abcd']) {
      p.agendar(alvo, null, texto);
      await vi.advanceTimersByTimeAsync(3000); // pausa de 3 s entre as teclas
    }
    expect(chamadas).toEqual([]);
    await p.gravarAgora(alvo, null); // sair do campo grava uma vez, a última versão
    expect(chamadas).toEqual([{ id: null, texto: 'abcd' }]);
  });

  it(`proteção contra queda: parado ${ESPERA_OCIOSA_MS / 1000} s sem tecla, grava a última versão uma vez`, async () => {
    expect(ESPERA_OCIOSA_MS).toBeGreaterThanOrEqual(10_000);
    const { p, chamadas } = criar();
    p.agendar(alvo, null, 'a');
    await vi.advanceTimersByTimeAsync(5000);
    p.agendar(alvo, null, 'ab');
    await vi.advanceTimersByTimeAsync(ESPERA_OCIOSA_MS - 100);
    expect(chamadas).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(chamadas).toEqual([{ id: null, texto: 'ab' }]);
    await vi.advanceTimersByTimeAsync(ESPERA_OCIOSA_MS * 2);
    expect(chamadas).toHaveLength(1);
  });

  it('depois de criada, a mesma caixa edita a mesma anotação', async () => {
    const { p, chamadas } = criar();
    p.agendar(alvo, null, 'um');
    await p.gravarAgora(alvo, null);
    p.agendar(alvo, null, 'um dois');
    await p.gravarAgora(alvo, null);
    expect(chamadas).toEqual([{ id: null, texto: 'um' }, { id: 10, texto: 'um dois' }]);
  });

  it('descarregar grava na hora o que falta e espera terminar', async () => {
    const { p, chamadas } = criar();
    p.agendar(alvo, 5, 'novo texto');
    await p.descarregar();
    expect(chamadas).toEqual([{ id: 5, texto: 'novo texto' }]);
    await vi.advanceTimersByTimeAsync(ESPERA_OCIOSA_MS * 2); // o relógio de proteção foi desligado
    expect(chamadas).toHaveLength(1);
  });

  it('texto vazio de anotação nova não grava', async () => {
    const { p, chamadas } = criar();
    p.agendar(alvo, null, '   ');
    await p.descarregar();
    expect(chamadas).toEqual([]);
  });

  it('digitar durante uma gravação em andamento não perde o texto', async () => {
    const chamadas: string[] = [];
    let liberar: () => void = () => undefined;
    const gravar = vi.fn(async (_a: Alvo, id: number | null, texto: string) => {
      chamadas.push(texto);
      if (texto === 'a') await new Promise<void>((r) => (liberar = r));
      return id;
    });
    const p = new AnotacoesPendentes(gravar);
    p.agendar(alvo, 7, 'a');
    void p.gravarAgora(alvo, 7); // a gravação de 'a' fica em andamento
    await vi.advanceTimersByTimeAsync(0);
    p.agendar(alvo, 7, 'ab');
    const fim = p.descarregar();
    liberar();
    await fim;
    expect(chamadas).toEqual(['a', 'ab']);
  });

  it('esquecer solta a caixa: a próxima anotação nova é outra', async () => {
    const { p, chamadas } = criar();
    p.agendar(alvo, null, 'um');
    await p.descarregar();
    p.esquecer(alvo);
    p.agendar(alvo, null, 'dois');
    await p.descarregar();
    expect(chamadas).toEqual([{ id: null, texto: 'um' }, { id: null, texto: 'dois' }]);
  });
});
