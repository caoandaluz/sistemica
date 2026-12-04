// Importar a planilha exportada (contrato 2.8 e 2.9, v1.9; Review Focus 1 e 4; [C3], [I6], [I7], [I14]). O projeto
// fictício, com os textos difíceis (CR, CRLF, emoji, ZWJ, bandeira, URL) nos campos importáveis, é exportado pela Tarefa 3
// e mexido com o ExcelJS (que também regrava o arquivo inteiro, como faria outro programa) ou nos bytes do zip; a análise
// (`analisarPlanilha`) lê o arquivo, confere a marca, monta a base e compara em três vias. Cada mudança natural vira um
// item, um aviso ou um erro do item que cita aba, linha e coluna; nada some calado; linha apagada nunca retira; arquivo
// hostil é recusado (`{ recusa }`) ou vira erro do item; nenhuma mensagem leva texto de comentário.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import type { Alvo } from '../../../src/compartilhado/tipos';
import { lerMarca, MARCA_CORTE } from '../../../src/exportar/modelo';
import { exportarPlanilhaDoBanco } from '../../../src/exportar/planilha';
import { copiaInstantanea, type Banco } from '../../../src/main/db/abrir';
import { aplicarLote } from '../../../src/main/db/motor';
import { analisarPlanilha, ErroLeituraXml } from '../../../src/main/importar/analisar';
import { aplicarImportacao } from '../../../src/main/importar/aplicar';
import { AVISOS, type AnaliseGuardada } from '../../../src/main/importar/comparar';
import { AVISOS_XLSX } from '../../../src/main/importar/arquivo-xlsx';
import { MENSAGENS_XLSX } from '../../../src/main/importar/ler-xlsx';
import { lerZip } from '../../../src/main/importar/zip-seguro';
import { TEXTOS_DIFICEIS } from '../../apoio/textos-dificeis';
import { cifrarNoZip, trocarNomeNoZip, zipNaMemoria } from '../../apoio/zip-hostil';
import { contexto, gravarTextosDificeis, limparProjetos, novoProjeto, um } from './projeto-teste';

const pastas: string[] = [];
afterAll(() => {
  limparProjetos();
  for (const p of pastas) rmSync(p, { recursive: true, force: true });
});

const L = (id: string): Alvo => ({ video: 'L', id });
const E = (id: string): Alvo => ({ video: 'E', id });
const ROTULO: Record<string, string> = { L: 'Laje', E: 'Eduardo' };
const SEM_ALVO = L('C0016'); // no projeto fictício, só com SEM
const ctxNulo = { progresso: () => undefined, cancelado: () => false };

type Projeto = { pasta: string; banco: Banco };

/** O projeto fictício com os textos difíceis nos campos importáveis e uma anotação de várias linhas. */
function projeto(): Projeto {
  const p = novoProjeto();
  gravarTextosDificeis(p.banco);
  aplicarLote(p.banco, { descricao: 'Anotação de teste', operacoes: [{ tipo: 'anotacao.criar', alvo: L('C0003'), texto: 'primeira linha da nota\nsegunda linha da nota' }] }, contexto());
  // a posição de L C0004 na exportação é conhecida (alinhado)
  if (um<{ v: string }>(p.banco, "SELECT posicao AS v FROM comentario_estado WHERE video = 'L' AND id = 'C0004'").v !== 'A')
    aplicarLote(p.banco, { descricao: 'Posição de teste', operacoes: [{ tipo: 'posicao.mudar', alvo: L('C0004'), valor: 'A' }] }, contexto());
  return p;
}

async function exportar(b: Banco, vista?: Alvo[]): Promise<Buffer> {
  const entrada = vista ? { formato: 'xlsx', vista: { alvos: vista, descricao: 'teste' } } : { formato: 'xlsx' };
  const r = await exportarPlanilhaDoBanco(b, entrada, ctxNulo);
  if (!(r instanceof Uint8Array)) throw new Error(r.recusa);
  return Buffer.from(r);
}

/** Abre o xlsx no ExcelJS, deixa o teste mexer e regrava o arquivo inteiro (como outro programa faria). */
class Planilha {
  constructor(readonly wb: ExcelJS.Workbook) {}
  aba(nome: string): ExcelJS.Worksheet {
    const ws = this.wb.getWorksheet(nome);
    if (!ws) throw new Error(`aba inexistente: ${nome}`);
    return ws;
  }
  col(aba: string, cabecalho: string): number {
    let achou = 0;
    this.aba(aba).getRow(1).eachCell((c, n) => {
      if (!achou && c.value === cabecalho) achou = n;
    });
    if (!achou) throw new Error(`coluna inexistente: ${cabecalho}`);
    return achou;
  }
  linhaCom(a: Alvo): number {
    const ws = this.aba('Comentários');
    for (let i = 2; i <= ws.rowCount; i++) if (ws.getCell(i, 1).value === ROTULO[a.video] && ws.getCell(i, 2).value === a.id) return i;
    throw new Error(`linha inexistente: ${a.video} ${a.id}`);
  }
  linhaCod(aplicacaoId: number): number {
    const ws = this.aba('Códigos');
    const c = this.col('Códigos', 'ID da aplicação');
    for (let i = 2; i <= ws.rowCount; i++) if (ws.getCell(i, c).value === aplicacaoId) return i;
    throw new Error(`aplicação inexistente: ${aplicacaoId}`);
  }
  celula(aba: string, linha: number, cabecalho: string): ExcelJS.Cell {
    return this.aba(aba).getCell(linha, this.col(aba, cabecalho));
  }
  por(aba: string, linha: number, cabecalho: string, valor: ExcelJS.CellValue): void {
    this.celula(aba, linha, cabecalho).value = valor;
  }
  /** Uma linha nova no fim da aba, pelos cabeçalhos. */
  acrescentar(aba: string, valores: Record<string, ExcelJS.CellValue>): number {
    const ws = this.aba(aba);
    const n = ws.rowCount + 1;
    for (const [cab, v] of Object.entries(valores)) ws.getCell(n, this.col(aba, cab)).value = v;
    return n;
  }
  copiarLinha(aba: string, linha: number): number {
    const ws = this.aba(aba);
    const n = ws.rowCount + 1;
    ws.getRow(n).values = ws.getRow(linha).values as ExcelJS.CellValue[];
    return n;
  }
}

async function mexer(bytes: Buffer, fn: (p: Planilha) => void = () => undefined): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  fn(new Planilha(wb));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function analisar(p: Projeto, bytes: Uint8Array): Promise<AnaliseGuardada | { recusa: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'sis-importar-'));
  pastas.push(dir);
  copiaInstantanea(p.banco, join(dir, 'copia.sqlite'));
  return analisarPlanilha({ bytes, nomeArquivo: 'Sistemica - tabela mestre.xlsx', pastaProjeto: p.pasta, copiaViva: join(dir, 'copia.sqlite'), destinoBase: join(dir, 'base.sqlite') });
}
async function analise(p: Projeto, bytes: Uint8Array): Promise<AnaliseGuardada> {
  const r = await analisar(p, bytes);
  if ('recusa' in r) throw new Error(`recusou: ${r.recusa}`);
  return r;
}
async function recusa(p: Projeto, bytes: Uint8Array): Promise<string> {
  const r = await analisar(p, bytes);
  if (!('recusa' in r)) throw new Error('não recusou');
  return r.recusa;
}

