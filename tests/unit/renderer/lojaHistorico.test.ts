import { beforeEach, describe, expect, it } from 'vitest';
import type { EventoResumo, FiltroHistorico, LoteResumo, Progresso } from '../../../src/compartilhado/tipos';
import { definirApi } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import { lojaApp } from '../../../src/renderer/estado/app';
import {
  carregarAutores,
  carregarHistorico,
  carregarMais,
  exportarRegistro,
  lojaHistorico,
  mudarFiltro,
  verMaisEventos,
} from '../../../src/renderer/estado/historico';
import { cancelarTarefa, comProgresso, lojaTarefa } from '../../../src/renderer/estado/historicoTarefa';

const ev = (n: number, lote: number): EventoResumo => ({
  n, lote, autor: 'Ana', criadoEm: '2026-11-30T12:00:00.000Z', tipo: 'estado.mudar', alvo: 'L:C0001', antes: '"analisar"', depois: '"confiavel"', descricaoLote: 'x',
});
const lote = (n: number, eventos = 1, total = eventos): LoteResumo => ({
  n, autor: 'Ana', criadoEm: '2026-11-30T12:00:00.000Z', descricao: `Lote ${n}`, desfazivel: true, desfazLote: null,
  eventos: Array.from({ length: eventos }, (_, i) => ev(n * 1000 + i, n)), totalEventos: total,
});

type Buscas = { filtro: FiltroHistorico; cursor: number | null }[];

/** A API simulada com um histórico de 120 lotes (3 páginas de 50, 50 e 20), do mais recente ao mais antigo. */
function preparar() {
  const a = criarApiSimulada();
  const buscas: Buscas = [];
  const todos = Array.from({ length: 120 }, (_, i) => lote(120 - i));
  a.historico = {
    ...a.historico!,
    buscar: async ({ filtro, cursor }) => {
      buscas.push({ filtro, cursor });
      const lista = todos.filter((l) => (cursor === null ? true : l.n < cursor));
      const pagina = lista.slice(0, 50);
      return { lotes: pagina, proximo: lista.length > 50 ? pagina[pagina.length - 1]!.n : null };
    },
    autores: async () => ['Ana', 'Beto'],
  };
  definirApi(a);
  lojaHistorico.definir({ filtro: {}, lotes: [], proximo: null, carregado: false, carregando: false, falhou: false, autores: [] });
  return { a, buscas, todos };
}

describe('histórico: carregar, carregar mais e filtrar', () => {
  beforeEach(() => void preparar());

  it('a primeira página não manda cursor; "Carregar mais" manda o próximo e acrescenta, sem repetir lote', async () => {
    const { buscas } = preparar();
    await carregarHistorico();
    expect(lojaHistorico.obter().lotes).toHaveLength(50);
    expect(lojaHistorico.obter().proximo).toBe(71);
    expect(lojaHistorico.obter().carregado).toBe(true);
    await carregarMais();
    await carregarMais();
    expect(lojaHistorico.obter().lotes.map((l) => l.n)).toEqual(Array.from({ length: 120 }, (_, i) => 120 - i));
    expect(lojaHistorico.obter().proximo).toBeNull();
    expect(buscas.map((b) => b.cursor)).toEqual([null, 71, 21]);
    await carregarMais(); // acabou: não chama de novo
    expect(buscas).toHaveLength(3);
  });

  it('mudar o filtro recomeça da primeira página, com o filtro normalizado (tipos vazios não vão)', async () => {
    const { buscas } = preparar();
    await carregarHistorico();
    await carregarMais();
    await mudarFiltro({ autor: 'Ana', tipos: [], de: '' });
    expect(buscas[buscas.length - 1]).toEqual({ filtro: { autor: 'Ana' }, cursor: null });
    expect(lojaHistorico.obter().filtro).toEqual({ autor: 'Ana' });
    expect(lojaHistorico.obter().lotes).toHaveLength(50);
  });

  it('a resposta de uma busca velha não sobrescreve a da busca nova', async () => {
    const { a } = preparar();
    let liberar: () => void = () => undefined;
    const lenta = new Promise<void>((r) => (liberar = r));
    const original = a.historico!.buscar;
    let chamadas = 0;
    a.historico!.buscar = async (p) => {
      chamadas++;
      if (chamadas === 1) await lenta;
      return original(p);
    };
    const velha = carregarHistorico();
    await mudarFiltro({ autor: 'Beto' });
    liberar();
    await velha;
    expect(lojaHistorico.obter().filtro).toEqual({ autor: 'Beto' });
    expect(lojaHistorico.obter().lotes).toHaveLength(50);
    expect(chamadas).toBe(2);
  });

  it('sem projeto ou com falha: falhou, sem apagar o que já estava', async () => {
    const { a } = preparar();
    await carregarHistorico();
    a.historico!.buscar = async () => ({ erro: 'sem-projeto' });
    await carregarHistorico();
    expect(lojaHistorico.obter().falhou).toBe(true);
    expect(lojaHistorico.obter().lotes).toHaveLength(50);
    a.historico!.buscar = async () => {
      throw new Error('ipc');
    };
    await carregarHistorico();
    expect(lojaHistorico.obter().falhou).toBe(true);
  });

  it('autores vêm do principal', async () => {
    preparar();
    await carregarAutores();
    expect(lojaHistorico.obter().autores).toEqual(['Ana', 'Beto']);
  });
});

