import { beforeEach, describe, expect, it } from 'vitest';
import type { EntradaLote } from '../../../src/compartilhado/operacoes';
import { definirApi, type ApiCasca } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import { lojaApp, mostrarAviso, passoEmAndamento, tentarTrava } from '../../../src/renderer/estado/app';
import { aguardarTrava, aplicarLote, aplicarLoteDetalhado } from '../../../src/renderer/estado/lotes';
import { anotacoes } from '../../../src/renderer/ficha/acoes';

const PILHA = { desfazer: 'x', refazer: null, ultimoLoteEm: null };
const alvo = { video: 'L' as const, id: 'C0001' };
const op = { tipo: 'estado.mudar' as const, alvo, valor: 'analisar' as const };

function api(): ApiCasca & { entradas: EntradaLote[] } {
  const a = Object.assign(criarApiSimulada(), { entradas: [] as EntradaLote[] }) as ApiCasca & { entradas: EntradaLote[] };
  a.lote = {
    aplicar: async (e) => {
      a.entradas.push(e);
      return { lote: 2, avisos: [], alvos: [alvo], pilha: PILHA };
    },
  };
  return a;
}

beforeEach(() => {
  mostrarAviso(null);
  definirApi(null);
});

describe('caminho único de lote', () => {
  it('a trava solta quando o IPC rejeita', async () => {
    const a = api();
    a.lote!.aplicar = async () => {
      throw new Error('ipc');
    };
    definirApi(a);
    expect(await aplicarLote('x', [op])).toBe(false);
    expect(passoEmAndamento()).toBe(false);
    expect(lojaApp.obter().aviso?.texto).toBe('Não foi possível salvar. Tente de novo.');
  });

  it('com a trava ocupada, recusa com aviso (sem esperar)', async () => {
    const a = api();
    definirApi(a);
    const soltar = tentarTrava()!;
    expect(await aplicarLoteDetalhado('x', [op])).toBe('falhou');
    expect(a.entradas).toHaveLength(0);
    soltar();
  });

  it('aguardar espera a trava ser solta e então grava', async () => {
    const a = api();
    definirApi(a);
    const soltar = tentarTrava()!;
    const p = aplicarLoteDetalhado('x', [op], { aguardar: 1000, silencioso: true });
    await new Promise((r) => setTimeout(r, 50));
    expect(a.entradas).toHaveLength(0);
    soltar();
    expect(await p).toBe('gravou');
    expect(a.entradas).toHaveLength(1);
    expect(passoEmAndamento()).toBe(false);
  });

  it('aguardar desiste no limite, sem prender a trava', async () => {
    definirApi(api());
    const soltar = tentarTrava()!;
    expect(await aguardarTrava(40)).toBeNull();
    expect(await aplicarLoteDetalhado('x', [op], { aguardar: 40, silencioso: true })).toBe('falhou');
    soltar();
    const outra = tentarTrava();
    expect(outra).not.toBeNull();
    outra!();
  });

  it('a descarga ao fechar espera a trava de um lote em andamento e grava a anotação (não descarta)', async () => {
    const a = api();
    definirApi(a);
    const soltar = tentarTrava()!;
    anotacoes.agendar(alvo, 7, 'texto pendente');
    const descarga = anotacoes.descarregar();
    await new Promise((r) => setTimeout(r, 50));
    expect(a.entradas).toHaveLength(0);
    soltar();
    await descarga;
    expect(a.entradas).toHaveLength(1);
    expect(a.entradas[0]!.operacoes[0]).toMatchObject({ tipo: 'anotacao.editar', anotacaoId: 7, texto: 'texto pendente' });
  });
});
