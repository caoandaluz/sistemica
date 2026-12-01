import { beforeEach, describe, expect, it } from 'vitest';
import type { LinhaTabela } from '../../../src/compartilhado/tipos';
import { definirApi } from '../../../src/renderer/api';
import { criarApiSimulada } from '../../../src/renderer/api-simulada';
import {
  alternarSelecao,
  alternarSelecaoDaVista,
  atualizarVista,
  carregarTabela,
  linhaDoAlvo,
  lojaTabela,
  mudarCongeladas,
  mudarFiltro,
  mudarOrdem,
  reiniciarTabela,
  substituirLinhas,
} from '../../../src/renderer/tabela/lojaTabela';
import { COLUNAS_PADRAO } from '../../../src/renderer/tabela/colunas';
import { linha } from './linhas-teste';

beforeEach(() => {
  reiniciarTabela();
  definirApi(null);
});

const ids = () => lojaTabela.obter().vista.map((a) => `${a.video}:${a.id}`);

describe('lojaTabela', () => {
  it('padrão: Tipo, Autor, Data e Curtidas escondidas', () => {
    const { colunasVisiveis } = lojaTabela.obter();
    for (const c of ['tipo', 'autor', 'data', 'curtidas'] as const) expect(colunasVisiveis).not.toContain(c);
    expect(colunasVisiveis).toEqual(COLUNAS_PADRAO);
    expect(colunasVisiveis).toContain('id');
  });

  it('carrega as 48 linhas simuladas e a vista segue a ordem original', async () => {
    definirApi(criarApiSimulada());
    await carregarTabela('p:0');
    const s = lojaTabela.obter();
    expect(s.carregado).toBe(true);
    expect(s.linhas).toHaveLength(48);
    expect(s.vista).toHaveLength(48);
    expect(s.codigos.size).toBeGreaterThan(0);
  });

  it('carregar a mesma versão duas vezes não refiltra nem reclassifica (E2: voltar à aba)', async () => {
    const a = criarApiSimulada();
    let chamadas = 0;
    const obter = a.tabela!.obter;
    a.tabela!.obter = async () => {
      chamadas++;
      return obter();
    };
    definirApi(a);
    await carregarTabela('p:0');
    mudarFiltro({ modo: 'e', condicoes: [{ coluna: 'estado', tipo: 'valores', valores: ['analisar'] }] });
    const antes = ids();
    // uma edição tira a primeira linha do filtro, mas ela deve continuar na vista
    const primeira = lojaTabela.obter().linhas.find((l) => l.estado === 'analisar')!;
    substituirLinhas([{ ...primeira, estado: 'confiavel' }]);
    await carregarTabela('p:0'); // voltar à aba
    expect(chamadas).toBe(1);
    expect(ids()).toEqual(antes);
    await carregarTabela('p:1'); // "Atualizar"
    expect(chamadas).toBe(2);
  });

  it('sem API, falha com aviso na tela em vez de quebrar', async () => {
    await carregarTabela('p:0');
    expect(lojaTabela.obter().falhou).toBe(true);
  });

  it('principal sem projeto aberto ({ erro: "sem-projeto" }): falha, sem guardar a resposta como linhas nem dar a chave por carregada', async () => {
    const a = criarApiSimulada();
    a.tabela!.obter = async () => ({ erro: 'sem-projeto' });
    definirApi(a);
    await carregarTabela('p:0');
    const s = lojaTabela.obter();
    expect(s.falhou).toBe(true);
    expect(s.linhas).toEqual([]);
    expect(s.cargaDe).not.toBe('p:0');
    // a próxima tentativa com o projeto aberto carrega
    definirApi(criarApiSimulada());
    await carregarTabela('p:0');
    expect(lojaTabela.obter().linhas).toHaveLength(48);
  });

  it('pedidos da mesma chave ao mesmo tempo fazem uma busca só (linhas e livro)', async () => {
    const a = criarApiSimulada();
    const n = { tabela: 0, livro: 0 };
    const obter = a.tabela!.obter;
    const livro = a.livro!.obter;
    a.tabela = { ...a.tabela!, obter: () => (n.tabela++, obter()) };
    a.livro = { ...a.livro!, obter: () => (n.livro++, livro()) };
    definirApi(a);
    const p1 = carregarTabela('p:0');
    const p2 = carregarTabela('p:0');
    expect(p2).toBe(p1);
    await Promise.all([p1, p2, carregarTabela('p:0')]);
    expect(n).toEqual({ tabela: 1, livro: 1 });
    expect(lojaTabela.obter().cargaDe).toBe('p:0');
    // depois de carregada, a mesma chave não busca de novo; outra chave busca
    await carregarTabela('p:0');
    await carregarTabela('p:1');
    expect(n).toEqual({ tabela: 2, livro: 2 });
  });

  it('a resposta de uma chave que já não é a última pedida é descartada', async () => {
    const a = criarApiSimulada();
    const obter = a.tabela!.obter;
    let soltar!: () => void;
    const lenta = new Promise<void>((r) => (soltar = r));
    let chamada = 0;
    a.tabela = { ...a.tabela!, obter: async () => (++chamada === 1 ? (await lenta, [linha({ video: 'L', id: 'VELHA' })]) : obter()) };
    definirApi(a);
    const velha = carregarTabela('p:0');
    await carregarTabela('p:1');
    soltar();
    await velha;
    expect(lojaTabela.obter().cargaDe).toBe('p:1');
    expect(lojaTabela.obter().linhas).toHaveLength(48);
  });

  it('mudarFiltro e mudarOrdem refazem a vista na hora', () => {
    lojaTabela.definir({
      linhas: [linha({ id: 'a', estado: 'analisar', curtidas: 1 }), linha({ id: 'b', estado: 'confiavel', curtidas: 9 }), linha({ id: 'c', estado: 'analisar', curtidas: 5 })],
    });
    atualizarVista();
    mudarFiltro({ modo: 'e', condicoes: [{ coluna: 'estado', tipo: 'valores', valores: ['analisar'] }] });
    expect(ids()).toEqual(['E:a', 'E:c']);
    mudarOrdem([{ coluna: 'curtidas', sentido: 'desc' }]);
    expect(ids()).toEqual(['E:c', 'E:a']);
  });

  it('substituirLinhas troca a linha sem refiltrar nem reclassificar (E2); atualizarVista reaplica', () => {
    lojaTabela.definir({ linhas: [linha({ id: 'a', estado: 'analisar' }), linha({ id: 'b', estado: 'analisar' }), linha({ id: 'c', estado: 'confiavel' })] });
    mudarFiltro({ modo: 'e', condicoes: [{ coluna: 'estado', tipo: 'valores', valores: ['analisar'] }] });
    expect(ids()).toEqual(['E:a', 'E:b']);

    // a edição tira "a" do filtro, mas ela continua na vista
    substituirLinhas([linha({ id: 'a', estado: 'confiavel' })]);
    expect(ids()).toEqual(['E:a', 'E:b']);
    expect(linhaDoAlvo(lojaTabela.obter().linhas, { video: 'E', id: 'a' })?.estado).toBe('confiavel');
    expect(lojaTabela.obter().linhas).toHaveLength(3);

    atualizarVista();
    expect(ids()).toEqual(['E:b']);
  });

  it('substituirLinhas ignora alvos que não existem', () => {
    lojaTabela.definir({ linhas: [linha({ id: 'a' })] });
    substituirLinhas([linha({ id: 'zzz', texto: 'novo' })]);
    expect(lojaTabela.obter().linhas.map((l) => l.id)).toEqual(['a']);
  });

  it('a mesma id em vídeos diferentes são linhas diferentes', () => {
    lojaTabela.definir({ linhas: [linha({ id: 'C0010', video: 'L', texto: 'laje' }), linha({ id: 'C0010', video: 'E', texto: 'eduardo' })] });
    substituirLinhas([linha({ id: 'C0010', video: 'E', texto: 'editado' })]);
    const ls = lojaTabela.obter().linhas;
    expect(ls.map((l) => l.texto)).toEqual(['laje', 'editado']);
  });

  it('seleção: alternar uma linha e a vista toda; some ao sair das linhas', () => {
    lojaTabela.definir({ linhas: [linha({ id: 'a' }), linha({ id: 'b' })] });
    atualizarVista();
    alternarSelecao({ video: 'E', id: 'a' });
    expect([...lojaTabela.obter().selecionados]).toEqual(['E:a']);
    alternarSelecaoDaVista();
    expect(lojaTabela.obter().selecionados.size).toBe(2);
    alternarSelecaoDaVista();
    expect(lojaTabela.obter().selecionados.size).toBe(0);
    alternarSelecao({ video: 'E', id: 'b' });
    lojaTabela.definir({ linhas: [linha({ id: 'a' })] });
    atualizarVista();
    expect(lojaTabela.obter().selecionados.size).toBe(0);
  });

  it('congeladas fica entre 0 e 3', () => {
    mudarCongeladas(7);
    expect(lojaTabela.obter().congeladas).toBe(3);
    mudarCongeladas(-2);
    expect(lojaTabela.obter().congeladas).toBe(0);
  });
});

