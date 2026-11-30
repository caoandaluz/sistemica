import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntradaLote } from '../../../src/compartilhado/operacoes';
import { definirApi, type ApiCasca } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import { aguardarAcoes, aoMudar, lojaApp, mostrarAviso, passoEmAndamento, tentarTrava } from '../../../src/renderer/estado/app';
import { aguardarTrava, apagarEsquema, aplicarLote, aplicarLoteDetalhado, ativarEsquema, classificarAtor, salvarEsquema } from '../../../src/renderer/estado/lotes';
import { anotacoes } from '../../../src/renderer/ficha/acoes';

const PILHA = { desfazer: 'x', refazer: null, ultimoLoteEm: null };
const alvo = { video: 'L' as const, id: 'C0001' };
const op = { tipo: 'estado.mudar' as const, alvo, valor: 'analisar' as const };

function api(): ApiCasca & { entradas: EntradaLote[] } {
  const a = Object.assign(criarApiSimulada(), { entradas: [] as EntradaLote[] }) as ApiCasca & { entradas: EntradaLote[] };
  a.lote = {
    aplicar: async (e) => {
      a.entradas.push(e);
      return { lote: 2, avisos: [], alvos: [alvo], pilha: PILHA, mudou: [] };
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
      return { lote: 2, avisos: [], alvos: [alvo], pilha: PILHA, mudou: [] };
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

describe('classificarAtor: o mesmo caminho único de gravação', () => {
  const classificar = vi.fn();
  function apiAtores(resposta: unknown) {
    classificar.mockReset();
    classificar.mockResolvedValue(resposta);
    const a = criarApiSimulada();
    a.atores = { listar: async () => [], classificar };
    return a as ApiCasca;
  }

  it('grava pelo canal atores.classificar, atualiza a pilha e manda o mudou (atores) a quem ouve', async () => {
    definirApi(apiAtores({ lote: 4, avisos: [], alvos: [], pilha: { desfazer: 'Classificar o ator Ana', refazer: null, ultimoLoteEm: 'agora' }, mudou: ['atores'] }));
    const ouvido: string[][] = [];
    const sair = aoMudar((m) => void ouvido.push([...m]));
    try {
      expect(await classificarAtor({ ator: 'Ana', pais: 'Chile', tipo: 'pessoa' })).toBe('gravou');
    } finally {
      sair();
    }
    expect(classificar).toHaveBeenCalledWith({ ator: 'Ana', pais: 'Chile', tipo: 'pessoa' });
    expect(lojaApp.obter().pilha.desfazer).toBe('Classificar o ator Ana');
    expect(ouvido).toEqual([['atores']]);
    expect(passoEmAndamento()).toBe(false);
  });

  it('"voltar à sugestão" (limpar) vai pelo mesmo caminho', async () => {
    definirApi(apiAtores({ lote: 5, avisos: [], alvos: [], pilha: PILHA, mudou: ['atores'] }));
    expect(await classificarAtor({ ator: 'Ana', limpar: true })).toBe('gravou');
    expect(classificar).toHaveBeenCalledWith({ ator: 'Ana', limpar: true });
  });

  it('recusa do principal (só leitura, ator desconhecido) vira aviso com o motivo e não grava', async () => {
    definirApi(apiAtores({ recusado: true, motivo: 'Ator desconhecido.', pilha: PILHA }));
    expect(await classificarAtor({ ator: 'Ninguém', pais: '', tipo: '' })).toBe('falhou');
    expect(lojaApp.obter().aviso?.texto).toBe('Ator desconhecido.');
    expect(passoEmAndamento()).toBe(false);
  });

  it('lote vazio (já estava assim) avisa que nada mudou; a trava ocupada espera a anterior', async () => {
    definirApi(apiAtores({ lote: 0, avisos: [], alvos: [], pilha: PILHA, mudou: [] }));
    expect(await classificarAtor({ ator: 'Ana', pais: 'Brasil', tipo: 'pessoa' })).toBe('nada');
    expect(lojaApp.obter().aviso?.texto).toBe('Nada mudou: já estava assim.');
    mostrarAviso(null);
    const soltar = tentarTrava()!;
    const p = classificarAtor({ ator: 'Ana', pais: 'Chile', tipo: 'pessoa' });
    await new Promise((r) => setTimeout(r, 60));
    expect(classificar).toHaveBeenCalledTimes(1);
    soltar();
    await p;
    expect(classificar).toHaveBeenCalledTimes(2);
  });

  it('sem ligação com o programa: aviso, sem gravar', async () => {
    definirApi(null);
    expect(await classificarAtor({ ator: 'Ana', limpar: true })).toBe('falhou');
    expect(lojaApp.obter().aviso?.texto).toBe('Sem ligação com o programa.');
  });
});

describe('esquemas: aplicar, salvar e apagar pelo caminho único (Tarefa 9b)', () => {
  const ativar = vi.fn();
  const salvar = vi.fn();
  const apagar = vi.fn();
  function apiEsquema() {
    ativar.mockReset();
    salvar.mockReset();
    apagar.mockReset();
    const a = criarApiSimulada();
    a.esquema = { listar: async () => [], ativo: async () => null, ativar, salvar, apagar };
    return a as ApiCasca;
  }
  const E = { formato: 1 as const, nome: 'Obras', grupos: [] };

  it('aplicar grava pelo canal esquema.ativar, atualiza a pilha e manda o mudou (esquema)', async () => {
    definirApi(apiEsquema());
    ativar.mockResolvedValue({ lote: 7, avisos: [], alvos: [], pilha: { desfazer: 'Aplicar o esquema Obras', refazer: null, ultimoLoteEm: 'agora' }, mudou: ['esquema'] });
    const ouvido: string[][] = [];
    const sair = aoMudar((m) => void ouvido.push([...m]));
    try {
      expect(await ativarEsquema(3)).toMatchObject({ resultado: 'gravou' });
    } finally {
      sair();
    }
    expect(ativar).toHaveBeenCalledWith({ id: 3 });
    expect(lojaApp.obter().pilha.desfazer).toBe('Aplicar o esquema Obras');
    expect(ouvido).toEqual([['esquema']]);
    expect(passoEmAndamento()).toBe(false);
  });

  it('aplicar recusado (sem modo administrador, backup que falhou) volta com o motivo e não grava', async () => {
    definirApi(apiEsquema());
    ativar.mockResolvedValue({ recusado: true, motivo: 'Não foi possível fazer a cópia de segurança antes de aplicar o esquema; ele não foi aplicado.', pilha: PILHA });
    const r = await ativarEsquema(3);
    expect(r).toMatchObject({ resultado: 'falhou', motivo: 'Não foi possível fazer a cópia de segurança antes de aplicar o esquema; ele não foi aplicado.' });
    expect(await ativarEsquema(null)).toMatchObject({ resultado: 'falhou' });
    expect(ativar).toHaveBeenLastCalledWith({ id: null });
  });

  it('salvar: sem id cria, com id substitui; a recusa volta com o motivo, sem aviso global', async () => {
    definirApi(apiEsquema());
    salvar.mockResolvedValueOnce({ id: 9 });
    expect(await salvarEsquema({ conteudo: E })).toEqual({ ok: true, id: 9 });
    expect(salvar).toHaveBeenLastCalledWith({ conteudo: E });
    salvar.mockResolvedValueOnce({ id: 9 });
    expect(await salvarEsquema({ id: 9, conteudo: E })).toEqual({ ok: true, id: 9 });
    expect(salvar).toHaveBeenLastCalledWith({ id: 9, conteudo: E });
    salvar.mockResolvedValueOnce({ recusado: true, motivo: 'Já existe um esquema salvo com esse nome.', pilha: PILHA });
    mostrarAviso(null);
    expect(await salvarEsquema({ conteudo: E })).toEqual({ ok: false, motivo: 'Já existe um esquema salvo com esse nome.' });
    expect(lojaApp.obter().aviso).toBeNull();
    salvar.mockRejectedValueOnce(new Error('ipc'));
    expect(await salvarEsquema({ conteudo: E })).toEqual({ ok: false, motivo: 'Não foi possível salvar. Tente de novo.' });
    expect(passoEmAndamento()).toBe(false);
  });

  it('salvar espera a trava (um de cada vez) e apagar vai pelo mesmo caminho', async () => {
    definirApi(apiEsquema());
    salvar.mockResolvedValue({ id: 1 });
    const soltar = tentarTrava()!;
    const p = salvarEsquema({ conteudo: E });
    await new Promise((r) => setTimeout(r, 60));
    expect(salvar).not.toHaveBeenCalled();
    soltar();
    expect(await p).toEqual({ ok: true, id: 1 });
    apagar.mockResolvedValueOnce({ ok: true });
    expect(await apagarEsquema(1)).toEqual({ ok: true, id: 1 });
    apagar.mockResolvedValueOnce({ recusado: true, motivo: 'Esquema salvo não encontrado.', pilha: PILHA });
    expect(await apagarEsquema(1)).toEqual({ ok: false, motivo: 'Esquema salvo não encontrado.' });
  });
});
