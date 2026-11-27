// Tipos compartilhados entre o processo principal e a interface. Sem import de Node nem de Electron.
import type { VideoId } from '../origem/tipos';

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

export type ResultadoLote = { lote: number; avisos: string[]; alvos: Alvo[]; pilha: PilhaEstado };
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
};
