import { beforeEach, describe, expect, it } from 'vitest';
import type { Progresso } from '../../../src/compartilhado/tipos';
import type { ApiSistemica } from '../../../src/preload/api';
import { definirApi } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import { lojaApp, lojaAtualizacao, mostrarAviso } from '../../../src/renderer/estado/app';
import { chaveDaPilha } from '../../../src/renderer/estado/historico';
import { lojaTarefa } from '../../../src/renderer/estado/historicoTarefa';
import {
  conferenciaDesatualizada,
  conferirComAOrigem,
  lojaReconstruir,
  substituirPeloReconstruido,
} from '../../../src/renderer/estado/reconstruir';
import { lojaSalvamentos } from '../../../src/renderer/estado/salvamentos';

const ABERTO = { idProjeto: 'teste', somenteLeitura: false, videoDisponivel: { L: true, E: false } } as const;
const PILHA_VAZIA = { desfazer: null, refazer: null, ultimoLoteEm: null };

type Reconstruir = ApiSistemica['reconstruir'];

function preparar(reconstruir: Partial<Reconstruir>) {
  const a = criarApiSimulada();
  let ouvinte: ((p: Progresso) => void) | null = null;
  const x = a as unknown as { reconstruir: Partial<Reconstruir>; tarefa: unknown };
  x.reconstruir = reconstruir;
  x.tarefa = {
    aoProgresso: (fn: (p: Progresso) => void) => {
      ouvinte = fn;
      return () => (ouvinte = null);
    },
    cancelar: async () => ({ ok: true }),
  };
  definirApi(a);
  mostrarAviso(null);
  lojaApp.definir({ projeto: { ...ABERTO }, mensagemInicio: null, pilha: PILHA_VAZIA });
  lojaSalvamentos.definir({ pontos: [], backups: [], carregado: false, falhou: false, ocupado: false });
  lojaReconstruir.definir({ fase: 'nenhuma', resposta: null, erro: null, pilhaDaConferencia: null });
  return { a, enviar: (p: Progresso) => ouvinte?.(p) };
}

describe('conferir com a origem', () => {
  beforeEach(() => void preparar({}));

  it('igual: guarda a resposta e mostra o progresso do trabalho enquanto roda', async () => {
    let enviar: (p: Progresso) => void = () => undefined;
    const ctx = preparar({
      conferir: async () => {
        enviar({ id: 'c1', rotulo: 'Conferindo com a origem', feito: 3, total: 10 });
        expect(lojaTarefa.obter().ativa).toMatchObject({ id: 'c1', feito: 3, total: 10 });
        expect(lojaReconstruir.obter().fase).toBe('conferindo');
        return { igual: true, diferencas: [] };
      },
    });
    enviar = ctx.enviar;
    await conferirComAOrigem();
    expect(lojaReconstruir.obter()).toMatchObject({ fase: 'pronta', resposta: { igual: true, diferencas: [] }, erro: null });
    expect(lojaTarefa.obter().ativa).toBeNull();
  });

  it('com diferenças: guarda a lista, o truncado e o id da conferência', async () => {
    preparar({ conferir: async () => ({ igual: false, diferencas: ['a', 'b'], idConferencia: 'abc', truncado: true }) });
    await conferirComAOrigem();
    expect(lojaReconstruir.obter()).toMatchObject({ fase: 'pronta', resposta: { igual: false, diferencas: ['a', 'b'], idConferencia: 'abc', truncado: true } });
  });

  it('cancelada, com erro do principal, sem projeto e com falha do canal', async () => {
    const ctx = preparar({ conferir: async () => ({ erro: 'cancelado' }) });
    await conferirComAOrigem();
    expect(lojaReconstruir.obter()).toMatchObject({ fase: 'cancelada', resposta: null });
    (ctx.a as unknown as { reconstruir: Partial<Reconstruir> }).reconstruir.conferir = async () => ({ erro: 'A origem do projeto não confere.' });
    await conferirComAOrigem();
    expect(lojaReconstruir.obter()).toMatchObject({ fase: 'falhou', erro: 'A origem do projeto não confere.' });
    (ctx.a as unknown as { reconstruir: Partial<Reconstruir> }).reconstruir.conferir = async () => ({ erro: 'sem-projeto' });
    await conferirComAOrigem();
    expect(lojaReconstruir.obter()).toMatchObject({ fase: 'falhou', erro: 'Nenhum projeto aberto. Abra o projeto de novo.' });
    (ctx.a as unknown as { reconstruir: Partial<Reconstruir> }).reconstruir.conferir = async () => {
      throw new Error('ipc');
    };
    await conferirComAOrigem();
    expect(lojaReconstruir.obter()).toMatchObject({ fase: 'falhou', erro: 'Não foi possível conferir com a origem. Tente de novo.' });
    expect(lojaTarefa.obter().ativa).toBeNull();
  });

  it('não começa uma segunda conferência enquanto a primeira roda', async () => {
    let chamadas = 0;
    let liberar: () => void = () => undefined;
    preparar({
      conferir: async () => {
        chamadas++;
        await new Promise<void>((r) => (liberar = r));
        return { igual: true, diferencas: [] };
      },
    });
    const primeira = conferirComAOrigem();
    await new Promise((r) => setTimeout(r, 20));
    await conferirComAOrigem();
    liberar();
    await primeira;
    expect(chamadas).toBe(1);
  });
});

