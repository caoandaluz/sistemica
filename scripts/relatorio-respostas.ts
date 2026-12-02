// Uso: npx tsx scripts/relatorio-respostas.ts <pasta do projeto instalado> <saida.xlsx>
// Planilha para o pesquisador conferir as respostas em bloco de Verificar (contrato 1.3, v1.6): uma aba por grupo com
// respostas (vídeo, ID, operação legível e o texto do comentário) e a aba "Conferência" com o SHA-256 das respostas de
// cada grupo, como guardadas no banco. Lê uma cópia do banco numa pasta temporária: nada é gravado na pasta do projeto.
// A saída fica FORA do repositório e fora da pasta do projeto. O console só mostra números, ids de grupo e hashes.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import type { Operacao } from '../src/compartilhado/operacoes';
import { ROTULO_VIDEO } from '../src/compartilhado/rotulos';
import { abrirBanco, type Banco } from '../src/main/db/abrir';
import { atoresDeOrigem, lerAplicacao, type Ator } from '../src/main/db/aplicar';
import { sha256Respostas } from '../src/main/db/conferidas';
import { lerRespostas, resumoGrupos } from '../src/main/db/verificar';

const REPOSITORIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function dentro(pasta: string, alvo: string): boolean {
  const relativo = path.relative(pasta, alvo);
  return relativo === '' || (!relativo.startsWith('..') && !path.isAbsolute(relativo));
}

/**
 * O caminho real (`realpath`), atravessando junções e links: da parte do caminho que já existe, mais o resto como
 * está (o arquivo de saída, e talvez pastas, ainda não existem).
 */
function caminhoReal(p: string): string {
  const resto: string[] = [];
  let atual = path.resolve(p);
  for (;;) {
    try {
      return path.join(realpathSync.native(atual), ...resto.reverse());
    } catch {
      const acima = path.dirname(atual);
      if (acima === atual) return path.resolve(p);
      resto.push(path.basename(atual));
      atual = acima;
    }
  }
}

/** `alvo` cai em `pasta`, pelo caminho escrito ou pelo real (junções e links). */
function dentroDeVerdade(pasta: string, alvo: string): boolean {
  return dentro(pasta, alvo) || dentro(caminhoReal(pasta), caminhoReal(alvo));
}

export type GrupoRelatorio = { id: string; titulo: string; membros: number; operacoesNao: number; operacoesSim: number; sha256: string };

const ARIAL: Partial<ExcelJS.Font> = { name: 'Arial', size: 10 };
const NEGRITO: Partial<ExcelJS.Font> = { name: 'Arial', size: 10, bold: true };
const TITULO: Partial<ExcelJS.Font> = { name: 'Arial', size: 12, bold: true };
const FUNDO: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8E6DF' } };

const listaDeAtores = (l: Ator[]) => (l.length === 0 ? '(nenhum)' : l.map((a) => (a.regra ? `${a.ator} (${a.regra})` : a.ator)).join(', '));

/** Operação guardada em linguagem de gente: "remover <código> (regra …, citação …)" ou "atores: antes → depois". */
function legivel(banco: Banco, op: Operacao): string {
  switch (op.tipo) {
    case 'codigo.remover': {
      const a = lerAplicacao(banco, op.aplicacaoId);
      if (!a) return `remover a aplicação ${op.aplicacaoId} (não encontrada no projeto)`;
      const regra = a.regra ? `regra ${a.regra}` : 'sem regra';
      return `remover ${a.codigo} (${regra}, ${a.citacao ? `citação “${a.citacao}”` : 'sem citação'})`;
    }
    case 'atores.mudar':
      return `atores: ${listaDeAtores(atoresDeOrigem(banco, op.alvo.video, op.alvo.id))} → ${listaDeAtores(op.valor)}`;
    case 'estado.mudar':
      return `estado: ${op.valor}`;
    default:
      return op.tipo;
  }
}

function cabecalho(linha: ExcelJS.Row): void {
  linha.eachCell((c) => {
    c.font = NEGRITO;
    c.fill = FUNDO;
    c.alignment = { wrapText: true, vertical: 'middle' };
  });
}

