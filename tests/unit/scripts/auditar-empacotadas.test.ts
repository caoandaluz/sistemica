// `scripts/auditar-empacotadas.mjs` (no CI, no lugar de `npm audit --omit=dev`, que não auditava nada porque tudo é
// devDependency; revisão final do Fable, I4): falha só com alerta alto ou crítico que alcance, pelo package-lock.json,
// uma das bibliotecas que vão dentro do programa. Os relatórios de exemplo (`tests/fixtures/auditoria/`) têm o formato
// do `npm audit --json`, com alertas fictícios.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, test } from 'vitest';
import { limparTemporarias, temporaria } from '../../temporarias';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const SCRIPT = join(RAIZ, 'scripts', 'auditar-empacotadas.mjs');
const EXEMPLO = (nome: string) => join(RAIZ, 'tests', 'fixtures', 'auditoria', nome);
afterAll(() => limparTemporarias());

function auditar(arquivo: string) {
  const r = spawnSync(process.execPath, [SCRIPT, '--arquivo', arquivo], { cwd: RAIZ, encoding: 'utf8' });
  return { codigo: r.status, saida: `${r.stdout}${r.stderr}` };
}

describe('auditar-empacotadas', () => {
  test('alerta alto no exceljs (vai dentro do programa): falha e cita o pacote', () => {
    const r = auditar(EXEMPLO('alto-exceljs.json'));
    expect(r.codigo).toBe(1);
    expect(r.saida).toContain('exceljs (high)');
    expect(r.saida).toContain('uuid (high)');
  });

  test('alerta alto só no tar (ferramenta de build) e moderados nas empacotadas: passa', () => {
    const r = auditar(EXEMPLO('alto-so-tar.json'));
    expect(r.codigo).toBe(0);
    expect(r.saida).toMatch(/OK/);
  });

  test('crítico numa dependência de uma dependência empacotada (saxes, do exceljs) também barra', () => {
    const arq = join(temporaria(join(tmpdir(), 'sis-auditar-')), 'audit.json');
    writeFileSync(
      arq,
      JSON.stringify({
        auditReportVersion: 2,
        vulnerabilities: { xmlchars: { name: 'xmlchars', severity: 'critical', isDirect: false, via: [], effects: ['saxes'], range: '*', nodes: ['node_modules/xmlchars'], fixAvailable: false } },
      }),
    );
    const r = auditar(arq);
    expect(r.codigo).toBe(1);
    expect(r.saida).toContain('xmlchars (critical)');
  });

  test('relatório sem alertas: passa; relatório de erro do npm: falha com código 2', () => {
    const pasta = temporaria(join(tmpdir(), 'sis-auditar-'));
    const vazio = join(pasta, 'vazio.json');
    writeFileSync(vazio, JSON.stringify({ auditReportVersion: 2, vulnerabilities: {} }));
    expect(auditar(vazio).codigo).toBe(0);
    const erro = join(pasta, 'erro.json');
    writeFileSync(erro, JSON.stringify({ error: { code: 'ENOAUDIT', summary: 'sem rede' } }));
    expect(auditar(erro).codigo).toBe(2);
  });

  // revisão das correções (I4-a): um formato que mudou nunca dá verde; dá código 2
  test.each([
    ['nodes com caminho absoluto', { exceljs: { name: 'exceljs', severity: 'high', nodes: ['/repo/node_modules/exceljs'] } }],
    ['severidade em maiúsculas', { exceljs: { name: 'exceljs', severity: 'HIGH', nodes: ['node_modules/exceljs'] } }],
    ['vulnerabilities como lista', [{ name: 'exceljs', severity: 'high', nodes: ['node_modules/exceljs'] }]],
    ['campos renomeados', { exceljs: { package: 'exceljs', level: 'high' } }],
  ])('formato inesperado (%s): código 2', (_, vulnerabilities) => {
    const arq = join(temporaria(join(tmpdir(), 'sis-auditar-')), 'audit.json');
    writeFileSync(arq, JSON.stringify({ auditReportVersion: 2, vulnerabilities }));
    expect(auditar(arq).codigo).toBe(2);
  });

  test('a contagem do metadata não bate com os alertas lidos: código 2', () => {
    const arq = join(temporaria(join(tmpdir(), 'sis-auditar-')), 'audit.json');
    writeFileSync(arq, JSON.stringify({ auditReportVersion: 2, vulnerabilities: {}, metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 1, critical: 0, total: 1 } } }));
    expect(auditar(arq).codigo).toBe(2);
  });
});
