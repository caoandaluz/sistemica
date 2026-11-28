import { beforeEach, describe, expect, it } from 'vitest';
import { definirApi } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import { abrirProjeto } from '../../../src/renderer/estado/app';
import { definirFila, lojaFila } from '../../../src/renderer/estado/fila';
import { lojaNavegacao } from '../../../src/renderer/estado/navegacao';
import { abrirRapida, lojaRevisao, mudarBusca, mudarGrupo } from '../../../src/renderer/revisao/lojaRevisao';

describe('abrir um projeto começa do zero', () => {
  beforeEach(() => definirApi(criarApiSimulada()));

  it('grupo, busca, seleção, janela de revisão rápida e fila de um projeto anterior não passam para o seguinte', async () => {
    mudarGrupo('r10-h4');
    mudarBusca('palavra');
    lojaRevisao.definir({ selecionados: new Set(['L:C0001']), soPendentes: false });
    abrirRapida({ video: 'L', id: 'C0001' });
    definirFila('revisao', [{ video: 'L', id: 'C0001' }]);
    lojaNavegacao.definir({ atual: { aba: 'ficha', alvo: { video: 'L', id: 'C0001' } } });

    expect(await abrirProjeto('x')).toBeNull();

    const r = lojaRevisao.obter();
    expect(r.grupo).toBe('todos');
    expect(r.busca).toBe('');
    expect(r.soPendentes).toBe(true);
    expect(r.selecionados.size).toBe(0);
    expect(r.rapida).toBeNull();
    expect(lojaFila.obter()).toEqual({ origem: 'tabela', alvos: [] });
    expect(lojaNavegacao.obter().atual.aba).toBe('tabela');
  });

  it('abrir que falha não mexe no que já estava', async () => {
    const a = criarApiSimulada();
    a.projeto.abrir = async () => {
      throw new Error('ipc');
    };
    definirApi(a);
    mudarBusca('palavra');
    expect(await abrirProjeto('x')).not.toBeNull();
    expect(lojaRevisao.obter().busca).toBe('palavra');
  });
});