/** A letra da coluna `cabecalho` da aba, no xlsx `bytes`. */
async function letraDe(bytes: Buffer, aba: string, cabecalho: string): Promise<string> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  return colunaParaLetra(new Planilha(wb).col(aba, cabecalho));
}

const resumo = (a: AnaliseGuardada) => a.itens.map((i) => `${i.id} ${i.tipo} ${i.situacao}`);
const algum = (lista: readonly string[], re: RegExp) => expect(lista.some((s) => re.test(s)), `${re} em ${JSON.stringify(lista)}`).toBe(true);

async function aplicar(p: Projeto, a: AnaliseGuardada, ids = a.itens.filter((i) => i.marcado).map((i) => i.id)) {
  const r = await aplicarImportacao(p.banco, a, new Set(ids), contexto(), { criarBackup: async () => undefined, projetoAberto: () => true });
  if ('recusa' in r) throw new Error(r.recusa);
  return r;
}

/** As entradas do xlsx (o arquivo é nosso: os tetos do importar valem). */
async function entradasDe(bytes: Buffer): Promise<Map<string, Buffer>> {
  return lerZip(bytes, { entradas: 256, porArquivo: 128 * 1024 * 1024, total: 256 * 1024 * 1024 });
}
/** O zip de novo, com as entradas mexidas (`null` tira a entrada). */
async function rezipar(bytes: Buffer, mudar: Record<string, Buffer | string | null>): Promise<Buffer> {
  const m = await entradasDe(bytes);
  for (const [k, v] of Object.entries(mudar)) {
    if (v === null) m.delete(k);
    else m.set(k, Buffer.isBuffer(v) ? v : Buffer.from(v, 'utf8'));
  }
  return zipNaMemoria([...m].map(([nome, dados]) => ({ nome, dados })));
}
/** O XML de uma aba no xlsx exportado (o ExcelJS em fluxo grava as abas em ordem: sheet1 = Leia primeiro…). */
const ARQUIVO_DA_ABA = {
  'Leia primeiro': 'xl/worksheets/sheet1.xml', Comentários: 'xl/worksheets/sheet2.xml', Códigos: 'xl/worksheets/sheet3.xml', _sistemica: 'xl/worksheets/sheet7.xml',
} as const;

let p: Projeto;
let original: Buffer;
beforeEach(async () => {
  p = projeto();
  original = await exportar(p.banco);
});

const aplicacaoDe = (b: Banco, a: Alvo) => um<{ id: number }>(b, "SELECT id FROM aplicacao WHERE video = ? AND comentario = ? AND ativa = 1 AND codigo <> 'SEM' ORDER BY id LIMIT 1", a.video, a.id).id;

