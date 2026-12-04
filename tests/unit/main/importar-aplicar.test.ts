// Aplicar uma importação (contrato 2.9, 3.1, 3.2 e 3.5, v1.9): os itens escolhidos viram um lote só do motor, desfazível
// num passo, com o evento de registro `importacao.aplicar` primeiro, depois `codigo.criar`, `categoria.renomear` e o resto,
// a regra do SEM e os `qdpx.guid` (só das operações que geraram evento). O principal valida de novo cada operação vinda
// da thread [I4], recusa dependência não escolhida [I2] e mais de 5.000 operações, faz o backup `antes-importacao`,
// recusa se o projeto fechou durante ele e reconfere o último evento dentro da transação [I4]. Sem evento de dados, nada
// é gravado (`lote: 0`) e o backup fica [I3]. Também as opções novas do compositor (`registro`, `depois`, `motivoDe`).
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import type { Operacao } from '../../../src/compartilhado/operacoes';
import type { Alvo } from '../../../src/compartilhado/tipos';
import { lerMarca } from '../../../src/exportar/modelo';
import { criarBackup } from '../../../src/main/backup/backups';
import { abrirBanco, copiaInstantanea, type Banco } from '../../../src/main/db/abrir';
import { montarEstado } from '../../../src/main/db/estado-no-evento';
import { aplicarLote, comporLote, type Contexto } from '../../../src/main/db/motor';
import { Pilha } from '../../../src/main/db/pilha';
import { compararBancos, conferirReconstrucao } from '../../../src/main/db/reconstruir';
import { conferirBancoTrazido } from '../../../src/main/projeto/bancoTrazido';
import { aplicarImportacao, EntradaAplicarZ, MAXIMO_OPERACOES, MENSAGENS_APLICAR, type OpcoesAplicar } from '../../../src/main/importar/aplicar';
import {
  compararTresVias, type AnaliseGuardada, type ComentarioArquivo, type EstadoArquivo, type ItemComOperacoes,
} from '../../../src/main/importar/comparar';
import { lerBaseEAtual, lerEstadoComparavel } from '../../../src/main/importar/estado';
import { normalizarTexto } from '../../../src/main/importar/normalizar';
import { cadeiaQuebrada, conta, contexto, gravarGuid, GUID_A, GUID_B, guidDe, limparProjetos, novoProjeto, um } from './projeto-teste';

afterAll(limparProjetos);

const L = (id: string): Alvo => ({ video: 'L', id });
const C1 = L('C0001');
const C2 = L('C0002');
const SEM_ALVO = L('C0016'); // no projeto fictício, só com SEM
const SHA = 'a'.repeat(64);

type Evento = { n: number; lote: number; classe: string; tipo: string; alvo: string; antes: string; depois: string; motivo: string };
const eventosDoLote = (b: Banco, lote: number) => b.prepare('SELECT n, lote, classe, tipo, alvo, antes, depois, motivo FROM evento WHERE lote = ? ORDER BY n').all(lote) as Evento[];
const ultimoEvento = (b: Banco) => um<{ n: number }>(b, 'SELECT max(n) AS n FROM evento').n;
const posicao = (b: Banco, a: Alvo) => um<{ v: string }>(b, 'SELECT posicao AS v FROM comentario_estado WHERE video = ? AND id = ?', a.video, a.id).v;
const estadoDe = (b: Banco, a: Alvo) => um<{ v: string }>(b, 'SELECT estado AS v FROM comentario_estado WHERE video = ? AND id = ?', a.video, a.id).v;
const ativasDe = (b: Banco, a: Alvo) =>
  (b.prepare('SELECT codigo FROM aplicacao WHERE video = ? AND comentario = ? AND ativa = 1 ORDER BY id').all(a.video, a.id) as { codigo: string }[]).map((x) => x.codigo);
const codigoAtivo = (b: Banco, exceto: string[] = []) =>
  (b.prepare("SELECT id FROM codigo WHERE ativo = 1 AND id <> 'SEM' ORDER BY ordem").all() as { id: string }[]).map((c) => c.id).find((c) => !exceto.includes(c))!;

/** Uma linha de Comentários no teste: sem `texto`, vale o Texto original do banco (como a exportação o deixou). */
type LinhaDoTeste = Omit<ComentarioArquivo, 'texto'> & { texto?: string | null };
type ArquivoDoTeste = Omit<EstadoArquivo, 'comentarios'> & { comentarios: LinhaDoTeste[] };
function arquivo(m: Partial<ArquivoDoTeste> = {}): ArquivoDoTeste {
  return { comentarios: [], codigos: [], criar: [], renomear: [], vista: null, avisos: [], erros: [], ...m };
}
const textoNoBanco = (b: Banco, a: Alvo) => um<{ texto: string }>(b, 'SELECT texto FROM comentario WHERE video = ? AND id = ?', a.video, a.id).texto;
/** O arquivo como o leitor o entrega: o Texto original de cada linha é o do banco, salvo quando o teste diz outro. */
function pronto(b: Banco, a: ArquivoDoTeste): EstadoArquivo {
  return { ...a, comentarios: a.comentarios.map((l) => ({ ...l, texto: l.texto === undefined ? normalizarTexto(textoNoBanco(b, l.alvo)) : l.texto })) };
}

