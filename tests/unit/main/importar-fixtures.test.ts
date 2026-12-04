// Fixtures de programas de verdade (Tarefa 7, Step 5 [C3]; Review Focus 1): a planilha exportada do projeto fictício,
// aberta e salva pelo Excel, pelo LibreOffice e pelo Google Planilhas, reimportada. Sem mudança → zero itens e zero
// erros; com as três mudanças do LEIA-ME (feitas no Excel) → exatamente os três itens. Se algum der itens a mais, corrige-se
// o normalizador (e o contrato 2.9), nunca o teste. Cada fixture que falta é pulado (o principal os faz no Step 5;
// tests/fixtures/xlsx/LEIA-ME.md diz como).
//
// O projeto é o fictício, montado sempre igual (id, datas e relógio fixos), para a marca de `exportado.xlsx` (a entrada
// do Step 5) continuar conferindo: `SISTEMICA_GERAR_FIXTURE_XLSX=1` grava `exportado.xlsx` de novo (quando o projeto
// fictício ou a exportação mudarem; então os fixtures dos programas têm de ser refeitos).
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, test } from 'vitest';
import type { Alvo } from '../../../src/compartilhado/tipos';
import { lerMarca } from '../../../src/exportar/modelo';
import { exportarPlanilhaDoBanco } from '../../../src/exportar/planilha';
import { abrirBanco, copiaInstantanea, type Banco } from '../../../src/main/db/abrir';
import { criarBancoDaOrigem } from '../../../src/main/db/criar';
import { aplicarLote } from '../../../src/main/db/motor';
import { analisarPlanilha } from '../../../src/main/importar/analisar';
import type { AnaliseGuardada } from '../../../src/main/importar/comparar';
import { calcularManifesto } from '../../../src/origem/manifesto';
import { prepararProjeto } from '../../../src/origem/preparar';
import { fixture, RAIZ_FICTICIO, VIDEO_TESTE } from '../origem/fixture';
import { contexto, gravarTextosDificeis } from './projeto-teste';

const AQUI = dirname(fileURLToPath(import.meta.url));
const PASTA = join(AQUI, '..', '..', 'fixtures', 'xlsx');
const EXPORTADO = join(PASTA, 'exportado.xlsx');
/** Os fixtures dos programas (Step 5), pelo nome do arquivo em tests/fixtures/xlsx/. */
const FIXTURES = {
  excelSemMudanca: 'excel-sem-mudanca.xlsx',
  excelTresMudancas: 'excel-tres-mudancas.xlsx',
  libreofficeSemMudanca: 'libreoffice-sem-mudanca.xlsx',
  googleSemMudanca: 'google-sem-mudanca.xlsx',
} as const;

const L = (id: string): Alvo => ({ video: 'L', id });
const ID_PROJETO = 'ficticio-xlsx-tarefa7';
const CRIADO_EM = '2026-11-26T12:00:00.000Z';

const criadas: string[] = [];
afterAll(() => {
  for (const p of criadas) rmSync(p, { recursive: true, force: true });
});

let modelo: string | null = null;
/** A pasta do projeto fictício determinístico (feita uma vez): origem, manifesto com id e data fixos, banco e os lotes. */
function pastaModelo(): string {
  if (modelo) return modelo;
  const raiz = mkdtempSync(join(tmpdir(), 'sis-fixture-xlsx-'));
  criadas.push(raiz);
  const pasta = join(raiz, 'projeto');
  prepararProjeto(
    {
      pesquisa: RAIZ_FICTICIO,
      caminhos: {
        corpus: fixture('corpus_comentarios.csv'), mestre: fixture('mestre.jsonl'), mapa: fixture('mapa-dos-videos.json'), mestreCsv: fixture('mestre.csv'),
        livro: fixture('livro-de-codigos.md'), divergencias: fixture('divergencias-concordancia.json'),
        transcricao: { L: fixture('transcricoes/L.md'), E: fixture('transcricoes/E.md') }, video: { L: VIDEO_TESTE, E: VIDEO_TESTE },
      },
    },
    pasta,
  );
  writeFileSync(join(pasta, 'manifesto.json'), `${JSON.stringify(calcularManifesto(pasta, { idProjeto: ID_PROJETO, criadoEm: CRIADO_EM }), null, 2)}\n`, 'utf8');
  criarBancoDaOrigem(pasta, CRIADO_EM);
  const b = abrirBanco(join(pasta, 'projeto.sqlite'));
  try {
    gravarTextosDificeis(b);
    aplicarLote(b, { descricao: 'Anotação de teste', operacoes: [{ tipo: 'anotacao.criar', alvo: L('C0003'), texto: 'primeira linha da nota\nsegunda linha da nota' }] }, contexto());
    aplicarLote(b, { descricao: 'Posição de teste', operacoes: [{ tipo: 'posicao.mudar', alvo: L('C0004'), valor: 'A' }] }, contexto());
  } finally {
    b.fechar();
  }
  modelo = pasta;
  return pasta;
}

