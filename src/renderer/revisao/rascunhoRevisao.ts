// O que a janela "Revisão rápida" juntou até o "Salvar e próximo": funções puras que transformam o rascunho em
// operações do contrato 4. Quem chama manda tudo como um lote só (uma ação do usuário = um lote = um passo de desfazer).
import type { Operacao } from '../../compartilhado/operacoes';
import type { Alvo, EstadoRevisao, Ficha, Posicao } from '../../compartilhado/tipos';
import { codigosEditaveis, SEM } from '../estado/codigosLote';

export type Rascunho = {
  /** `aplicacaoId` das aplicações literais que o pesquisador tirou. */
  remover: number[];
  /** Códigos que o pesquisador acrescentou (citação vazia, fonte especialista). */
  adicionar: string[];
  posicao: Posicao;
  estado: EstadoRevisao;
  /** "Comentário da revisão": vira uma anotação (decisão registrada em docs/decisoes/revisao-etapa2.md). */
  comentario: string;
  /**
   * O que o usuário mexeu. Só campo tocado gera operação: um campo que ninguém tocou acompanha a ficha, mesmo que ela
   * mude por baixo da janela (Ctrl+Z, outra tela), e nunca desfaz uma mudança feita por fora.
   */
  tocados: { posicao: boolean; estado: boolean; codigos: boolean };
};

/** O rascunho de quem acabou de abrir a janela: nada mudado, nada tocado. */
export function rascunhoInicial(ficha: Ficha): Rascunho {
  return {
    remover: [],
    adicionar: [],
    posicao: ficha.linha.posicao,
    estado: ficha.linha.estado,
    comentario: '',
    tocados: { posicao: false, estado: false, codigos: false },
  };
}

export const comPosicao = (r: Rascunho, posicao: Posicao): Rascunho => ({ ...r, posicao, tocados: { ...r.tocados, posicao: true } });
export const comEstado = (r: Rascunho, estado: EstadoRevisao): Rascunho => ({ ...r, estado, tocados: { ...r.tocados, estado: true } });

/**
 * A ficha de partida mudou (a janela a leu de novo): o que o usuário tocou continua como ele deixou (os códigos, como
 * conjunto escolhido, refeitos sobre as aplicações da ficha nova); o que ele não tocou passa a ser o da ficha nova.
 */
export function rebasear(velha: Ficha, nova: Ficha, r: Rascunho): Rascunho {
  const base = rascunhoInicial(nova);
  const parcial: Rascunho = {
    ...base,
    comentario: r.comentario,
    tocados: r.tocados,
    ...(r.tocados.posicao ? { posicao: r.posicao } : {}),
    ...(r.tocados.estado ? { estado: r.estado } : {}),
  };
  return r.tocados.codigos ? comCodigosMarcados(nova, parcial, new Set(codigosMarcados(velha, r))) : parcial;
}

/** Os códigos que o rascunho deixa marcados: os da ficha que não saíram, na ordem dela, e depois os acrescentados. */
export function codigosMarcados(inicial: Ficha, r: Rascunho): string[] {
  const tirados = new Set(r.remover);
  const mantidos = codigosEditaveis(inicial.aplicacoes)
    .filter((a) => !tirados.has(a.aplicacaoId))
    .map((a) => a.codigo);
  return [...new Set([...mantidos, ...r.adicionar.filter((c) => c !== SEM)])];
}

/**
 * O rascunho com este conjunto de códigos marcados (o que o editor de códigos e o "x" da etiqueta devolvem): um código
 * que sai leva todas as aplicações literais dele; um que entra e não estava na ficha vira acrescentado.
 */
export function comCodigosMarcados(inicial: Ficha, r: Rascunho, marcados: Set<string>): Rascunho {
  const editaveis = codigosEditaveis(inicial.aplicacoes);
  const daFicha = new Set(editaveis.map((a) => a.codigo));
  return {
    ...r,
    tocados: { ...r.tocados, codigos: true },
    remover: editaveis.filter((a) => !marcados.has(a.codigo)).map((a) => a.aplicacaoId),
    adicionar: [...marcados].filter((c) => c !== SEM && !daFicha.has(c)),
  };
}

/**
 * Só o que o usuário tocou e difere da ficha de agora (a última lida), nesta ordem: códigos tirados, códigos acrescentados, posição, estado e,
 * se o comentário não é vazio, a anotação. O SEM e os temas do vídeo (R17) nunca se editam aqui, e um código já presente
 * não é acrescentado de novo.
 */
export function operacoesDoRascunho(alvo: Alvo, inicial: Ficha, r: Rascunho, opcoes: { codigos?: boolean } = {}): Operacao[] {
  const a: Alvo = { video: alvo.video, id: alvo.id };
  const editaveis = codigosEditaveis(inicial.aplicacoes);
  const ids = new Set(editaveis.map((x) => x.aplicacaoId));
  const presentes = new Set(editaveis.map((x) => x.codigo));
  const ops: Operacao[] = [];

  const comCodigos = r.tocados.codigos && opcoes.codigos !== false;
  for (const id of comCodigos ? new Set(r.remover) : []) if (ids.has(id)) ops.push({ tipo: 'codigo.remover', alvo: a, aplicacaoId: id });
  for (const codigo of comCodigos ? new Set(r.adicionar) : []) {
    if (codigo === SEM || presentes.has(codigo)) continue;
    ops.push({ tipo: 'codigo.adicionar', alvo: a, codigo, citacao: '', fonte: 'especialista', camada: 'literal' });
  }
  if (r.tocados.posicao && r.posicao !== inicial.linha.posicao) ops.push({ tipo: 'posicao.mudar', alvo: a, valor: r.posicao });
  if (r.tocados.estado && r.estado !== inicial.linha.estado) ops.push({ tipo: 'estado.mudar', alvo: a, valor: r.estado });
  const texto = r.comentario.trim();
  if (texto !== '') ops.push({ tipo: 'anotacao.criar', alvo: a, texto });
  return ops;
}

/** O que a pilha de desfazer mostra para o lote da janela (o mesmo texto, qualquer que seja o conteúdo). */
export function descricaoDoRascunho(alvo: Alvo, _ops: Operacao[]): string {
  return `Revisão rápida de ${alvo.video} ${alvo.id}`;
}
