import { beforeEach, describe, expect, it } from 'vitest';
import { definirApi, type ApiCasca } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import { desfazer, lojaApp, mostrarAviso } from '../../../src/renderer/estado/app';
import { aplicarLote } from '../../../src/renderer/estado/lotes';
import { carregarTabela, linhaDoAlvo, lojaTabela, marcarLinha, reiniciarTabela, selecionadosVisiveis } from '../../../src/renderer/tabela/lojaTabela';
import { chaveAlvo, type Alvo, type LinhaTabela } from '../../../src/compartilhado/tipos';
import type { EntradaLote } from '../../../src/compartilhado/operacoes';

const PILHA = { desfazer: 'Estado', refazer: null, ultimoLoteEm: '2026-01-01T00:00:00Z' };

/** API simulada com `lote.aplicar` e `tabela.linhas` que mudam o estado das linhas guardadas aqui. */
function apiComLote() {
  const a = Object.assign(criarApiSimulada(), { entradas: [] as EntradaLote[], relidos: [] as Alvo[][] }) as ApiCasca & { entradas: EntradaLote[]; relidos: Alvo[][] };
  const banco = new Map<string, LinhaTabela>();
  const obter = a.tabela!.obter;
  a.tabela = {
    obter: async () => {
      const ls = await obter();
      if (!Array.isArray(ls)) return ls;
      for (const l of ls) banco.set(chaveAlvo(l), l);
      return ls;
    },
    linhas: async ({ alvos }) => {
      a.relidos.push(alvos);
      return alvos.map((x) => banco.get(chaveAlvo(x))!).filter(Boolean);
    },
  };
  a.lote = {
    aplicar: async (e) => {
      a.entradas.push(e);
      const alvos: Alvo[] = [];
      for (const o of e.operacoes) {
        if (o.tipo === 'estado.mudar') {
          const k = chaveAlvo(o.alvo);
          banco.set(k, { ...banco.get(k)!, estado: o.valor });
          alvos.push(o.alvo);
        }
      }
      return { lote: 2, avisos: [], alvos, pilha: PILHA, mudou: [] };
    },
  };
  return a;
}

beforeEach(() => {
  reiniciarTabela();
  mostrarAviso(null);
  definirApi(null);
});

