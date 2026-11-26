import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { aplicarLote } from '../../../src/main/db/motor';
import { Pilha } from '../../../src/main/db/pilha';
import { conferirReconstrucao } from '../../../src/main/db/reconstruir';
import { acoesAleatorias } from './acoes-aleatorias';
import { cadeiaQuebrada, conta, contexto, limparProjetos, novoProjeto } from './projeto-teste';

afterAll(limparProjetos);

const L = (id: string) => ({ video: 'L' as const, id });
const temporarias = () => readdirSync(tmpdir()).filter((n) => n.startsWith('sistemica-reconstruir-'));

function retrato(pasta: string): string[] {
  const linhas: string[] = [];
  const andar = (p: string, rel: string) => {
    for (const n of readdirSync(p).sort()) {
      const c = join(p, n);
      const s = statSync(c);
      if (s.isDirectory()) andar(c, `${rel}${n}/`);
      else linhas.push(`${rel}${n} ${s.size} ${s.mtimeMs} ${createHash('sha256').update(readFileSync(c)).digest('hex')}`);
    }
  };
  andar(pasta, '');
  return linhas;
}

describe('conferirReconstrucao', () => {
  test('banco recém-criado: igual', () => {
    const { pasta, banco } = novoProjeto();
    expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
  });

  test('depois de 200 ações aleatórias com desfazer e refazer (semente fixa 20261126): igual', () => {
    const { pasta, banco } = novoProjeto();
    const c = acoesAleatorias(banco, new Pilha(), contexto(), 200, 20261126);
    // o sorteio cobriu os tipos e os dois caminhos de compensação
    expect(c.lotes).toBeGreaterThan(100);
    expect(c.desfeitos).toBeGreaterThan(10);
    expect(c.refeitos).toBeGreaterThan(5);
    for (const t of ['codigo.adicionar', 'codigo.remover', 'codigo.reativar', 'posicao.mudar', 'ironia.mudar', 'estado.mudar', 'origem.mudar',
      'comentario_rapido.mudar', 'atores.mudar', 'anotacao.criar', 'anotacao.editar', 'anotacao.remover', 'codigo.criar', 'categoria.renomear'])
      expect(c.tipos[t] ?? 0, t).toBeGreaterThan(0);
    expect(conta(banco, "SELECT count(*) n FROM aplicacao WHERE codigo = 'SEM' AND fonte = 'programa'")).toBeGreaterThan(0);
    expect(cadeiaQuebrada(banco)).toBeNull();
    expect(conferirReconstrucao(pasta, banco)).toEqual({ igual: true, diferencas: [] });
  });

  test('mudança feita por fora do registro (UPDATE direto): diferente, com a diferença descrita', () => {
    const { pasta, banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }] }, contexto());
    banco.exec("UPDATE comentario_estado SET estado = 'analisado' WHERE video = 'L' AND id = 'C0001'");
    const r = conferirReconstrucao(pasta, banco);
    expect(r.igual).toBe(false);
    expect(r.diferencas).toHaveLength(1);
    expect(r.diferencas[0]).toContain('comentario_estado');
    expect(r.diferencas[0]).toContain('L:C0001');
    expect(r.diferencas[0]).toContain('estado');
    expect(r.diferencas[0]).toContain('"analisado"');
    expect(r.diferencas[0]).toContain('"confiavel"');
  });

  test('linhas a mais ou a menos e no máximo 50 diferenças', () => {
    const { pasta, banco } = novoProjeto();
    banco.exec("INSERT INTO ator_comentario VALUES ('L','C0001',0,'Intruso','')");
    banco.exec("DELETE FROM aplicacao WHERE id = 3");
    const r = conferirReconstrucao(pasta, banco);
    expect(r.diferencas).toEqual([
      expect.stringMatching(/^aplicacao 3 .*falta no banco/),
      expect.stringMatching(/^ator_comentario L:C0001 ordem 0: .*só no banco/),
    ]);
    banco.exec("UPDATE aplicacao SET citacao = citacao || '!'");
    const muitas = conferirReconstrucao(pasta, banco);
    expect(muitas.igual).toBe(false);
    expect(muitas.diferencas).toHaveLength(50);
  });

  test('evento que não se aplica na reconstrução é uma diferença', () => {
    const { pasta, banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'nota' }] }, contexto());
    aplicarLote(banco, { descricao: 'y', operacoes: [{ tipo: 'anotacao.editar', alvo: L('C0001'), anotacaoId: 1, texto: 'outra' }] }, contexto());
    // corrompe o evento de criação por fora (o hash deixa de conferir; aqui interessa a reconstrução)
    banco.exec("UPDATE evento SET depois = replace(depois, '\"anotacaoId\":1', '\"anotacaoId\":7') WHERE tipo = 'anotacao.criar'");
    const r = conferirReconstrucao(pasta, banco);
    expect(r.igual).toBe(false);
    expect(r.diferencas[0]).toMatch(/^o evento 3 \(anotacao\.editar L:C0001\) não se aplica na reconstrução/);
  });

  test('não toca no banco vivo nem na pasta do projeto', () => {
    const { pasta, banco } = novoProjeto();
    aplicarLote(banco, { descricao: 'x', operacoes: [{ tipo: 'estado.mudar', alvo: L('C0001'), valor: 'confiavel' }] }, contexto());
    const antes = retrato(pasta);
    const tmpAntes = temporarias();
    expect(conferirReconstrucao(pasta, banco).igual).toBe(true);
    expect(retrato(pasta)).toEqual(antes);
    expect(temporarias()).toEqual(tmpAntes);
  });
});