describe('substituir pelo reconstruído', () => {
  it('manda o id da conferência, recarrega tudo e zera a conferência; o aviso diz o que aconteceu', async () => {
    const pedidos: string[] = [];
    const ctx = preparar({
      conferir: async () => ({ igual: false, diferencas: ['x'], idConferencia: 'id-1' }),
      substituir: async ({ idConferencia }) => {
        pedidos.push(idConferencia);
        return { somenteLeitura: false, videoDisponivel: { L: true, E: true } };
      },
    });
    await conferirComAOrigem();
    const antes = lojaAtualizacao.obter().versao;
    expect(await substituirPeloReconstruido()).toBe(true);
    expect(pedidos).toEqual(['id-1']);
    expect(lojaAtualizacao.obter().versao).toBe(antes + 1); // recarregarTudo
    expect(lojaReconstruir.obter()).toMatchObject({ fase: 'nenhuma', resposta: null });
    expect(lojaApp.obter().aviso?.texto).toBe('O banco foi substituído pelo reconstruído. Os backups guardam o banco de antes.');
    void ctx;
  });

  it('sem id de conferência (igual, ou sem ter conferido) não chama o principal', async () => {
    let chamadas = 0;
    preparar({
      conferir: async () => ({ igual: true, diferencas: [] }),
      substituir: async () => {
        chamadas++;
        return { somenteLeitura: false, videoDisponivel: { L: true, E: true } };
      },
    });
    expect(await substituirPeloReconstruido()).toBe(false);
    await conferirComAOrigem();
    expect(await substituirPeloReconstruido()).toBe(false);
    expect(chamadas).toBe(0);
  });

  it('recusa do principal: mostra o motivo, relê tudo e pede nova conferência', async () => {
    preparar({
      conferir: async () => ({ igual: false, diferencas: ['x'], idConferencia: 'id-1' }),
      substituir: async () => ({ recusado: true, motivo: 'A conferência venceu. Confira de novo.', pilha: PILHA_VAZIA }),
    });
    await conferirComAOrigem();
    expect(await substituirPeloReconstruido()).toBe(false);
    expect(lojaApp.obter().aviso?.texto).toBe('A conferência venceu. Confira de novo.');
    expect(lojaReconstruir.obter()).toMatchObject({ fase: 'nenhuma', resposta: null });
  });

  it('projeto que não reabre: volta ao Início com a mensagem', async () => {
    preparar({
      conferir: async () => ({ igual: false, diferencas: ['x'], idConferencia: 'id-1' }),
      substituir: async () => ({ erro: 'sem-projeto' }),
    });
    await conferirComAOrigem();
    expect(await substituirPeloReconstruido()).toBe(false);
    expect(lojaApp.obter().projeto).toBeNull();
    expect(lojaApp.obter().mensagemInicio).toContain('Nenhum projeto aberto');
  });

  it('falha do canal: a conferência continua valendo e a tela não fica ocupada', async () => {
    preparar({
      conferir: async () => ({ igual: false, diferencas: ['x'], idConferencia: 'id-1' }),
      substituir: async () => {
        throw new Error('ipc');
      },
    });
    await conferirComAOrigem();
    expect(await substituirPeloReconstruido()).toBe(false);
    expect(lojaApp.obter().aviso?.texto).toBe('Não foi possível substituir pelo reconstruído. Tente de novo.');
    expect(lojaReconstruir.obter().fase).toBe('pronta');
    expect(lojaSalvamentos.obter().ocupado).toBe(false);
  });
});

describe('conferência desatualizada', () => {
  it('vale enquanto a pilha é a mesma; depois de uma gravação, não', async () => {
    preparar({ conferir: async () => ({ igual: false, diferencas: ['x'], idConferencia: 'id-1' }) });
    await conferirComAOrigem();
    expect(conferenciaDesatualizada(lojaReconstruir.obter(), lojaApp.obter().pilha)).toBe(false);
    const nova = { desfazer: 'Mudar estado', refazer: null, ultimoLoteEm: '2026-12-01T10:00:00.000Z' };
    expect(conferenciaDesatualizada(lojaReconstruir.obter(), nova)).toBe(true);
    expect(chaveDaPilha(nova)).not.toBe(chaveDaPilha(PILHA_VAZIA));
    expect(conferenciaDesatualizada({ ...lojaReconstruir.obter(), fase: 'nenhuma', pilhaDaConferencia: null }, nova)).toBe(false);
  });
});

describe('conferência desatualizada: a pilha vale a de antes de conferir (revisão)', () => {
  it('gravar enquanto a conferência roda a deixa velha (a chave da pilha é tirada logo depois da descarga)', async () => {
    preparar({
      conferir: async () => {
        // um lote gravado durante a conferência, depois da descarga
        lojaApp.definir({ pilha: { desfazer: 'Mudar estado', refazer: null, ultimoLoteEm: '2026-12-01T10:00:00.000Z' } });
        return { igual: false, diferencas: ['x'], idConferencia: 'id-1' };
      },
    });
    await conferirComAOrigem();
    expect(conferenciaDesatualizada(lojaReconstruir.obter(), lojaApp.obter().pilha)).toBe(true);
  });
});