/** Uma cópia nova do projeto fictício determinístico, aberta. */
function projeto(): { pasta: string; banco: Banco; fechar(): void } {
  const raiz = mkdtempSync(join(tmpdir(), 'sis-fixture-xlsx-'));
  criadas.push(raiz);
  const pasta = join(raiz, 'projeto');
  cpSync(pastaModelo(), pasta, { recursive: true });
  const banco = abrirBanco(join(pasta, 'projeto.sqlite'));
  return { pasta, banco, fechar: () => banco.fechar() };
}

async function analisar(bytes: Uint8Array): Promise<AnaliseGuardada> {
  const p = projeto();
  try {
    const dir = mkdtempSync(join(tmpdir(), 'sis-fixture-analise-'));
    criadas.push(dir);
    copiaInstantanea(p.banco, join(dir, 'copia.sqlite'));
    const a = await analisarPlanilha({ bytes, nomeArquivo: 'fixture.xlsx', pastaProjeto: p.pasta, copiaViva: join(dir, 'copia.sqlite'), destinoBase: join(dir, 'base.sqlite') });
    if ('recusa' in a) throw new Error(`a análise recusou: ${a.recusa}`);
    return a;
  } finally {
    p.fechar();
  }
}

/** Só as frases dos avisos, com a contagem (sem os rótulos), para o registro do teste. */
const tiposDeAviso = (a: AnaliseGuardada) => a.avisos.map((x) => x.slice(0, x.indexOf('): ') + 1));

describe('o projeto fictício dos fixtures', () => {
  test('é determinístico: a mesma marca a cada montagem', async () => {
    const a = projeto();
    const b = projeto();
    try {
      expect(lerMarca(a.banco)).toEqual(lerMarca(b.banco));
      expect(lerMarca(a.banco).idProjeto).toBe(ID_PROJETO);
    } finally {
      a.fechar();
      b.fechar();
    }
  });

  test.runIf(process.env.SISTEMICA_GERAR_FIXTURE_XLSX === '1')('grava tests/fixtures/xlsx/exportado.xlsx (a entrada do Step 5)', async () => {
    const p = projeto();
    try {
      const r = await exportarPlanilhaDoBanco(p.banco, { formato: 'xlsx' }, { progresso: () => undefined, cancelado: () => false });
      if (!(r instanceof Uint8Array)) throw new Error(r.recusa);
      writeFileSync(EXPORTADO, r);
    } finally {
      p.fechar();
    }
  });

  test.skipIf(!existsSync(EXPORTADO))('exportado.xlsx confere com o projeto (a marca) e reimporta sem mudança', async () => {
    const a = await analisar(readFileSync(EXPORTADO));
    expect({ itens: a.itens, avisos: a.avisos, erros: a.erros }).toEqual({ itens: [], avisos: [], erros: [] });
  });
});