/** A análise como a thread a devolveria: a base e o atual são o próprio banco (a marca é o último evento). */
function analisar(b: Banco, arq: ArquivoDoTeste, formato: 'xlsx' | 'qdpx' = 'xlsx'): AnaliseGuardada {
  const e = lerEstadoComparavel(b);
  const r = compararTresVias(e, pronto(b, arq), e);
  const m = lerMarca(b);
  return { formato, arquivo: formato === 'xlsx' ? 'planilha.xlsx' : 'volta.qdpx', sha256: SHA, marca: m, eventoAtual: m.ultimoEvento, hashAtual: m.hashUltimoEvento, itens: r.itens, avisos: r.avisos, erros: r.erros };
}
/** Uma análise feita à mão (itens prontos), com a marca e o último evento do banco. */
function analiseCom(b: Banco, itens: ItemComOperacoes[]): AnaliseGuardada {
  const m = lerMarca(b);
  return { formato: 'qdpx', arquivo: 'volta.qdpx', sha256: SHA, marca: m, eventoAtual: m.ultimoEvento, hashAtual: m.hashUltimoEvento, itens, avisos: [], erros: [] };
}
function item(id: string, operacoes: Operacao[], m: Partial<ItemComOperacoes> = {}): ItemComOperacoes {
  const op = operacoes[0]!;
  const codigo = op.tipo === 'codigo.criar' ? op.id : op.tipo === 'codigo.adicionar' || op.tipo === 'categoria.renomear' ? op.codigo : null;
  return {
    id, alvo: 'alvo' in op ? op.alvo : null, codigo, tipo: op.tipo as ItemComOperacoes['tipo'], situacao: 'muda', base: '', arquivo: '', atual: '',
    marcado: true, dependeDe: [], operacoes, guids: [], ...m,
  };
}
const todos = (a: AnaliseGuardada) => new Set(a.itens.map((i) => i.id));

/** Backup falso que conta as chamadas; o projeto continua aberto. */
function opcoes(m: Partial<OpcoesAplicar> = {}): OpcoesAplicar & { backups: number } {
  const o = { backups: 0, criarBackup: async () => void o.backups++, projetoAberto: () => true, ...m };
  return o;
}
const recusa = (r: unknown) => (r as { recusa?: string }).recusa;

