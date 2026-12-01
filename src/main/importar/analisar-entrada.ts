// O que o principal usa de `importar.analisar` (contrato 2.9 e 4, v1.9): as entradas (zod estrito), as constantes do
// trabalho e da leitura isolada, as mensagens das recusas e os códigos dos erros que viram recusa. Sem o leitor: o
// ExcelJS e o analisador de XML só entram no processo isolado (`ler-arquivo.ts`) e na thread (`analisar.ts`).
import { z } from 'zod';

/** O tipo do trabalho no registro (`TRABALHOS`). */
export const TRABALHO_ANALISAR = 'analisar-importacao';
/** O rótulo do progresso (`tarefa.progresso`). */
export const ROTULO_ANALISAR = 'Analisando a planilha';
/** O nome da cópia instantânea na pasta do trabalho (o "atual" da análise). */
export const NOME_COPIA_IMPORTAR = 'copia.sqlite';
/** Onde a base é montada, na pasta do trabalho, quando a marca não é o último evento. */
export const NOME_BASE_IMPORTAR = 'base.sqlite';
/** A tarefa do processo isolado que lê o xlsx (revisão da Tarefa 7, Critical). */
export const TAREFA_LER_XLSX = 'ler-xlsx';
/** O resultado da leitura isolada, na pasta do trabalho (a thread da análise o lê). */
export const NOME_LIDA_IMPORTAR = 'lida.bin';
/**
 * A entrada da leitura isolada: o arquivo escolhido, onde gravar o resultado (na pasta do trabalho) e o projeto aberto
 * (a marca de outro projeto é recusada ali mesmo, antes de ler as abas de dados e de gravar o resultado; revisão R1).
 */
export const EntradaLerXlsxZ = z
  .object({ caminhoArquivo: z.string().min(1).max(32_767), destino: z.string().min(1).max(32_767), idProjeto: z.string().min(1).max(64) })
  .strict();
/** A tarefa do processo isolado que lê o QDPX (Tarefa 9; contrato 2.10 e 4.3). */
export const TAREFA_LER_QDPX = 'ler-qdpx';
/** A entrada da leitura isolada do QDPX: como a do xlsx. */
export const EntradaLerQdpxZ = EntradaLerXlsxZ;
/** O rótulo do progresso da análise do QDPX (`tarefa.progresso`). */
export const ROTULO_ANALISAR_QDPX = 'Analisando o QDPX';
/** A marca é de outro projeto (contrato 2.9): no processo isolado e, de novo, na base (`lerBaseEAtual`). */
export const MENSAGEM_OUTRO_PROJETO = 'Este arquivo foi exportado de outro projeto.';

/** A entrada do canal `importar.analisar` (contrato 4): só o formato; o caminho vem do diálogo do principal. */
export const EntradaImportarAnalisarZ = z.object({ formato: z.enum(['xlsx', 'qdpx']) }).strict();
/** A entrada do canal `importar.descartar` (contrato 4). */
export const EntradaDescartarZ = z.object({ idAnalise: z.string().min(1).max(200) }).strict();

/**
 * A entrada do trabalho da análise (na thread): o nome do arquivo (sem pasta) e a pasta do projeto. O arquivo já foi lido
 * pelo processo isolado; o resultado, a cópia instantânea e a base ficam na pasta do trabalho (`NOME_LIDA_IMPORTAR`,
 * `NOME_COPIA_IMPORTAR`, `NOME_BASE_IMPORTAR`).
 */
export const EntradaTrabalhoAnalisarZ = z
  .object({ formato: z.enum(['xlsx', 'qdpx']), nomeArquivo: z.string().min(1).max(32_767), pastaProjeto: z.string().min(1).max(32_767) })
  .strict();
export type EntradaTrabalhoAnalisar = z.infer<typeof EntradaTrabalhoAnalisarZ>;

/** O processo isolado caiu (sem memória, abort), não começou ou parou de avançar: a recusa `inseguro`. */
export const CODIGOS_INSEGURO: ReadonlySet<string> = new Set(['EISOLADO']);
/** Códigos dos erros de leitura do arquivo (zip, XML, planilha): viram a recusa `ilegivel` e vão para `diario/erros.log`. */
export const CODIGOS_ILEGIVEL: ReadonlySet<string> = new Set(['EZIP', 'EXML', 'EXLSX']);
/** Códigos de sistema ao ler o arquivo escolhido (sumiu, sem permissão, preso por outro programa). */
export const CODIGOS_ARQUIVO: ReadonlySet<string> = new Set(['ENOENT', 'EACCES', 'EPERM', 'EBUSY', 'EISDIR', 'ENOTDIR', 'EIO', 'ELOOP', 'ENAMETOOLONG']);

/** As recusas de `importar.analisar` que o principal monta (contrato 2.9 e 4): em português, sem texto de comentário. */
export const MENSAGENS_IMPORTAR = {
  ilegivel: 'O arquivo não é uma planilha do Excel legível. Nada foi importado.',
  /** (Tarefa 9) O QDPX que não se lê (zip ou XML). */
  ilegivelQdpx: 'O arquivo não é um projeto QDPX legível. Nada foi importado.',
  inseguro:
    'O arquivo não pôde ser lido com segurança: a leitura parou no meio (arquivo grande ou malformado demais). Nada foi importado.',
  arquivo: 'Não foi possível ler o arquivo escolhido. Confira se ele ainda existe e tente de novo.',
  outraAnalise: 'Outra análise começou, ou o projeto foi fechado, antes de esta terminar. Analise o arquivo de novo.',
  analiseDesconhecida: 'Esta análise não está mais guardada (outra a substituiu, o projeto foi fechado ou ela já foi aplicada). Analise o arquivo de novo.',
};
