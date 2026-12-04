// Tipos compartilhados entre o processo principal e a interface. Sem import de Node nem de Electron.
import type { VideoId } from '../origem/tipos';
import type { Esquema } from './esquema';

export type { Segmento, Marca, VideoId } from '../origem/tipos';

export type Alvo = { video: VideoId; id: string };

export function chaveAlvo(a: Alvo): string {
  return `${a.video}:${a.id}`;
}

export type EstadoRevisao = 'nao_revisado' | 'analisar' | 'nao_confiavel' | 'confiavel' | 'analisado';
export type Posicao = 'A' | 'C' | 'I';
export type Ironia = '' | 'a favor' | 'contra';

export type LinhaTabela = {
  video: VideoId;
  id: string;
  tipo: 'comentario' | 'resposta';
  pai: string | null;
  autor: string;
  data: string;
  curtidas: number;
  texto: string;
  codigos: { aplicacaoId: number; codigo: string; camada: 'literal' | 'r17' }[];
  posicao: Posicao;
  ironia: Ironia;
  estado: EstadoRevisao;
  comentarioRapido: string;
  atores: string[];
  origem: string;
  regras: string[];
  duvida: string;
  /** Rótulos `[hh:mm:ss–hh:mm:ss]`; só comentários elegíveis. */
  momentos: string[];
  /** Os mesmos momentos em segundos (tabela `momento`, na ordem), para as contas por minuto. */
  momentosSeg: { inicio: number; fim: number }[];
  nAnotacoes: number;
  coordenada: boolean;
  grupos: string[];
};

export type AplicacaoFicha = {
  aplicacaoId: number;
  codigo: string;
  citacao: string;
  fonte: 'comentario' | 'video' | 'pai' | 'especialista' | 'programa';
  regra: string;
  trechoVideo: string;
  camada: 'literal' | 'r17';
  /** Em pontos de código do texto do comentário. */
  faixas: { inicio: number; fim: number }[];
  citacaoLocalizada: boolean;
};

export type Ficha = {
  linha: LinhaTabela;
  pai: { id: string; autor: string; texto: string } | null;
  aplicacoes: AplicacaoFicha[];
  atores: { ator: string; regra: string }[];
  detalhe: {
    origemDeclarada: string;
    regraPosicao: string;
    trechoVideoPosicao: string;
    notaCodificador: string;
    tempoEscrito: string;
  };
  momentos: { ordem: number; inicio: number; fim: number; texto: string; base: string; segmentos: number[] }[];
  anotacoes: { anotacaoId: number; autor: string; criadaEm: string; texto: string }[];
};

export type CodigoInfo = {
  id: string;
  nome: string;
  supercategoria: string;
  ordem: number;
  definicao: string;
  inclui: string;
  naoInclui: string;
  ativo: boolean;
  criadoPor: string;
  /** Nº de comentários com o código ativo. */
  comentarios: number;
};

export type PilhaEstado = { desfazer: string | null; refazer: string | null; ultimoLoteEm: string | null };

/**
 * O que um lote gravado mudou além dos comentários (contrato 3.2, `mudou`, v1.8): `'esquema'` quando tem um evento
 * `esquema.ativar`; `'atores'` quando tem `ator.classificar` ou `atores.mudar`; (v1.9) `'livro'` quando tem
 * `categoria.renomear` ou `codigo.criar`. A interface relê só o que vem aqui.
 */
export type Mudou = 'esquema' | 'atores' | 'livro';

export type ResultadoLote = { lote: number; avisos: string[]; alvos: Alvo[]; pilha: PilhaEstado; mudou: Mudou[] };
export type Recusa = { recusado: true; motivo: string; pilha: PilhaEstado };
/** Saída de `desfazer` e `refazer` que passou (contrato 4). */
export type ResultadoDesfazer = ResultadoLote & { resumo: string };
/** Canal de dados chamado sem projeto aberto. */
export type SemProjeto = { erro: 'sem-projeto' };

/**
 * Projeto da pesquisa que veio dentro do instalador "com projeto" (`projeto.embutido`): `nenhum` quando não há pacote
 * embutido ou ele já foi tratado numa partida anterior; `instalando` enquanto a instalação desta partida corre;
 * `pronto` quando ela instalou o projeto; `ja-instalado` quando o projeto já estava instalado (o existente fica, com
 * as mudanças feitas nele); `erro` com o motivo em português (sem texto de comentário).
 */
