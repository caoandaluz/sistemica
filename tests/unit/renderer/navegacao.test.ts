import { beforeEach, describe, expect, it } from 'vitest';
import { ir, lojaNavegacao, podeVoltar, reiniciarNavegacao, voltar } from '../../../src/renderer/estado/navegacao';
import { criarLoja } from '../../../src/renderer/estado/loja';
import { alvoEhCampoDeTexto, alvoEmConfirmacao, confirmacaoModalAberta } from '../../../src/renderer/estado/atalhos';

beforeEach(() => reiniciarNavegacao());

describe('navegação', () => {
  it('ir empilha a tela anterior', () => {
    ir({ aba: 'ficha', alvo: { video: 'E', id: 'C0474' } });
    expect(lojaNavegacao.obter().atual).toEqual({ aba: 'ficha', alvo: { video: 'E', id: 'C0474' } });
    expect(lojaNavegacao.obter().anteriores).toHaveLength(1);
    expect(podeVoltar()).toBe(true);
  });

  it('voltar desempilha', () => {
    ir({ aba: 'ficha', alvo: { video: 'E', id: 'C0474' } });
    ir({ aba: 'revisao' });
    voltar();
    expect(lojaNavegacao.obter().atual.aba).toBe('ficha');
    voltar();
    expect(lojaNavegacao.obter().atual.aba).toBe('tabela');
    expect(podeVoltar()).toBe(false);
  });

  it('voltar na primeira tela não faz nada', () => {
    const antes = lojaNavegacao.obter();
    voltar();
    expect(lojaNavegacao.obter()).toEqual(antes);
  });

  it('ir para a mesma aba e o mesmo alvo não empilha de novo', () => {
    ir({ aba: 'ficha', alvo: { video: 'L', id: 'C1' } });
    ir({ aba: 'ficha', alvo: { video: 'L', id: 'C1' } });
    expect(lojaNavegacao.obter().anteriores).toHaveLength(1);
    ir({ aba: 'ficha', alvo: { video: 'L', id: 'C2' } });
    expect(lojaNavegacao.obter().anteriores).toHaveLength(2);
  });

  it('painel da coluna lateral conta como destino próprio', () => {
    ir({ aba: 'tabela', lateral: 'bolhas' });
    expect(lojaNavegacao.obter().anteriores).toHaveLength(1);
    ir({ aba: 'tabela', lateral: 'bolhas' });
    expect(lojaNavegacao.obter().anteriores).toHaveLength(1);
    voltar();
    expect(lojaNavegacao.obter().atual.lateral).toBeUndefined();
  });

  it('o destino pode levar um foco (o ator escolhido no Painel); focos diferentes são destinos diferentes', () => {
    ir({ aba: 'painel', lateral: 'atores', foco: 'Ana' });
    expect(lojaNavegacao.obter().atual.foco).toBe('Ana');
    ir({ aba: 'painel', lateral: 'atores', foco: 'Ana' });
    expect(lojaNavegacao.obter().anteriores).toHaveLength(1);
    ir({ aba: 'painel', lateral: 'atores', foco: 'Bruno' });
    expect(lojaNavegacao.obter().anteriores).toHaveLength(2);
    ir({ aba: 'painel', lateral: 'atores' });
    expect(lojaNavegacao.obter().anteriores).toHaveLength(3);
    expect(lojaNavegacao.obter().atual.foco).toBeUndefined();
  });

  it('limita a pilha de volta', () => {
    for (let i = 0; i < 80; i++) ir({ aba: 'ficha', alvo: { video: 'L', id: `C${i}` } });
    expect(lojaNavegacao.obter().anteriores.length).toBeLessThanOrEqual(50);
  });
});

describe('loja', () => {
  it('definir aceita objeto e função, e avisa quem assinou', () => {
    const l = criarLoja({ a: 1, b: 2 });
    let avisos = 0;
    const sair = l.assinar(() => avisos++);
    l.definir({ a: 5 });
    l.definir((s) => ({ b: s.a + 1 }));
    expect(l.obter()).toEqual({ a: 5, b: 6 });
    expect(avisos).toBe(2);
    sair();
    l.definir({ a: 9 });
    expect(avisos).toBe(2);
  });
});

describe('atalhos', () => {
  const el = (seletores: string[]) => ({ closest: (s: string) => (seletores.some((x) => s.includes(x)) ? {} : null) });
  it('ignora campos de texto', () => {
    expect(alvoEhCampoDeTexto(el(['input']))).toBe(true);
    expect(alvoEhCampoDeTexto(el(['textarea']))).toBe(true);
    expect(alvoEhCampoDeTexto(el(['contenteditable']))).toBe(true);
  });
  it('não ignora o resto', () => {
    expect(alvoEhCampoDeTexto(el([]))).toBe(false);
    expect(alvoEhCampoDeTexto(null)).toBe(false);
  });
  it('dentro de uma confirmação (alertdialog) ou do diálogo de ponto, Ctrl+Z/Y não valem; numa janela modal comum, valem', () => {
    expect(alvoEmConfirmacao(el(['[role="alertdialog"]']))).toBe(true);
    expect(alvoEmConfirmacao(el(['[data-sem-desfazer]']))).toBe(true);
    // a Revisão rápida é aria-modal e depende do Ctrl+Z
    expect(alvoEmConfirmacao(el(['[aria-modal="true"]', '[role="dialog"]']))).toBe(false);
    expect(alvoEmConfirmacao(el([]))).toBe(false);
    expect(alvoEmConfirmacao(null)).toBe(false);
  });
  it('com uma confirmação modal aberta em qualquer lugar da tela, Ctrl+Z/Y não valem, mesmo com o foco fora dela', () => {
    const doc = (presentes: string[]) => ({ querySelector: (s: string) => (presentes.includes(s) ? {} : null) });
    expect(confirmacaoModalAberta(doc(['[role="alertdialog"][aria-modal="true"]']))).toBe(true);
    expect(confirmacaoModalAberta(doc([]))).toBe(false);
  });
});
