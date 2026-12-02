// Permissões centrais (contrato 4.2, v1.9): todo canal registrado tem entrada em `PERMISSOES`, e o registro (`canal()`
// em ipc.ts) aplica as regras num lugar só, antes de validar a entrada e de abrir qualquer diálogo: canal `admin` com o
// modo administrador desligado → `Recusa`; canal com `grava` no projeto só para leitura → `Recusa`. A ordem é admin →
// sem projeto → só leitura → entrada → diálogo. Os canais são registrados de verdade (`registrarCanais`) com um
// Electron de mentira, que guarda os tratadores e conta os diálogos.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { OperacaoZ, type Operacao } from '../../../src/compartilhado/operacoes';
import { DESCRICAO_ADMIN } from '../../../src/compartilhado/permissoes-texto';
import { limparTemporarias, temporaria } from '../../temporarias';
import { CANAIS_PENDENTES } from '../../apoio/canais-pendentes';
import { limparAjuda, pacoteFicticio } from './ajuda-pacote';

const eletron = vi.hoisted(() => {
  const tratadores = new Map<string, (e: unknown, entrada: unknown) => Promise<unknown>>();
  const dialogos = { abrir: 0, salvar: 0, mensagem: 0 };
  return { tratadores, dialogos };
});

vi.mock('electron', () => ({
  app: { getVersion: () => '0.4.0', getPath: () => tmpdir() },
  ipcMain: {
    handle: (nome: string, fn: (e: unknown, entrada: unknown) => Promise<unknown>) => {
      if (eletron.tratadores.has(nome)) throw new Error(`segundo tratador para ${nome}`);
      eletron.tratadores.set(nome, fn);
    },
  },
  dialog: {
    showOpenDialog: async () => {
      eletron.dialogos.abrir++;
      return { canceled: true, filePaths: [] };
    },
    showSaveDialog: async () => {
      eletron.dialogos.salvar++;
      return { canceled: true };
    },
    showMessageBox: async () => {
      eletron.dialogos.mensagem++;
      return { response: 1 };
    },
  },
  nativeImage: { createFromBuffer: () => ({ isEmpty: () => true }) },
  shell: { openPath: async () => '' },
}));

const { registrarCanais, MENSAGEM_ADMIN_RESTAURAR } = await import('../../../src/main/ipc');
const { CANAIS_ADMIN, exigirPermissao, MENSAGEM_ADMIN_CANAL, operacaoExigeAdmin, PERMISSOES } = await import('../../../src/main/permissoes');
const { mudarPreferencia } = await import('../../../src/main/preferencias');
const { MENSAGEM_ADMIN_ESQUEMA } = await import('../../../src/main/db/esquemas');
const { MENSAGEM_ADMIN_PONTO } = await import('../../../src/main/db/pontos');
const { MENSAGEM_ADMIN } = await import('../../../src/main/db/motor');

afterAll(() => {
  limparAjuda();
  limparTemporarias();
});

// remetente válido: o quadro principal da janela, servido pelo esquema próprio
const quadro = { url: 'sistemica://app/index.html' };
const conteudo = { mainFrame: quadro, isCrashed: () => false, send: () => undefined };
const janela = { isDestroyed: () => false, webContents: conteudo };
const evento = { sender: conteudo, senderFrame: quadro };

let arquivoPreferencias = '';

/** Registra os canais de novo (com o gancho de teste `teste.trabalhoLento` ou sem ele) e devolve os nomes. */
function registrar(trabalhoLento: boolean, pacoteDeTeste?: string): string[] {
  eletron.tratadores.clear();
  const pasta = temporaria(join(tmpdir(), 'sis-permissoes-'));
  arquivoPreferencias = join(pasta, 'preferencias.json');
  registrarCanais({ janela: () => janela as never, raiz: join(pasta, 'projetos'), arquivoPreferencias, trabalhoLento, pacoteDeTeste });
  return [...eletron.tratadores.keys()];
}

const chamar = (nome: string, entrada?: unknown) => {
  const fn = eletron.tratadores.get(nome);
  if (!fn) throw new Error(`canal não registrado: ${nome}`);
  return fn(evento, entrada);
};

beforeEach(() => {
  eletron.dialogos.abrir = eletron.dialogos.salvar = eletron.dialogos.mensagem = 0;
});