describe('histórico: "Ver mais" eventos de um lote', () => {
  it('pede os 200 seguintes depois do último evento mostrado e acrescenta, sem repetir', async () => {
    const a = criarApiSimulada();
    const pedidos: { lote: number; depois: number }[] = [];
    const grande = lote(9, 200, 450);
    a.historico = {
      ...a.historico!,
      buscar: async () => ({ lotes: [grande], proximo: null }),
      eventos: async (p) => {
        pedidos.push(p);
        const quantos = pedidos.length === 1 ? 200 : 50;
        const eventos = Array.from({ length: quantos }, (_, i) => ev(p.depois + 1 + i, 9));
        return { eventos, proximo: pedidos.length === 1 ? eventos[eventos.length - 1]!.n : null };
      },
    };
    definirApi(a);
    lojaHistorico.definir({ filtro: {}, lotes: [], proximo: null, carregado: false, carregando: false, falhou: false, autores: [] });
    await carregarHistorico();
    const ultimo = grande.eventos[grande.eventos.length - 1]!.n;
    await verMaisEventos(9);
    expect(pedidos[0]).toEqual({ lote: 9, depois: ultimo });
    expect(lojaHistorico.obter().lotes[0]!.eventos.length).toBe(400);
    await verMaisEventos(9);
    expect(pedidos[1]!.depois).toBe(ultimo + 200);
    expect(lojaHistorico.obter().lotes[0]!.eventos).toHaveLength(450);
    await verMaisEventos(404); // lote que não está na tela: nada
    expect(pedidos).toHaveLength(2);
  });
});

describe('histórico: exportar o registro com os filtros atuais', () => {
  it('manda o filtro e o formato, mostra o progresso do trabalho e o apaga no fim', async () => {
    const a = criarApiSimulada();
    let ouvinte: ((p: Progresso) => void) | null = null;
    const recebido: unknown[] = [];
    (a as unknown as { tarefa: unknown }).tarefa = {
      aoProgresso: (fn: (p: Progresso) => void) => {
        ouvinte = fn;
        return () => {
          ouvinte = null;
        };
      },
      cancelar: async () => ({ ok: true }),
    };
    a.historico = {
      ...a.historico!,
      exportar: async (p) => {
        recebido.push(p);
        ouvinte?.({ id: 't1', rotulo: 'Exportando o registro', feito: 500, total: 1000 });
        expect(lojaTarefa.obter().ativa).toMatchObject({ id: 't1', feito: 500, total: 1000 });
        ouvinte?.({ id: 'outro', rotulo: 'Outra coisa', feito: 1, total: 2 }); // de outro trabalho: ignorado
        expect(lojaTarefa.obter().ativa?.id).toBe('t1');
        return { ok: true };
      },
    };
    definirApi(a);
    lojaHistorico.definir({ filtro: { autor: 'Ana', tipos: ['estado.mudar'] } });
    const r = await exportarRegistro('csv');
    expect(r).toBe('ok');
    expect(recebido).toEqual([{ filtro: { autor: 'Ana', tipos: ['estado.mudar'] }, formato: 'csv' }]);
    expect(lojaTarefa.obter().ativa).toBeNull();
    expect(lojaHistorico.obter().exportando).toBe(false);
  });

  it('diálogo fechado ou cancelado: "cancelado"; erro do principal: a mensagem', async () => {
    const a = criarApiSimulada();
    definirApi(a);
    a.historico = { ...a.historico!, exportar: async () => ({ erro: 'cancelado' }) };
    expect(await exportarRegistro('xlsx')).toBe('cancelado');
    a.historico = { ...a.historico!, exportar: async () => ({ erro: 'Sem espaço no disco.' }) };
    expect(await exportarRegistro('xlsx')).toEqual({ erro: 'Sem espaço no disco.' });
    a.historico = {
      ...a.historico!,
      exportar: async () => {
        throw new Error('ipc');
      },
    };
    expect(await exportarRegistro('xlsx')).toEqual({ erro: 'Não foi possível exportar o registro. Tente de novo.' });
    expect(lojaHistorico.obter().exportando).toBe(false);
  });
});

