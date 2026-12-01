// Os canais `reconstruir.conferir` e `reconstruir.substituir` (contrato 4 e 3.5, v1.9; Tarefa 5), registrados de verdade
// (`registrarCanais`) com um Electron de mentira e a thread dos trabalhos de verdade (o trabalhador do app, pelo tsx).
// A conferência roda fora da janela e guarda um banco montado (um só); `idConferencia` vem só quando houve diferença,
// todos os eventos se aplicaram, a cadeia confere e o `integrity_check` dá `ok` [C1]. Substituir (modo administrador)
// guarda o banco montado como backup `reconstrucao`, restaura pela restauração de backup e reabre; recusa sem mexer em
// nada com o último evento mudado, com a conferência vencida ou de outra, com o banco montado mexido. O banco montado
// guardado some ao fechar o projeto, ao sair, numa conferência nova e depois do prazo [I12].
import { copyFileSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { BackupInfo, PilhaEstado, Progresso, Recusa } from '../../../src/compartilhado/tipos';
import { MENSAGEM_OUTRA_MAQUINA } from '../../../src/main/projeto/trava';
import { MENSAGEM_ADMIN_CANAL } from '../../../src/main/permissoes';
import { configurarTrabalhos } from '../../../src/main/trabalho/fila';
import { PREFIXO_RECONSTRUIR, PREFIXO_TRABALHO } from '../../../src/main/trabalho/temporarios';
import { limparTemporarias, temporaria } from '../../temporarias';
import { limparAjuda, pacoteFicticio } from './ajuda-pacote';
import { bootDoTrabalhador } from './boot-trabalhador';

const eletron = vi.hoisted(() => {
  const tratadores = new Map<string, (e: unknown, entrada: unknown) => Promise<unknown>>();
  const enviados: [string, unknown][] = [];
  return { tratadores, enviados };
});

vi.mock('electron', () => ({
  app: { getVersion: () => '0.4.0', getPath: () => tmpdir() },
  ipcMain: {
    handle: (nome: string, fn: (e: unknown, entrada: unknown) => Promise<unknown>) => {
      eletron.tratadores.set(nome, fn);
    },
  },
  dialog: {
    showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
    showSaveDialog: async () => ({ canceled: true }),
    showMessageBox: async () => ({ response: 1 }),
  },
  nativeImage: { createFromBuffer: () => ({ isEmpty: () => true }) },
  shell: { openPath: async () => '' },
}));

const { registrarCanais } = await import('../../../src/main/ipc');
const { mudarPreferencia } = await import('../../../src/main/preferencias');
const { MENSAGENS_RECONSTRUCAO } = await import('../../../src/main/db/conferencia-guardada');

const AQUI = dirname(fileURLToPath(import.meta.url));
const L1 = { video: 'L' as const, id: 'C0001' };
let pacote = '';

beforeAll(async () => {
  const trabalhador = join(AQUI, '..', '..', '..', 'src', 'main', 'trabalho', 'trabalhador.ts');
  configurarTrabalhos({ script: bootDoTrabalhador(temporaria(join(tmpdir(), 'sis-reconstruir-boot-')), trabalhador) });
  pacote = await pacoteFicticio(join(temporaria(join(tmpdir(), 'sis-reconstruir-zip-')), 'pacote.zip'));
}, 120_000);

afterAll(() => {
  configurarTrabalhos({ script: null });
  limparAjuda();
  limparTemporarias();
});

const quadro = { url: 'sistemica://app/index.html' };
const conteudo = { mainFrame: quadro, isCrashed: () => false, send: (canal: string, dado: unknown) => void eletron.enviados.push([canal, dado]) };
const janela = { isDestroyed: () => false, webContents: conteudo };
const evento = { sender: conteudo, senderFrame: quadro };

let arquivoPreferencias = '';
let raiz = '';
let canais: ReturnType<typeof registrarCanais> | undefined;

const chamar = (nome: string, entrada?: unknown) => {
  const fn = eletron.tratadores.get(nome);
  if (!fn) throw new Error(`canal não registrado: ${nome}`);
  return fn(evento, entrada);
};

/** Registra os canais; `nuvem` põe a raiz numa pasta "OneDrive" (só leitura); `validadeMs` troca o prazo da conferência. */
function registrar(o: { nuvem?: boolean; validadeMs?: number } = {}): void {
  eletron.tratadores.clear();
  const pasta = temporaria(join(tmpdir(), 'sis-reconstruir-canal-'));
  arquivoPreferencias = join(pasta, 'preferencias.json');
  raiz = o.nuvem ? join(pasta, 'OneDrive', 'projetos') : join(pasta, 'projetos');
  canais = registrarCanais({
    janela: () => janela as never, raiz, arquivoPreferencias, pacoteDeTeste: pacote,
    ...(o.validadeMs !== undefined ? { validadeConferenciaMs: o.validadeMs } : {}),
  });
}

/** Instala o pacote fictício e o abre, com nome e (salvo `admin: false`) o modo administrador. */
async function abrirProjeto(o: { nuvem?: boolean; validadeMs?: number; admin?: boolean } = {}): Promise<{ idProjeto: string; pasta: string; banco: string }> {
  registrar(o);
  mudarPreferencia(arquivoPreferencias, 'nome', 'Pesquisador Teste');
  if (o.admin !== false) mudarPreferencia(arquivoPreferencias, 'modoAdministrador', true);
  const { idProjeto } = (await chamar('projeto.abrirPacote')) as { idProjeto: string };
  expect(await chamar('projeto.abrir', { idProjeto })).toMatchObject({ somenteLeitura: !!o.nuvem });
  const pasta = join(raiz, idProjeto);
  return { idProjeto, pasta, banco: join(pasta, 'projeto.sqlite') };
}

/** Escreve no banco do projeto por fora do programa (outra conexão), como uma mudança que não passou pelo registro. */
function porFora(banco: string, sql: string): void {
  const db = new DatabaseSync(banco);
  try {
    db.exec(sql);
  } finally {
    db.close();
  }
}

const mudarEstado = (valor: string) => chamar('lote.aplicar', { descricao: 'Mudar estado', operacoes: [{ tipo: 'estado.mudar', alvo: L1, valor }] });
const guardadas = () => readdirSync(tmpdir()).filter((n) => n.startsWith(`${PREFIXO_RECONSTRUIR}${process.pid}-`));
const pastasDeTrabalho = () => readdirSync(tmpdir()).filter((n) => n.startsWith(`${PREFIXO_TRABALHO}${process.pid}-`));
const backups = async () => (await chamar('backup.listar')) as BackupInfo[];
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Arquivos da pasta do projeto com tamanho, data e conteúdo do banco (a trava, renovada, fica de fora). */
function retrato(pasta: string): string[] {
  return readdirSync(pasta, { recursive: true })
    .map(String)
    .filter((n) => !n.endsWith('projeto.trava'))
    .sort()
    .map((n) => {
      const s = statSync(join(pasta, n));
      return s.isDirectory() ? n : `${n}\t${s.size}\t${s.mtimeMs}`;
    });
}

type Conferencia = { igual: boolean; diferencas: string[]; idConferencia?: string };

beforeEach(() => {
  eletron.enviados.length = 0;
});
// cada teste registra os canais de novo: o projeto do anterior fecha (e com ele o banco guardado dele)
afterEach(async () => {
  await canais?.fecharProjetoAtual();
});

describe('reconstruir.conferir', { timeout: 60_000 }, () => {
  test('sem projeto: SemProjeto; entrada fora da forma recusada', async () => {
    registrar();
    expect(await chamar('reconstruir.conferir')).toEqual({ erro: 'sem-projeto' });
    await expect(chamar('reconstruir.conferir', { x: 1 })).rejects.toThrow('Pedido inválido.');
  });

  test('igual: fora da janela, com progresso, sem idConferencia, sem banco guardado e sem pasta de trabalho', async () => {
    await abrirProjeto();
    await mudarEstado('analisar');
    const antes = pastasDeTrabalho();
    expect(await chamar('reconstruir.conferir')).toEqual({ igual: true, diferencas: [] });
    const ps = eletron.enviados.filter(([c]) => c === 'tarefa.progresso').map(([, p]) => p as Progresso);
    expect(ps[0]).toMatchObject({ rotulo: 'Conferindo com a origem', feito: 0, total: null });
    expect(guardadas()).toEqual([]);
    expect(pastasDeTrabalho()).toEqual(antes);
  });

  test('evento que não se aplica: igual false sem idConferencia, nada guardado; substituir com o id de antes recusa [C1]', async () => {
    const p = await abrirProjeto();
    await mudarEstado('analisar');
    porFora(p.banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0001'");
    const antes = (await chamar('reconstruir.conferir')) as Conferencia;
    expect(antes.idConferencia).toEqual(expect.any(String));
    // o evento do lote passa a apontar para outro comentário: não se aplica na reconstrução
    porFora(p.banco, "UPDATE evento SET alvo = 'L:C9999' WHERE tipo = 'estado.mudar'");
    const r = (await chamar('reconstruir.conferir')) as Conferencia;
    expect(r.igual).toBe(false);
    expect(r.idConferencia).toBeUndefined();
    expect(r.diferencas[0]).toMatch(/não se aplica na reconstrução/);
    expect(guardadas()).toEqual([]);
    const pasta = retrato(p.pasta);
    expect(await chamar('reconstruir.substituir', { idConferencia: antes.idConferencia })).toMatchObject({ recusado: true });
    expect(retrato(p.pasta)).toEqual(pasta);
  });

  test('registro de mudanças que não confere (mexido por fora com o projeto aberto): diferente, sem idConferencia, com o motivo [C1]', async () => {
    const p = await abrirProjeto();
    await mudarEstado('analisar');
    porFora(p.banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0001'");
    porFora(p.banco, "UPDATE lote SET autor = 'Outra Pessoa' WHERE n = (SELECT max(n) FROM lote)");
    const r = (await chamar('reconstruir.conferir')) as Conferencia;
    expect(r.igual).toBe(false);
    expect(r.idConferencia).toBeUndefined();
    expect(r.diferencas[0]).toMatch(/^O banco reconstruído não pode substituir o atual: o registro de mudanças não confere \(evento \d+\)\.$/);
    expect(r.diferencas[1]).toMatch(/^comentario_estado L:C0001: coluna estado/);
    expect(guardadas()).toEqual([]);
  });
});

describe('reconstruir.substituir', { timeout: 120_000 }, () => {
  test('UPDATE por fora → diferente com idConferencia → substituir: backups protegidos, restauração, registro, pilha zerada, conferência igual; toda tabela igual à de antes fora da linha consertada [I12]', async () => {
    const p = await abrirProjeto();
    await mudarEstado('analisar');
    expect(await chamar('ponto.criar', { nome: 'Um ponto' })).toEqual({ id: expect.any(Number) });
    expect(await chamar('reconstruir.conferir')).toEqual({ igual: true, diferencas: [] });
    porFora(p.banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0001'");
    const r = (await chamar('reconstruir.conferir')) as Conferencia;
    expect(r).toEqual({ igual: false, diferencas: ['comentario_estado L:C0001: coluna estado: no banco "analisado", na reconstrução "analisar"'], idConferencia: expect.any(String) });
    expect(guardadas()).toHaveLength(1);
    expect((await chamar('pilha.obter')) as PilhaEstado).toMatchObject({ desfazer: 'Mudar estado' });

    // o banco de antes, para comparar tabela por tabela depois
    const anterior = join(temporaria(join(tmpdir(), 'sis-reconstruir-anterior-')), 'anterior.sqlite');
    copyFileSync(p.banco, anterior);
    const backupsAntes = (await backups()).map((b) => b.id);

    const resposta = await chamar('reconstruir.substituir', { idConferencia: r.idConferencia });
    expect(resposta).toMatchObject({ somenteLeitura: false });
    const novos = (await backups()).filter((b) => !backupsAntes.includes(b.id));
    const reconstrucao = novos.find((b) => b.motivo === 'reconstrucao')!;
    const antesRestauracao = novos.find((b) => b.motivo === 'antes-restauracao')!;
    expect(reconstrucao).toMatchObject({ protegido: true });
    expect(antesRestauracao).toMatchObject({ protegido: true });
    const linhas = readFileSync(join(p.pasta, 'diario', 'restauracoes.log'), 'utf8').split('\n').filter(Boolean);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]!.split('\t').slice(1)).toEqual(['Pesquisador Teste', reconstrucao.id, antesRestauracao.id]);
    expect(await chamar('pilha.obter')).toMatchObject({ desfazer: null, refazer: null });
    expect(guardadas()).toEqual([]);
    expect(await chamar('reconstruir.conferir')).toEqual({ igual: true, diferencas: [] });

    // percorrendo sqlite_master: toda tabela do banco substituído é igual à do anterior, fora da linha consertada
    const depois = lerTudo(p.banco);
    const antes = lerTudo(anterior);
    expect(depois.esquema).toEqual(antes.esquema);
    expect(Object.keys(depois.tabelas).sort()).toEqual(Object.keys(antes.tabelas).sort());
    expect(Object.keys(depois.tabelas)).toEqual(expect.arrayContaining(['lote', 'evento', 'ponto_salvamento', 'esquema_agrupamento', 'qdpx_guid', 'comentario']));
    let consertadas = 0;
    for (const [nome, linhasDepois] of Object.entries(depois.tabelas)) {
      const linhasAntes = antes.tabelas[nome]!;
      expect(linhasDepois.length, nome).toBe(linhasAntes.length);
      linhasDepois.forEach((l, i) => {
        const a = linhasAntes[i]!;
        if (nome === 'comentario_estado' && l.video === 'L' && l.id === 'C0001') {
          expect({ ...a, estado: 'analisar' }).toEqual(l);
          consertadas++;
        } else expect(l, `${nome} ${i}`).toEqual(a);
      });
    }
    expect(consertadas).toBe(1);
    expect(depois.tabelas.ponto_salvamento).toHaveLength(1);
  });

  test('o último evento mudado depois da conferência: Recusa sem mexer em nada, e o banco guardado sai', async () => {
    const p = await abrirProjeto();
    porFora(p.banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0002'");
    const r = (await chamar('reconstruir.conferir')) as Conferencia;
    expect(r.idConferencia).toEqual(expect.any(String));
    await mudarEstado('analisar');
    const antes = { pasta: retrato(p.pasta), backups: await backups() };
    expect(await chamar('reconstruir.substituir', { idConferencia: r.idConferencia })).toMatchObject({
      recusado: true, motivo: MENSAGENS_RECONSTRUCAO.projetoMudou, pilha: { desfazer: 'Mudar estado' },
    });
    expect(retrato(p.pasta)).toEqual(antes.pasta);
    expect(await backups()).toEqual(antes.backups);
    expect(guardadas()).toEqual([]);
  });

  test('idConferencia de outra conferência, ou sem conferência guardada: Recusa; só um banco guardado por vez', async () => {
    const p = await abrirProjeto();
    porFora(p.banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0002'");
    const primeira = (await chamar('reconstruir.conferir')) as Conferencia;
    const segunda = (await chamar('reconstruir.conferir')) as Conferencia;
    expect(primeira.idConferencia).not.toBe(segunda.idConferencia);
    expect(guardadas()).toHaveLength(1);
    const antes = { pasta: retrato(p.pasta), backups: await backups() };
    expect(await chamar('reconstruir.substituir', { idConferencia: primeira.idConferencia })).toMatchObject({ recusado: true, motivo: MENSAGENS_RECONSTRUCAO.outra });
    expect(await chamar('reconstruir.substituir', { idConferencia: '3f2c1b0a-0000-4000-8000-000000000000' })).toMatchObject({ recusado: true, motivo: MENSAGENS_RECONSTRUCAO.outra });
    expect(retrato(p.pasta)).toEqual(antes.pasta);
    expect(await backups()).toEqual(antes.backups);
    // a de agora continua valendo
    expect(guardadas()).toHaveLength(1);
    await expect(chamar('reconstruir.substituir', { idConferencia: 7 })).rejects.toThrow('Pedido inválido.');
  });

  test('conferência vencida (o prazo passou): o banco guardado sai sozinho e substituir recusa', async () => {
    const p = await abrirProjeto({ validadeMs: 300 });
    porFora(p.banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0002'");
    const r = (await chamar('reconstruir.conferir')) as Conferencia;
    expect(guardadas()).toHaveLength(1);
    await esperar(800);
    expect(guardadas()).toEqual([]);
    const antes = retrato(p.pasta);
    expect(await chamar('reconstruir.substituir', { idConferencia: r.idConferencia })).toMatchObject({ recusado: true, motivo: MENSAGENS_RECONSTRUCAO.vencida });
    expect(retrato(p.pasta)).toEqual(antes);
  });

  test('banco guardado mexido depois da conferência (SHA-256 diferente): Recusa sem mexer em nada', async () => {
    const p = await abrirProjeto();
    porFora(p.banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0002'");
    const r = (await chamar('reconstruir.conferir')) as Conferencia;
    const [g] = guardadas();
    const arquivo = join(tmpdir(), g!, 'reconstruido.sqlite');
    expect(existsSync(arquivo)).toBe(true);
    porFora(arquivo, "UPDATE comentario_estado SET estado = 'confiavel' WHERE video = 'L' AND id = 'C0003'");
    const antes = { pasta: retrato(p.pasta), backups: await backups() };
    expect(await chamar('reconstruir.substituir', { idConferencia: r.idConferencia })).toMatchObject({ recusado: true, motivo: MENSAGENS_RECONSTRUCAO.montadoMudou });
    expect(retrato(p.pasta)).toEqual(antes.pasta);
    expect(await backups()).toEqual(antes.backups);
    expect(guardadas()).toEqual([]);
  });

  test('sem o modo administrador: Recusa com a frase do canal, sem mexer em nada; o banco guardado fica', async () => {
    const p = await abrirProjeto({ admin: false });
    porFora(p.banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0002'");
    const r = (await chamar('reconstruir.conferir')) as Conferencia;
    const antes = { pasta: retrato(p.pasta), backups: await backups() };
    expect(await chamar('reconstruir.substituir', { idConferencia: r.idConferencia })).toMatchObject({
      recusado: true, motivo: MENSAGEM_ADMIN_CANAL['reconstruir.substituir'],
    });
    expect(retrato(p.pasta)).toEqual(antes.pasta);
    expect(await backups()).toEqual(antes.backups);
    expect(guardadas()).toHaveLength(1);
  });

  test('projeto só para leitura: conferir funciona; substituir devolve Recusa, sem mexer em nada', async () => {
    const p = await abrirProjeto({ nuvem: true });
    porFora(p.banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0002'");
    const antes = retrato(p.pasta);
    const r = (await chamar('reconstruir.conferir')) as Conferencia;
    expect(r.igual).toBe(false);
    expect(await chamar('reconstruir.substituir', { idConferencia: r.idConferencia ?? '3f2c1b0a-0000-4000-8000-000000000000' })).toMatchObject({
      recusado: true, motivo: expect.stringMatching(/^Este projeto está aberto só para leitura/),
    });
    expect(retrato(p.pasta)).toEqual(antes);
  });
});

// Revisão da Tarefa 5
describe('mudanças fora do registro entre conferir e substituir [Fable C1]', { timeout: 120_000 }, () => {
  const ESQUEMA = { formato: 1, nome: 'Esquema do teste', grupos: [] };

  /** Projeto com uma diferença por fora e a conferência guardada. */
  async function conferido(): Promise<{ p: Awaited<ReturnType<typeof abrirProjeto>>; id: string }> {
    const p = await abrirProjeto();
    porFora(p.banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0002'");
    const r = (await chamar('reconstruir.conferir')) as Conferencia;
    expect(r.idConferencia).toEqual(expect.any(String));
    return { p, id: r.idConferencia! };
  }

  /** Substituir recusa com "projeto mudou", sem mexer no banco, nos backups nem no registro das restaurações. */
  async function recusaSemMexer(p: { pasta: string; banco: string }, id: string): Promise<void> {
    const antes = { banco: readFileSync(p.banco), backups: await backups() };
    expect(await chamar('reconstruir.substituir', { idConferencia: id })).toMatchObject({ recusado: true, motivo: MENSAGENS_RECONSTRUCAO.projetoMudou });
    expect(readFileSync(p.banco).equals(antes.banco)).toBe(true);
    expect(await backups()).toEqual(antes.backups);
    expect(existsSync(join(p.pasta, 'diario', 'restauracoes.log'))).toBe(false);
    expect(guardadas()).toEqual([]);
  }

  test('esquema salvo depois da conferência: substituir recusa (o esquema não volta atrás em silêncio)', async () => {
    const { p, id } = await conferido();
    expect(await chamar('esquema.salvar', { conteudo: ESQUEMA })).toEqual({ id: expect.any(Number) });
    await recusaSemMexer(p, id);
  });

  test('esquema apagado depois da conferência: substituir recusa', async () => {
    const p0 = await abrirProjeto();
    const { id: idEsquema } = (await chamar('esquema.salvar', { conteudo: ESQUEMA })) as { id: number };
    porFora(p0.banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0002'");
    const r = (await chamar('reconstruir.conferir')) as Conferencia;
    expect(r.idConferencia).toEqual(expect.any(String));
    expect(await chamar('esquema.apagar', { id: idEsquema })).toEqual({ ok: true });
    await recusaSemMexer(p0, r.idConferencia!);
  });

  test('um backup (VACUUM INTO) entre conferir e substituir não conta como mudança: substitui', async () => {
    const { id } = await conferido();
    expect(await chamar('backup.criar')).toMatchObject({ ok: true });
    expect(await chamar('reconstruir.substituir', { idConferencia: id })).toMatchObject({ somenteLeitura: false });
  });

  test('uma conferência nova no meio da substituição: Recusa, e o backup reconstrucao recém-gravado sai [Fable M1 / Opus M-5]', async () => {
    const { p, id } = await conferido();
    const antes = readFileSync(p.banco);
    const resposta = chamar('reconstruir.substituir', { idConferencia: id });
    // a conferência nova começa enquanto a substituição espera a cópia do banco reconstruído para backups/
    const nova = new Promise((r) => setTimeout(r, 0)).then(() => chamar('reconstruir.conferir'));
    expect(await resposta).toMatchObject({ recusado: true });
    await nova;
    expect((await backups()).filter((b) => b.motivo === 'reconstrucao')).toEqual([]);
    expect(existsSync(join(p.pasta, 'diario', 'restauracoes.log'))).toBe(false);
    expect(readFileSync(p.banco).equals(antes)).toBe(true);
  });
});

describe('diferenças cortadas em 50 [Fable M2 / Opus M-1]', { timeout: 60_000 }, () => {
  test('mais de 50 diferenças: 50 linhas e truncado: true; até 50, sem a marca', async () => {
    const p = await abrirProjeto();
    porFora(p.banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0002'");
    expect(await chamar('reconstruir.conferir')).not.toHaveProperty('truncado');
    porFora(p.banco, "UPDATE comentario_estado SET estado = 'analisado', posicao = CASE posicao WHEN 'A' THEN 'C' ELSE 'A' END");
    const r = (await chamar('reconstruir.conferir')) as Conferencia & { truncado?: boolean };
    expect(r.diferencas).toHaveLength(50);
    expect(r.truncado).toBe(true);
    expect(r.idConferencia).toEqual(expect.any(String));
  });
});

describe('sair do programa no meio de substituir ou de restaurar um backup [Fable M6]', { timeout: 120_000 }, () => {
  test('substituir com a saída começando: a troca termina, mas o projeto não é reaberto', async () => {
    const p = await abrirProjeto();
    porFora(p.banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0002'");
    const r = (await chamar('reconstruir.conferir')) as Conferencia;
    const resposta = chamar('reconstruir.substituir', { idConferencia: r.idConferencia });
    const saida = canais!.encerrar(10_000);
    expect(await resposta).toEqual({ erro: 'sem-projeto' });
    await saida;
    expect(readdirSync(join(p.pasta, 'backups')).filter((n) => n.endsWith('-reconstrucao.sqlite'))).toHaveLength(1);
    expect(readFileSync(join(p.pasta, 'diario', 'restauracoes.log'), 'utf8').split('\n').filter(Boolean)).toHaveLength(1);
    expect(existsSync(join(p.pasta, 'projeto.trava'))).toBe(false);
    expect(await chamar('pilha.obter')).toEqual({ erro: 'sem-projeto' });
  });

  test('backup.restaurar com a saída começando: a restauração termina, mas o projeto não é reaberto', async () => {
    const p = await abrirProjeto();
    const { id } = (await chamar('backup.criar')) as { id: string };
    await mudarEstado('analisar');
    const resposta = chamar('backup.restaurar', { id });
    const saida = canais!.encerrar(10_000);
    expect(await resposta).toEqual({ erro: 'sem-projeto' });
    await saida;
    expect(readFileSync(join(p.pasta, 'diario', 'restauracoes.log'), 'utf8').split('\n').filter(Boolean)).toHaveLength(1);
    expect(existsSync(join(p.pasta, 'projeto.trava'))).toBe(false);
    expect(await chamar('pilha.obter')).toEqual({ erro: 'sem-projeto' });
  });
});

describe('backup.restaurar recusado depois de fechar o projeto (revisão da Etapa 2)', { timeout: 60_000 }, () => {
  test('a recusa traz o que a reabertura disse: só leitura, com o motivo', async () => {
    const p = await abrirProjeto();
    const { id } = (await chamar('backup.criar')) as { id: string };
    // outro computador toma a trava com o projeto aberto: a restauração (com o projeto fechado) é recusada pela trava,
    // e a reabertura fica só para leitura
    const agora = new Date().toISOString();
    writeFileSync(join(p.pasta, 'projeto.trava'), JSON.stringify({ formato: 1, pid: 1, maquina: 'outro-computador-de-teste', criadaEm: agora, renovadaEm: agora }));
    const r = (await chamar('backup.restaurar', { id })) as Recusa & { reaberto?: { somenteLeitura: boolean; motivo?: string } };
    expect(r).toMatchObject({ recusado: true, motivo: MENSAGEM_OUTRA_MAQUINA, pilha: { desfazer: null, refazer: null } });
    expect(r.reaberto).toMatchObject({ somenteLeitura: true, motivo: expect.any(String), videoDisponivel: { L: true, E: true } });
  });
});

describe('o banco guardado some [I12]', { timeout: 60_000 }, () => {
  test('ao fechar o projeto (abrir outro), numa conferência nova e ao sair', async () => {
    const p = await abrirProjeto();
    porFora(p.banco, "UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0002'");
    // conferência nova: o guardado anterior sai antes de montar o novo
    await chamar('reconstruir.conferir');
    const [primeira] = guardadas();
    await chamar('reconstruir.conferir');
    expect(guardadas()).toHaveLength(1);
    expect(guardadas()).not.toContain(primeira);
    // fechar o projeto
    await canais!.fecharProjetoAtual();
    expect(guardadas()).toEqual([]);
    // sair do programa
    expect(await chamar('projeto.abrir', { idProjeto: p.idProjeto })).toMatchObject({ somenteLeitura: false });
    const r = (await chamar('reconstruir.conferir')) as Conferencia;
    expect(r.idConferencia).toEqual(expect.any(String));
    expect(guardadas()).toHaveLength(1);
    await canais!.encerrar(10_000);
    expect(guardadas()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------

type Tudo = { esquema: unknown[]; tabelas: Record<string, Record<string, unknown>[]> };

/** O `sqlite_master` inteiro e todas as tabelas dele, cada uma pela chave primária. */
function lerTudo(arquivo: string): Tudo {
  const db = new DatabaseSync(arquivo, { readOnly: true });
  try {
    const esquema = db.prepare('SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name').all();
    const tabelas: Tudo['tabelas'] = {};
    for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]) {
      const cols = db.prepare(`PRAGMA table_info("${name}")`).all() as { name: string; pk: number }[];
      const pk = cols.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => `"${c.name}"`);
      tabelas[name] = db.prepare(`SELECT * FROM "${name}" ORDER BY ${(pk.length ? pk : cols.map((c) => `"${c.name}"`)).join(', ')}`).all() as Record<string, unknown>[];
    }
    return { esquema, tabelas };
  } finally {
    db.close();
  }
}

