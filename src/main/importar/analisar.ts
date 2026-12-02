// Trabalho `analisar-importacao` (contrato 2.9 e 4, v1.9): roda na thread dos trabalhos fora da janela. O arquivo já foi
// lido num processo isolado (revisão da Tarefa 7, Critical: uma falta de memória fatal do V8 ao ler um arquivo hostil
// numa thread derrubaria o processo inteiro), que gravou as células normalizadas e a marca (ou a recusa) na pasta do
// trabalho (`ler-arquivo.ts`). A thread lê esse resultado, confere a marca e monta a base no evento dela
// (`lerBaseEAtual`, só quando ele não é o último), lê o modelo exportado da base (as colunas só conferidas e as linhas
// apagadas), monta o que o arquivo diz (`estadoDoArquivo`) e compara em três vias. Devolve a `AnaliseGuardada` ou
// `{ recusa }` (em português, sem texto de comentário).
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ErroQdpx, lerGuidsGravados } from '../../exportar/guid';
import { lerModelo } from '../../exportar/modelo';
import { planejarQdpx, type PlanoQdpx } from '../../exportar/qdpx';
import { abrirBanco } from '../db/abrir';
import { ErroCancelado, type CtxTrabalho } from '../trabalho/erros';
import { EntradaTrabalhoAnalisarZ, NOME_BASE_IMPORTAR, NOME_COPIA_IMPORTAR, NOME_LIDA_IMPORTAR } from './analisar-entrada';
import { AVISOS_XLSX, estadoDoArquivo, modeloBase } from './arquivo-xlsx';
import { compararTresVias, RecusaComparacao, type AnaliseGuardada, type ResultadoComparacao } from './comparar';
import { lerBaseEAtual } from './estado';
import { lerResultado } from './ler-arquivo';
import { lerQdpx, lerResultadoQdpx, type QdpxLido } from './ler-qdpx';
import { lerPlanilhaExportada, type PlanilhaLida } from './ler-xlsx';
import { qdpxParaEstadoArquivo, type CasamentosQdpx } from './qdpx-para-arquivo';

export { ErroLeituraXlsx, ErroLeituraXml } from './ler-xlsx';
export { mensagemArquivoGrande } from './ler-arquivo';

export type EntradaAnalise = {
  /** Só o nome do arquivo (vai para a análise e para a descrição do lote). */
  nomeArquivo: string;
  /** Pasta do projeto, com `manifesto.json` e `origem/` (só lida, para montar a base). */
  pastaProjeto: string;
  /** A cópia instantânea do projeto (só lida): o atual, e de onde a base é montada. */
  copiaViva: string;
  /** Onde montar a base, quando a marca não é o último evento (não pode existir). */
  destinoBase: string;
};
export type CtxAnalise = {
  progresso?(feito: number, total: number | null): void;
  cancelado?(): boolean;
  /** (QDPX) As contagens do casamento (só números), para o relatório e o gancho dos arquivos reais. */
  aoCasar?(c: CasamentosQdpx): void;
};

/** A comparação em três vias, com os tetos da saída (revisão da Tarefa 9): acima deles, a recusa. */
function comparar(...a: Parameters<typeof compararTresVias>): ResultadoComparacao | { recusa: string } {
  try {
    return compararTresVias(...a);
  } catch (e) {
    if (e instanceof RecusaComparacao) return { recusa: e.message };
    throw e;
  }
}

/** O nome do arquivo como a análise o guarda: sem pasta, sem controles, até 200 caracteres (contrato 2.9). */
function nomeGuardado(nome: string, padrao = 'planilha.xlsx'): string {
  const limpo = nome.replace(/[\\/\u0000-\u001f\u007f]/g, '_').trim();
  return (limpo.length > 200 ? limpo.slice(0, 200) : limpo) || padrao;
}