describe('a pilha mexe na linha do tempo', () => {
  it('a chave de atualização muda quando a pilha muda', async () => {
    const { chaveDaPilha } = await import('../../../src/renderer/estado/historico');
    const p = { desfazer: 'a', refazer: null, ultimoLoteEm: 'x' };
    expect(chaveDaPilha(p)).toBe(chaveDaPilha({ ...p }));
    expect(chaveDaPilha(p)).not.toBe(chaveDaPilha({ ...p, ultimoLoteEm: 'y' }));
    expect(lojaApp.obter().pilha).toBeDefined();
  });
});

describe('histórico: a página nova entra na lista sem perder o que já estava carregado (revisão)', () => {
  it('com "manter", lotes novos entram no topo e os carregados (com "Carregar mais" e "Ver mais") ficam', async () => {
    const a = criarApiSimulada();
    let todos = Array.from({ length: 120 }, (_, i) => lote(120 - i));
    a.historico = {
      ...a.historico!,
      buscar: async ({ cursor }) => {
        const lista = todos.filter((l) => (cursor === null ? true : l.n < cursor));
        const pagina = lista.slice(0, 50);
        return { lotes: pagina, proximo: lista.length > 50 ? pagina[pagina.length - 1]!.n : null };
      },
    };
    definirApi(a);
    lojaHistorico.definir({ filtro: {}, lotes: [], proximo: null, carregado: false, carregando: false, falhou: false, autores: [], lendoEventos: [] });
    await carregarHistorico();
    await carregarMais(); // 100 lotes na tela, o cursor em 21
    const expandido = { ...lojaHistorico.obter().lotes.find((l) => l.n === 100)!, eventos: [ev(1, 100), ev(2, 100), ev(3, 100)], totalEventos: 3 };
    lojaHistorico.definir((s) => ({ lotes: s.lotes.map((l) => (l.n === expandido.n ? expandido : l)) }));
    todos = [lote(122), lote(121), ...todos]; // duas gravações novas
    await carregarHistorico({ manter: true });
    const { lotes, proximo } = lojaHistorico.obter();
    expect(lotes.map((l) => l.n)).toEqual(Array.from({ length: 102 }, (_, i) => 122 - i));
    expect(lotes.find((l) => l.n === 100)!.eventos).toHaveLength(3); // o "Ver mais" aberto ficou
    expect(proximo).toBe(21); // "Carregar mais" continua de onde estava
  });

  it('com "manter", se a página nova não encosta no que estava carregado, troca tudo (sem buraco)', async () => {
    const a = criarApiSimulada();
    let todos = Array.from({ length: 60 }, (_, i) => lote(60 - i));
    a.historico = {
      ...a.historico!,
      buscar: async () => ({ lotes: todos.slice(0, 50), proximo: todos.length > 50 ? todos[49]!.n : null }),
    };
    definirApi(a);
    lojaHistorico.definir({ filtro: {}, lotes: [], proximo: null, carregado: false, carregando: false, falhou: false, autores: [], lendoEventos: [] });
    await carregarHistorico();
    todos = Array.from({ length: 200 }, (_, i) => lote(300 - i)); // 140 lotes novos: a página nova não alcança o que havia
    await carregarHistorico({ manter: true });
    expect(lojaHistorico.obter().lotes.map((l) => l.n)).toEqual(todos.slice(0, 50).map((l) => l.n));
  });
});

describe('cancelar a tarefa', () => {
  it('manda o id do primeiro progresso para tarefa.cancelar, e nada enquanto ele não chegou', async () => {
    const a = criarApiSimulada();
    let ouvinte: ((p: Progresso) => void) | null = null;
    const cancelados: string[] = [];
    (a as unknown as { tarefa: unknown }).tarefa = {
      aoProgresso: (fn: (p: Progresso) => void) => {
        ouvinte = fn;
        return () => (ouvinte = null);
      },
      cancelar: async ({ id }: { id: string }) => {
        cancelados.push(id);
        return { ok: true };
      },
    };
    definirApi(a);
    await comProgresso('Exportando o registro', async () => {
      await cancelarTarefa(); // ainda sem id
      expect(cancelados).toEqual([]);
      expect(lojaTarefa.obter().ativa?.id).toBeNull();
      ouvinte?.({ id: 'tarefa-7', rotulo: 'Exportando o registro', feito: 0, total: null });
      await cancelarTarefa();
    });
    expect(cancelados).toEqual(['tarefa-7']);
    await cancelarTarefa(); // sem tarefa: nada
    expect(cancelados).toEqual(['tarefa-7']);
  });
});
