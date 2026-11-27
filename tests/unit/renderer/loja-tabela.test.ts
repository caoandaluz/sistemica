import { beforeEach, describe, expect, it } from 'vitest';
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
