import { beforeEach, describe, expect, it } from 'vitest';
import type { AnaliseImportacao, ItemImportacao, Progresso, ResultadoLote } from '../../../src/compartilhado/tipos';
import type { ApiSistemica } from '../../../src/preload/api';
import { definirApi } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import { aoDescarregar } from '../../../src/renderer/casca/descargaAoFechar';
import { lojaApp } from '../../../src/renderer/estado/app';
import { lojaTarefa } from '../../../src/renderer/estado/historicoTarefa';
import {
  alternar,
  alternarEm,
  analisar,
  analiseDesatualizada,
  descricaoDoItem,
  desmarcarTodos,
  aplicarEscolhidos,
  descartarAnalise,
  escolhidosIniciais,
  linhasDaLista,
  lojaImportacao,
  marcarSemConflito,
  marcarSemConflitoEm,
  motivoDaDesmarcacao,
  resumoDaAnalise,
  TETO_OPERACOES,
  veioDesmarcada,
} from '../../../src/renderer/importar/lojaImportacao';

const item = (id: string, p: Partial<ItemImportacao> = {}): ItemImportacao => ({
  id, alvo: { video: 'L', id: 'C0001' }, codigo: null, tipo: 'posicao.mudar', situacao: 'muda', base: 'Alinhado', arquivo: 'Contrário', atual: 'Alinhado',
  marcado: (p.situacao ?? 'muda') === 'muda', dependeDe: [], ...p,
});

/** Um código novo (`codigo.criar`) e duas aplicações dele, mais uma mudança solta e um conflito. */
const ITENS: ItemImportacao[] = [
  item('cod:ATLAS-1', { alvo: null, codigo: 'ATLAS-1', tipo: 'codigo.criar', base: '', arquivo: 'Código novo', atual: '' }),
  item('L:C0001:ap1', { tipo: 'codigo.adicionar', codigo: 'ATLAS-1', dependeDe: ['cod:ATLAS-1'] }),
  item('E:C0002:ap2', { alvo: { video: 'E', id: 'C0002' }, tipo: 'codigo.adicionar', codigo: 'ATLAS-1', dependeDe: ['cod:ATLAS-1'] }),
  item('L:C0003:posicao', { alvo: { video: 'L', id: 'C0003' } }),
  item('L:C0001:estado', { tipo: 'estado.mudar', situacao: 'conflito', marcado: false, base: 'Não revisado', arquivo: 'Confiável', atual: 'Analisar' }),
];

const analiseCom = (itens: ItemImportacao[], p: Partial<AnaliseImportacao> = {}): AnaliseImportacao => ({
  idAnalise: 'a1', formato: 'xlsx', arquivo: 'planilha.xlsx', sha256: 'x'.repeat(64), marca: { idProjeto: 'p', ultimoEvento: 3, hashUltimoEvento: 'h' },
  eventoAtual: 4, hashAtual: 'h4', itens, avisos: [], erros: [], ...p,
});

const PILHA = { desfazer: null, refazer: null, ultimoLoteEm: null };