describe('fixtures salvos por programas de verdade (Step 5) [C3]', () => {
  for (const [rotulo, nome] of [
    ['Excel, aberto e salvo sem mudança (a)', FIXTURES.excelSemMudanca],
    ['LibreOffice, convertido sem mudança (c)', FIXTURES.libreofficeSemMudanca],
    ['Google Planilhas, baixado sem mudança (d)', FIXTURES.googleSemMudanca],
  ] as const)
    test.skipIf(!existsSync(join(PASTA, nome)))(`${rotulo} → zero itens e zero erros`, async () => {
      const a = await analisar(readFileSync(join(PASTA, nome)));
      console.log(`[fixture ${nome}] itens ${a.itens.length}; erros ${a.erros.length}; avisos: ${tiposDeAviso(a).join(' | ') || 'nenhum'}`);
      expect(a.itens.map((i) => i.id)).toEqual([]);
      expect(a.erros).toEqual([]);
    });

  test.skipIf(!existsSync(join(PASTA, FIXTURES.excelTresMudancas)))('Excel, com as três mudanças do LEIA-ME (b) → exatamente os três itens', async () => {
    const a = await analisar(readFileSync(join(PASTA, FIXTURES.excelTresMudancas)));
    console.log(`[fixture ${FIXTURES.excelTresMudancas}] itens ${a.itens.length}; erros ${a.erros.length}; avisos: ${tiposDeAviso(a).join(' | ') || 'nenhum'}`);
    expect(a.erros).toEqual([]);
    const porTipo = Object.fromEntries(a.itens.map((i) => [i.tipo, i]));
    expect(a.itens).toHaveLength(3);
    expect(porTipo['posicao.mudar']).toMatchObject({ id: 'L:C0004:posicao', operacoes: [{ tipo: 'posicao.mudar', alvo: L('C0004'), valor: 'C' }] });
    expect(porTipo['codigo.remover']).toMatchObject({ id: 'aplicacao:3:remover', operacoes: [{ tipo: 'codigo.remover', alvo: L('C0003'), aplicacaoId: 3 }] });
    expect(porTipo['codigo.adicionar']).toMatchObject({
      operacoes: [{ tipo: 'codigo.adicionar', alvo: L('C0001'), codigo: 'APOIO-OBRA', citacao: 'trecho novo de teste', fonte: 'especialista', camada: 'literal' }],
    });
  });
});


// Step 5b (principal, revisão do Fable): edições comuns feitas no Excel de verdade, por automação COM (LEIA-ME).
describe('edições comuns salvas pelo Excel (Step 5b)', () => {
  const caminho = (nome: string) => join(PASTA, nome);
  const registrar = (nome: string, a: AnaliseGuardada) =>
    console.log(`[fixture ${nome}] itens ${a.itens.length} (${a.itens.map((i) => i.tipo).join(', ') || 'nenhum'}); erros ${a.erros.length}; avisos: ${tiposDeAviso(a).join(' | ') || 'nenhum'}`);

  test.skipIf(!existsSync(caminho('excel-ordenado-coluna-movida.xlsx')))('Comentários ordenados pela Posição e uma coluna movida → zero itens e zero erros', async () => {
    const a = await analisar(readFileSync(caminho('excel-ordenado-coluna-movida.xlsx')));
    registrar('excel-ordenado-coluna-movida.xlsx', a);
    expect(a.itens.map((i) => i.id)).toEqual([]);
    expect(a.erros).toEqual([]);
  });

  test.skipIf(!existsSync(caminho('excel-alt-enter-e-link.xlsx')))('anotação nova com Alt+Enter e um link digitado no comentário rápido → os dois itens', async () => {
    const a = await analisar(readFileSync(caminho('excel-alt-enter-e-link.xlsx')));
    registrar('excel-alt-enter-e-link.xlsx', a);
    expect(a.erros).toEqual([]);
    expect(a.itens.map((i) => i.tipo).sort()).toEqual(['anotacao.criar', 'comentario_rapido.mudar']);
    const anot = a.itens.find((i) => i.tipo === 'anotacao.criar');
    expect(anot?.alvo).toEqual(L('C0003'));
    expect(anot?.arquivo).toBe('nova nota pelo Excel');
    const rapido = a.itens.find((i) => i.tipo === 'comentario_rapido.mudar');
    expect(rapido?.alvo).toEqual(L('C0005'));
    expect(rapido?.arquivo).toBe('ver https://exemplo.org/x');
  });

  test.skipIf(!existsSync(caminho('excel-mesclado.xlsx')))('Comentário rápido mesclado em três linhas → zero itens, zero erros e o aviso das mesclas', async () => {
    const a = await analisar(readFileSync(caminho('excel-mesclado.xlsx')));
    registrar('excel-mesclado.xlsx', a);
    expect(a.itens.map((i) => i.id)).toEqual([]);
    expect(a.erros).toEqual([]);
    expect(a.avisos.some((x) => /mescl/i.test(x))).toBe(true);
  });
});