/** A análise (contrato 2.9) da planilha já lida, até a comparação em três vias. `aberto`: o arquivo parece aberto noutro programa. */
export function analisarLida(
  lida: PlanilhaLida,
  sha256: string,
  e: EntradaAnalise,
  ctx: CtxAnalise = {},
  aberto = false,
): AnaliseGuardada | { recusa: string } {
  const FASES = 3;
  let feito = 0;
  const avancar = () => {
    ctx.progresso?.(++feito, FASES);
    if (ctx.cancelado?.()) throw new ErroCancelado();
  };
  ctx.progresso?.(0, FASES);

  // a base (o evento da marca) e o atual, da mesma cópia; a marca é conferida nela (outro projeto, evento, hash)
  const bases = lerBaseEAtual(
    { pastaProjeto: e.pastaProjeto, copiaViva: e.copiaViva, marca: lida.marca, destinoBase: e.destinoBase },
    { progresso: () => ctx.progresso?.(feito, FASES), cancelado: () => ctx.cancelado?.() ?? false },
  );
  if ('recusa' in bases) return bases;
  avancar();

  // o modelo exportado da base: o banco montado, ou a própria cópia quando a marca é o último evento
  const banco = abrirBanco(existsSync(e.destinoBase) ? e.destinoBase : e.copiaViva, { somenteLeitura: true });
  let modelo;
  try {
    modelo = modeloBase(lerModelo(banco, lida.marca));
  } finally {
    banco.fechar();
  }
  avancar();

  const arquivo = estadoDoArquivo(lida, modelo);
  if (aberto) arquivo.avisos.unshift({ tipo: AVISOS_XLSX.arquivoAberto, rotulo: 'o arquivo escolhido' });
  const r = comparar(bases.base, arquivo, bases.atual);
  if ('recusa' in r) return r;
  ctx.progresso?.(FASES, FASES);
  return {
    formato: 'xlsx', arquivo: nomeGuardado(e.nomeArquivo), sha256, marca: lida.marca, eventoAtual: bases.eventoAtual, hashAtual: bases.hashAtual,
    itens: r.itens, avisos: r.avisos, erros: r.erros,
  };
}

/**
 * A análise inteira, com a leitura no próprio processo (os testes e a paridade, com arquivos que não são hostis; o app
 * lê sempre no processo isolado).
 */
export async function analisarPlanilha(e: EntradaAnalise & { bytes: Uint8Array }, ctx: CtxAnalise = {}): Promise<AnaliseGuardada | { recusa: string }> {
  const sha256 = createHash('sha256').update(e.bytes).digest('hex');
  const lida = await lerPlanilhaExportada(e.bytes);
  if ('recusa' in lida) return lida;
  return analisarLida(lida, sha256, e, ctx);
}

/** A ida não se refaz no estado da marca (a exportação a teria recusado): o arquivo não confere com o registro. */
export const MENSAGEM_IDA_QDPX = 'O arquivo não confere com o projeto: a exportação do QDPX não se refaz no evento da marca.';

/**
 * A análise do QDPX (contrato 2.10, Tarefa 9) já lido: a base e o atual (a marca conferida na cópia), a ida refeita no
 * estado da marca (`planejarQdpx` no banco da base: o que foi exportado e com que GUID), os GUIDs guardados no atual,
 * o que o arquivo diz (`qdpxParaEstadoArquivo`) e a comparação em três vias.
 */
