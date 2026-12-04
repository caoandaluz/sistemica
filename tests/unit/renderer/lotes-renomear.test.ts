import { beforeEach, describe, expect, it, vi } from 'vitest';
import { definirApi, type ApiCasca } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import { AVISO_AGUARDE, lojaApp, mostrarAviso, tentarTrava } from '../../../src/renderer/estado/app';
import { renomearCategoria } from '../../../src/renderer/estado/lotes';

// Renomear categoria (Livro de códigos): toda recusa ou falha volta em `motivo` e é mostrada só no diálogo, nunca também
// no aviso global (leitor de tela: uma mensagem só).

const PILHA = { desfazer: 'x', refazer: null, ultimoLoteEm: null };

function api(resposta: unknown): ApiCasca {
  const a = criarApiSimulada() as ApiCasca;
  a.lote = { aplicar: async () => resposta as never };
  return a;
}
const aviso = () => lojaApp.obter().aviso?.texto;

beforeEach(() => {
  mostrarAviso(null);
  definirApi(null);
});

describe('renomearCategoria', () => {
  it('grava: um lote "Renomear categoria", sem aviso', async () => {
    const entradas: unknown[] = [];
    const a = api({ lote: 3, avisos: [], alvos: [], pilha: PILHA, mudou: ['livro'] });
    a.lote!.aplicar = async (e) => {
      entradas.push(e);
      return { lote: 3, avisos: [], alvos: [], pilha: PILHA, mudou: ['livro'] };
    };
    definirApi(a);
    expect(await renomearCategoria('SEG', 'Novo')).toMatchObject({ resultado: 'gravou' });
    expect(entradas).toEqual([{ descricao: 'Renomear categoria', operacoes: [{ tipo: 'categoria.renomear', codigo: 'SEG', nome: 'Novo' }] }]);
    expect(aviso()).toBeUndefined();
  });

  it('recusa do principal: o texto volta em motivo, sem aviso global', async () => {
    definirApi(api({ recusado: true, motivo: 'Já existe outro código com esse nome (X).', pilha: PILHA }));
    expect(await renomearCategoria('SEG', 'Novo')).toMatchObject({ resultado: 'falhou', motivo: 'Já existe outro código com esse nome (X).' });
    expect(aviso()).toBeUndefined();
  });

  it('sem projeto aberto: a mensagem volta em motivo, sem aviso global', async () => {
    definirApi(api({ erro: 'sem-projeto' }));
    const r = await renomearCategoria('SEG', 'Novo');
    expect(r.resultado).toBe('falhou');
    expect(r.motivo).toBe('Abra um projeto antes de editar.');
    expect(aviso()).toBeUndefined();
  });

  it('IPC que rejeita: a mensagem volta em motivo, sem aviso global', async () => {
    const a = api(null);
    a.lote!.aplicar = async () => {
      throw new Error('ipc');
    };
    definirApi(a);
    const r = await renomearCategoria('SEG', 'Novo');
    expect(r.motivo).toBe('Não foi possível salvar. Tente de novo.');
    expect(aviso()).toBeUndefined();
  });

  it('trava ocupada além de 1,5 s: AVISO_AGUARDE em motivo, sem aviso global', async () => {
    vi.useFakeTimers();
    try {
      definirApi(api({ lote: 3, avisos: [], alvos: [], pilha: PILHA, mudou: [] }));
      const soltar = tentarTrava()!;
      const p = renomearCategoria('SEG', 'Novo');
      await vi.advanceTimersByTimeAsync(1600);
      const r = await p;
      soltar();
      expect(r.resultado).toBe('falhou');
      expect(r.motivo).toBe(AVISO_AGUARDE);
      expect(aviso()).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('sem ligação com o programa: motivo, sem aviso global', async () => {
    const r = await renomearCategoria('SEG', 'Novo');
    expect(r.motivo).toBe('Sem ligação com o programa.');
    expect(aviso()).toBeUndefined();
  });
});
