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
};

/** O rascunho de quem acabou de abrir a janela: nada mudado. */
export function rascunhoInicial(ficha: Ficha): Rascunho {
  return { remover: [], adicionar: [], posicao: ficha.linha.posicao, estado: ficha.linha.estado, comentario: '' };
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
    remover: editaveis.filter((a) => !marcados.has(a.codigo)).map((a) => a.aplicacaoId),
    adicionar: [...marcados].filter((c) => c !== SEM && !daFicha.has(c)),
  };
}

/**
 * Só o que mudou em relação à ficha de partida, nesta ordem: códigos tirados, códigos acrescentados, posição, estado e,
 * se o comentário não é vazio, a anotação. O SEM e os temas do vídeo (R17) nunca se editam aqui, e um código já presente
 * não é acrescentado de novo.
 */
export function operacoesDoRascunho(alvo: Alvo, inicial: Ficha, r: Rascunho): Operacao[] {
  const a: Alvo = { video: alvo.video, id: alvo.id };
  const editaveis = codigosEditaveis(inicial.aplicacoes);
  const ids = new Set(editaveis.map((x) => x.aplicacaoId));
  const presentes = new Set(editaveis.map((x) => x.codigo));
  const ops: Operacao[] = [];

  for (const id of new Set(r.remover)) if (ids.has(id)) ops.push({ tipo: 'codigo.remover', alvo: a, aplicacaoId: id });
  for (const codigo of new Set(r.adicionar)) {
    if (codigo === SEM || presentes.has(codigo)) continue;
    ops.push({ tipo: 'codigo.adicionar', alvo: a, codigo, citacao: '', fonte: 'especialista', camada: 'literal' });
  }
  if (r.posicao !== inicial.linha.posicao) ops.push({ tipo: 'posicao.mudar', alvo: a, valor: r.posicao });
  if (r.estado !== inicial.linha.estado) ops.push({ tipo: 'estado.mudar', alvo: a, valor: r.estado });
  const texto = r.comentario.trim();
  if (texto !== '') ops.push({ tipo: 'anotacao.criar', alvo: a, texto });
  return ops;
}

/** O que a pilha de desfazer mostra para o lote da janela (o mesmo texto, qualquer que seja o conteúdo). */
export function descricaoDoRascunho(alvo: Alvo, _ops: Operacao[]): string {
  return `Revisão rápida de ${alvo.video} ${alvo.id}`;
}
