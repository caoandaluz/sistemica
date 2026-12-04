// Relatório das respostas de Verificar (scripts/relatorio-respostas.ts) sobre o projeto fictício.
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { gerarRelatorio } from '../../../scripts/relatorio-respostas';
import { lerPlanilha } from '../exportar/ler';
import { limparProjetos, novoProjeto, um } from './projeto-teste';

const saidas = mkdtempSync(join(tmpdir(), 'sis-relatorio-'));
afterAll(() => {
  limparProjetos();
  rmSync(saidas, { recursive: true, force: true });
});

function retratoPasta(pasta: string): string[] {
  const linhas: string[] = [];
  const andar = (p: string, rel: string) => {
    for (const n of readdirSync(p).sort()) {
      const c = join(p, n);
      if (statSync(c).isDirectory()) andar(c, `${rel}${n}/`);
      else linhas.push(`${rel}${n} ${createHash('sha256').update(readFileSync(c)).digest('hex')}`);
    }
  };
  andar(pasta, '');
  return linhas;
}

describe('relatorio-respostas', () => {
  test('uma aba por grupo com respostas e a Conferência com o SHA-256; a pasta do projeto fica como estava', async () => {
    const { pasta, banco: b } = novoProjeto();
    const antes = retratoPasta(pasta);
    const destino = join(saidas, 'conferencia.xlsx');
    const grupos = await gerarRelatorio(pasta, destino);
    const sha = (g: string) => createHash('sha256').update(um<{ r: string }>(b, 'SELECT respostas AS r FROM grupo_verificar WHERE id = ?', g).r, 'utf8').digest('hex');
    expect(grupos).toEqual([
      { id: 'r10-h4', titulo: 'Apelidos da regra R10 (H4)', membros: 4, operacoesNao: 4, operacoesSim: 0, sha256: sha('r10-h4') },
      { id: 'r13-h3', titulo: 'Fraude eleitoral (R13-H3)', membros: 1, operacoesNao: 1, operacoesSim: 0, sha256: sha('r13-h3') },
    ]);
    expect(retratoPasta(pasta)).toEqual(antes);
    expect(existsSync(`${destino}.parcial`)).toBe(false);

    const p = lerPlanilha(destino);
    expect(p.nomes).toEqual(['Conferência', 'r10-h4', 'r13-h3']);
    const conf = p.linhas('Conferência');
    expect(conf).toContainEqual(['r13-h3', 'Fraude eleitoral (R13-H3)', 1, 1, 0, sha('r13-h3')]);
    expect(conf).toContainEqual(['r10-h4', 'Apelidos da regra R10 (H4)', 4, 4, 0, sha('r10-h4')]);
    const r13 = p.linhas('r13-h3').filter((l) => l[0] === 'não');
    expect(r13).toHaveLength(1);
    expect(r13[0]!.slice(0, 5)).toEqual(['não', 1, 'Laje', 'C0024', 'remover DEMORA-OBRA (regra R13-H3, citação “el plazo de tres años”)']);
    expect(typeof r13[0]![5]).toBe('string');
    const r10 = p.linhas('r10-h4').filter((l) => l[0] === 'não').map((l) => l.slice(2, 5));
    expect(r10).toEqual([
      ['Laje', 'C0024', 'remover CUSTO-OBRA (regra R10-H4, citação “El costo sube”)'],
      ['Laje', 'C0018', 'atores: Concejal Ejemplo (R10-H4) → (nenhum)'],
      ['Laje', 'C0023', 'atores: Vereadora Ficticia (R10-H4), Ana Exemplo (R10-H4) → (nenhum)'],
      ['Eduardo', 'C0017', 'atores: Prefeito Fictício (R10-H4) → (nenhum)'],
    ]);
  });

  test('recusa a saída dentro do repositório, dentro da pasta do projeto e sem .xlsx', async () => {
    const { pasta } = novoProjeto();
    const repo = resolve(__dirname, '..', '..', '..');
    await expect(gerarRelatorio(pasta, join(repo, 'conferencia-teste.xlsx'))).rejects.toThrow(/repositório/);
    expect(existsSync(join(repo, 'conferencia-teste.xlsx'))).toBe(false);
    await expect(gerarRelatorio(pasta, join(pasta, 'conferencia.xlsx'))).rejects.toThrow(/pasta do projeto/);
    await expect(gerarRelatorio(pasta, join(saidas, 'conferencia.csv'))).rejects.toThrow(/\.xlsx/);
  });

  test('recusa a saída que chega ao repositório ou à pasta do projeto por um atalho de pasta (junção ou link)', async () => {
    const { pasta } = novoProjeto();
    const repo = resolve(__dirname, '..', '..', '..');
    const paraRepo = join(saidas, 'atalho-repo');
    const paraProjeto = join(saidas, 'atalho-projeto');
    symlinkSync(repo, paraRepo, 'junction');
    symlinkSync(pasta, paraProjeto, 'junction');
    try {
      await expect(gerarRelatorio(pasta, join(paraRepo, 'conferencia-atalho.xlsx'))).rejects.toThrow(/repositório/);
      expect(existsSync(join(repo, 'conferencia-atalho.xlsx'))).toBe(false);
      // o arquivo ainda não existe e nem a subpasta: vale a parte do caminho que existe
      await expect(gerarRelatorio(pasta, join(paraRepo, 'nova', 'conferencia.xlsx'))).rejects.toThrow(/repositório/);
      await expect(gerarRelatorio(pasta, join(paraProjeto, 'conferencia.xlsx'))).rejects.toThrow(/pasta do projeto/);
    } finally {
      rmSync(paraRepo);
      rmSync(paraProjeto);
    }
  });

  test('recusa projeto com gravação pela metade', async () => {
    const { pasta } = novoProjeto();
    writeFileSync(join(pasta, 'projeto.sqlite-journal'), '');
    await expect(gerarRelatorio(pasta, join(saidas, 'outra.xlsx'))).rejects.toThrow(/pela metade/);
    expect(existsSync(join(saidas, 'outra.xlsx'))).toBe(false);
    rmSync(join(pasta, 'projeto.sqlite-journal'));
  });
});