/** Monta a planilha a partir de um banco (já uma cópia) e grava em `.parcial` antes do nome final. */
export async function escreverRelatorio(banco: Banco, destino: string): Promise<GrupoRelatorio[]> {
  const wb = new ExcelJS.Workbook();
  const conferencia = wb.addWorksheet('Conferência', { views: [{ state: 'frozen', ySplit: 4 }] });
  conferencia.columns = [{ width: 14 }, { width: 36 }, { width: 10 }, { width: 14 }, { width: 14 }, { width: 70 }];
  conferencia.addRow(['Conferência das respostas em bloco de Verificar']).getCell(1).font = TITULO;
  const nota = conferencia.addRow([
    'Confira as operações na aba de cada grupo. O SHA-256 identifica as respostas exatamente como estão guardadas neste projeto: depois da aprovação do pesquisador, o hash do grupo entra em RESPOSTAS_CONFERIDAS e os botões "Aprovar todos" e "Recusar todos" daquele grupo se ligam. Se as respostas mudarem, o hash muda e o grupo volta a esperar conferência.',
  ]);
  nota.getCell(1).font = ARIAL;
  nota.getCell(1).alignment = { wrapText: true, vertical: 'top' };
  conferencia.mergeCells(2, 1, 2, 6);
  nota.height = 54;
  conferencia.addRow([]);
  cabecalho(conferencia.addRow(['Grupo', 'Título', 'Membros', 'Operações do "não"', 'Operações do "sim"', 'SHA-256 das respostas']));

  const grupos: GrupoRelatorio[] = [];
  const textoDe = banco.prepare('SELECT texto FROM comentario WHERE video = ? AND id = ?');
  for (const g of resumoGrupos(banco).filter((x) => x.temResposta)) {
    const json = (banco.prepare('SELECT respostas AS r FROM grupo_verificar WHERE id = ?').get(g.id) as { r: string }).r;
    const respostas = lerRespostas(g.id, json);
    const info: GrupoRelatorio = {
      id: g.id, titulo: g.titulo, membros: g.membros, operacoesNao: respostas.nao.length, operacoesSim: respostas.sim.length, sha256: sha256Respostas(json),
    };
    grupos.push(info);
    conferencia.addRow([info.id, info.titulo, info.membros, info.operacoesNao, info.operacoesSim, info.sha256]).eachCell((c) => {
      c.font = ARIAL;
      c.alignment = { wrapText: true, vertical: 'top' };
    });

    const aba = wb.addWorksheet(g.id.slice(0, 31), { views: [{ state: 'frozen', ySplit: 5 }] });
    aba.columns = [{ width: 10 }, { width: 6 }, { width: 10 }, { width: 12 }, { width: 70 }, { width: 80 }];
    aba.addRow([`${g.titulo} (${g.id})`]).getCell(1).font = TITULO;
    const exp = aba.addRow([g.explicacao]);
    exp.getCell(1).font = ARIAL;
    aba.mergeCells(2, 1, 2, 6);
    const sim = aba.addRow([
      respostas.sim.length === 0
        ? `"Sim" (Aprovar todos): nenhuma operação guardada; marca como Confiável os membros ainda não revisados (${g.membros} membros). "Não" (Recusar todos): as ${respostas.nao.length} operações abaixo.`
        : `"Sim": ${respostas.sim.length} operações guardadas, mais Confiável para os membros ainda não revisados. "Não": ${respostas.nao.length} operações.`,
    ]);
    sim.getCell(1).font = ARIAL;
    aba.mergeCells(3, 1, 3, 6);
    aba.addRow([]);
    cabecalho(aba.addRow(['Resposta', 'Nº', 'Vídeo', 'ID', 'Operação', 'Texto do comentário']));
    for (const [rotulo, ops] of [['sim', respostas.sim], ['não', respostas.nao]] as const) {
      ops.forEach((op, i) => {
        const alvo = 'alvo' in op ? op.alvo : null;
        const texto = alvo ? ((textoDe.get(alvo.video, alvo.id) as { texto: string } | undefined)?.texto ?? '') : '';
        const linha = aba.addRow([rotulo, i + 1, alvo ? ROTULO_VIDEO[alvo.video] : '', alvo?.id ?? '', legivel(banco, op), texto]);
        linha.eachCell((c) => {
          c.font = ARIAL;
          c.alignment = { wrapText: true, vertical: 'top' };
        });
      });
    }
  }

  mkdirSync(path.dirname(destino), { recursive: true });
  const parcial = `${destino}.parcial`;
  rmSync(parcial, { force: true });
  try {
    await wb.xlsx.writeFile(parcial);
    renameSync(parcial, destino);
  } catch (e) {
    rmSync(parcial, { force: true });
    throw e;
  }
  return grupos;
}

/**
 * Lê o projeto instalado por uma cópia do banco numa pasta temporária e grava a planilha. Recusa a saída dentro do
 * repositório ou da pasta do projeto, e um projeto com transação pela metade (`projeto.sqlite-journal` ao lado).
 */
export async function gerarRelatorio(pastaProjeto: string, saida: string): Promise<GrupoRelatorio[]> {
  const pasta = path.resolve(pastaProjeto);
  const destino = path.resolve(saida);
  if (path.extname(destino).toLowerCase() !== '.xlsx') throw new Error('A saída tem de ser um arquivo .xlsx.');
  // dado real nunca entra no repositório; e nada se grava na pasta do projeto
  if (dentroDeVerdade(REPOSITORIO, destino)) throw new Error(`Saída dentro do repositório (${REPOSITORIO}); use uma pasta fora dele.`);
  if (dentroDeVerdade(pasta, destino)) throw new Error('Saída dentro da pasta do projeto; use uma pasta fora dela.');
  const banco = path.join(pasta, 'projeto.sqlite');
  if (!existsSync(banco)) throw new Error(`Não há projeto.sqlite em ${pasta}.`);
  if (existsSync(`${banco}-journal`)) throw new Error('O projeto tem uma gravação pela metade (projeto.sqlite-journal). Abra e feche o projeto no Sistemica e tente de novo.');

  const tmp = mkdtempSync(path.join(tmpdir(), 'sistemica-relatorio-'));
  try {
    const copia = path.join(tmp, 'projeto.sqlite');
    copyFileSync(banco, copia);
    const b = abrirBanco(copia, { somenteLeitura: true });
    try {
      return await escreverRelatorio(b, destino);
    } finally {
      b.fechar();
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const executadoDireto = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDireto) {
  const [projeto, saida] = process.argv.slice(2);
  if (!projeto || !saida) {
    console.error('Uso: npx tsx scripts/relatorio-respostas.ts <pasta do projeto instalado> <saida.xlsx>');
    process.exit(2);
  }
  gerarRelatorio(projeto, saida).then(
    (grupos) => {
      console.log('Planilha:', path.resolve(saida));
      for (const g of grupos) console.log(`${g.id}: ${g.membros} membros, ${g.operacoesNao} operações do "não", ${g.operacoesSim} do "sim", sha256 ${g.sha256}`);
    },
    (e: unknown) => {
      // só a mensagem do script (caminhos e motivos); erro de JSON pode citar o que leu: dele, só a classe
      console.error(e instanceof SyntaxError ? 'SyntaxError' : e instanceof Error ? e.message : 'falha sem mensagem');
      process.exit(1);
    },
  );
}