export function analisarQdpxLido(lido: QdpxLido, sha256: string, e: EntradaAnalise, ctx: CtxAnalise = {}): AnaliseGuardada | { recusa: string } {
  const FASES = 3;
  let feito = 0;
  const avancar = () => {
    ctx.progresso?.(++feito, FASES);
    if (ctx.cancelado?.()) throw new ErroCancelado();
  };
  ctx.progresso?.(0, FASES);
  const bases = lerBaseEAtual(
    { pastaProjeto: e.pastaProjeto, copiaViva: e.copiaViva, marca: lido.marca, destinoBase: e.destinoBase },
    { progresso: () => ctx.progresso?.(feito, FASES), cancelado: () => ctx.cancelado?.() ?? false },
  );
  if ('recusa' in bases) return bases;
  avancar();

  // a ida, refeita no banco da base (o montado na marca, ou a própria cópia quando a marca é o último evento)
  const banco = abrirBanco(existsSync(e.destinoBase) ? e.destinoBase : e.copiaViva, { somenteLeitura: true });
  let plano: PlanoQdpx;
  try {
    plano = planejarQdpx(banco, lido.marca);
  } catch (erro) {
    if (erro instanceof ErroQdpx) return { recusa: MENSAGEM_IDA_QDPX };
    throw erro;
  } finally {
    banco.fechar();
  }
  const vivo = abrirBanco(e.copiaViva, { somenteLeitura: true });
  let gravados: Map<string, string>;
  try {
    gravados = lerGuidsGravados(vivo);
  } finally {
    vivo.fechar();
  }
  avancar();

  const q = qdpxParaEstadoArquivo(lido, plano, bases.base, bases.atual, gravados);
  if ('recusa' in q) return q;
  ctx.aoCasar?.(q.casamentos);
  const r = comparar(bases.base, q.arquivo, bases.atual);
  if ('recusa' in r) return r;
  ctx.progresso?.(FASES, FASES);
  return {
    formato: 'qdpx', arquivo: nomeGuardado(e.nomeArquivo, 'projeto.qdpx'), sha256, marca: lido.marca, eventoAtual: bases.eventoAtual, hashAtual: bases.hashAtual,
    itens: r.itens, avisos: r.avisos, erros: r.erros,
  };
}

/** A análise do QDPX inteira, com a leitura no próprio processo (os testes; o app lê sempre no processo isolado). */
export async function analisarQdpx(e: EntradaAnalise & { bytes: Uint8Array }, ctx: CtxAnalise = {}): Promise<AnaliseGuardada | { recusa: string }> {
  const sha256 = createHash('sha256').update(e.bytes).digest('hex');
  const lido = await lerQdpx(e.bytes);
  if ('recusa' in lido) return lido;
  return analisarQdpxLido(lido, sha256, e, ctx);
}

/** O trabalho: lê o resultado da leitura isolada (na pasta do trabalho) e analisa sobre a cópia instantânea. */
export async function trabalhoAnalisarImportacao(entrada: unknown, ctx: CtxTrabalho): Promise<AnaliseGuardada | { recusa: string }> {
  const e = EntradaTrabalhoAnalisarZ.parse(entrada);
  if (e.formato === 'qdpx') {
    const q = lerResultadoQdpx(join(ctx.pastaTemp, NOME_LIDA_IMPORTAR));
    if ('recusa' in q) return q;
    return analisarQdpxLido(
      q.lido,
      q.sha256,
      { nomeArquivo: e.nomeArquivo, pastaProjeto: e.pastaProjeto, copiaViva: join(ctx.pastaTemp, NOME_COPIA_IMPORTAR), destinoBase: join(ctx.pastaTemp, NOME_BASE_IMPORTAR) },
      ctx,
    );
  }
  const r = lerResultado(join(ctx.pastaTemp, NOME_LIDA_IMPORTAR));
  if ('recusa' in r) return r;
  return analisarLida(
    r.lida,
    r.sha256,
    { nomeArquivo: e.nomeArquivo, pastaProjeto: e.pastaProjeto, copiaViva: join(ctx.pastaTemp, NOME_COPIA_IMPORTAR), destinoBase: join(ctx.pastaTemp, NOME_BASE_IMPORTAR) },
    ctx,
    r.aberto,
  );
}

export { NOME_COPIA_IMPORTAR, ROTULO_ANALISAR, TRABALHO_ANALISAR } from './analisar-entrada';