describe('sem mudança, ordenada, apagada (Review Focus 1)', () => {
  test('o arquivo exportado, sem mudança → zero itens, zero avisos, zero erros', async () => {
    const a = await analise(p, original);
    expect({ itens: a.itens, avisos: a.avisos, erros: a.erros }).toEqual({ itens: [], avisos: [], erros: [] });
    expect(a).toMatchObject({ formato: 'xlsx', arquivo: 'Sistemica - tabela mestre.xlsx', marca: lerMarca(p.banco) });
    expect(a.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  test('regravado inteiro pelo ExcelJS, sem mudança → zero itens, zero avisos, zero erros', async () => {
    const a = await analise(p, await mexer(original));
    expect({ itens: a.itens, avisos: a.avisos, erros: a.erros }).toEqual({ itens: [], avisos: [], erros: [] });
  });

  test('linhas de Comentários e de Códigos na ordem contrária → zero itens', async () => {
    const bytes = await mexer(original, (pl) => {
      for (const aba of ['Comentários', 'Códigos']) {
        const ws = pl.aba(aba);
        const linhas: ExcelJS.CellValue[][] = [];
        for (let i = 2; i <= ws.rowCount; i++) linhas.push(ws.getRow(i).values as ExcelJS.CellValue[]);
        linhas.reverse().forEach((v, k) => (ws.getRow(k + 2).values = v));
      }
    });
    const a = await analise(p, bytes);
    expect({ itens: a.itens, avisos: a.avisos, erros: a.erros }).toEqual({ itens: [], avisos: [], erros: [] });
  });

  test('filtrada no programa (linhas ocultas e filtro automático) e com colunas mais largas → zero itens', async () => {
    const bytes = await mexer(original, (pl) => {
      const ws = pl.aba('Comentários');
      for (let i = 3; i <= ws.rowCount; i += 2) ws.getRow(i).hidden = true;
      ws.autoFilter = `A1:${colunaParaLetra(ws.getRow(1).cellCount)}${ws.rowCount}`;
      ws.getColumn(7).width = 120;
      pl.aba('Códigos').getRow(4).hidden = true;
    });
    const a = await analise(p, bytes);
    expect({ itens: a.itens, avisos: a.avisos, erros: a.erros }).toEqual({ itens: [], avisos: [], erros: [] });
  });

  test('as abas em outras partes do zip (como as relações do livro apontam), sem os estilos → zero itens', async () => {
    const m = await entradasDe(original);
    const rels = m.get('xl/_rels/workbook.xml.rels')!.toString('utf8');
    expect(rels).toContain('worksheets/sheet2.xml');
    const bytes = await rezipar(original, {
      [ARQUIVO_DA_ABA.Comentários]: null,
      'xl/folhas/comentarios.xml': m.get(ARQUIVO_DA_ABA.Comentários)!,
      'xl/_rels/workbook.xml.rels': rels.replace('worksheets/sheet2.xml', '/xl/folhas/comentarios.xml'),
    });
    const a = await analise(p, bytes);
    expect({ itens: a.itens, avisos: a.avisos, erros: a.erros }).toEqual({ itens: [], avisos: [], erros: [] });
    // sem xl/styles.xml (nenhum programa conhecido o omite; o leitor não depende dele para o texto)
    const semEstilos = await analise(p, await rezipar(original, { 'xl/styles.xml': null }));
    expect({ itens: semEstilos.itens, erros: semEstilos.erros }).toEqual({ itens: [], erros: [] });
  });

  test('linha apagada em Códigos → nada muda, aviso com a contagem e o rótulo; apagada em Comentários → aviso', async () => {
    const id = aplicacaoDe(p.banco, L('C0003'));
    const bytes = await mexer(original, (pl) => {
      pl.aba('Códigos').spliceRows(pl.linhaCod(id), 1);
      pl.aba('Comentários').spliceRows(pl.linhaCom(E('C0002')), 1);
    });
    const a = await analise(p, bytes);
    expect(a.itens).toEqual([]);
    expect(a.erros).toEqual([]);
    expect(a.avisos).toContain(`${AVISOS_XLSX.codigoApagado} (1): Laje C0003 (aplicação ${id}).`);
    expect(a.avisos).toContain(`${AVISOS_XLSX.comentarioApagado} (1): Eduardo C0002.`);
  });
});

describe('Retirar (D5)', () => {
  test('x e X → codigo.remover; "sim" → erro do item com aba, linha e coluna; x numa aplicação de SEM → erro', async () => {
    const a1 = aplicacaoDe(p.banco, L('C0003'));
    const a2 = aplicacaoDe(p.banco, L('C0005'));
    const a3 = aplicacaoDe(p.banco, L('C0004'));
    const sem = um<{ id: number; citacao: string }>(p.banco, "SELECT id, citacao FROM aplicacao WHERE video = 'L' AND comentario = 'C0016' AND codigo = 'SEM'");
    let linhaSim = 0;
    let linhaSem = 0;
    const bytes = await mexer(original, (pl) => {
      pl.por('Códigos', pl.linhaCod(a1), 'Retirar', 'x');
      pl.por('Códigos', pl.linhaCod(a2), 'Retirar', ' X ');
      linhaSim = pl.linhaCod(a3);
      pl.por('Códigos', linhaSim, 'Retirar', 'sim');
      linhaSem = pl.acrescentar('Códigos', { Vídeo: 'Laje', ID: SEM_ALVO.id, Código: 'SEM', 'Citação literal': sem.citacao, 'ID da aplicação': sem.id, Retirar: 'x' });
    });
    const a = await analise(p, bytes);
    expect(resumo(a)).toEqual([`aplicacao:${a1}:remover codigo.remover muda`, `aplicacao:${a2}:remover codigo.remover muda`]);
    expect(a.itens[0]!.operacoes).toEqual([{ tipo: 'codigo.remover', alvo: L('C0003'), aplicacaoId: a1 }]);
    expect(a.erros).toContain(`Códigos, linha ${linhaSim}, coluna M: Retirar só aceita x (ou a célula vazia).`);
    algum(a.erros, new RegExp(`^Códigos, linha ${linhaSem}, coluna M: Retirar não vale para o SEM`));
    // a linha com o erro está no arquivo: não é "linha apagada"
    expect(a.avisos).toEqual([]);
  });
});

describe('linha nova em Códigos', () => {
  test('código conhecido → codigo.adicionar; citação fora do texto → aceita com aviso; excluído, inexistente e código desconhecido → erro', async () => {
    const linhas: number[] = [];
    const bytes = await mexer(original, (pl) => {
      linhas.push(pl.acrescentar('Códigos', { Vídeo: 'Laje', ID: 'C0001', Código: 'APOIO-OBRA', 'Citação literal': TEXTOS_DIFICEIS.emoji }));
      linhas.push(pl.acrescentar('Códigos', { Vídeo: 'Laje', ID: 'C0019', Código: 'APOIO-OBRA', 'Citação literal': 'x' }));
      linhas.push(pl.acrescentar('Códigos', { Vídeo: 'Laje', ID: 'C9999', Código: 'APOIO-OBRA', 'Citação literal': 'x' }));
      linhas.push(pl.acrescentar('Códigos', { Vídeo: 'Eduardo', ID: 'C0001', Código: 'UM CÓDIGO QUE NÃO EXISTE', 'Citação literal': 'x' }));
    });
    const a = await analise(p, bytes);
    expect(a.itens.map((i) => i.tipo)).toEqual(['codigo.adicionar']);
    expect(a.itens[0]!.operacoes).toEqual([
      { tipo: 'codigo.adicionar', alvo: L('C0001'), codigo: 'APOIO-OBRA', citacao: TEXTOS_DIFICEIS.emoji, fonte: 'especialista', camada: 'literal' },
    ]);
    expect(a.avisos).toContain(`${AVISOS.citacaoForaDoTexto} (1): Códigos, linha ${linhas[0]}, coluna F.`);
    expect(a.erros).toEqual([
      `Códigos, linha ${linhas[1]}, coluna B: Laje C0019 é um comentário excluído.`,
      `Códigos, linha ${linhas[2]}, coluna B: Laje C9999 não existe no projeto.`,
      `Códigos, linha ${linhas[3]}, coluna C: código desconhecido.`,
    ]);
  });

  test('vista filtrada: linha nova de um comentário fora da vista (existente e elegível) → aceita com o aviso "fora da vista exportada"', async () => {
    const vista = await exportar(p.banco, [L('C0002'), L('C0001')]);
    let linha = 0;
    const bytes = await mexer(vista, (pl) => {
      linha = pl.acrescentar('Códigos', { Vídeo: 'Eduardo', ID: 'C0003', Código: 'APOIO-OBRA', 'Citação literal': '' });
    });
    const a = await analise(p, bytes);
    expect(a.itens.map((i) => i.tipo)).toEqual(['codigo.adicionar']);
    expect(a.avisos).toEqual([`${AVISOS.foraDaVista} (1): Códigos, linha ${linha}, coluna B.`]);
  });
});

describe('linha desalinhada (contrato 2.9) [C3]', () => {
  test('Comentários: Texto original diferente → erro e nada da linha (a Posição mudada na mesma linha não entra)', async () => {
    let linha = 0;
    const bytes = await mexer(original, (pl) => {
      linha = pl.linhaCom(L('C0004'));
      pl.por('Comentários', linha, 'Texto original', 'um texto que não é o do comentário');
      pl.por('Comentários', linha, 'Posição', 'contrário');
    });
    const a = await analise(p, bytes);
    expect(a.itens).toEqual([]);
    expect(a.erros).toEqual([`Comentários, linha ${linha}, coluna G: o texto não confere com o do comentário (linha desalinhada); nada da linha foi importado.`]);
  });

  test('Códigos: Código diferente do da aplicação (com x em Retirar, o x é ignorado); Vídeo + ID de outro comentário → erro', async () => {
    const a1 = aplicacaoDe(p.banco, L('C0003'));
    const a2 = aplicacaoDe(p.banco, L('C0004'));
    let l1 = 0;
    let l2 = 0;
    const bytes = await mexer(original, (pl) => {
      l1 = pl.linhaCod(a1);
      pl.por('Códigos', l1, 'Código', 'CRITICA-OBRA');
      pl.por('Códigos', l1, 'Retirar', 'x');
      l2 = pl.linhaCod(a2);
      pl.por('Códigos', l2, 'ID', 'C0005');
      pl.por('Códigos', l2, 'Retirar', 'x');
    });
    const a = await analise(p, bytes);
    expect(a.itens).toEqual([]);
    expect(a.erros).toEqual([
      `Códigos, linha ${l1}, coluna C: o código não é o da aplicação ${a1} (linha desalinhada); nada da linha foi importado.`,
      `Códigos, linha ${l2}, coluna B: a aplicação ${a2} é de outro comentário (linha desalinhada); nada da linha foi importado.`,
    ]);
  });

  test('célula preenchida à direita da última coluna com cabeçalho → só aviso, e a linha importa', async () => {
    let linha = 0;
    let coluna = 0;
    const bytes = await mexer(original, (pl) => {
      linha = pl.linhaCom(L('C0004'));
      coluna = pl.aba('Comentários').getRow(1).cellCount + 2;
      pl.aba('Comentários').getCell(linha, coluna).value = 'uma nota ao lado';
      pl.por('Comentários', linha, 'Posição', 'indeterminado');
    });
    const a = await analise(p, bytes);
    expect(resumo(a)).toEqual(['L:C0004:posicao posicao.mudar muda']);
    expect(a.erros).toEqual([]);
    expect(a.avisos).toHaveLength(1);
    expect(a.avisos[0]).toMatch(new RegExp(`^${AVISOS_XLSX.aDireita} \\(1\\): Comentários, linha ${linha}, coluna [A-Z]+\\.$`));
  });

  test('texto colado na coluna ID (linha deslocada): erro sem repetir o que a célula traz (revisão da Tarefa 7)', async () => {
    const COLADO = 'um comentário inteiro colado no lugar errado';
    let l1 = 0;
    let l2 = 0;
    const bytes = await mexer(original, (pl) => {
      l1 = pl.linhaCom(L('C0004'));
      pl.por('Comentários', l1, 'ID', COLADO);
      l2 = pl.acrescentar('Códigos', { Vídeo: 'Laje', ID: COLADO, Código: 'APOIO-OBRA', 'Citação literal': 'x' });
    });
    const a = await analise(p, bytes);
    expect(a.itens).toEqual([]);
    expect(a.erros).toEqual([
      `Comentários, linha ${l1}, coluna B: o ID não é de um comentário (linha desalinhada); nada da linha foi importado.`,
      `Códigos, linha ${l2}, coluna B: o ID não é de um comentário (linha desalinhada); nada da linha foi importado.`,
    ]);
    for (const m of [...a.erros, ...a.avisos]) expect(m).not.toContain('colado');
  });

  test('linha de Códigos com o Vídeo estragado e o ID da aplicação bom: erro da linha, e ela não conta como apagada', async () => {
    const id = aplicacaoDe(p.banco, L('C0003'));
    let linha = 0;
    const bytes = await mexer(original, (pl) => {
      linha = pl.linhaCod(id);
      pl.por('Códigos', linha, 'Vídeo', 'Outro vídeo');
    });
    const a = await analise(p, bytes);
    expect(a.erros).toEqual([`Códigos, linha ${linha}, coluna A: o vídeo não é Laje nem Eduardo (linha desalinhada); nada da linha foi importado.`]);
    expect(a.avisos).toEqual([]);
  });

  test('células mescladas nas colunas importadas: só a primeira da mescla é lida; as outras não viram mudança, com aviso', async () => {
    let anc = 0;
    let col = 0;
    const bytes = await mexer(original, (pl) => {
      // Laje C0001 (âncora) e Laje C0002, que tem um comentário rápido: na mescla, a célula dela fica vazia
      anc = pl.linhaCom(L('C0001'));
      col = pl.col('Comentários', 'Comentário rápido');
      expect(pl.linhaCom(L('C0002'))).toBe(anc + 1);
      pl.aba('Comentários').mergeCells(anc, col, anc + 1, col);
    });
    const a = await analise(p, bytes);
    expect(a.itens).toEqual([]);
    expect(a.erros).toEqual([]);
    expect(a.avisos).toEqual([`${AVISOS_XLSX.mesclada} (1): Comentários, linha ${anc + 1}, coluna ${colunaParaLetra(col)}.`]);
  });
});

describe('o que só se confere e os erros de linha (I6)', () => {
  test('Citação literal mudada numa linha com ID → aviso, nada; linha copiada e ID inexistente → erro', async () => {
    const a1 = aplicacaoDe(p.banco, L('C0003'));
    let l1 = 0;
    let copia = 0;
    let inexistente = 0;
    const bytes = await mexer(original, (pl) => {
      l1 = pl.linhaCod(a1);
      pl.por('Códigos', l1, 'Citação literal', 'outra citação');
      copia = pl.copiarLinha('Códigos', pl.linhaCod(aplicacaoDe(p.banco, L('C0004'))));
      inexistente = pl.acrescentar('Códigos', { Vídeo: 'Laje', ID: 'C0001', Código: 'APOIO-OBRA', 'Citação literal': 'x', 'ID da aplicação': 99_999 });
    });
    const a = await analise(p, bytes);
    expect(a.itens).toEqual([]);
    expect(a.avisos).toEqual([`${AVISOS.citacaoMudada} (1): Códigos, linha ${l1}, coluna F.`]);
    expect(a.erros).toEqual([
      `Códigos, linha ${copia}, coluna K: o ID da aplicação ${aplicacaoDe(p.banco, L('C0004'))} está repetido (linha copiada); a linha foi ignorada.`,
      `Códigos, linha ${inexistente}, coluna K: o ID da aplicação 99999 não está na exportação.`,
    ]);
  });

  test('Vídeo + ID repetido em Comentários → erro nas duas linhas, as duas ignoradas', async () => {
    let l1 = 0;
    let l2 = 0;
    const bytes = await mexer(original, (pl) => {
      l1 = pl.linhaCom(L('C0004'));
      l2 = pl.copiarLinha('Comentários', l1);
      pl.por('Comentários', l2, 'Posição', 'contrário');
    });
    const a = await analise(p, bytes);
    expect(a.itens).toEqual([]);
    expect(a.erros).toEqual([
      `Comentários, linha ${l1}, coluna B: Laje C0004 aparece em mais de uma linha; as linhas foram ignoradas.`,
      `Comentários, linha ${l2}, coluna B: Laje C0004 aparece em mais de uma linha; as linhas foram ignoradas.`,
    ]);
  });

  test('coluna 0/1 de código, metadado e Grupos do esquema ativo mudados → aviso com aba, linha e coluna; nada', async () => {
    let linha = 0;
    const letras: string[] = [];
    const bytes = await mexer(original, (pl) => {
      linha = pl.linhaCom(L('C0004'));
      for (const cab of ['Autor (anonimizado)', 'APOIO-OBRA', 'Grupos do esquema ativo']) {
        letras.push(colunaParaLetra(pl.col('Comentários', cab)));
        const c = pl.celula('Comentários', linha, cab);
        c.value = cab === 'APOIO-OBRA' ? (c.value === 1 ? 0 : 1) : 'mudado';
      }
    });
    const a = await analise(p, bytes);
    expect(a.itens).toEqual([]);
    expect(a.erros).toEqual([]);
    expect(a.avisos).toEqual([`${AVISOS_XLSX.conferidaMudada} (3): ${letras.map((l) => `Comentários, linha ${linha}, coluna ${l}`).join(', ')}.`]);
  });

  test('TRUE ou #N/A numa coluna importada → erro; na coluna Curtidas (só conferida) → aviso', async () => {
    let l1 = 0;
    let l2 = 0;
    const bytes = await mexer(original, (pl) => {
      l1 = pl.linhaCom(L('C0004'));
      pl.por('Comentários', l1, 'Comentário rápido', true);
      pl.por('Comentários', l1, 'Curtidas', { error: '#N/A' });
      l2 = pl.linhaCom(L('C0005'));
      pl.por('Comentários', l2, 'Estado de revisão', { error: '#N/A' });
      pl.por('Comentários', l2, 'Curtidas', false);
    });
    const a = await analise(p, bytes);
    expect(a.itens).toEqual([]);
    expect(a.erros).toEqual([
      `Comentários, linha ${l1}, coluna ${await letraDe(original, 'Comentários', 'Comentário rápido')}: valor que não é texto (VERDADEIRO/FALSO ou erro) não é importado.`,
      `Comentários, linha ${l2}, coluna ${await letraDe(original, 'Comentários', 'Estado de revisão')}: valor que não é texto (VERDADEIRO/FALSO ou erro) não é importado.`,
    ]);
    expect(a.avisos).toEqual([`${AVISOS_XLSX.conferidaTipo} (2): Comentários, linha ${l1}, coluna F, Comentários, linha ${l2}, coluna F.`]);
  });
});

function colunaParaLetra(n: number): string {
  let s = '';
  for (let i = n; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}

describe('Posição, estado e comentário rápido', () => {
  test('três células mudadas → exatamente três itens; " Contrario " (com espaço e sem acento) vale; estado desconhecido → erro', async () => {
    let l1 = 0;
    let l2 = 0;
    const bytes = await mexer(original, (pl) => {
      l1 = pl.linhaCom(L('C0004'));
      pl.por('Comentários', l1, 'Posição', ' Contrario ');
      pl.por('Comentários', l1, 'Estado de revisão', 'confiável');
      pl.por('Comentários', pl.linhaCom(E('C0001')), 'Comentário rápido', `${TEXTOS_DIFICEIS.arroba}\r\nmais uma linha`);
      l2 = pl.linhaCom(L('C0005'));
      pl.por('Comentários', l2, 'Estado de revisão', 'talvez');
    });
    const a = await analise(p, bytes);
    expect(resumo(a)).toEqual(['L:C0004:posicao posicao.mudar muda', 'L:C0004:estado estado.mudar muda', 'E:C0001:comentario_rapido comentario_rapido.mudar muda']);
    expect(a.itens.find((i) => i.tipo === 'comentario_rapido.mudar')!.operacoes).toEqual([
      { tipo: 'comentario_rapido.mudar', alvo: E('C0001'), valor: `${TEXTOS_DIFICEIS.arroba.replace('\r', '\n')}\nmais uma linha` },
    ]);
    algum(a.erros, new RegExp(`^Comentários, linha ${l2}, coluna [A-Z]+: rótulo de Estado de revisão desconhecido\\.$`));
    expect(a.erros).toHaveLength(1);
  });

  test('o projeto andou depois da exportação: o campo mexido dos dois lados é conflito desmarcado; o outro muda', async () => {
    aplicarLote(p.banco, { descricao: 'depois da exportação', operacoes: [{ tipo: 'posicao.mudar', alvo: L('C0004'), valor: 'C' }] }, contexto());
    const bytes = await mexer(original, (pl) => {
      const l = pl.linhaCom(L('C0004'));
      pl.por('Comentários', l, 'Posição', 'indeterminado');
      pl.por('Comentários', l, 'Comentário rápido', 'nota nova');
    });
    const a = await analise(p, bytes);
    expect(a.itens.map((i) => [i.id, i.situacao, i.marcado])).toEqual([
      ['L:C0004:posicao', 'conflito', false],
      ['L:C0004:comentario_rapido', 'muda', true],
    ]);
    expect(a.marca.ultimoEvento).toBeLessThan(a.eventoAtual);
  });
});

describe('Anotações [I6]', () => {
  const ANOTACOES = 'Anotações';

  test('texto acrescentado → uma anotacao.criar; o mesmo arquivo importado duas vezes não a traz de novo (também com várias linhas)', async () => {
    const bytes = await mexer(original, (pl) => {
      const c1 = pl.celula('Comentários', pl.linhaCom(L('C0004')), ANOTACOES);
      c1.value = 'uma anotação nova';
      const c2 = pl.celula('Comentários', pl.linhaCom(L('C0001')), ANOTACOES);
      c2.value = `${String(c2.value)}\nacréscimo em\nduas linhas 👨‍👩‍👧`;
    });
    const a = await analise(p, bytes);
    expect(a.itens.map((i) => [i.id, i.operacoes])).toEqual([
      ['L:C0001:anotacao', [{ tipo: 'anotacao.criar', alvo: L('C0001'), texto: 'acréscimo em\nduas linhas 👨‍👩‍👧' }]],
      ['L:C0004:anotacao', [{ tipo: 'anotacao.criar', alvo: L('C0004'), texto: 'uma anotação nova' }]],
    ]);
    expect(a.erros).toEqual([]);
    await aplicar(p, a);
    const segunda = await analise(p, bytes);
    expect(segunda.itens).toEqual([]);
    expect(segunda.erros).toEqual([]);
    algum(segunda.avisos, new RegExp(`^${AVISOS.anotacaoJaExiste} \\(2\\): `));
  });

  test('linhas do acréscimo que já existem saem, com aviso com a contagem; anotação existente editada → aviso; célula cortada → aviso, nada', async () => {
    // uma célula de Anotações acima de 32.767 caracteres sai cortada com a marca
    const longas = Array.from({ length: 4 }, (_, i) => `${i} ${'longa '.repeat(1_600)}`);
    aplicarLote(p.banco, { descricao: 'longas', operacoes: longas.map((texto) => ({ tipo: 'anotacao.criar' as const, alvo: L('C0006'), texto })) }, contexto());
    const exportado = await exportar(p.banco);
    let lRepetida = 0;
    let lEditada = 0;
    let lCortada = 0;
    const bytes = await mexer(exportado, (pl) => {
      lRepetida = pl.linhaCom(L('C0003'));
      const c = pl.celula('Comentários', lRepetida, ANOTACOES);
      c.value = `${String(c.value)}\nsegunda linha da nota\numa linha nova`;
      lEditada = pl.linhaCom(L('C0002'));
      const e = pl.celula('Comentários', lEditada, ANOTACOES);
      e.value = String(e.value).replace('depois', 'DEPOIS');
      lCortada = pl.linhaCom(L('C0006'));
      const k = pl.celula('Comentários', lCortada, ANOTACOES);
      expect(String(k.value).endsWith(MARCA_CORTE)).toBe(true);
      // dentro do limite de 32.767 (acima dele o arquivo inteiro é recusado): muda o primeiro caractere
      k.value = `X${String(k.value).slice(1)}`;
    });
    const a = await analise(p, bytes);
    expect(a.itens.map((i) => [i.id, i.operacoes])).toEqual([['L:C0003:anotacao', [{ tipo: 'anotacao.criar', alvo: L('C0003'), texto: 'uma linha nova' }]]]);
    const letra = await letraDe(exportado, 'Comentários', ANOTACOES);
    expect(a.avisos).toContain(`${AVISOS.linhasRepetidas} (1): Comentários, linha ${lRepetida}, coluna ${letra} (1 linha).`);
    expect(a.avisos).toContain(`${AVISOS.anotacaoMudada} (1): Comentários, linha ${lEditada}, coluna ${letra}.`);
    expect(a.avisos).toContain(`${AVISOS.anotacaoCortada} (1): Comentários, linha ${lCortada}, coluna ${letra}.`);
    expect(a.erros).toEqual([]);
  });
});

describe('a marca (contrato 2.9)', () => {
  const tirarLeia = (pl: Planilha) => {
    const ws = pl.aba('Leia primeiro');
    for (let i = ws.rowCount; i >= 1; i--) if (['Projeto', 'Último evento', 'Hash do último evento'].includes(String(ws.getCell(i, 1).value))) ws.spliceRows(i, 1);
  };
  const sistemica = (pl: Planilha) => pl.wb.removeWorksheet(pl.aba('_sistemica').id);

  test('_sistemica apagada → a marca vem da Leia primeiro (com aviso) e a análise segue', async () => {
    const a = await analise(p, await mexer(original, sistemica));
    expect(a.itens).toEqual([]);
    expect(a.erros).toEqual([]);
    expect(a.avisos).toEqual([`${AVISOS_XLSX.marcaDaReserva} (1): Leia primeiro.`]);
    expect(a.marca).toEqual(lerMarca(p.banco));
  });

  test('as duas apagadas → Recusa; outro projeto ou hash diferente → Recusa', async () => {
    expect(await recusa(p, await mexer(original, (pl) => { sistemica(pl); tirarLeia(pl); }))).toBe(MENSAGENS_XLSX.semMarca);
    const outro = await mexer(original, (pl) => {
      const ws = pl.aba('_sistemica');
      for (let i = 1; i <= ws.rowCount; i++) if (ws.getCell(i, 1).value === 'idProjeto') ws.getCell(i, 2).value = 'outro-projeto-0000';
    });
    expect(await recusa(p, outro)).toBe('Este arquivo foi exportado de outro projeto.');
    const hash = await mexer(original, (pl) => {
      const ws = pl.aba('_sistemica');
      for (let i = 1; i <= ws.rowCount; i++) if (ws.getCell(i, 1).value === 'hashUltimoEvento') ws.getCell(i, 2).value = '0'.repeat(64);
    });
    expect(await recusa(p, hash)).toMatch(/não confere com o registro deste projeto/);
  });
});

describe('fórmulas e datas', () => {
  test('=HYPERLINK("x") em Comentário rápido → erro "fórmula não é importada"; data → erro', async () => {
    let l1 = 0;
    let l2 = 0;
    const bytes = await mexer(original, (pl) => {
      l1 = pl.linhaCom(L('C0004'));
      pl.por('Comentários', l1, 'Comentário rápido', { formula: 'HYPERLINK("https://exemplo.invalid","x")', result: 'x' });
      l2 = pl.linhaCom(L('C0005'));
      pl.por('Comentários', l2, 'Comentário rápido', new Date(Date.UTC(2026, 0, 2)));
    });
    const a = await analise(p, bytes);
    expect(a.itens).toEqual([]);
    algum(a.erros, new RegExp(`^Comentários, linha ${l1}, coluna [A-Z]+: fórmula não é importada\\.$`));
    algum(a.erros, new RegExp(`^Comentários, linha ${l2}, coluna [A-Z]+: data não é importada\\.$`));
  });
});

describe('vista filtrada', () => {
  test('reimportada sem mudança → zero itens; os comentários de fora da vista não aparecem (nem como linha apagada)', async () => {
    const vista = await exportar(p.banco, [E('C0003'), L('C0002'), L('C0001')]);
    for (const bytes of [vista, await mexer(vista)]) {
      const a = await analise(p, bytes);
      expect({ itens: a.itens, avisos: a.avisos, erros: a.erros }).toEqual({ itens: [], avisos: [], erros: [] });
    }
  });
});

describe('nenhum texto de comentário nas mensagens [I14]', () => {
  test('com todo tipo de mudança, avisos e erros só citam aba, linha, coluna, rótulo e id de código', async () => {
    const bytes = await mexer(original, (pl) => {
      for (const alvo of [L('C0001'), L('C0002'), E('C0001'), L('C0004')]) {
        const l = pl.linhaCom(alvo);
        pl.por('Comentários', l, 'Texto original', `${String(pl.celula('Comentários', l, 'Texto original').value)} mudado`);
      }
      const l = pl.linhaCom(L('C0003'));
      pl.por('Comentários', l, 'Autor (anonimizado)', 'mudado');
      pl.por('Comentários', l, 'Anotações', 'outra coisa');
      pl.acrescentar('Códigos', { Vídeo: 'Laje', ID: 'C0005', Código: TEXTOS_DIFICEIS.formula, 'Citação literal': TEXTOS_DIFICEIS.arroba });
      pl.acrescentar('Códigos', { Vídeo: 'Laje', ID: 'C0005', Código: 'APOIO-OBRA', 'Citação literal': TEXTOS_DIFICEIS.sinais });
      pl.por('Códigos', pl.linhaCod(aplicacaoDe(p.banco, L('C0007'))), 'Citação literal', 'mudada');
    });
    const a = await analise(p, bytes);
    expect(a.erros.length).toBeGreaterThan(3);
    expect(a.avisos.length).toBeGreaterThan(2);
    const textos = [
      ...(p.banco.prepare('SELECT texto FROM comentario').all() as { texto: string }[]).map((r) => r.texto),
      ...(p.banco.prepare('SELECT citacao AS texto FROM aplicacao').all() as { texto: string }[]).map((r) => r.texto),
      ...(p.banco.prepare('SELECT texto FROM anotacao').all() as { texto: string }[]).map((r) => r.texto),
      ...Object.values(TEXTOS_DIFICEIS),
    ]
      .flatMap((t) => t.split(/\r\n|\r|\n/))
      .map((t) => t.trim())
      .filter((t) => t.length >= 8);
    expect(textos.length).toBeGreaterThan(50);
    for (const m of [...a.avisos, ...a.erros]) for (const t of textos) expect(m.includes(t), `"${t}" em "${m}"`).toBe(false);
  });
});

describe('formas do XML que outros programas gravam (revisão da Tarefa 7)', () => {
  /** A célula `celula` (XML) acrescentada no fim da linha `linha` da aba (o leitor acha a célula pelo endereço). */
  const comCelula = (xml: string, linha: number, celula: string) =>
    xml.replace(new RegExp(`(<row r="${linha}"[^>]*>[\\s\\S]*?)(</row>)`), `$1${celula}$2`);
  /** O endereço da coluna `cab` na linha de `alvo`, no arquivo exportado. */
  async function endereco(cab: string, alvo: Alvo): Promise<{ ref: string; linha: number }> {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(original as unknown as ExcelJS.Buffer);
    const pl = new Planilha(wb);
    const linha = pl.linhaCom(alvo);
    return { ref: `${colunaParaLetra(pl.col('Comentários', cab))}${linha}`, linha };
  }
  const abaComentarios = async () => (await entradasDe(original)).get(ARQUIVO_DA_ABA.Comentários)!.toString('utf8');

  test('t="d" vira erro de data; tipo desconhecido vira erro do item; t="str" sem fórmula é texto (as entidades uma vez só)', async () => {
    const r4 = await endereco('Comentário rápido', L('C0004'));
    const r5 = await endereco('Comentário rápido', L('C0005'));
    const r6 = await endereco('Comentário rápido', L('C0006'));
    let xml = await abaComentarios();
    xml = comCelula(xml, r4.linha, `<c r="${r4.ref}" t="d"><v>2026-01-02T00:00:00Z</v></c>`);
    xml = comCelula(xml, r5.linha, `<c r="${r5.ref}" t="zz"><v>123</v></c>`);
    xml = comCelula(xml, r6.linha, `<c r="${r6.ref}" t="str"><v>a &amp;lt; b</v></c>`);
    const a = await analise(p, await rezipar(original, { [ARQUIVO_DA_ABA.Comentários]: xml }));
    expect(a.erros).toEqual([
      `Comentários, linha ${r4.linha}, coluna ${r4.ref.replace(/\d+$/, '')}: data não é importada.`,
      `Comentários, linha ${r5.linha}, coluna ${r5.ref.replace(/\d+$/, '')}: valor que não é texto (VERDADEIRO/FALSO ou erro) não é importado.`,
    ]);
    expect(a.itens.map((i) => [i.id, i.operacoes])).toEqual([['L:C0006:comentario_rapido', [{ tipo: 'comentario_rapido.mudar', alvo: L('C0006'), valor: 'a &lt; b' }]]]);
  });

  test('células sem o endereço (r) são lidas pela posição; texto em linha com fonética: só o texto, sem a fonética no teto', async () => {
    const m = await entradasDe(original);
    const sis = m.get(ARQUIVO_DA_ABA._sistemica)!.toString('utf8').replace(/ r="[A-Z]+\d+"/g, '');
    const r4 = await endereco('Comentário rápido', L('C0004'));
    const xml = comCelula(await abaComentarios(), r4.linha, `<c r="${r4.ref}" t="inlineStr"><is><t>nota curta</t><rPh sb="0" eb="1"><t>${'x'.repeat(40_000)}</t></rPh></is></c>`);
    const a = await analise(p, await rezipar(original, { [ARQUIVO_DA_ABA._sistemica]: sis, [ARQUIVO_DA_ABA.Comentários]: xml }));
    expect(a.avisos).toEqual([]);
    expect(a.erros).toEqual([]);
    expect(a.itens.map((i) => [i.id, i.arquivo])).toEqual([['L:C0004:comentario_rapido', 'nota curta']]);
  });

  test('fórmula acima de 8.192 caracteres → Recusa com a aba e o endereço', async () => {
    const r4 = await endereco('Comentário rápido', L('C0004'));
    const xml = comCelula(await abaComentarios(), r4.linha, `<c r="${r4.ref}"><f>${'A'.repeat(8_193)}</f></c>`);
    expect(await recusa(p, await rezipar(original, { [ARQUIVO_DA_ABA.Comentários]: xml }))).toBe(MENSAGENS_XLSX.formula('Comentários', r4.ref));
  });

  test('nomes de XML com prefixo (x:row) → Recusa clara (não "sem marca")', async () => {
    const xml = (await abaComentarios())
      .replace(/<(\/?)(worksheet|sheetData|row|c|v|f|is|t)([\s>/])/g, '<$1x:$2$3')
      .replace('xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', 'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"');
    expect(await recusa(p, await rezipar(original, { [ARQUIVO_DA_ABA.Comentários]: xml }))).toBe(MENSAGENS_XLSX.prefixo('A aba Comentários'));
    // nos estilos, a mesma recusa, com a parte no singular
    const estilos = '<x:styleSheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:cellXfs count="1"><x:xf/></x:cellXfs></x:styleSheet>';
    expect(await recusa(p, await rezipar(original, { 'xl/styles.xml': estilos }))).toMatch(/^A parte dos estilos usa nomes de XML com prefixo/);
  });

  test('textos compartilhados achados pela relação do livro (outra parte); sem eles, a célula que os usa → Recusa', async () => {
    const m = await entradasDe(original);
    const rels = m.get('xl/_rels/workbook.xml.rels')!.toString('utf8');
    expect(rels).toMatch(/Target="sharedStrings\.xml"/);
    const movido = await rezipar(original, {
      'xl/sharedStrings.xml': null,
      'xl/textos/compartilhados.xml': m.get('xl/sharedStrings.xml')!,
      'xl/_rels/workbook.xml.rels': rels.replace('Target="sharedStrings.xml"', 'Target="textos/compartilhados.xml"'),
    });
    const a = await analise(p, movido);
    expect({ itens: a.itens, avisos: a.avisos, erros: a.erros }).toEqual({ itens: [], avisos: [], erros: [] });
    expect(await recusa(p, await rezipar(original, { 'xl/sharedStrings.xml': null }))).toMatch(/^A aba Leia primeiro usa um texto compartilhado que não está no arquivo \(A\d+\)\.$/);
  });

  test('uma parte em UTF-16 que a leitura não usa (customXml) não recusa o arquivo (Fable M6)', async () => {
    const utf16 = Buffer.from(`﻿<?xml version="1.0" encoding="UTF-16"?><dados/>`, 'utf16le');
    const a = await analise(p, await rezipar(original, { 'customXml/item1.xml': utf16 }));
    expect({ itens: a.itens, avisos: a.avisos, erros: a.erros }).toEqual({ itens: [], avisos: [], erros: [] });
  });

  test('escapes _xHHHH_ literais nos campos importáveis: a ida e volta não acusa mudança (Opus M3)', async () => {
    aplicarLote(
      p.banco,
      {
        descricao: 'escapes',
        operacoes: [
          { tipo: 'comentario_rapido.mudar', alvo: L('C0007'), valor: TEXTOS_DIFICEIS.escapes },
          { tipo: 'anotacao.criar', alvo: L('C0008'), texto: TEXTOS_DIFICEIS.escapes },
        ],
      },
      contexto(),
    );
    const bytes = await exportar(p.banco);
    const a = await analise(p, bytes);
    expect({ itens: a.itens, avisos: a.avisos, erros: a.erros }).toEqual({ itens: [], avisos: [], erros: [] });
  });
});

describe('arquivo hostil (Review Focus 4) [I7]', () => {
  test('DTD numa aba, UTF-16, entrada repetida, cifrada e ../x → Recusa', async () => {
    const aba = (await entradasDe(original)).get(ARQUIVO_DA_ABA.Comentários)!.toString('utf8');
    expect(await recusa(p, await rezipar(original, { [ARQUIVO_DA_ABA.Comentários]: aba.replace('?>', '?><!DOCTYPE worksheet [<!ENTITY x "y">]>') }))).toMatch(/DTD/);
    expect(await recusa(p, await rezipar(original, { 'xl/sharedStrings.xml': Buffer.from(`﻿<?xml version="1.0" encoding="UTF-16"?><sst/>`, 'utf16le') }))).toMatch(/não está em UTF-8/);
    const m = await entradasDe(original);
    const lista = [...m].map(([nome, dados]) => ({ nome, dados }));
    expect(await recusa(p, await zipNaMemoria([...lista, { nome: 'xl/workbook.xml', dados: '<x/>' }]))).toMatch(/^Entrada repetida/);
    expect(await recusa(p, cifrarNoZip(await zipNaMemoria(lista), 'xl/styles.xml'))).toMatch(/^Entrada cifrada/);
    const comFora = await zipNaMemoria([...lista, { nome: 'aa/x.xml', dados: '<x/>' }]);
    expect(await recusa(p, trocarNomeNoZip(comFora, 'aa/x.xml', '../x.xml'))).toMatch(/^Entrada com caminho recusado/);
  });

  test('mesclagem gigante e 1.001 mesclagens → Recusa', async () => {
    const aba = (await entradasDe(original)).get(ARQUIVO_DA_ABA.Comentários)!.toString('utf8');
    const com = (merges: string[]) => aba.replace('</sheetData>', `</sheetData><mergeCells count="${merges.length}">${merges.map((r) => `<mergeCell ref="${r}"/>`).join('')}</mergeCells>`);
    expect(await recusa(p, await rezipar(original, { [ARQUIVO_DA_ABA.Comentários]: com(['A1:XFD1048576']) }))).toBe(MENSAGENS_XLSX.mesclagemGrande('Comentários'));
    const muitas = Array.from({ length: 1_001 }, (_, i) => `BA${i + 1}:BB${i + 1}`);
    expect(await recusa(p, await rezipar(original, { [ARQUIVO_DA_ABA.Comentários]: com(muitas) }))).toBe(MENSAGENS_XLSX.mesclagens('Comentários'));
  });

  test('célula com 40 mil caracteres (com a aba e o endereço) e coluna além da 200 → Recusa', async () => {
    let endereco = '';
    const longa = await mexer(original, (pl) => {
      const l = pl.linhaCom(L('C0004'));
      endereco = `${colunaParaLetra(pl.col('Comentários', 'Comentário rápido'))}${l}`;
      pl.por('Comentários', l, 'Comentário rápido', 'a'.repeat(40_000));
    });
    // a recusa diz a aba e o endereço da célula (revisão da Tarefa 7, M4)
    expect(await recusa(p, longa)).toBe(MENSAGENS_XLSX.celula('Comentários', endereco));
    const larga = await mexer(original, (pl) => (pl.aba('Códigos').getCell(3, 201).value = 'x'));
    expect(await recusa(p, larga)).toBe(MENSAGENS_XLSX.colunas('Códigos'));
  });

  test('o que o ExcelJS montaria passa dos tetos de leitura (células, textos compartilhados) → Recusa, antes do ExcelJS', async () => {
    const m = await entradasDe(original);
    const aba = m.get(ARQUIVO_DA_ABA.Códigos)!.toString('utf8');
    const vazias = Array.from({ length: 100 }, (_, i) => `<row r="${i + 1000}">${'<c/>'.repeat(10_001)}</row>`).join('');
    expect(await recusa(p, await rezipar(original, { [ARQUIVO_DA_ABA.Códigos]: aba.replace('</sheetData>', `${vazias}</sheetData>`) }))).toBe(MENSAGENS_XLSX.celulasDemais);
    const textos = `<?xml version="1.0" encoding="UTF-8"?>\n<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${'<si><t>a</t></si>'.repeat(500_001)}</sst>`;
    expect(await recusa(p, await rezipar(original, { 'xl/sharedStrings.xml': textos }))).toBe(MENSAGENS_XLSX.textosDemais);
  });

  test('6.000 linhas em Comentários: para no teto, antes de ler o resto (o XML quebrado depois dele nunca é lido)', async () => {
    const aba = (await entradasDe(original)).get(ARQUIVO_DA_ABA.Comentários)!.toString('utf8');
    const linhas = Array.from({ length: 6_000 }, (_, i) => `<row r="${i + 2}"><c r="A${i + 2}" t="inlineStr"><is><t>Laje</t></is></c></row>`).join('');
    const xml = aba.replace(/<sheetData>[\s\S]*<\/sheetData>/, `<sheetData>${linhas}<row><c><<<< quebrado</sheetData>`);
    expect(await recusa(p, await rezipar(original, { [ARQUIVO_DA_ABA.Comentários]: xml }))).toBe(MENSAGENS_XLSX.linhas('Comentários', 5_000));
  });

  test('XML malformado com uma cadeia reconhecível: ErroLeituraXml, sem a cadeia na mensagem', async () => {
    const aba = (await entradasDe(original)).get(ARQUIVO_DA_ABA.Comentários)!.toString('utf8');
    const ruim = await rezipar(original, { [ARQUIVO_DA_ABA.Comentários]: aba.replace('</sheetData>', '<row><c>CADEIA-RECONHECIVEL-7Q</x></sheetData>') });
    const erro = await analisar(p, ruim).then(
      () => null,
      (e: unknown) => e,
    );
    expect(erro).toBeInstanceOf(ErroLeituraXml);
    expect(erro).toMatchObject({ name: 'ErroLeituraXml', code: 'EXML' });
    expect(String((erro as Error).message)).not.toContain('CADEIA');
    expect(String((erro as Error).stack)).not.toContain('CADEIA');
  });
});
