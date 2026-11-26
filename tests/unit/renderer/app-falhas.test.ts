import { beforeEach, describe, expect, it } from 'vitest';
import { definirApi } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import { abrirProjeto, desfazer, lojaApp, mostrarAviso, mudarPreferencia, passoEmAndamento, refazer } from '../../../src/renderer/estado/app';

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

  it('ignora nova chamada enquanto uma está em andamento', async () => {
    const a = criarApiSimulada();
    definirApi(a);
    const p1 = desfazer();
    const p2 = desfazer();
    await Promise.all([p1, p2]);
    expect(a.contadores.desfazer).toBe(1);
    await desfazer();
    expect(a.contadores.desfazer).toBe(2);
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