describe('escolha dos itens (dependências, conflitos, teto)', () => {
  it('conflitos começam desmarcados; as mudanças sem conflito, marcadas', () => {
    expect([...escolhidosIniciais(ITENS)].sort()).toEqual(['E:C0002:ap2', 'L:C0001:ap1', 'L:C0003:posicao', 'cod:ATLAS-1']);
  });

  it('uma mudança que depende de um conflito começa desmarcada (a escolha nunca fica sem a dependência)', () => {
    const itens = [item('cod:X', { alvo: null, tipo: 'codigo.criar', situacao: 'conflito', marcado: false }), item('ap', { tipo: 'codigo.adicionar', dependeDe: ['cod:X'] })];
    expect([...escolhidosIniciais(itens)]).toEqual([]);
  });

  it('marcar a aplicação de um código novo marca junto o codigo.criar', () => {
    const r = alternarEm(ITENS, new Set(), 'L:C0001:ap1');
    expect([...r].sort()).toEqual(['L:C0001:ap1', 'cod:ATLAS-1']);
  });

  it('desmarcar o codigo.criar desmarca junto as aplicações que dependem dele', () => {
    const r = alternarEm(ITENS, escolhidosIniciais(ITENS), 'cod:ATLAS-1');
    expect([...r]).toEqual(['L:C0003:posicao']);
  });

  it('desmarcar uma aplicação não mexe no código nem na outra aplicação', () => {
    const r = alternarEm(ITENS, escolhidosIniciais(ITENS), 'L:C0001:ap1');
    expect([...r].sort()).toEqual(['E:C0002:ap2', 'L:C0003:posicao', 'cod:ATLAS-1']);
  });

  it('dependências encadeadas valem nos dois sentidos', () => {
    const itens = [item('a'), item('b', { dependeDe: ['a'] }), item('c', { dependeDe: ['b'] })];
    expect([...alternarEm(itens, new Set(), 'c')].sort()).toEqual(['a', 'b', 'c']);
    expect([...alternarEm(itens, new Set(['a', 'b', 'c']), 'a')]).toEqual([]);
  });

  it('id desconhecido não muda nada', () => {
    const antes = new Set(['L:C0003:posicao']);
    expect(alternarEm(ITENS, antes, 'nao-existe')).toEqual(antes);
  });

  it('"Marcar todos os sem conflito" marca as mudanças (com as dependências) e deixa os conflitos', () => {
    const r = marcarSemConflitoEm(ITENS, new Set(['L:C0001:estado']));
    expect([...r].sort()).toEqual(['E:C0002:ap2', 'L:C0001:ap1', 'L:C0001:estado', 'L:C0003:posicao', 'cod:ATLAS-1']);
    expect(marcarSemConflitoEm(ITENS, new Set()).has('L:C0001:estado')).toBe(false);
  });

  it('"Marcar todos os sem conflito" não marca a mudança que o principal mandou desmarcada (nem a puxa como dependência)', () => {
    const itens = [
      item('L:C0001:posicao'),
      // xlsx sem Texto original, retiradas demais ou pai de supercategoria fora do arquivo: muda, mas desmarcada
      item('L:C0002:retirada', { alvo: { video: 'L', id: 'C0002' }, tipo: 'codigo.remover', marcado: false }),
      item('cod:Y', { alvo: null, tipo: 'codigo.criar', marcado: false }),
      item('L:C0003:ap', { alvo: { video: 'L', id: 'C0003' }, tipo: 'codigo.adicionar', dependeDe: ['cod:Y'] }),
    ];
    expect([...escolhidosIniciais(itens)]).toEqual(['L:C0001:posicao']);
    expect([...marcarSemConflitoEm(itens, escolhidosIniciais(itens))]).toEqual(['L:C0001:posicao']);
    // marcada à mão, uma a uma, ela fica (o botão não desmarca nada)
    const aMao = alternarEm(itens, new Set(), 'L:C0002:retirada');
    expect([...marcarSemConflitoEm(itens, aMao)].sort()).toEqual(['L:C0001:posicao', 'L:C0002:retirada']);
    // com a dependência marcada à mão, a aplicação que depende dela entra
    expect([...marcarSemConflitoEm(itens, new Set(['cod:Y']))].sort()).toEqual(['L:C0001:posicao', 'L:C0003:ap', 'cod:Y']);
  });

  it('veio desmarcada: só a mudança (sem conflito) que o principal mandou com marcado: false', () => {
    expect(veioDesmarcada(item('a', { marcado: false }))).toBe(true);
    expect(veioDesmarcada(item('b'))).toBe(false);
    expect(veioDesmarcada(item('c', { situacao: 'conflito', marcado: false }))).toBe(false);
  });

  it('o motivo da desmarcação vem dos avisos do principal que dizem "desmarcad", só a frase, sem os rótulos', () => {
    const avisos = [
      'Linhas de Comentários sem a coluna Texto original para conferir; as mudanças vêm desmarcadas (3): Laje C0001, Laje C0002, Eduardo C0003.',
      'Retiradas demais para uma volta do ATLAS.ti (mais de 20 e de 10% das codificações exportadas nos documentos que conferem); todas vêm desmarcadas: confira antes de aplicar (1): 30 de 40 codificações.',
      'Códigos novos que já existiam no projeto com o mesmo nome; nada muda (1): X.',
    ];
    const campo = item('a', { marcado: false });
    const retirada = item('b', { tipo: 'codigo.remover', marcado: false });
    expect(motivoDaDesmarcacao(campo, avisos)).toBe('Linhas de Comentários sem a coluna Texto original para conferir; as mudanças vêm desmarcadas.');
    expect(motivoDaDesmarcacao(retirada, avisos)).toBe(
      'Retiradas demais para uma volta do ATLAS.ti (mais de 20 e de 10% das codificações exportadas nos documentos que conferem); todas vêm desmarcadas: confira antes de aplicar.',
    );
    // sem aviso que explique, ou item que não veio desmarcado: sem motivo
    expect(motivoDaDesmarcacao(retirada, [avisos[0]!, avisos[2]!])).toBeNull();
    expect(motivoDaDesmarcacao(item('c'), avisos)).toBeNull();
  });

  it('o resumo conta itens, conflitos, comentários, códigos e operações escolhidas', () => {
    const a = analiseCom(ITENS, { avisos: ['aviso 1'], erros: ['erro 1', 'erro 2'] });
    expect(resumoDaAnalise(a, escolhidosIniciais(ITENS))).toEqual({
      itens: 5, muda: 4, conflitos: 1, comentarios: 3, codigos: 1, escolhidos: 4, avisos: 1, erros: 2, passaDoTeto: false,
    });
  });

  it('acima de 5.000 operações escolhidas, o resumo diz que passa do teto', () => {
    const muitos = Array.from({ length: TETO_OPERACOES + 1 }, (_, i) => item(`i${i}`, { alvo: { video: 'L', id: `C${String(i).padStart(4, '0')}` } }));
    const a = analiseCom(muitos);
    const todos = escolhidosIniciais(muitos);
    expect(resumoDaAnalise(a, todos)).toMatchObject({ escolhidos: 5_001, passaDoTeto: true });
    todos.delete('i0');
    expect(resumoDaAnalise(a, todos)).toMatchObject({ escolhidos: 5_000, passaDoTeto: false });
  });
});

