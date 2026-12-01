// Trabalho `exportar-planilha` (contrato 2.8 e 4, v1.9): roda na thread dos trabalhos fora da janela, sobre a cópia
// instantânea que o principal pôs na pasta do trabalho. Lê o modelo (com a vista e o esquema ativo), gera os bytes do
// xlsx, do csv ou do ods e os devolve ao principal, que grava o arquivo. Avisa o progresso por aba e a cada 500 linhas e
// olha o pedido de cancelar nos mesmos pontos. Alvo da vista que não existe volta como dado (`{ recusa }`), não como
// erro: da thread só atravessam a classe e o código de um erro, e a recusa tem de chegar em português.
import { join } from 'node:path';
import { abrirBanco, type Banco } from '../main/db/abrir';
import { pararSeCancelado, type CtxTrabalho } from '../main/trabalho/erros';
import { gerarCsv } from './csv';
import { ErroVistaInexistente, lerMarca, lerModelo } from './modelo';
import { gerarOds } from './ods';
import { EntradaPlanilhaZ, mensagemVistaInexistente, NOME_COPIA } from './planilha-entrada';
import { gerarXlsx } from './xlsx';

/**
 * Gera os bytes da planilha a partir do banco `b` (no app, a cópia instantânea). Progresso: `feito` em linhas escritas,
 * `total` a soma das linhas das abas que vão no arquivo; um aviso por aba e a cada 500 linhas, e o pedido de cancelar é
 * olhado nos mesmos pontos (`ErroCancelado`). Vista com alvo inexistente: `{ recusa }`.
 */
export async function exportarPlanilhaDoBanco(
  b: Banco,
  entrada: unknown,
  ctx: Pick<CtxTrabalho, 'progresso' | 'cancelado'>,
): Promise<Uint8Array | { recusa: string }> {
  const e = EntradaPlanilhaZ.parse(entrada);
  pararSeCancelado(ctx);
  let abas;
  try {
    abas = lerModelo(b, lerMarca(b), e.vista ? { vista: e.vista.alvos, descricaoVista: e.vista.descricao } : {});
  } catch (erro) {
    if (erro instanceof ErroVistaInexistente) return { recusa: mensagemVistaInexistente(erro.rotulos) };
    throw erro;
  }
  const noArquivo = e.formato === 'csv' ? abas.filter((a) => a.nome === 'Comentários') : e.formato === 'ods' ? abas.filter((a) => a.nome !== '_sistemica') : abas;
  const total = noArquivo.reduce((s, a) => s + a.linhas.length, 0);
  let feito = 0;
  ctx.progresso(0, total);
  const avancar = (linhas: number) => {
    feito += linhas;
    ctx.progresso(feito, total);
    pararSeCancelado(ctx);
  };
  if (e.formato === 'xlsx') return gerarXlsx(abas, avancar);
  if (e.formato === 'ods') return gerarOds(abas, avancar);
  const bytes = gerarCsv(abas, { separador: e.separador ?? ';' });
  avancar(total);
  return bytes;
}

/** O trabalho: abre a cópia instantânea da pasta do trabalho só para leitura e gera a planilha. */
export async function trabalhoExportarPlanilha(entrada: unknown, ctx: CtxTrabalho): Promise<Uint8Array | { recusa: string }> {
  const copia = abrirBanco(join(ctx.pastaTemp, NOME_COPIA), { somenteLeitura: true });
  try {
    return await exportarPlanilhaDoBanco(copia, entrada, ctx);
  } finally {
    copia.fechar();
  }
}

export { EntradaPlanilhaZ, mensagemVistaInexistente, NOME_COPIA, nomeSugeridoPlanilha, ROTULO_PLANILHA, TRABALHO_PLANILHA, VistaExportadaZ } from './planilha-entrada';
export type { EntradaPlanilha } from './planilha-entrada';
