// Registro dos trabalhos fora da janela (contrato 4, v1.9): cada trabalho roda numa thread à parte, recebe a entrada
// como veio do principal (e a valida por zod: nada chega aqui sem passar por um esquema), avisa o progresso, olha o
// pedido de cancelar e devolve uma saída pequena (bytes, transferidos de volta sem cópia, ou um objeto). Só o pacote
// do projeto grava em fluxo, num `.parcial` cujo caminho o principal passa. Este módulo roda dentro da thread: o
// principal não o importa (os tipos e os erros estão em `erros.ts`, reexportados aqui); nada de Electron nem do banco
// do projeto aberto.
import { TRABALHO_PLANILHA } from '../../exportar/planilha-entrada';
import { trabalhoExportarPlanilha } from '../../exportar/planilha';
import { TRABALHO_PACOTE } from '../projeto/exportarPacote-entrada';
import { trabalhoPacoteProjeto } from '../projeto/exportarPacote';
import { TRABALHO_BANCO_TRAZIDO } from '../projeto/bancoTrazido-entrada';
import { trabalhoBancoTrazido } from '../projeto/bancoTrazido';
import { TRABALHO_RECONSTRUIR } from '../db/reconstruir-entrada';
import { trabalhoReconstruir } from '../db/reconstruir';
import { TRABALHO_MONTAR_ESTADO } from '../db/estado-no-evento-entrada';
import { trabalhoMontarEstado } from '../db/estado-no-evento';
import { TRABALHO_ANALISAR } from '../importar/analisar-entrada';
import { trabalhoAnalisarImportacao } from '../importar/analisar';
import { TRABALHO_QDPX } from '../../exportar/qdpx-entrada';
import { trabalhoExportarQdpx } from '../../exportar/qdpx';
import { TRABALHO_REGISTRO } from '../../exportar/registro-entrada';
import { trabalhoExportarRegistro } from '../../exportar/registro';
import type { Trabalho } from './erros';

export * from './erros';

/**
 * Os trabalhos que a thread do app sabe rodar, pelo tipo (as tarefas seguintes acrescentam os seus). O de teste fica em
 * `teste.ts`, servido só pelo trabalhador de teste.
 */
export const TRABALHOS: Record<string, Trabalho> = {
  [TRABALHO_PLANILHA]: trabalhoExportarPlanilha,
  [TRABALHO_PACOTE]: trabalhoPacoteProjeto,
  [TRABALHO_BANCO_TRAZIDO]: trabalhoBancoTrazido,
  [TRABALHO_RECONSTRUIR]: trabalhoReconstruir,
  [TRABALHO_MONTAR_ESTADO]: trabalhoMontarEstado,
  [TRABALHO_ANALISAR]: trabalhoAnalisarImportacao,
  [TRABALHO_QDPX]: trabalhoExportarQdpx,
  [TRABALHO_REGISTRO]: trabalhoExportarRegistro,
};