describe('descrição acessível do item (o que a caixa anuncia além do nome)', () => {
  it('conflito: o selo e os três valores, com o vazio dito como vazio', () => {
    const it_ = item('x', { situacao: 'conflito', base: 'Não revisado', arquivo: 'Confiável', atual: '' });
    expect(descricaoDoItem(it_)).toBe('Conflito: o projeto também mudou. Na exportação: Não revisado. No arquivo: Confiável. Agora: vazio.');
  });

  it('sem conflito, só os três valores; valor longo cortado por grafema, sem partir emoji', () => {
    const longo = `${'a'.repeat(299)}👍🏽${'b'.repeat(9_000)}`;
    const d = descricaoDoItem(item('y', { base: '', arquivo: longo, atual: '' }));
    expect(d.startsWith('Na exportação: vazio. No arquivo: ')).toBe(true);
    expect(d).toContain(`${'a'.repeat(299)}👍🏽…`);
    expect(d).not.toContain('b');
    expect(d.endsWith('Agora: vazio.')).toBe(true);
  });
});

describe('linhas da lista de diferenças', () => {

  it('agrupada: os códigos primeiro, depois um grupo por comentário, na ordem da análise', () => {
    const l = linhasDaLista(analiseCom(ITENS), 'todos', true);
    expect(l.map((x) => (x.tipo === 'grupo' ? `g:${x.chave}:${x.n}` : x.item.id))).toEqual([
      'g:codigos:1', 'cod:ATLAS-1',
      'g:L:C0001:2', 'L:C0001:ap1', 'L:C0001:estado',
      'g:E:C0002:1', 'E:C0002:ap2',
      'g:L:C0003:1', 'L:C0003:posicao',
    ]);
  });

  it('filtro de conflitos mostra só os conflitos; sem agrupar, não há cabeçalhos', () => {
    const l = linhasDaLista(analiseCom(ITENS), 'conflitos', false);
    expect(l.map((x) => (x.tipo === 'item' ? x.item.id : 'grupo'))).toEqual(['L:C0001:estado']);
  });

  it('filtro de erros não lista itens (os erros aparecem à parte)', () => {
    expect(linhasDaLista(analiseCom(ITENS), 'erros', true)).toEqual([]);
  });
});

