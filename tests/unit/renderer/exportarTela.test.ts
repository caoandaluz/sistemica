import { beforeEach, describe, expect, it } from 'vitest';
import type { CodigoInfo, EntradaExportarPlanilha, Progresso } from '../../../src/compartilhado/tipos';
import { definirApi } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import { lojaApp } from '../../../src/renderer/estado/app';
import { lojaTarefa } from '../../../src/renderer/estado/historicoTarefa';
import { descreverVista, entregarResultado, exportarPacote, exportarPlanilha, exportarQdpx, situacaoDaVista } from '../../../src/renderer/importar/exportar';
import { mensagemDoPacote } from '../../../src/renderer/telas/mensagemPacote';
import { lojaTabela } from '../../../src/renderer/tabela/lojaTabela';

const CODIGOS = new Map<string, CodigoInfo>([['APOIO', { id: 'APOIO', nome: 'Apoio à obra' } as CodigoInfo]]);
const a = (id: string) => ({ video: 'L' as const, id });

describe('vista da Tabela mestre para exportar', () => {
  beforeEach(() => lojaTabela.definir({ linhas: [], vista: [], filtro: { modo: 'e', condicoes: [] }, ordem: [], codigos: CODIGOS, carregado: false }));

  it('sem a Tabela carregada, a vista não se exporta e a tela diz por quê', () => {
    expect(situacaoDaVista()).toEqual({ ok: false, motivo: 'Abra a Tabela mestre e filtre os comentários para exportar só a vista.' });
  });

  it('sem filtro nem classificação, a vista é a tabela inteira', () => {
    lojaTabela.definir({ carregado: true, linhas: [{ video: 'L', id: 'C0001' }] as never, vista: [a('C0001')] });
    expect(situacaoDaVista()).toMatchObject({ ok: false, motivo: 'A Tabela mestre está sem filtro e sem classificação: a vista é a tabela inteira.' });
  });

  it('filtro que não deixa nenhum comentário: nada a exportar', () => {
    lojaTabela.definir({ carregado: true, linhas: [{}] as never, vista: [], filtro: { modo: 'e', condicoes: [{ coluna: 'estado', tipo: 'valores', valores: ['analisar'] }] } });
    expect(situacaoDaVista()).toMatchObject({ ok: false, motivo: 'Nenhum comentário passa pelos filtros da Tabela mestre.' });
  });

  it('com filtro: os alvos na ordem da vista e a descrição do filtro e da classificação', () => {
    lojaTabela.definir({
      carregado: true, linhas: [{}, {}, {}] as never, vista: [a('C0003'), a('C0001')],
      filtro: { modo: 'e', condicoes: [{ coluna: 'estado', tipo: 'valores', valores: ['analisar', 'confiavel'] }, { coluna: 'codigos', tipo: 'valores', valores: ['APOIO'] }] },
      ordem: [{ coluna: 'curtidas', sentido: 'desc' }],
    });
    expect(situacaoDaVista()).toEqual({
      ok: true, n: 2, total: 3,
      vista: { alvos: [a('C0003'), a('C0001')], descricao: 'Filtro (todas as condições): Estado = Analisar, Confiável; Códigos = Apoio à obra. Classificada por Curtidas (Z a A).' },
    });
  });

  it('a descrição passa de 1.000 caracteres: cortada com reticências', () => {
    const d = descreverVista({ modo: 'ou', condicoes: [{ coluna: 'comentarioRapido', tipo: 'contem', texto: 'x'.repeat(2_000) }] }, [], CODIGOS);
    expect(d.length).toBe(1_000);
    expect(d.endsWith('…')).toBe(true);
    expect(d.startsWith('Filtro (qualquer condição): Comentário rápido contém "x')).toBe(true);
  });

  it('o corte da descrição é por grafema: um emoji na fronteira não é partido', () => {
    // 'Filtro (qualquer condição): Comentário rápido contém "' tem 54 unidades; o emoji (2 unidades) cai em 998-999
    const prefixo = 'Filtro (qualquer condição): Comentário rápido contém "';
    const texto = `${'x'.repeat(998 - prefixo.length)}😀${'y'.repeat(50)}`;
    const d = descreverVista({ modo: 'ou', condicoes: [{ coluna: 'comentarioRapido', tipo: 'contem', texto }] }, [], CODIGOS);
    expect(d.length).toBeLessThanOrEqual(1_000);
    expect(d.endsWith('…')).toBe(true);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(d)).toBe(false);
  });

  it('mais de 5.000 comentários na vista: não se exporta como vista', () => {
    const vista = Array.from({ length: 5_001 }, (_, i) => a(`C${String(i).padStart(4, '0')}`));
    lojaTabela.definir({ carregado: true, linhas: vista as never, vista, ordem: [{ coluna: 'curtidas', sentido: 'asc' }] });
    expect(situacaoDaVista()).toMatchObject({ ok: false, motivo: 'A vista tem mais de 5.000 comentários: exporte a tabela inteira ou filtre mais.' });
  });
});