export type EstadoEmbutido =
  | { estado: 'nenhum' }
  | { estado: 'instalando' }
  | { estado: 'pronto'; idProjeto: string }
  | { estado: 'ja-instalado'; idProjeto: string }
  | { estado: 'erro'; detalhe: string };

export type EventoResumo = {
  n: number;
  lote: number;
  autor: string;
  criadoEm: string;
  tipo: string;
  alvo: string;
  antes: string;
  depois: string;
  descricaoLote: string;
};
/**
 * Um evento de `historico.consultar` (v1.9, acréscimo): com o `desfazLote` do lote e quantos eventos o lote tem no todo
 * (também os de outros comentários), para a Ficha juntar um passo agrupado pela regra da linha do tempo.
 */
export type EventoDaFicha = EventoResumo & { desfazLote: number | null; eventosDoLote: number };

export type ColunaId =
  | 'video' | 'id' | 'tipo' | 'autor' | 'data' | 'curtidas' | 'texto' | 'codigos' | 'posicao' | 'ironia'
  | 'estado' | 'comentarioRapido' | 'atores' | 'origem' | 'regras' | 'duvida' | 'momentos' | 'nAnotacoes' | 'grupos';

export type Condicao =
  | { coluna: ColunaId; tipo: 'valores'; valores: string[] }
  | { coluna: ColunaId; tipo: 'contem'; texto: string };

/** Sem parênteses aninhados (X1). */
export type FiltroTabela = { modo: 'e' | 'ou'; condicoes: Condicao[] };

export type Preferencias = {
  formato: 1;
  nome: string;
  modoAdministrador: boolean;
  tamanhoFonte: 'normal' | 'grande';
  tema: 'claro' | 'escuro';
  ultimoProjeto: string | null;
  abertoEm: Record<string, string>;
  filtrosSalvos: Record<string, { nome: string; filtro: FiltroTabela }[]>;
  /** Pasta visível de cópias de segurança (contrato 2.4, v1.6): só o diálogo do principal grava; padrão `null`. */
  pastaCopias: string | null;
  /** Pasta inicial dos diálogos de salvar das exportações (contrato 2.4, v1.9): só `exportar.escolherPasta` grava; padrão `null` (Documentos/Sistemica). */
  pastaExportacao: string | null;
  /** Minutos entre os backups periódicos (contrato 2.4 e 3.5, v1.9): 15, 30 ou 60; padrão 30. */
  intervaloBackup: 15 | 30 | 60;
};

// Tipos da Etapa 2 (contrato 4, v1.6).

export type MotivoBackup =
  | 'abertura' | 'periodico' | 'antes-importacao' | 'antes-esquema' | 'antes-restauracao' | 'manual' | 'danificado' | 'antes-migracao'
  /** v1.9: o banco montado pela reconstrução, guardado por `reconstruir.substituir` antes de entrar no lugar do atual. */
  | 'reconstrucao';

/** Um backup de `backups/` (contrato 3.5), sem o SHA-256 (que só o principal confere). */
export type BackupInfo = { id: string; criadoEm: string; evento: number; motivo: MotivoBackup; bytes: number; protegido: boolean };

export type PontoInfo = { id: number; nome: string; evento: number; autor: string; criadoEm: string; automatico: boolean };

export type GrupoResumo = {
  id: string;
  titulo: string;
  explicacao: string;
  membros: number;
  temResposta: boolean;
  conferido: boolean;
  respostaAtual: 'sim' | 'nao' | null;
  operacoesNao: number;
};

// Tipos da Etapa 3 (contrato 2.5, 2.7 e 4, v1.8).

export type { Esquema };

export type TipoAtor = '' | 'pessoa' | 'partido' | 'governo' | 'instituicao' | 'outro';

/** Um ator de `atores.listar` (contrato 2.7): a linha de `ator_info`, ou a sugestão embutida, ou nada (`nenhuma`). */
export type AtorInfo = {
  ator: string;
  pais: string;
  tipo: TipoAtor;
  fonte: 'sugestao' | 'pesquisador' | 'nenhuma';
  /** A lista embutida tem sugestão para o ator (`atores.listar` sempre informa): decide entre "Voltar à sugestão" e "Limpar classificação". */
  comSugestao?: boolean;
};

/** Um esquema salvo (`esquema.listar`, contrato 4). */
export type EsquemaSalvo = { id: number; nome: string; atualizadoEm: string; conteudo: Esquema };

