import { beforeEach, describe, expect, it, vi } from 'vitest';
import { definirApi } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import { abrirProjeto, desfazer, lojaApp, mostrarAviso, mudarPreferencia, passoEmAndamento, refazer, tentarTrava } from '../../../src/renderer/estado/app';

beforeEach(() => {
  mostrarAviso(null);
  definirApi(null);
});

describe('falhas de IPC', () => {
  it('desfazer que rejeita mostra aviso e solta a trava', async () => {
    const a = criarApiSimulada();
    a.desfazer = async () => {
      throw new Error('ipc');
    };
    definirApi(a);
    await desfazer();
    expect(lojaApp.obter().aviso?.texto).toBe('Não foi possível desfazer. Tente de novo.');
    expect(passoEmAndamento()).toBe(false);
  });

  it('refazer que rejeita mostra aviso próprio', async () => {
    const a = criarApiSimulada();
    a.refazer = async () => {
      throw new Error('ipc');
    };
    definirApi(a);
    await refazer();
    expect(lojaApp.obter().aviso?.texto).toBe('Não foi possível refazer. Tente de novo.');
  });

  it('nova chamada enquanto uma está em andamento espera a vez (um passo de cada vez, nenhum ignorado)', async () => {
    const a = criarApiSimulada();
    let liberar: () => void = () => undefined;
    const original = a.desfazer;
    a.desfazer = async () => {
      if (a.contadores.desfazer === 0) await new Promise<void>((r) => (liberar = r));
      return original();
    };
    definirApi(a);
    const p1 = desfazer();
    const p2 = desfazer();
    await new Promise((r) => setTimeout(r, 30));
    expect(a.contadores.desfazer).toBe(0); // o primeiro ainda não respondeu; o segundo espera a trava
    liberar();
    await Promise.all([p1, p2]);
    expect(a.contadores.desfazer).toBe(2);
    expect(passoEmAndamento()).toBe(false);
  });

  it('com a trava presa além de 1,5 s, desfazer não fica mudo: avisa para aguardar', async () => {
    vi.useFakeTimers();
    try {
      const a = criarApiSimulada();
      definirApi(a);
      const soltar = tentarTrava()!;
      const p = desfazer();
      await vi.advanceTimersByTimeAsync(1600);
      await p;
      expect(a.contadores.desfazer).toBe(0);
      expect(lojaApp.obter().aviso?.texto).toBe('Aguarde a ação anterior terminar e tente de novo.');
      soltar();
    } finally {
      vi.useRealTimers();
    }
  });

  it('desfazer sem projeto aberto no principal: aviso e pilha vazia, sem quebrar', async () => {
    const a = criarApiSimulada();
    a.desfazer = async () => ({ erro: 'sem-projeto' });
    definirApi(a);
    lojaApp.definir({ pilha: { desfazer: 'x', refazer: null, ultimoLoteEm: null } });
    await desfazer();
    expect(lojaApp.obter().pilha).toEqual({ desfazer: null, refazer: null, ultimoLoteEm: null });
    expect(lojaApp.obter().aviso?.texto).toMatch(/Nenhum projeto aberto/);
  });

  it('abrirProjeto devolve mensagem quando a API rejeita e não abre', async () => {
    const a = criarApiSimulada();
    a.projeto.abrir = async () => {
      throw new Error('ipc');
    };
    definirApi(a);
    expect(await abrirProjeto('x')).toBe('Não foi possível abrir o projeto. Tente de novo.');
    expect(lojaApp.obter().projeto).toBeNull();
  });

  it('mudarPreferencia que rejeita mostra aviso', async () => {
    const a = criarApiSimulada();
    a.preferencias.mudar = async () => {
      throw new Error('ipc');
    };
    definirApi(a);
    await mudarPreferencia('tema', 'escuro');
    expect(lojaApp.obter().aviso?.texto).toBe('Não foi possível gravar a configuração. Tente de novo.');
  });
});