describe('PERMISSOES', () => {
  test('todo canal registrado tem entrada, e a diferença entre as listas são só os canais das tarefas seguintes', () => {
    const registrados = registrar(true);
    expect(registrados.filter((n) => !(n in PERMISSOES))).toEqual([]);
    const semRegistro = Object.keys(PERMISSOES).filter((n) => !registrados.includes(n));
    expect(semRegistro.sort()).toEqual([...CANAIS_PENDENTES].sort());
    expect(registrados.filter((n) => CANAIS_PENDENTES.includes(n))).toEqual([]);
  });

  test('o canal de teste teste.trabalhoLento só é registrado com o gancho', () => {
    expect(registrar(true)).toContain('teste.trabalhoLento');
    expect(registrar(false)).not.toContain('teste.trabalhoLento');
  });

  test('os canais admin são exatamente os seis do contrato; lote.aplicar é o único por operação', () => {
    const admin = Object.entries(PERMISSOES).filter(([, p]) => p.acesso === 'admin').map(([n]) => n);
    expect(admin.sort()).toEqual(['backup.restaurar', 'esquema.ativar', 'importar.analisar', 'importar.aplicar', 'ponto.restaurar', 'reconstruir.substituir']);
    expect([...CANAIS_ADMIN].sort()).toEqual(admin);
    expect(Object.entries(PERMISSOES).filter(([, p]) => p.acesso === 'por-operacao').map(([n]) => n)).toEqual(['lote.aplicar']);
  });

  test('gravam: os que mudam o projeto (e importar.analisar, que só leva a importar.aplicar)', () => {
    const gravam = Object.entries(PERMISSOES).filter(([, p]) => p.grava).map(([n]) => n);
    expect(gravam.sort()).toEqual(
      [
        'lote.aplicar', 'desfazer', 'refazer', 'ponto.criar', 'ponto.restaurar', 'reconstruir.substituir', 'backup.criar', 'backup.restaurar',
        'verificar.responder', 'esquema.salvar', 'esquema.apagar', 'atores.classificar', 'esquema.ativar', 'importar.analisar', 'importar.aplicar',
      ].sort(),
    );
    // projeto.restaurarGuiado grava, mas existe para o projeto aberto só para leitura por banco ruim (contrato 4.2)
    expect(PERMISSOES['projeto.restaurarGuiado']).toEqual({ acesso: 'comum', grava: false });
  });

  test('canal sem entrada é recusado no registro (erro na partida)', () => {
    expect(() => exigirPermissao('canal.inventado')).toThrow(/canal.inventado/);
    expect(exigirPermissao('app.versao')).toEqual({ acesso: 'comum', grava: false });
  });

  test('operacaoExigeAdmin (D2 = A): codigo.* e categoria.renomear; o resto não', () => {
    const tipos = OperacaoZ.options.map((o) => o.shape.tipo.value) as Operacao['tipo'][];
    const admin = tipos.filter((tipo) => operacaoExigeAdmin({ tipo }));
    expect(admin.sort()).toEqual(['categoria.renomear', 'codigo.adicionar', 'codigo.criar', 'codigo.reativar', 'codigo.remover']);
  });

  test('a mensagem de cada canal admin: a mesma que as telas já mostravam', () => {
    expect(Object.keys(MENSAGEM_ADMIN_CANAL).sort()).toEqual([...CANAIS_ADMIN].sort());
    expect(MENSAGEM_ADMIN_CANAL['esquema.ativar']).toBe(MENSAGEM_ADMIN_ESQUEMA);
    expect(MENSAGEM_ADMIN_CANAL['ponto.restaurar']).toBe(MENSAGEM_ADMIN_PONTO);
    expect(MENSAGEM_ADMIN_CANAL['backup.restaurar']).toBe(MENSAGEM_ADMIN_RESTAURAR);
    for (const m of Object.values(MENSAGEM_ADMIN_CANAL)) expect(m).toMatch(/^Ligue o modo administrador em Configurações para /);
    expect(MENSAGEM_ADMIN).toMatch(/^Ligue o modo administrador em Configurações para /);
  });
});

describe('DESCRICAO_ADMIN (as frases de Configurações, 7.10)', () => {
  // a palavra que liga cada canal ou operação admin à frase que o descreve; um canal admin novo sem palavra aqui falha
  const PALAVRA: Record<string, RegExp> = {
    'esquema.ativar': /esquemas de agrupamento/,
    'ponto.restaurar': /Restaurar pontos/,
    'backup.restaurar': /backups/,
    'reconstruir.substituir': /substituir pela reconstrução/,
    'importar.analisar': /Importar/,
    'importar.aplicar': /Importar/,
    'codigo.adicionar': /Adicionar e remover códigos/,
    'codigo.remover': /Adicionar e remover códigos/,
    'codigo.reativar': /Adicionar e remover códigos/,
    'codigo.criar': /códigos/,
    'categoria.renomear': /Renomear categorias/,
  };

  test('cada canal e cada operação admin aparece numa frase do modo ligado ou da restauração', () => {
    const tipos = OperacaoZ.options.map((o) => o.shape.tipo.value) as Operacao['tipo'][];
    const admins = [...CANAIS_ADMIN, ...tipos.filter((tipo) => operacaoExigeAdmin({ tipo }))];
    const frases = [...DESCRICAO_ADMIN.comAdmin, ...DESCRICAO_ADMIN.tambemAdmin];
    for (const nome of admins) {
      const palavra = PALAVRA[nome];
      expect(palavra, `sem palavra para ${nome}`).toBeDefined();
      expect(frases.some((f) => palavra!.test(f)), `${nome} não aparece em nenhuma frase`).toBe(true);
    }
  });

  test('o modo desligado lista o que o 7.10 deixa para todos; a frase das restaurações está lá', () => {
    expect(DESCRICAO_ADMIN.semAdmin.join(' ')).toMatch(/estado, posição e ironia/);
    expect(DESCRICAO_ADMIN.semAdmin.join(' ')).toMatch(/comentário rápido/);
    expect(DESCRICAO_ADMIN.tambemAdmin).toEqual(['Restaurar pontos e backups e substituir pela reconstrução também pedem o modo administrador.']);
  });
});