export type RespostaAbrirProjeto =
  | { somenteLeitura: boolean; motivo?: string; videoDisponivel: Record<VideoId, boolean>; backups?: BackupInfo[] }
  | { erro: 'banco-danificado' | 'banco-ausente'; backups: BackupInfo[] }
  | { erro: 'em-uso' | 'sem-acesso' | 'versao-nova' | 'manifesto-invalido' };
/** O projeto aberto de novo (a resposta de `projeto.abrir` que deu certo). */
export type ProjetoReaberto = Extract<RespostaAbrirProjeto, { somenteLeitura: boolean }>;
/**
 * Recusa de `backup.restaurar` ou `reconstruir.substituir` depois que o projeto foi fechado e reaberto (revisão da
 * Etapa 2): `reaberto` é o que a reabertura disse (só leitura ou não, motivo, vídeos), para a interface seguir.
 */
export type RecusaReaberta = Recusa & { reaberto: ProjetoReaberto };

/** Uma célula de `exportar.tabela` (contrato 4, v1.8): texto até 500 caracteres, número finito ou vazia. */
export type CelulaExportada = string | number | null;

/**
 * Entrada de `exportar.tabela` (contrato 4, v1.8). Nenhum caminho: o `nome` é saneado pelo principal e o destino vem do
 * diálogo. `titulo` e `rodape` levam o recorte.
 */
export type EntradaExportarTabela = {
  nome: string;
  formato: 'xlsx' | 'csv';
  titulo: string;
  rodape: string;
  colunas: string[];
  linhas: CelulaExportada[][];
};

/** Entrada de `exportar.grafico` (contrato 4, v1.8): `png` em base64 cru, sem o prefixo `data:`. */
export type EntradaExportarGrafico = { nome: string; png: string };

/** Saída dos dois canais de exportar: `{ erro: 'cancelado' }` quando o diálogo é fechado sem escolher. */
export type ResultadoExportar = { ok: true } | { erro: string };

/**
 * `diagnostico.json`, dentro do zip de `diagnostico.exportar` (contrato 4, v1.10): só versões, números e estados. Nunca
 * texto de comentário, transcrição, citação, anotação, nome do usuário, preferências, caminho de arquivo nem nome de código.
 */
export type Diagnostico = {
  formato: 1;
  geradoEm: string;
  programa: string;
  electron: string | null;
  sqlite: string;
  sistema: string;
  arquitetura: string;
  versaoSistema: string;
  memoriaGiB: number;
  idioma: string;
  /** A última abertura de projeto que falhou nesta sessão (só em memória): o código `erro`, nunca o `detalhe`. */
  ultimaFalhaAbertura: null | { idProjeto: string; erro: string };
  projeto: null | {
    idProjeto: string | null;
    /** `null` só se nem o cabeçalho do banco se lê. */
    userVersion: number | null;
    somenteLeitura: boolean;
    motivoSomenteLeitura: string | null;
    /** Estes seis vêm `null` quando a leitura dos números falhou (`leitura: 'falhou'`). */
    comentarios: number | null;
    aplicacoes: number | null;
    lotes: number | null;
    ultimoEvento: number | null;
    cadeia: 'ok' | 'quebrada' | null;
    quickCheck: 'ok' | 'falhou' | null;
    leitura: 'ok' | 'falhou';
    videos: Record<VideoId, boolean>;
    backups: { motivo: MotivoBackup; evento: number; bytes: number }[];
    /** `null` quando o sistema não diz o espaço livre da pasta. */
    espacoLivreMiB: number | null;
  };
};

/**
 * Progresso de um trabalho fora da janela (evento `tarefa.progresso`, contrato 4, v1.9): `id` é o do trabalho (o que
 * `tarefa.cancelar` recebe); o primeiro chega com `feito: 0` assim que o trabalho começa; `total` nulo quando ainda não
 * se sabe.
 */
export type Progresso = { id: string; rotulo: string; feito: number; total: number | null };

/**
 * A vista filtrada de `exportar.planilha` (contrato 4, v1.9): os alvos na ordem da vista (de 1 a 5.000, sem repetição)
 * e a descrição do filtro (até 1.000 caracteres), que vai para a Leia primeiro.
 */
export type VistaExportada = { alvos: Alvo[]; descricao: string };

/** Entrada de `exportar.planilha` (contrato 4, v1.9): `separador` só no csv (padrão `;`). */
export type EntradaExportarPlanilha = { formato: 'xlsx' | 'csv' | 'ods'; separador?: ';' | ','; vista?: VistaExportada };

