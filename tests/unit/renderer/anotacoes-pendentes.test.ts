import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Alvo } from '../../../src/compartilhado/tipos';
import { AnotacoesPendentes } from '../../../src/renderer/ficha/anotacoesPendentes';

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
  it('grava 800 ms depois da última tecla, só a última versão', async () => {
    const { p, chamadas } = criar();
    p.agendar(alvo, null, 'a');
    await vi.advanceTimersByTimeAsync(500);
    p.agendar(alvo, null, 'ab');
    await vi.advanceTimersByTimeAsync(700);
    expect(chamadas).toEqual([]);
    await vi.advanceTimersByTimeAsync(150);
    expect(chamadas).toEqual([{ id: null, texto: 'ab' }]);
  });

  it('depois de criada, a mesma caixa edita a mesma anotação', async () => {
    const { p, chamadas } = criar();
    p.agendar(alvo, null, 'um');
    await vi.advanceTimersByTimeAsync(900);
    p.agendar(alvo, null, 'um dois');
    await vi.advanceTimersByTimeAsync(900);
    expect(chamadas).toEqual([{ id: null, texto: 'um' }, { id: 10, texto: 'um dois' }]);
  });

  it('descarregar grava na hora o que falta e espera terminar', async () => {
    const { p, chamadas } = criar();
    p.agendar(alvo, 5, 'novo texto');
    await p.descarregar();
    expect(chamadas).toEqual([{ id: 5, texto: 'novo texto' }]);
    await vi.advanceTimersByTimeAsync(2000);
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
    await vi.advanceTimersByTimeAsync(900); // a gravação de 'a' fica em andamento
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