describe('recusas centrais, antes da entrada e de qualquer diálogo', () => {
  test('canal admin com o modo desligado: Recusa com a mensagem do canal e a pilha vazia, mesmo com entrada inválida; nenhum diálogo', async () => {
    registrar(true);
    for (const nome of CANAIS_ADMIN) {
      if (CANAIS_PENDENTES.includes(nome)) continue;
      for (const entrada of [undefined, { id: 'qualquer coisa' }, 'lixo']) {
        expect(await chamar(nome, entrada)).toEqual({
          recusado: true, motivo: MENSAGEM_ADMIN_CANAL[nome], pilha: { desfazer: null, refazer: null, ultimoLoteEm: null },
        });
      }
    }
    expect(eletron.dialogos).toEqual({ abrir: 0, salvar: 0, mensagem: 0 });
  });

  test('com o modo ligado e sem projeto aberto: a recusa seguinte da ordem (sem projeto), não a do modo', async () => {
    registrar(true);
    mudarPreferencia(arquivoPreferencias, 'modoAdministrador', true);
    expect(await chamar('backup.restaurar', { id: '20261130-120000-e1-manual' })).toEqual({ erro: 'sem-projeto' });
    expect(await chamar('ponto.restaurar', { id: 1 })).toEqual({ erro: 'sem-projeto' });
    expect(await chamar('esquema.ativar', { id: null })).toEqual({ erro: 'sem-projeto' });
  });

  test('canal que grava sem projeto aberto: SemProjeto (não Recusa); entrada inválida num canal comum continua recusada pelo zod', async () => {
    registrar(true);
    expect(await chamar('lote.aplicar', { descricao: 'x', operacoes: [] })).toEqual({ erro: 'sem-projeto' });
    expect(await chamar('backup.criar')).toEqual({ erro: 'sem-projeto' });
    expect(await chamar('desfazer')).toEqual({ erro: 'sem-projeto' });
    await expect(chamar('tabela.linhas', { alvos: 'x' })).rejects.toThrow('Pedido inválido.');
  });

  test('tarefa.cancelar: id desconhecido → ok: false; entrada fora da forma recusada pelo zod', async () => {
    registrar(true);
    expect(await chamar('tarefa.cancelar', { id: 'nao-existe' })).toEqual({ ok: false });
    await expect(chamar('tarefa.cancelar', { id: 3 })).rejects.toThrow('Pedido inválido.');
  });

  test('backup.restaurar confere o modo de novo depois de esperar a série: desligado enquanto esperava, recusa sem restaurar', async () => {
    registrar(true, await pacoteFicticio(join(temporaria(join(tmpdir(), 'sis-permissoes-pacote-')), 'pacote.zip')));
    mudarPreferencia(arquivoPreferencias, 'nome', 'Pesquisador Teste');
    mudarPreferencia(arquivoPreferencias, 'modoAdministrador', true);
    const { idProjeto } = (await chamar('projeto.abrirPacote')) as { idProjeto: string };
    expect(await chamar('projeto.abrir', { idProjeto })).toMatchObject({ somenteLeitura: false });
    const { id } = (await chamar('backup.criar')) as { id: string };
    const restauracoes = async () => ((await chamar('backup.listar')) as { motivo: string }[]).filter((b) => b.motivo === 'antes-restauracao').length;
    // a reabertura entra na série; o pedido de restaurar passa pela conferência central (modo ligado) e espera atrás dela
    const reabrir = chamar('projeto.abrir', { idProjeto });
    const restaurar = chamar('backup.restaurar', { id });
    mudarPreferencia(arquivoPreferencias, 'modoAdministrador', false);
    await reabrir;
    expect(await restaurar).toMatchObject({ recusado: true, motivo: MENSAGEM_ADMIN_RESTAURAR });
    expect(await restauracoes()).toBe(0); // nem o antes-restauracao foi feito
  });

  test('remetente que não é o quadro principal: recusado antes de tudo', async () => {
    registrar(true);
    const fn = eletron.tratadores.get('backup.restaurar')!;
    await expect(fn({ sender: conteudo, senderFrame: { url: 'https://exemplo.invalid/' } }, { id: 'x' })).rejects.toThrow('remetente recusado');
  });
});