// Tipos da importação (contrato 2.9, 2.10 e 4, v1.9; Tarefa 6).

/**
 * A marca de uma exportação (contrato 2.9 e 2.10): o projeto e o último evento quando o arquivo foi exportado. O contrato
 * a chama `Marca`; aqui o nome já é das marcas de um segmento da transcrição (`Marca`, acima).
 */
export type MarcaExportacao = { idProjeto: string; ultimoEvento: number; hashUltimoEvento: string };

/** Os tipos de mudança que uma importação propõe (contrato 4, `ItemImportacao`). */
export type TipoItemImportacao =
  | 'codigo.adicionar' | 'codigo.remover' | 'posicao.mudar' | 'estado.mudar' | 'comentario_rapido.mudar' | 'anotacao.criar' | 'codigo.criar'
  | 'categoria.renomear';

/** Uma mudança da análise de uma importação (contrato 4, v1.9). */
export type ItemImportacao = {
  /** Único na análise. */
  id: string;
  /** `null` nos itens de código (`codigo.criar`, `categoria.renomear`). */
  alvo: Alvo | null;
  codigo: string | null;
  tipo: TipoItemImportacao;
  /** `muda`: o arquivo mudou e o projeto não (marcado); `conflito`: os dois mudaram, cada um para um lado (desmarcado). */
  situacao: 'muda' | 'conflito';
  /** Valores normalizados (contrato 2.9), para mostrar: na exportação, no arquivo e agora. */
  base: string;
  arquivo: string;
  atual: string;
  marcado: boolean;
  /** Ids de itens que têm de ser escolhidos junto (a aplicação de um código criado pelo arquivo) [I2]. */
  dependeDe: string[];
};

/**
 * A análise de uma importação (contrato 4, v1.9): fica no principal, uma por projeto. `eventoAtual` e `hashAtual` são os
 * do último evento da cópia instantânea de que a análise partiu (reconferidos ao aplicar). Avisos e erros sem texto de
 * comentário; avisos agregados; erros até 500.
 */
export type AnaliseImportacao = {
  idAnalise: string;
  formato: 'xlsx' | 'qdpx';
  /** Só o nome do arquivo, sem a pasta. */
  arquivo: string;
  sha256: string;
  marca: MarcaExportacao;
  eventoAtual: number;
  hashAtual: string;
  itens: ItemImportacao[];
  avisos: string[];
  erros: string[];
};
// Tipos da Tarefa 10 da Etapa 4 (contrato 4, v1.9): histórico completo e livro de códigos.

/**
 * Filtro de `historico.buscar` e `historico.exportar` (zod estrito no principal): `autor` de 1 a 200 caracteres; `tipos`
 * até 30, cada um um tipo de evento da seção 3.2; `de` e `ate` em `AAAA-MM-DD`, no fuso local, inclusivas.
 */
export type FiltroHistorico = { autor?: string; tipos?: string[]; alvo?: Alvo; de?: string; ate?: string };

/** Um lote do histórico (`historico.buscar`): os 200 primeiros eventos, por `n`, e quantos eventos ele tem. */
export type LoteResumo = {
  n: number;
  autor: string;
  criadoEm: string;
  descricao: string;
  desfazivel: boolean;
  desfazLote: number | null;
  eventos: EventoResumo[];
  totalEventos: number;
};

/** Uma regra do livro (`R1`…, da tabela "Regras de aplicação") ou uma decisão de harmonização (`H1`…). */
export type RegraLivro = { id: string; titulo: string; texto: string };

/** Um exemplo de `livro.exemplos`: a citação de uma aplicação ativa do código. */
export type ExemploCodigo = { alvo: Alvo; citacao: string; camada: 'literal' | 'r17' };

// Tipos da Tarefa 16 da Etapa 4 (contrato 3.2 e 4, v1.9; D1 = C, D6 = B).

/**
 * `verificar.responder` com comentário do grupo em conflito e sem confirmação válida: nada foi gravado. `evento` é o
 * último evento do banco quando o pedido foi calculado (a interface o devolve em `confirmar`); `comentarios`, os rótulos
 * (`Laje C0001`, nunca texto) dos comentários em conflito, sem repetição, até 20; `total`, quantos são.
 */
export type PedidoConfirmacao = { confirmar: true; evento: number; comentarios: string[]; total: number };
