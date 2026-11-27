import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntradaLote } from '../../../src/compartilhado/operacoes';
import { definirApi, type ApiCasca } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import { aguardarAcoes, lojaApp, mostrarAviso, passoEmAndamento, tentarTrava } from '../../../src/renderer/estado/app';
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

  it('lote do usuário com a trava ocupada espera a anterior (gravação ao sair do campo) e então grava', async () => {
    const a = api();
    definirApi(a);
    const soltar = tentarTrava()!;
    const p = aplicarLoteDetalhado('x', [op]);
    await new Promise((r) => setTimeout(r, 100));
    expect(a.entradas).toHaveLength(0);
    soltar();
    expect(await p).toBe('gravou');
    expect(a.entradas).toHaveLength(1);
  });

  it('lote do usuário com a trava presa além de 1,5 s recusa com aviso', async () => {
    vi.useFakeTimers();
    try {
      const a = api();
      definirApi(a);
      const soltar = tentarTrava()!;
      const p = aplicarLoteDetalhado('x', [op]);
      await vi.advanceTimersByTimeAsync(1400);
      expect(lojaApp.obter().aviso).toBeNull();
      await vi.advanceTimersByTimeAsync(200);
      expect(await p).toBe('falhou');
      expect(a.entradas).toHaveLength(0);
      expect(lojaApp.obter().aviso?.texto).toBe('Aguarde a ação anterior terminar e tente de novo.');
      soltar();
    } finally {
      vi.useRealTimers();
    }
  });

  it('aguardarAcoes espera o lote em andamento e o que ainda espera a trava', async () => {
    const a = api();
    let liberar: () => void = () => undefined;
    a.lote!.aplicar = async (e) => {
      a.entradas.push(e);
      if (e.descricao === 'lento') await new Promise<void>((r) => (liberar = r));
      return { lote: 2, avisos: [], alvos: [alvo], pilha: PILHA };
    };
    definirApi(a);
    void aplicarLoteDetalhado('lento', [op]);
    void aplicarLoteDetalhado('depois', [op]); // espera a trava
    let pronto = false;
    const espera = aguardarAcoes(2000).then((ok) => (pronto = ok));
    await new Promise((r) => setTimeout(r, 50));
    expect(pronto).toBe(false);
    liberar();
    await espera;
    expect(pronto).toBe(true);
    expect(a.entradas.map((e) => e.descricao)).toEqual(['lento', 'depois']);
    expect(passoEmAndamento()).toBe(false);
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
