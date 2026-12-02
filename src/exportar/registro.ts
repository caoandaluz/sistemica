// Trabalho `exportar-registro` (contrato 4, `historico.exportar`, v1.9): roda na thread dos trabalhos fora da janela,
// sobre a cópia instantânea que o principal pôs na pasta do trabalho. Lê os eventos que passam no filtro, por número, e
// gera os bytes do csv (UTF-8 com BOM, `;`, apóstrofo de `PERIGOSO`) ou do xlsx (texto sempre célula de texto,
// intacto); o principal grava o arquivo. Avisa o progresso e olha o pedido de cancelar a cada 500 eventos.
import { join } from 'node:path';
import { abrirBanco, type Banco } from '../main/db/abrir';
import { contarEventosDoFiltro, eventosDoFiltro, type EventoDoRegistro } from '../main/db/historico';
import { pararSeCancelado, type CtxTrabalho } from '../main/trabalho/erros';
import { campo } from './csv';
import type { Aba, Celula } from './modelo';
import { COLUNAS_REGISTRO, cortarCelulaRegistro, EntradaRegistroZ, NOME_COPIA_REGISTRO } from './registro-entrada';
import { gerarXlsx, LINHAS_POR_AVANCO } from './xlsx';

const dois = (n: number) => String(n).padStart(2, '0');

/** `AAAA-MM-DD HH:MM:SS` no fuso local (o banco guarda ISO em UTC). */
function dataEHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())} ${dois(d.getHours())}:${dois(d.getMinutes())}:${dois(d.getSeconds())}`;
}

/** A linha do evento, nas colunas de `COLUNAS_REGISTRO`; texto cortado em 32.000 unidades por grafema. */
function linhaDoEvento(e: EventoDoRegistro): Celula[] {
  const t = (s: string) => cortarCelulaRegistro(s);
  return [e.n, e.lote, dataEHora(e.criadoEm), t(e.autor), t(e.tipo), t(e.alvo), t(e.antes), t(e.depois), t(e.motivo), t(e.descricaoLote), e.desfazLote, e.hash];
}

/**
 * Gera os bytes do registro a partir do banco `b` (no app, a cópia instantânea). Os eventos são lidos em blocos, mas
 * as linhas e o arquivo ficam inteiros na memória da thread (como na planilha mestre), e os bytes voltam ao principal
 * de uma vez. Progresso: `feito` em eventos escritos,
 * `total` os eventos que passam no filtro; o pedido de cancelar é olhado a cada 500 (`ErroCancelado`).
 */
export async function exportarRegistroDoBanco(b: Banco, entrada: unknown, ctx: Pick<CtxTrabalho, 'progresso' | 'cancelado'>): Promise<Uint8Array> {
  const e = EntradaRegistroZ.parse(entrada);
  pararSeCancelado(ctx);
  const total = contarEventosDoFiltro(b, e.filtro);
  ctx.progresso(0, total);
  let feito = 0;
  const linhas: Celula[][] = [[...COLUNAS_REGISTRO]];
  for (const ev of eventosDoFiltro(b, e.filtro)) {
    linhas.push(linhaDoEvento(ev));
    if (linhas.length % LINHAS_POR_AVANCO === 1) {
      feito = linhas.length - 1;
      ctx.progresso(feito, total);
      pararSeCancelado(ctx);
    }
  }
  if (e.formato === 'csv') {
    const texto = linhas.map((l) => l.map((v) => campo(v, ';', true)).join(';')).join('\r\n') + '\r\n';
    ctx.progresso(total, total);
    return Buffer.from('﻿' + texto, 'utf8');
  }
  const aba: Aba = {
    nome: 'Registro',
    linhas,
    larguras: [8, 8, 20, 20, 22, 22, 40, 40, 24, 36, 12, 66],
    estilo: 'tabela',
    congelar: 1,
    filtro: `A1:L${linhas.length}`,
  };
  const bytes = await gerarXlsx([aba], () => pararSeCancelado(ctx));
  ctx.progresso(total, total);
  return bytes;
}

/** O trabalho: abre a cópia instantânea da pasta do trabalho só para leitura e gera o registro. */
export async function trabalhoExportarRegistro(entrada: unknown, ctx: CtxTrabalho): Promise<Uint8Array> {
  const copia = abrirBanco(join(ctx.pastaTemp, NOME_COPIA_REGISTRO), { somenteLeitura: true });
  try {
    return await exportarRegistroDoBanco(copia, entrada, ctx);
  } finally {
    copia.fechar();
  }
}