describe('aplicarLote', () => {
  it('um lote só, relê só as linhas mudadas, não refiltra e atualiza a pilha', async () => {
    const a = apiComLote();
    definirApi(a);
    await carregarTabela('p:0');
    const alvo = lojaTabela.obter().vista[0]!;
    const antes = lojaTabela.obter().vista;
    const estadoAntes = linhaDoAlvo(lojaTabela.obter().linhas, alvo)!.estado;
    const novo = estadoAntes === 'confiavel' ? 'analisar' : 'confiavel';

    const ok = await aplicarLote('Estado de x', [{ tipo: 'estado.mudar', alvo, valor: novo }]);

    expect(ok).toBe(true);
    expect(a.entradas).toHaveLength(1);
    expect(a.entradas[0]).toMatchObject({ descricao: 'Estado de x' });
    expect(a.relidos).toEqual([[alvo]]);
    expect(linhaDoAlvo(lojaTabela.obter().linhas, alvo)!.estado).toBe(novo);
    expect(lojaTabela.obter().vista).toBe(antes);
    expect(lojaApp.obter().pilha).toEqual(PILHA);
  });

  it('recusa vira aviso com o motivo e nada muda', async () => {
    const a = apiComLote();
    a.lote!.aplicar = async () => ({ recusado: true, motivo: 'Ligue o modo administrador em Configurações para editar códigos.', pilha: PILHA });
    definirApi(a);
    await carregarTabela('p:0');
    const alvo = lojaTabela.obter().vista[0]!;
    const ok = await aplicarLote('x', [{ tipo: 'estado.mudar', alvo, valor: 'analisar' }]);
    expect(ok).toBe(false);
    expect(lojaApp.obter().aviso?.texto).toBe('Ligue o modo administrador em Configurações para editar códigos.');
    expect(a.relidos).toHaveLength(0);
  });

  it('lote 0 (tudo pulado) avisa e não relê', async () => {
    const a = apiComLote();
    a.lote!.aplicar = async () => ({ lote: 0, avisos: ['L C0001 já estava assim'], alvos: [], pilha: PILHA, mudou: [] });
    definirApi(a);
    await carregarTabela('p:0');
    const ok = await aplicarLote('x', [{ tipo: 'estado.mudar', alvo: lojaTabela.obter().vista[0]!, valor: 'analisar' }]);
    expect(ok).toBe(false);
    expect(lojaApp.obter().aviso?.texto).toBe('L C0001 já estava assim');
    expect(a.relidos).toHaveLength(0);
  });

  it('falha de IPC vira aviso e solta a trava', async () => {
    const a = apiComLote();
    a.lote!.aplicar = async () => {
      throw new Error('ipc');
    };
    definirApi(a);
    await carregarTabela('p:0');
    const op = { tipo: 'estado.mudar' as const, alvo: lojaTabela.obter().vista[0]!, valor: 'analisar' as const };
    expect(await aplicarLote('x', [op])).toBe(false);
    expect(lojaApp.obter().aviso?.texto).toBe('Não foi possível salvar. Tente de novo.');
    a.lote!.aplicar = async () => ({ lote: 2, avisos: [], alvos: [op.alvo], pilha: PILHA, mudou: [] });
    expect(await aplicarLote('x', [op])).toBe(true);
  });

  it('uma chamada de cada vez: a segunda espera a primeira terminar e então grava, na ordem', async () => {
    const a = apiComLote();
    definirApi(a);
    await carregarTabela('p:0');
    const alvo = lojaTabela.obter().vista[0]!;
    const p1 = aplicarLote('1', [{ tipo: 'estado.mudar', alvo, valor: 'analisar' }]);
    const p2 = aplicarLote('2', [{ tipo: 'estado.mudar', alvo, valor: 'confiavel' }]);
    expect(await Promise.all([p1, p2])).toEqual([true, true]);
    expect(a.entradas.map((e) => e.descricao)).toEqual(['1', '2']);
  });

  it('sem operações não chama o principal', async () => {
    const a = apiComLote();
    definirApi(a);
    expect(await aplicarLote('x', [])).toBe(false);
    expect(a.entradas).toHaveLength(0);
  });

  it('desfazer relê as linhas dos alvos devolvidos (mesmo fora da tabela, ex.: Ctrl+Z da casca)', async () => {
    const a = apiComLote();
    definirApi(a);
    await carregarTabela('p:0');
    const alvo = lojaTabela.obter().vista[0]!;
    a.desfazer = async () => ({ lote: 3, resumo: 'Desfeito: x', avisos: [], alvos: [alvo], pilha: PILHA, mudou: [] });
    await desfazer();
    await new Promise((r) => setTimeout(r, 0));
    expect(a.relidos).toEqual([[alvo]]);
  });
});

describe('seleção com Shift e Ctrl', () => {
  it('Shift marca o intervalo desde a última linha marcada; sem âncora, só marca a linha', async () => {
    definirApi(criarApiSimulada());
    await carregarTabela('p:0');
    marcarLinha(5, true);
    expect(lojaTabela.obter().selecionados.size).toBe(1);
    marcarLinha(8, true);
    expect(lojaTabela.obter().selecionados.size).toBe(4); // 5, 6, 7 e 8
    marcarLinha(2, true);
    expect(lojaTabela.obter().selecionados.size).toBe(7); // 2 a 8
  });

  it('alternar tira a marca e move a âncora', async () => {
    definirApi(criarApiSimulada());
    await carregarTabela('p:0');
    marcarLinha(3, false);
    marcarLinha(3, false);
    expect(lojaTabela.obter().selecionados.size).toBe(0);
  });

  it('as ações só alcançam os selecionados que estão na vista', async () => {
    definirApi(criarApiSimulada());
    await carregarTabela('p:0');
    marcarLinha(0, false);
    marcarLinha(1, false);
    const escondido = lojaTabela.obter().vista[1]!;
    // um filtro que tira a segunda linha da vista; ela continua marcada
    lojaTabela.definir({ vista: lojaTabela.obter().vista.filter((a) => chaveAlvo(a) !== chaveAlvo(escondido)) });
    expect(lojaTabela.obter().selecionados.size).toBe(2);
    expect(selecionadosVisiveis()).toHaveLength(1);
  });
});