describe('aplicarImportacao: um lote do motor', () => {
  test('um lote desfazível: importacao.aplicar (registro) primeiro, depois as operações, com a regra do SEM', async () => {
    const { banco } = novoProjeto();
    const cod = codigoAtivo(banco);
    expect(ativasDe(banco, SEM_ALVO)).toEqual(['SEM']);
    const a = analisar(
      banco,
      arquivo({ vista: false, comentarios: [{ alvo: C1, onde: 'Comentários, linha 2', posicao: posicao(banco, C1) === 'C' ? 'A' : 'C' }], codigos: [{ onde: 'Códigos, linha 2', alvo: SEM_ALVO, codigo: cod, citacao: '', aplicacaoId: null, retirar: false }] }),
    );
    expect(a.itens).toHaveLength(2);
    const antes = ultimoEvento(banco);
    const o = opcoes();
    const r = await aplicarImportacao(banco, a, todos(a), contexto(), o);
    if ('recusa' in r) throw new Error(r.recusa);
    expect(o.backups).toBe(1);
    expect(r.lote).toBeGreaterThan(0);
    expect(r.alvos).toEqual(expect.arrayContaining([C1, SEM_ALVO]));
    const evs = eventosDoLote(banco, r.lote);
    expect(evs.map((e) => [e.classe, e.tipo])).toEqual([
      ['registro', 'importacao.aplicar'],
      ['dados', 'posicao.mudar'],
      ['dados', 'codigo.adicionar'],
      ['dados', 'codigo.remover'], // o SEM sai (contrato 2.2)
    ]);
    expect(evs[0]!.n).toBe(antes + 1);
    expect(evs[0]!.alvo).toBe(`arquivo:${SHA}`);
    expect(evs[0]!.antes).toBe('{}');
    expect(JSON.parse(evs[0]!.depois)).toEqual({ formato: 'xlsx', arquivo: 'planilha.xlsx', linhaDeBase: a.marca, resumo: { itens: 2, operacoes: 2 } });
    expect(ativasDe(banco, SEM_ALVO)).toEqual([cod]);
    expect(um<{ desfazivel: number; descricao: string }>(banco, 'SELECT desfazivel, descricao FROM lote WHERE n = ?', r.lote)).toEqual({ desfazivel: 1, descricao: r.descricao });
    expect(r.descricao).toBe('Importação da planilha (planilha.xlsx)');
    expect(cadeiaQuebrada(banco)).toBeNull();
  });

  test('codigo.criar e categoria.renomear antes do resto, mesmo com os itens fora de ordem [I2]', async () => {
    const { banco } = novoProjeto();
    const cod = codigoAtivo(banco);
    const a = analisar(
      banco,
      arquivo({
        criar: [{ onde: 'código novo', id: 'ATLAS-1', nome: 'Novo do ATLAS', supercategoria: 'Novos do ATLAS.ti' }],
        renomear: [{ onde: `código ${cod}`, codigo: cod, nome: 'Renomeado no ATLAS' }],
        codigos: [{ onde: 'Laje C0001', alvo: C1, codigo: 'ATLAS-1', citacao: '', aplicacaoId: null, retirar: false }],
      }),
      'qdpx',
    );
    a.itens.reverse();
    expect(a.itens.map((i) => i.tipo)).toEqual(['codigo.adicionar', 'categoria.renomear', 'codigo.criar']);
    const r = await aplicarImportacao(banco, a, todos(a), contexto(), opcoes());
    if ('recusa' in r) throw new Error(r.recusa);
    expect(eventosDoLote(banco, r.lote).map((e) => e.tipo)).toEqual(['importacao.aplicar', 'codigo.criar', 'categoria.renomear', 'codigo.adicionar']);
    expect(ativasDe(banco, C1)).toContain('ATLAS-1');
    expect(r.descricao).toBe('Importação do QDPX (volta.qdpx)');
  });

  test('escolher a aplicação sem o codigo.criar de que ela depende → Recusa com o rótulo; nada gravado, sem backup [I2]', async () => {
    const { banco } = novoProjeto();
    const a = analisar(
      banco,
      arquivo({
        criar: [{ onde: 'código novo', id: 'ATLAS-1', nome: 'Novo do ATLAS', supercategoria: 'Novos do ATLAS.ti' }],
        codigos: [{ onde: 'Laje C0001', alvo: C1, codigo: 'ATLAS-1', citacao: '', aplicacaoId: null, retirar: false }],
      }),
      'qdpx',
    );
    const aplicacao = a.itens.find((i) => i.tipo === 'codigo.adicionar')!;
    expect(aplicacao.dependeDe).toEqual(['codigo:ATLAS-1:criar']);
    const antes = ultimoEvento(banco);
    const o = opcoes();
    const r = await aplicarImportacao(banco, a, new Set([aplicacao.id]), contexto(), o);
    expect(r).toEqual({ recusa: MENSAGENS_APLICAR.dependencia(['Laje C0001 (código ATLAS-1)']) });
    expect(recusa(r)).toBe('Escolha também as mudanças de que estas dependem: Laje C0001 (código ATLAS-1).');
    expect([ultimoEvento(banco), o.backups]).toEqual([antes, 0]);
    // escolher só o codigo.criar vale (nada depende dele para ser escolhido)
    const r2 = await aplicarImportacao(banco, a, new Set(['codigo:ATLAS-1:criar']), contexto(), o);
    expect('recusa' in r2).toBe(false);
  });

  test('só itens que já estão no estado final → lote 0, nenhum evento (nem o registro nem os GUIDs), e o backup antes-importacao fica [I3]', async () => {
    const { pasta, banco } = novoProjeto();
    const atual = posicao(banco, C1) as 'A' | 'C' | 'I';
    const a = analiseCom(banco, [item('L:C0001:posicao', [{ tipo: 'posicao.mudar', alvo: C1, valor: atual }], { guids: [{ tipo: 'usuario', chave: 'Pessoa de teste', guid: GUID_A }] })]);
    const antes = ultimoEvento(banco);
    const lotes = conta(banco, 'SELECT count(*) AS n FROM lote');
    const r = await aplicarImportacao(banco, a, todos(a), contexto(), {
      criarBackup: async () => void (await criarBackup(banco, pasta, 'antes-importacao')),
      projetoAberto: () => true,
    });
    if ('recusa' in r) throw new Error(r.recusa);
    expect(r.lote).toBe(0);
    expect([ultimoEvento(banco), conta(banco, 'SELECT count(*) AS n FROM lote')]).toEqual([antes, lotes]);
    expect(guidDe(banco, 'usuario', 'Pessoa de teste')).toBeNull();
    expect(readdirSync(join(pasta, 'backups')).filter((f) => /-antes-importacao\.sqlite$/.test(f))).toHaveLength(1);
    expect(r.avisos).toEqual([`${MENSAGENS_APLICAR.jaEstavam} (1): Laje C0001.`]);
  });

  test('backup que falha → Recusa, nada gravado', async () => {
    const { banco } = novoProjeto();
    const a = analisar(banco, arquivo({ comentarios: [{ alvo: C1, onde: 'Comentários, linha 2', estado: 'analisar' }] }));
    const antes = ultimoEvento(banco);
    const r = await aplicarImportacao(banco, a, todos(a), contexto(), opcoes({ criarBackup: async () => Promise.reject(new Error('disco cheio')) }));
    expect(r).toEqual({ recusa: MENSAGENS_APLICAR.backup });
    expect(ultimoEvento(banco)).toBe(antes);
  });

  test('o último evento mudou durante o backup → Recusa; nada da importação é gravado [I4]', async () => {
    const { banco } = novoProjeto();
    const a = analisar(banco, arquivo({ comentarios: [{ alvo: C1, onde: 'Comentários, linha 2', estado: 'analisar' }] }));
    let depoisDoBackup = 0;
    const r = await aplicarImportacao(
      banco, a, todos(a), contexto(),
      opcoes({
        criarBackup: async () => {
          aplicarLote(banco, { descricao: 'no meio', operacoes: [{ tipo: 'posicao.mudar', alvo: C2, valor: posicao(banco, C2) === 'C' ? 'A' : 'C' }] }, contexto());
          depoisDoBackup = ultimoEvento(banco);
        },
      }),
    );
    expect(r).toEqual({ recusa: MENSAGENS_APLICAR.mudou });
    expect(ultimoEvento(banco)).toBe(depoisDoBackup);
    expect(estadoDe(banco, C1)).not.toBe('analisar');
  });

  test('o projeto fechou durante o backup → Recusa, sem tocar no banco [I4]', async () => {
    const { banco } = novoProjeto();
    const a = analisar(banco, arquivo({ comentarios: [{ alvo: C1, onde: 'Comentários, linha 2', estado: 'analisar' }] }));
    let aberto = true;
    const antes = ultimoEvento(banco);
    const r = await aplicarImportacao(banco, a, todos(a), contexto(), opcoes({ criarBackup: async () => void (aberto = false), projetoAberto: () => aberto }));
    expect(r).toEqual({ recusa: MENSAGENS_APLICAR.fechado });
    expect(ultimoEvento(banco)).toBe(antes);
  });

  test('operação adulterada vinda da thread → Recusa antes do backup: citação com 10.001 caracteres, tipo trocado, operação fora da importação, GUID inválido [I4]', async () => {
    const { banco } = novoProjeto();
    const cod = codigoAtivo(banco);
    const base = () => analisar(banco, arquivo({ comentarios: [{ alvo: C1, onde: 'Comentários, linha 2', estado: 'analisar' }], codigos: [{ onde: 'Códigos, linha 2', alvo: C2, codigo: cod, citacao: '', aplicacaoId: null, retirar: false }] }));
    const adulterar: ((a: AnaliseGuardada) => void)[] = [
      (a) => void ((a.itens.find((i) => i.tipo === 'codigo.adicionar')!.operacoes[0] as { citacao: string }).citacao = 'a'.repeat(10_001)),
      (a) => void (a.itens.find((i) => i.tipo === 'estado.mudar')!.operacoes = [{ tipo: 'posicao.mudar', alvo: C1, valor: 'C' }]),
      (a) => void (a.itens[0]!.operacoes = [{ tipo: 'atores.mudar', alvo: C1, valor: [] }]),
      (a) => void (a.itens[0]!.operacoes = [{ tipo: 'estado.mudar', alvo: C2, valor: 'analisar' }]),
      (a) => void (a.itens[0]!.guids = [{ tipo: 'usuario', chave: 'x', guid: 'não é um GUID' }]),
      (a) => void (a.itens[0]!.motivo = 'ATLAS.ti: com\u0001controle'),
      (a) => void (a.itens[0]!.operacoes = []),
      (a) => void (a.hashAtual = 'nao-e-hash'),
      (a) => void (a.arquivo = 'pasta/planilha.xlsx'),
      (a) => void ((a.itens.find((i) => i.tipo === 'codigo.adicionar')!.operacoes[0] as { fonte: string }).fonte = 'comentario'),
      (a) => void ((a.itens.find((i) => i.tipo === 'codigo.adicionar')!.operacoes[0] as { camada: string }).camada = 'r17'),
      (a) => void (a.itens.find((i) => i.tipo === 'codigo.adicionar')!.codigo = 'OUTRO'),
    ];
    const antes = ultimoEvento(banco);
    for (const [i, f] of adulterar.entries()) {
      const a = base();
      f(a);
      const o = opcoes();
      expect(await aplicarImportacao(banco, a, todos(a), contexto(), o), `adulteração ${i}`).toEqual({ recusa: MENSAGENS_APLICAR.invalida });
      expect(o.backups).toBe(0);
    }
    expect(ultimoEvento(banco)).toBe(antes);
  });

  test(`mais de ${MAXIMO_OPERACOES} operações → Recusa, sem backup; escolhido desconhecido ou nenhum → Recusa; sem admin → Recusa`, async () => {
    const { banco } = novoProjeto();
    const muitos = analiseCom(banco, Array.from({ length: MAXIMO_OPERACOES + 1 }, (_, i) => item(`anotacao:${i}`, [{ tipo: 'anotacao.criar', alvo: C1, texto: `nota ${i}` }])));
    const o = opcoes();
    expect(await aplicarImportacao(banco, muitos, todos(muitos), contexto(), o)).toEqual({ recusa: MENSAGENS_APLICAR.teto });
    expect(MENSAGENS_APLICAR.teto).toBe('Escolha no máximo 5.000 mudanças por vez.');
    const a = analisar(banco, arquivo({ comentarios: [{ alvo: C1, onde: 'Comentários, linha 2', estado: 'analisar' }] }));
    expect(await aplicarImportacao(banco, a, new Set(['nao-existe']), contexto(), o)).toEqual({ recusa: MENSAGENS_APLICAR.desconhecido });
    expect(await aplicarImportacao(banco, a, new Set(), contexto(), o)).toEqual({ recusa: MENSAGENS_APLICAR.nenhum });
    expect(await aplicarImportacao(banco, a, todos(a), contexto(false), o)).toEqual({ recusa: MENSAGENS_APLICAR.admin });
    expect(o.backups).toBe(0);
  });

  test('Ctrl+Z desfaz a importação inteira num passo, e o registro fica; refazer volta tudo', async () => {
    const { pasta, banco } = novoProjeto();
    const cod = codigoAtivo(banco);
    const pilha = new Pilha();
    const ctx = contexto();
    const pos = posicao(banco, C1);
    const a = analisar(
      banco,
      arquivo({
        comentarios: [{ alvo: C1, onde: 'Comentários, linha 2', posicao: pos === 'C' ? 'A' : 'C', anotacoes: 'nota da importação' }],
        codigos: [{ onde: 'Códigos, linha 2', alvo: SEM_ALVO, codigo: cod, citacao: '', aplicacaoId: null, retirar: false }],
      }),
    );
    const r = await aplicarImportacao(banco, a, todos(a), ctx, opcoes());
    if ('recusa' in r) throw new Error(r.recusa);
    pilha.registrar(r.lote, r.descricao, banco);
    expect(pilha.estado(banco).desfazer).toBe(r.descricao);
    const d = pilha.desfazer(banco, ctx);
    if ('recusado' in d) throw new Error(d.motivo);
    expect(posicao(banco, C1)).toBe(pos);
    expect(ativasDe(banco, SEM_ALVO)).toEqual(['SEM']);
    expect(conta(banco, "SELECT count(*) AS n FROM anotacao WHERE ativa = 1 AND texto = 'nota da importação'")).toBe(0);
    // o evento de registro fica no lote da importação; o lote de desfazer só tem eventos de dados
    expect(eventosDoLote(banco, r.lote)[0]!.tipo).toBe('importacao.aplicar');
    expect(eventosDoLote(banco, d.lote).every((e) => e.classe === 'dados')).toBe(true);
    expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
    const f = pilha.refazer(banco, ctx);
    if ('recusado' in f) throw new Error(f.motivo);
    expect(posicao(banco, C1)).toBe(pos === 'C' ? 'A' : 'C');
    expect(ativasDe(banco, SEM_ALVO)).toEqual([cod]);
    expect(eventosDoLote(banco, f.lote).every((e) => e.classe === 'dados')).toBe(true);
    expect(conta(banco, "SELECT count(*) AS n FROM evento WHERE tipo = 'importacao.aplicar'")).toBe(1);
    expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
    expect(cadeiaQuebrada(banco)).toBeNull();
  });

  test('QDPX: qdpx.guid com o aplicacaoId novo, só das operações que geraram evento; motivo "ATLAS.ti: <nome>" nos eventos; reconstruir igual', async () => {
    const { pasta, banco } = novoProjeto();
    const motivo = 'ATLAS.ti: Pessoa de teste';
    const a = analisar(
      banco,
      arquivo({
        criar: [{ onde: 'código novo', id: 'ATLAS-1', nome: 'Novo do ATLAS', supercategoria: 'Novos do ATLAS.ti', motivo, guids: [{ tipo: 'codigo', chave: 'ATLAS-1', guid: GUID_B }] }],
        codigos: [
          {
            onde: 'Laje C0016', alvo: SEM_ALVO, codigo: 'ATLAS-1', citacao: '', aplicacaoId: null, retirar: false, motivo,
            guids: [
              { tipo: 'selecao', codificacaoNova: true, guid: GUID_A },
              { tipo: 'selecao', chave: 'trecho:L:C0016:0-5', guid: '0b0e3c8e-3f0a-4e7b-9d6c-2a1f5e4d3c2b' },
              { tipo: 'usuario', chave: 'Pessoa de teste', guid: '9e8d7c6b-5a49-4382-a716-1f2e3d4c5b6a' },
            ],
          },
          // já está no projeto (igual): a operação é pulada e os GUIDs dela não entram
        ],
      }),
      'qdpx',
    );
    // um item à mão cuja operação já está no estado final, com um GUID que não pode ser gravado
    a.itens.push(item('pulado', [{ tipo: 'posicao.mudar', alvo: C2, valor: posicao(banco, C2) as 'A' }], { motivo, guids: [{ tipo: 'selecao', chave: 'trecho:L:C0002:0-1', guid: GUID_A }] }));
    const r = await aplicarImportacao(banco, a, todos(a), contexto(), opcoes());
    if ('recusa' in r) throw new Error(r.recusa);
    const nova = um<{ id: number }>(banco, "SELECT id FROM aplicacao WHERE codigo = 'ATLAS-1'").id;
    expect(nova).toBeGreaterThanOrEqual(1_000_000);
    expect(guidDe(banco, 'selecao', `codificacao:${nova}`)).toBe(GUID_A);
    expect(guidDe(banco, 'selecao', 'trecho:L:C0016:0-5')).toBe('0b0e3c8e-3f0a-4e7b-9d6c-2a1f5e4d3c2b');
    expect(guidDe(banco, 'usuario', 'Pessoa de teste')).toBe('9e8d7c6b-5a49-4382-a716-1f2e3d4c5b6a');
    expect(guidDe(banco, 'codigo', 'ATLAS-1')).toBe(GUID_B);
    expect(guidDe(banco, 'selecao', 'trecho:L:C0002:0-1')).toBeNull();
    const evs = eventosDoLote(banco, r.lote);
    expect(evs.map((e) => [e.tipo, e.motivo])).toEqual([
      ['importacao.aplicar', ''],
      ['codigo.criar', motivo],
      ['codigo.adicionar', motivo],
      ['codigo.remover', ''], // o SEM sai pela regra do programa, sem motivo
      ['qdpx.guid', motivo],
      ['qdpx.guid', motivo],
      ['qdpx.guid', motivo],
      ['qdpx.guid', motivo],
    ]);
    expect(evs.filter((e) => e.tipo === 'qdpx.guid').map((e) => e.alvo)).toEqual([
      'qdpx:codigo:ATLAS-1', `qdpx:selecao:codificacao:${nova}`, 'qdpx:selecao:trecho:L:C0016:0-5', 'qdpx:usuario:Pessoa de teste',
    ]);
    expect(r.avisos).toEqual([`${MENSAGENS_APLICAR.jaEstavam} (1): Laje C0002.`]);
    expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
  });

  test('desfazer uma importação cujo GUID mudou por fora: recusa sem citar o nome do usuário do ATLAS.ti', async () => {
    const { banco } = novoProjeto();
    const pilha = new Pilha();
    const a = analisar(
      banco,
      arquivo({ codigos: [{ onde: 'Laje C0001', alvo: C1, codigo: codigoAtivo(banco), citacao: '', aplicacaoId: null, retirar: false, guids: [{ tipo: 'usuario', chave: 'Nome Pessoal Inventado', guid: GUID_A }] }] }),
      'qdpx',
    );
    const r = await aplicarImportacao(banco, a, todos(a), contexto(), opcoes());
    if ('recusa' in r) throw new Error(r.recusa);
    pilha.registrar(r.lote, r.descricao, banco);
    banco.exec(`UPDATE qdpx_guid SET guid = '${GUID_B}' WHERE tipo = 'usuario'`);
    const d = pilha.desfazer(banco, contexto());
    expect(d).toEqual({ recusado: true, motivo: `Não foi possível desfazer "${r.descricao}": um identificador do ATLAS.ti mudou depois desta ação.` });
  });

  test('item de código com a operação de outro código → Recusa antes do backup [I4, Opus M4]', async () => {
    const { banco } = novoProjeto();
    const cod = codigoAtivo(banco);
    for (const it of [
      item('criar', [{ tipo: 'codigo.criar', id: 'ATLAS-1', nome: 'Novo', supercategoria: 'S' }], { codigo: 'ATLAS-2' }),
      item('renomear', [{ tipo: 'categoria.renomear', codigo: cod, nome: 'Outro nome' }], { codigo: codigoAtivo(banco, [cod]) }),
      item('adicionar', [{ tipo: 'codigo.adicionar', alvo: C1, codigo: cod, citacao: '', fonte: 'especialista', camada: 'literal' }], { codigo: null }),
    ]) {
      const a = analiseCom(banco, [it]);
      const o = opcoes();
      expect(await aplicarImportacao(banco, a, todos(a), contexto(), o), it.id).toEqual({ recusa: MENSAGENS_APLICAR.invalida });
      expect(o.backups).toBe(0);
    }
  });

  test('citação da origem muito longa: a retirada se aplica (o valor para mostrar vem cortado, a análise é válida) [Fable M-7]', async () => {
    const { banco } = novoProjeto();
    const apl = um<{ id: number; codigo: string; video: 'L' | 'E'; comentario: string }>(
      banco, "SELECT id, codigo, video, comentario FROM aplicacao WHERE ativa = 1 AND codigo <> 'SEM' ORDER BY id LIMIT 1",
    );
    const longa = 'x'.repeat(100_001);
    banco.prepare('UPDATE aplicacao SET citacao = ? WHERE id = ?').run(longa, apl.id); // por fora: só para ter a citação longa
    const alvo = { video: apl.video, id: apl.comentario };
    const a = analisar(banco, arquivo({ vista: false, codigos: [{ onde: 'Códigos, linha 2', alvo, codigo: apl.codigo, citacao: longa, aplicacaoId: apl.id, retirar: true }] }));
    expect(a.itens.map((i) => i.tipo)).toEqual(['codigo.remover']);
    const r = await aplicarImportacao(banco, a, todos(a), contexto(), opcoes());
    if ('recusa' in r) throw new Error(r.recusa);
    expect(um<{ ativa: number }>(banco, 'SELECT ativa FROM aplicacao WHERE id = ?', apl.id).ativa).toBe(0);
  });

  test('GUID canônico (minúsculas, sem chaves), num ponto só', async () => {
    const { banco } = novoProjeto();
    const a = analisar(
      banco,
      arquivo({ codigos: [{ onde: 'Laje C0001', alvo: C1, codigo: codigoAtivo(banco), citacao: '', aplicacaoId: null, retirar: false, guids: [{ tipo: 'usuario', chave: 'Pessoa de teste', guid: `{${GUID_A.toUpperCase()}}` }] }] }),
      'qdpx',
    );
    const r = await aplicarImportacao(banco, a, todos(a), contexto(), opcoes());
    if ('recusa' in r) throw new Error(r.recusa);
    expect(guidDe(banco, 'usuario', 'Pessoa de teste')).toBe(GUID_A);
    expect(eventosDoLote(banco, r.lote).find((e) => e.tipo === 'qdpx.guid')!.depois).toBe(JSON.stringify(GUID_A));
  });

  test('GUID já gravado para outro objeto: não grava de novo, com aviso; importar, retirar, importar de novo e reativar deixa uma linha só [Fable I-2]', async () => {
    const { pasta, banco } = novoProjeto();
    const cod = codigoAtivo(banco);
    const linha = (guid: string) =>
      arquivo({ codigos: [{ onde: 'Laje C0001', alvo: C1, codigo: cod, citacao: 'trecho com GUID', aplicacaoId: null, retirar: false, guids: [{ tipo: 'selecao', codificacaoNova: true, guid }] }] });
    // importar: a codificação nova grava o GUID com o id da aplicação criada
    const a1 = analisar(banco, linha(GUID_A), 'qdpx');
    const r1 = await aplicarImportacao(banco, a1, todos(a1), contexto(), opcoes());
    if ('recusa' in r1) throw new Error(r1.recusa);
    const n1 = um<{ id: number }>(banco, "SELECT id FROM aplicacao WHERE citacao = 'trecho com GUID'").id;
    expect(guidDe(banco, 'selecao', `codificacao:${n1}`)).toBe(GUID_A);
    // retirar à mão; importar de novo o mesmo arquivo (o GUID em outra grafia): uma aplicação nova, e o GUID não vai para ela
    aplicarLote(banco, { descricao: 'Retirar', operacoes: [{ tipo: 'codigo.remover', alvo: C1, aplicacaoId: n1 }] }, contexto());
    const a2 = analisar(banco, linha(`{${GUID_A.toUpperCase()}}`), 'qdpx');
    const r2 = await aplicarImportacao(banco, a2, todos(a2), contexto(), opcoes());
    if ('recusa' in r2) throw new Error(r2.recusa);
    const n2 = um<{ id: number }>(banco, "SELECT max(id) AS id FROM aplicacao WHERE citacao = 'trecho com GUID'").id;
    expect(n2).not.toBe(n1);
    expect(guidDe(banco, 'selecao', `codificacao:${n2}`)).toBeNull();
    expect(eventosDoLote(banco, r2.lote).map((e) => e.tipo)).not.toContain('qdpx.guid');
    expect(r2.avisos).toEqual([`${MENSAGENS_APLICAR.guidEmOutroObjeto} (1): Laje C0001.`]);
    // reativar a primeira: o GUID continua numa linha só, a da primeira
    aplicarLote(banco, { descricao: 'Reativar', operacoes: [{ tipo: 'codigo.reativar', alvo: C1, aplicacaoId: n1 }] }, contexto());
    expect(banco.prepare('SELECT tipo, chave FROM qdpx_guid WHERE guid = ?').all(GUID_A)).toEqual([{ tipo: 'selecao', chave: `codificacao:${n1}` }]);
    expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
  });

  test('objeto que já tem outro GUID: o que estava fica, com aviso (nunca sobrescreve) [Fable I-2]', async () => {
    const { banco } = novoProjeto();
    gravarGuid(banco, 'usuario', 'Pessoa de teste', GUID_B);
    const a = analisar(
      banco,
      arquivo({ codigos: [{ onde: 'Laje C0001', alvo: C1, codigo: codigoAtivo(banco), citacao: '', aplicacaoId: null, retirar: false, guids: [{ tipo: 'usuario', chave: 'Pessoa de teste', guid: GUID_A }] }] }),
      'qdpx',
    );
    const r = await aplicarImportacao(banco, a, todos(a), contexto(), opcoes());
    if ('recusa' in r) throw new Error(r.recusa);
    expect(r.lote).toBeGreaterThan(0);
    expect(guidDe(banco, 'usuario', 'Pessoa de teste')).toBe(GUID_B);
    expect(eventosDoLote(banco, r.lote).map((e) => e.tipo)).not.toContain('qdpx.guid');
    expect(r.avisos).toEqual([`${MENSAGENS_APLICAR.guidOutroNoObjeto} (1): Laje C0001.`]);
  });

  test(`desempenho: o maior lote (${MAXIMO_OPERACOES} operações, com GUIDs) em até 3 s`, async () => {
    const { pasta, banco } = novoProjeto();
    const alvos = (banco.prepare("SELECT video, id FROM comentario_estado e WHERE NOT EXISTS (SELECT 1 FROM comentario c WHERE c.video = e.video AND c.id = e.id AND c.exclusao <> '') ORDER BY video, id").all() as Alvo[]).map(
      (x) => ({ video: x.video, id: x.id }),
    );
    const cods = (banco.prepare("SELECT id FROM codigo WHERE ativo = 1 AND id <> 'SEM' ORDER BY ordem").all() as { id: string }[]).map((c) => c.id);
    const itens: ItemComOperacoes[] = [];
    for (const [i, a] of alvos.entries()) {
      itens.push(item(`p${i}`, [{ tipo: 'posicao.mudar', alvo: a, valor: posicao(banco, a) === 'C' ? 'A' : 'C' }]));
      itens.push(item(`e${i}`, [{ tipo: 'estado.mudar', alvo: a, valor: estadoDe(banco, a) === 'analisar' ? 'analisado' : 'analisar' }]));
      itens.push(item(`r${i}`, [{ tipo: 'comentario_rapido.mudar', alvo: a, valor: `rápido ${i}` }]));
    }
    for (let i = 0; itens.length < 1_000 + alvos.length * 3; i++) itens.push(item(`n${i}`, [{ tipo: 'anotacao.criar', alvo: alvos[i % alvos.length]!, texto: `anotação ${i}` }]));
    for (let i = 0; itens.length < MAXIMO_OPERACOES; i++) {
      const alvo = alvos[i % alvos.length]!;
      itens.push(
        item(`c${i}`, [{ tipo: 'codigo.adicionar', alvo, codigo: cods[i % cods.length]!, citacao: `trecho ${i}`, fonte: 'especialista', camada: 'literal' }], {
          motivo: 'ATLAS.ti: Pessoa de teste', guids: [{ tipo: 'selecao', codificacaoNova: true, guid: GUID_A }],
        }),
      );
    }
    expect(itens.reduce((s, i) => s + i.operacoes.length, 0)).toBe(MAXIMO_OPERACOES);
    const a = analiseCom(banco, itens);
    const t0 = performance.now();
    const r = await aplicarImportacao(banco, a, todos(a), contexto(), opcoes());
    const ms = performance.now() - t0;
    if ('recusa' in r) throw new Error(r.recusa);
    console.log(`[desempenho] aplicar ${MAXIMO_OPERACOES} operações (${eventosDoLote(banco, r.lote).length} eventos): ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThanOrEqual(3_000);
    expect(conferirReconstrucao(pasta, banco).igual).toBe(true);
  });
});

describe('um projeto com importações viaja no pacote', () => {
  test('registro, código criado, GUIDs, desfazer e refazer: o banco passa na conferência do trazido e monta sem confiança, igual', async () => {
    const { pasta, banco } = novoProjeto();
    const ctx = contexto();
    const pilha = new Pilha();
    const motivo = 'ATLAS.ti: Pessoa de teste';
    const a = analisar(
      banco,
      arquivo({
        criar: [{ onde: 'código novo', id: 'ATLAS-1', nome: 'Novo do ATLAS', supercategoria: 'Novos do ATLAS.ti', motivo, guids: [{ tipo: 'codigo', chave: 'ATLAS-1', guid: GUID_B }] }],
        codigos: [{ onde: 'Laje C0016', alvo: SEM_ALVO, codigo: 'ATLAS-1', citacao: '', aplicacaoId: null, retirar: false, motivo, guids: [{ tipo: 'selecao', codificacaoNova: true, guid: GUID_A }] }],
      }),
      'qdpx',
    );
    const r = await aplicarImportacao(banco, a, todos(a), ctx, opcoes());
    if ('recusa' in r) throw new Error(r.recusa);
    pilha.registrar(r.lote, r.descricao, banco);
    for (const passo of ['desfazer', 'refazer'] as const) {
      const p = pilha[passo](banco, ctx);
      if ('recusado' in p) throw new Error(p.motivo);
    }
    const caso = mkdtempSync(join(tmpdir(), 'sis-importar-pacote-'));
    try {
      const trazido = join(caso, 'trazido.sqlite');
      copiaInstantanea(banco, trazido);
      expect(conferirBancoTrazido(trazido)).toMatchObject({ ok: true });
      const destino = join(caso, 'montado.sqlite');
      montarEstado({ pastaProjeto: pasta, copiaViva: trazido, ate: null, destino, comRegistro: true, confiavel: false });
      const [x, y] = [abrirBanco(trazido, { somenteLeitura: true }), abrirBanco(destino, { somenteLeitura: true })];
      try {
        expect(compararBancos(x, y).diferencas).toEqual([]);
      } finally {
        x.fechar();
        y.fechar();
      }
    } finally {
      rmSync(caso, { recursive: true, force: true });
    }
  });
});

describe('importar depois de o projeto andar (Review Focus 2)', () => {
  test('conflito desmarcado; o resto se aplica; um Ctrl+Z desfaz tudo; reconstruir continua igual', async () => {
    const { pasta, banco } = novoProjeto();
    const ctx = contexto();
    const pilha = new Pilha();
    const valores = ['A', 'C', 'I'] as const;
    const p1 = posicao(banco, C1);
    const doProjeto = valores.find((v) => v !== p1)!;
    const doArquivo = valores.find((v) => v !== p1 && v !== doProjeto)!;
    const estadoNovo = estadoDe(banco, C2) === 'analisar' ? 'analisado' : 'analisar';
    // exportação: a marca é o último evento agora
    const marca = lerMarca(banco);
    // o projeto anda: C1 muda de posição
    aplicarLote(banco, { descricao: 'Depois da exportação', operacoes: [{ tipo: 'posicao.mudar', alvo: C1, valor: doProjeto }] }, ctx);
    // a análise: a cópia instantânea, a base montada na marca e a comparação com o arquivo
    const pastaTrabalho = mkdtempSync(join(tmpdir(), 'sis-importar-rf2-'));
    try {
      const copiaViva = join(pastaTrabalho, 'copia.sqlite');
      copiaInstantanea(banco, copiaViva);
      const bases = lerBaseEAtual({ pastaProjeto: pasta, copiaViva, marca, destinoBase: join(pastaTrabalho, 'base.sqlite') });
      if ('recusa' in bases) throw new Error(bases.recusa);
      const cmp = compararTresVias(
        bases.base,
        pronto(banco, arquivo({ vista: false, comentarios: [{ alvo: C1, onde: 'Comentários, linha 2', posicao: doArquivo }, { alvo: C2, onde: 'Comentários, linha 3', estado: estadoNovo }] })),
        bases.atual,
      );
      expect(cmp.itens.map((i) => [i.id, i.situacao, i.marcado])).toEqual([
        ['L:C0001:posicao', 'conflito', false],
        ['L:C0002:estado', 'muda', true],
      ]);
      const a: AnaliseGuardada = { formato: 'xlsx', arquivo: 'planilha.xlsx', sha256: SHA, marca, eventoAtual: bases.eventoAtual, hashAtual: bases.hashAtual, ...cmp };
      const marcados = new Set(a.itens.filter((i) => i.marcado).map((i) => i.id));
      const r = await aplicarImportacao(banco, a, marcados, ctx, opcoes());
      if ('recusa' in r) throw new Error(r.recusa);
      pilha.registrar(r.lote, r.descricao, banco);
      expect([posicao(banco, C1), estadoDe(banco, C2)]).toEqual([doProjeto, estadoNovo]);
      expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
      const d = pilha.desfazer(banco, ctx);
      if ('recusado' in d) throw new Error(d.motivo);
      expect(estadoDe(banco, C2)).not.toBe(estadoNovo);
      expect(posicao(banco, C1)).toBe(doProjeto);
      expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
    } finally {
      rmSync(pastaTrabalho, { recursive: true, force: true });
    }
  });
});

describe('comporLote: registro, depois e motivoDe (contrato 3.1 e 2.9) [I3]', () => {
  const ctx = (): Contexto => contexto();

  test('só eventos de registro: nada é gravado (lote 0)', () => {
    const { banco } = novoProjeto();
    const antes = ultimoEvento(banco);
    const r = comporLote(banco, { descricao: 'x', operacoes: [{ tipo: 'posicao.mudar', alvo: C1, valor: posicao(banco, C1) as 'A' }] }, ctx(), {
      admin: 'exigir',
      registro: (emitir) => emitir('importacao.aplicar', 'arquivo:x', {}, {}),
    });
    expect(r.lote).toBe(0);
    expect(ultimoEvento(banco)).toBe(antes);
  });

  test('depois: o id da aplicação nova por índice de operação e as operações que geraram evento; sem eventos de dados, emitir lança', () => {
    const { banco } = novoProjeto();
    const cod = codigoAtivo(banco);
    let visto: { novas: [number, number][]; com: number[] } | null = null;
    const r = comporLote(
      banco,
      {
        descricao: 'x',
        operacoes: [
          { tipo: 'posicao.mudar', alvo: C1, valor: posicao(banco, C1) as 'A' }, // já está: pulada
          { tipo: 'codigo.adicionar', alvo: C2, codigo: cod, citacao: 'nova', fonte: 'especialista', camada: 'literal' },
        ],
      },
      ctx(),
      {
        admin: 'exigir',
        motivoDe: (i) => `motivo ${i}`,
        depois: (emitir, novas, com) => {
          visto = { novas: [...novas], com: [...com] };
          emitir('qdpx.guid', 'qdpx:usuario:alguém', null, GUID_A, 'do depois');
        },
      },
    );
    const nova = um<{ id: number }>(banco, "SELECT id FROM aplicacao WHERE citacao = 'nova'").id;
    expect(visto).toEqual({ novas: [[1, nova]], com: [1] });
    expect(eventosDoLote(banco, r.lote).map((e) => [e.tipo, e.motivo])).toEqual([
      ['codigo.adicionar', 'motivo 1'],
      ['qdpx.guid', 'do depois'],
    ]);
    let lancou = false;
    const r2 = comporLote(banco, { descricao: 'y', operacoes: [{ tipo: 'posicao.mudar', alvo: C1, valor: posicao(banco, C1) as 'A' }] }, ctx(), {
      admin: 'exigir',
      depois: (emitir, _novas, com) => {
        expect(com.size).toBe(0);
        try {
          emitir('qdpx.guid', 'qdpx:usuario:outro', null, GUID_B);
        } catch {
          lancou = true;
        }
      },
    });
    expect([r2.lote, lancou, guidDe(banco, 'usuario', 'outro')]).toEqual([0, true, null]);
  });
});

describe('entrada de importar.aplicar (contrato 4)', () => {
  test('idAnalise e os ids escolhidos, sem repetição; zod estrito', () => {
    expect(EntradaAplicarZ.safeParse({ idAnalise: 'a1', escolhidos: ['x', 'y'] }).success).toBe(true);
    expect(EntradaAplicarZ.safeParse({ idAnalise: 'a1', escolhidos: [] }).success).toBe(true);
    expect(EntradaAplicarZ.safeParse({ idAnalise: 'a1', escolhidos: ['x', 'x'] }).success).toBe(false);
    expect(EntradaAplicarZ.safeParse({ idAnalise: '', escolhidos: ['x'] }).success).toBe(false);
    expect(EntradaAplicarZ.safeParse({ idAnalise: 'a1', escolhidos: ['x'], mais: 1 }).success).toBe(false);
    expect(EntradaAplicarZ.safeParse({ idAnalise: 'a1', escolhidos: [7] }).success).toBe(false);
    // mais de 5.000 ids passam aqui: a recusa com a frase do teto é de aplicarImportacao
    expect(EntradaAplicarZ.safeParse({ idAnalise: 'a1', escolhidos: Array.from({ length: 5_001 }, (_, i) => `i${i}`) }).success).toBe(true);
  });
});