describe('exportar pela tela', () => {
  let pedidos: EntradaExportarPlanilha[];
  let progressos: string[];
  beforeEach(() => {
    const api = criarApiSimulada();
    pedidos = [];
    progressos = [];
    api.exportar!.planilha = async (p) => {
      pedidos.push(p);
      progressos.push(lojaTarefa.obter().ativa?.rotulo ?? '');
      return { ok: true };
    };
    definirApi(api);
    lojaApp.definir({ projeto: { idProjeto: 'teste', somenteLeitura: false, videoDisponivel: { L: true, E: true } } });
  });

  it('a tabela inteira em csv com vírgula: só o separador vai junto; a mensagem diz que foi exportada', async () => {
    expect(await exportarPlanilha({ formato: 'csv', separador: ',', soVista: false })).toEqual({ ok: true, texto: 'Tabela mestre exportada.' });
    expect(pedidos).toEqual([{ formato: 'csv', separador: ',' }]);
    expect(progressos).toEqual(['Exportando a tabela mestre']);
  });

  it('o xlsx da vista leva os alvos e a descrição; o separador não vai fora do csv', async () => {
    lojaTabela.definir({ carregado: true, linhas: [{}, {}] as never, vista: [a('C0002')], ordem: [{ coluna: 'curtidas', sentido: 'asc' }], filtro: { modo: 'e', condicoes: [] } });
    await exportarPlanilha({ formato: 'xlsx', separador: ';', soVista: true });
    expect(pedidos).toEqual([{ formato: 'xlsx', vista: { alvos: [a('C0002')], descricao: 'Classificada por Curtidas (A a Z).' } }]);
  });

  it('cancelado (no diálogo ou no progresso) e erro do principal viram a mensagem da tela', async () => {
    const api = criarApiSimulada();
    api.exportar!.qdpx = async () => ({ erro: 'cancelado' });
    api.projeto.exportarPacote = async () => ({ erro: 'Não há espaço livre no disco para o pacote.' });
    definirApi(api);
    expect(await exportarQdpx()).toEqual({ ok: false, texto: 'Exportação cancelada. Nada foi gravado.' });
    expect(await exportarPacote(true)).toEqual({ ok: false, texto: 'Não há espaço livre no disco para o pacote.' });
  });

  it('a simulação mostra o progresso e "Cancelar" termina sem arquivo', async () => {
    const api = criarApiSimulada();
    definirApi(api);
    const vistos: Progresso[] = [];
    const tirar = api.tarefa!.aoProgresso((p) => {
      vistos.push(p);
      if (p.feito === 1) void api.tarefa!.cancelar({ id: p.id });
    });
    expect(await exportarPacote(false)).toEqual({ ok: false, texto: 'Exportação cancelada. Nada foi gravado.' });
    tirar();
    expect(vistos[0]).toMatchObject({ rotulo: 'Exportando o pacote do projeto', feito: 0, total: null });
  });
});

describe('resultado de uma exportação longa', () => {
  it('com a tela montada, vai para a tela; com a tela fechada (outra aba), vira o aviso do programa', () => {
    const recebidos: string[] = [];
    let montada = true;
    const entregar = entregarResultado(() => montada, (r) => recebidos.push(r.texto));
    lojaApp.definir({ aviso: null });
    entregar({ ok: true, texto: 'QDPX exportado.' });
    expect(recebidos).toEqual(['QDPX exportado.']);
    expect(lojaApp.obter().aviso).toBeNull();
    montada = false;
    entregar({ ok: false, texto: 'Exportação cancelada. Nada foi gravado.' });
    expect(recebidos).toEqual(['QDPX exportado.']);
    expect(lojaApp.obter().aviso).toEqual({ texto: 'Exportação cancelada. Nada foi gravado.' });
  });
});

describe('Início: resposta de "Abrir pacote"', () => {

  it('cancelado no diálogo não diz nada; cancelado na conferência mostra o detalhe do principal', () => {
    expect(mensagemDoPacote({ erro: 'cancelado' })).toBeNull();
    expect(mensagemDoPacote({ erro: 'cancelado', detalhe: 'A abertura do pacote foi cancelada. Nada foi instalado.' })).toEqual({
      tipo: 'aviso', texto: 'A abertura do pacote foi cancelada. Nada foi instalado.',
    });
  });

  it('inválido e falha mantêm as mensagens de antes', () => {
    expect(mensagemDoPacote({ erro: 'invalido', detalhe: 'O manifesto não confere.' })).toEqual({ tipo: 'erro', texto: 'Este pacote não pode ser instalado. O manifesto não confere.' });
    expect(mensagemDoPacote({ erro: 'falha' })).toEqual({ tipo: 'erro', texto: 'Não foi possível instalar o pacote. Confira o espaço livre no disco e tente de novo.' });
  });
});