describe('abrir um projeto zera a Tabela mestre', () => {
  it('a mesma chave depois de reabrir busca as linhas de novo (restauração guiada); filtro, ordem e seleção saem, as colunas ficam', async () => {
    const { abrirProjeto } = await import('../../../src/renderer/estado/app');
    const a = criarApiSimulada();
    let estado: 'nao_revisado' | 'analisar' = 'nao_revisado';
    let buscas = 0;
    const obter = a.tabela!.obter;
    a.tabela = { ...a.tabela!, obter: async () => (buscas++, ((await obter()) as LinhaTabela[]).map((l, i) => (i === 0 ? { ...l, estado } : l))) };
    definirApi(a);
    await carregarTabela('teste:0');
    expect(lojaTabela.obter().linhas[0]!.estado).toBe('nao_revisado');
    mudarFiltro({ modo: 'e', condicoes: [{ coluna: 'texto', tipo: 'contem', texto: 'x' }] });
    mudarOrdem([{ coluna: 'id', sentido: 'desc' }]);
    alternarSelecao({ video: 'L', id: 'C0001' });
    mudarCongeladas(2);
    // o banco mudou por fora da tela (restauração guiada) e o projeto foi aberto de novo
    estado = 'analisar';
    expect(await abrirProjeto('teste')).toBeNull();
    const s = lojaTabela.obter();
    expect(s).toMatchObject({ linhas: [], cargaDe: null, carregado: false, falhou: false, ordem: [], vista: [] });
    expect(s.filtro.condicoes).toEqual([]);
    expect(s.selecionados.size).toBe(0);
    expect(s.congeladas).toBe(2);
    await carregarTabela('teste:0');
    expect(buscas).toBe(2);
    expect(lojaTabela.obter().linhas[0]!.estado).toBe('analisar');
  });

  it('uma carga em andamento do projeto anterior não é reaproveitada nem gravada depois de reabrir', async () => {
    const { abrirProjeto } = await import('../../../src/renderer/estado/app');
    const a = criarApiSimulada();
    const obter = a.tabela!.obter;
    let soltar!: () => void;
    const lenta = new Promise<void>((r) => (soltar = r));
    let chamada = 0;
    a.tabela = { ...a.tabela!, obter: async () => (++chamada === 1 ? (await lenta, [linha({ video: 'L', id: 'VELHA' })]) : obter()) };
    definirApi(a);
    const velha = carregarTabela('teste:0');
    expect(await abrirProjeto('teste')).toBeNull();
    const nova = carregarTabela('teste:0');
    expect(nova).not.toBe(velha);
    await nova;
    soltar();
    await velha;
    expect(lojaTabela.obter().linhas).toHaveLength(48);
    expect(lojaTabela.obter().linhas.some((l) => l.id === 'VELHA')).toBe(false);
  });
});