type Importar = ApiSistemica['importar'];

function preparar(importar: Partial<Importar>) {
  const a = criarApiSimulada();
  let ouvinte: ((p: Progresso) => void) | null = null;
  const x = a as unknown as { importar: Partial<Importar>; tarefa: unknown };
  x.importar = { descartar: async () => ({ ok: true as const }), ...importar };
  x.tarefa = {
    aoProgresso: (fn: (p: Progresso) => void) => {
      ouvinte = fn;
      return () => (ouvinte = null);
    },
    cancelar: async () => ({ ok: true }),
  };
  definirApi(a);
  lojaApp.definir({ projeto: { idProjeto: 'teste', somenteLeitura: false, videoDisponivel: { L: true, E: true } }, pilha: PILHA, aviso: null });
  lojaImportacao.definir({ analise: null, escolhidos: new Set(), filtro: 'todos', agrupada: true, fase: 'nenhuma', mensagem: null, resultado: null, pilhaDaAnalise: null });
  return { enviar: (p: Progresso) => ouvinte?.(p) };
}

describe('analisar, aplicar e descartar', () => {
  beforeEach(() => void preparar({}));

  it('analisar descarrega as edições pendentes antes de pedir a análise, mostra o progresso e guarda a escolha inicial', async () => {
    const ordem: string[] = [];
    const tirar = aoDescarregar(async () => void ordem.push('descarga'));
    let enviar: (p: Progresso) => void = () => undefined;
    const ctx = preparar({
      analisar: async ({ formato }) => {
        ordem.push(`analisar:${formato}`);
        enviar({ id: 't1', rotulo: 'Analisando a planilha', feito: 0, total: null });
        expect(lojaTarefa.obter().ativa).toMatchObject({ id: 't1', rotulo: 'Analisando a planilha' });
        expect(lojaImportacao.obter().fase).toBe('analisando');
        return analiseCom(ITENS);
      },
    });
    enviar = ctx.enviar;
    try {
      await analisar('xlsx');
    } finally {
      tirar();
    }
    expect(ordem).toEqual(['descarga', 'analisar:xlsx']);
    const e = lojaImportacao.obter();
    expect(e.fase).toBe('pronta');
    expect(e.analise?.idAnalise).toBe('a1');
    expect([...e.escolhidos].sort()).toEqual(['E:C0002:ap2', 'L:C0001:ap1', 'L:C0003:posicao', 'cod:ATLAS-1']);
    expect(lojaTarefa.obter().ativa).toBeNull();
  });

  it('o progresso da análise do QDPX também aparece (qualquer rótulo "Analisando…")', async () => {
    let enviar: (p: Progresso) => void = () => undefined;
    const ctx = preparar({
      analisar: async () => {
        enviar({ id: 'q1', rotulo: 'Analisando o QDPX', feito: 0, total: null });
        expect(lojaTarefa.obter().ativa).toMatchObject({ id: 'q1', rotulo: 'Analisando o QDPX' });
        return analiseCom([], { formato: 'qdpx' });
      },
    });
    enviar = ctx.enviar;
    await analisar('qdpx');
    expect(lojaImportacao.obter().fase).toBe('pronta');
  });

  it('recusa da análise (o QDPX que o principal ainda não aceita, a marca) mostra o motivo e não guarda análise', async () => {
    preparar({ analisar: async () => ({ recusado: true as const, motivo: 'O QDPX ainda não pode ser importado.', pilha: PILHA }) });
    await analisar('qdpx');
    expect(lojaImportacao.obter()).toMatchObject({ fase: 'nenhuma', analise: null, mensagem: 'O QDPX ainda não pode ser importado.' });
  });

  it('análise cancelada (no diálogo ou no progresso): nada importado', async () => {
    preparar({ analisar: async () => ({ erro: 'cancelado' as const }) });
    await analisar('xlsx');
    expect(lojaImportacao.obter()).toMatchObject({ fase: 'nenhuma', analise: null, mensagem: 'Análise cancelada. Nada foi importado.' });
  });

  it('a análise nova troca a anterior e a escolha', async () => {
    preparar({ analisar: async () => analiseCom([item('x')], { idAnalise: 'a2' }) });
    lojaImportacao.definir({ analise: analiseCom(ITENS), escolhidos: new Set(['L:C0003:posicao']), fase: 'pronta' });
    await analisar('xlsx');
    expect(lojaImportacao.obter().analise?.idAnalise).toBe('a2');
    expect([...lojaImportacao.obter().escolhidos]).toEqual(['x']);
  });

  it('alternar e "marcar sem conflito" mexem na escolha guardada', () => {
    lojaImportacao.definir({ analise: analiseCom(ITENS), escolhidos: new Set(), fase: 'pronta' });
    alternar('E:C0002:ap2');
    expect([...lojaImportacao.obter().escolhidos].sort()).toEqual(['E:C0002:ap2', 'cod:ATLAS-1']);
    marcarSemConflito();
    expect(lojaImportacao.obter().escolhidos.size).toBe(4);
  });

  it('aplicar manda os escolhidos na ordem da análise e, gravado, apaga a análise e guarda o resultado', async () => {
    const pedidos: { idAnalise: string; escolhidos: string[] }[] = [];
    const resultado: ResultadoLote = { lote: 9, avisos: ['Mudanças que já estavam como o arquivo pede: Laje C0003.'], alvos: [{ video: 'L', id: 'C0003' }], pilha: { ...PILHA, desfazer: 'Importação da planilha (planilha.xlsx)' }, mudou: ['livro'] };
    preparar({ aplicar: async (p) => (pedidos.push(p), resultado) });
    lojaImportacao.definir({ analise: analiseCom(ITENS), escolhidos: new Set(['L:C0003:posicao', 'cod:ATLAS-1', 'L:C0001:ap1']), fase: 'pronta' });
    await aplicarEscolhidos();
    expect(pedidos).toEqual([{ idAnalise: 'a1', escolhidos: ['cod:ATLAS-1', 'L:C0001:ap1', 'L:C0003:posicao'] }]);
    expect(lojaImportacao.obter()).toMatchObject({ fase: 'aplicada', analise: null, resultado: { lote: 9, avisos: resultado.avisos } });
    expect(lojaApp.obter().pilha.desfazer).toBe('Importação da planilha (planilha.xlsx)');
  });

  it('aplicar com tudo já no estado final (lote 0): a análise sai e o resultado diz que nada mudou', async () => {
    preparar({ aplicar: async () => ({ lote: 0, avisos: ['Mudanças que já estavam como o arquivo pede: Laje C0003.'], alvos: [], pilha: PILHA, mudou: [] }) });
    lojaImportacao.definir({ analise: analiseCom(ITENS), escolhidos: new Set(['L:C0003:posicao']), fase: 'pronta' });
    await aplicarEscolhidos();
    expect(lojaImportacao.obter()).toMatchObject({ fase: 'aplicada', analise: null, resultado: { lote: 0 } });
  });

  it('recusa ao aplicar (projeto mudou depois da análise): fica na tela de diferenças com o motivo', async () => {
    preparar({ aplicar: async () => ({ recusado: true as const, motivo: 'O projeto mudou depois da análise. Analise o arquivo de novo.', pilha: PILHA }) });
    lojaImportacao.definir({ analise: analiseCom(ITENS), escolhidos: new Set(['L:C0003:posicao']), fase: 'pronta' });
    await aplicarEscolhidos();
    expect(lojaImportacao.obter()).toMatchObject({ fase: 'pronta', mensagem: 'O projeto mudou depois da análise. Analise o arquivo de novo.' });
    expect(lojaImportacao.obter().analise?.idAnalise).toBe('a1');
  });

  it('aplicar acima do teto nem chama o principal', async () => {
    let chamou = false;
    preparar({ aplicar: async () => ((chamou = true), { recusado: true as const, motivo: 'x', pilha: PILHA }) });
    const muitos = Array.from({ length: TETO_OPERACOES + 1 }, (_, i) => item(`i${i}`));
    lojaImportacao.definir({ analise: analiseCom(muitos), escolhidos: escolhidosIniciais(muitos), fase: 'pronta' });
    await aplicarEscolhidos();
    expect(chamou).toBe(false);
    expect(lojaImportacao.obter().mensagem).toBe('Escolha no máximo 5.000 mudanças por vez.');
  });

  it('descartar apaga a análise no principal e na tela', async () => {
    const descartados: string[] = [];
    preparar({ descartar: async ({ idAnalise }) => (descartados.push(idAnalise), { ok: true as const }) });
    lojaImportacao.definir({ analise: analiseCom(ITENS), escolhidos: new Set(['x']), fase: 'pronta' });
    await descartarAnalise();
    expect(descartados).toEqual(['a1']);
    expect(lojaImportacao.obter()).toMatchObject({ fase: 'nenhuma', analise: null });
    expect(lojaImportacao.obter().escolhidos.size).toBe(0);
  });

  it('a simulação de desenvolvimento: sem o modo, recusa; com ele, analisa com progresso, um código novo e um conflito, e aplica', async () => {
    const a = criarApiSimulada();
    definirApi(a);
    const progressos: Progresso[] = [];
    const tirar = a.tarefa!.aoProgresso((p) => progressos.push(p));
    expect(await a.importar!.analisar({ formato: 'xlsx' })).toMatchObject({ recusado: true });
    await a.preferencias.mudar({ chave: 'modoAdministrador', valor: true });
    expect(await a.importar!.analisar({ formato: 'qdpx' })).toMatchObject({ recusado: true, motivo: 'A importação do QDPX ainda não está disponível nesta versão.' });
    const r = await a.importar!.analisar({ formato: 'xlsx' });
    tirar();
    if (!('itens' in r)) throw new Error('sem análise');
    expect(progressos[0]).toMatchObject({ rotulo: 'Analisando a planilha', feito: 0, total: null });
    expect(r.itens.some((i) => i.situacao === 'conflito' && !i.marcado)).toBe(true);
    const criar = r.itens.find((i) => i.tipo === 'codigo.criar')!;
    expect(r.itens.some((i) => i.dependeDe.includes(criar.id))).toBe(true);
    const escolhidos = [...escolhidosIniciais(r.itens)];
    expect(await a.importar!.aplicar({ idAnalise: 'outra', escolhidos })).toMatchObject({ recusado: true });
    const feito = await a.importar!.aplicar({ idAnalise: r.idAnalise, escolhidos });
    expect(feito).toMatchObject({ lote: expect.any(Number), pilha: { desfazer: 'Importação da planilha (planilha-simulada.xlsx)' } });
    expect(await a.importar!.aplicar({ idAnalise: r.idAnalise, escolhidos })).toMatchObject({ recusado: true });
    expect(await a.projeto.tamanhoPacote!()).toEqual({ semVideos: expect.any(Number), comVideos: expect.any(Number) });
  });

  it('enquanto aplica, a escolha não muda (caixas, "marcar sem conflito", "desmarcar todos")', () => {
    lojaImportacao.definir({ analise: analiseCom(ITENS), escolhidos: new Set(['L:C0003:posicao']), fase: 'aplicando' });
    alternar('L:C0001:estado');
    marcarSemConflito();
    desmarcarTodos();
    expect([...lojaImportacao.obter().escolhidos]).toEqual(['L:C0003:posicao']);
  });

  it('gravar depois da análise a deixa desatualizada', () => {
    const e = { ...lojaImportacao.obter(), fase: 'pronta' as const, analise: analiseCom(ITENS), pilhaDaAnalise: '||' };
    expect(analiseDesatualizada(e, PILHA)).toBe(false);
    expect(analiseDesatualizada(e, { ...PILHA, desfazer: 'Mudar posição', ultimoLoteEm: '2026-12-01T10:00:00.000Z' })).toBe(true);
  });
});
