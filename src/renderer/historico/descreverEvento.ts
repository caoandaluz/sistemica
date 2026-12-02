// Uma frase em português para cada tipo de evento da seção 3.2 do contrato. O que vem dos dados (citação, anotação,
// nomes) só sai como texto: quem desenha a frase a põe num nó de texto. Anotação e citação saem cortadas em 80 grafemas.
import { ROTULO_ESTADO, ROTULO_POSICAO, ROTULO_TIPO_ATOR } from '../../compartilhado/rotulos';
import type { EventoResumo } from '../../compartilhado/tipos';

/** O livro de códigos como a interface o guarda: por id do código. Só o nome importa aqui. */
export type LivroPorId = ReadonlyMap<string, { nome: string }>;

/** O rótulo de cada tipo de evento (o menu de tipos do filtro e o selo de cada evento). */
export const ROTULO_TIPO_EVENTO: Record<string, string> = {
  'projeto.criar': 'Projeto criado',
  'projeto.migrar': 'Banco atualizado',
  'esquema.propor': 'Esquema proposto',
  'codigo.adicionar': 'Código adicionado',
  'codigo.remover': 'Código removido',
  'posicao.mudar': 'Posição',
  'ironia.mudar': 'Ironia',
  'estado.mudar': 'Estado',
  'origem.mudar': 'Origem declarada',
  'comentario_rapido.mudar': 'Comentário rápido',
  'atores.mudar': 'Atores do comentário',
  'anotacao.criar': 'Anotação criada',
  'anotacao.editar': 'Anotação editada',
  'anotacao.remover': 'Anotação removida',
  'codigo.criar': 'Código criado',
  'categoria.renomear': 'Código renomeado',
  'esquema.ativar': 'Esquema ativado',
  'ator.classificar': 'Ator classificado',
  'verificar.responder': 'Resposta de Verificar',
  'qdpx.guid': 'Vínculo com o ATLAS.ti',
  'importacao.aplicar': 'Importação aplicada',
  'ponto.criar': 'Ponto de salvamento criado',
  'ponto.restaurar': 'Ponto de salvamento restaurado',
};

const MAXIMO_TRECHO = 80;

let segmentador: Intl.Segmenter | null = null;

/** Quebras de linha viram espaço; passando de `max` grafemas, corta e termina com "…" (nunca parte um emoji). */
export function cortarPorGrafemas(texto: string, max: number): string {
  const limpo = texto.replace(/\r\n|\r|\n/g, ' ');
  if (limpo.length <= max) return limpo; // cada grafema ocupa ao menos uma unidade: sem passar de `max` unidades, cabe
  segmentador ??= new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });
  const partes: string[] = [];
  for (const { segment } of segmentador.segment(limpo)) {
    if (partes.length === max) return `${partes.join('')}…`;
    partes.push(segment);
  }
  return limpo;
}

/** O valor guardado no evento (JSON); texto que não é JSON, ou vazio, vira `undefined`. */
function lerJson(bruto: string): unknown {
  if (bruto === '') return undefined;
  try {
    return JSON.parse(bruto) as unknown;
  } catch {
    return undefined;
  }
}

const objeto = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const eObjeto = (v: unknown): boolean => v !== null && typeof v === 'object' && !Array.isArray(v);
const texto = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const entre = (t: string) => `“${cortarPorGrafemas(t, MAXIMO_TRECHO)}”`;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** `L:C0001` vira `{ video: 'L', id: 'C0001' }`; qualquer outro alvo, `null`. */
export function alvoDeComentario(alvo: string): { video: 'L' | 'E'; id: string } | null {
  const m = /^([LE]):(C\d{4}(?:\.R\d{2})?)$/.exec(alvo);
  return m ? { video: m[1] as 'L' | 'E', id: m[2]! } : null;
}

/** O que vem depois do prefixo `chave:` do alvo (`ator:Lula` → `Lula`); o alvo inteiro se não tem o prefixo. */
const depoisDe = (alvo: string, prefixo: string) => (alvo.startsWith(`${prefixo}:`) ? alvo.slice(prefixo.length + 1) : alvo);

/** Os nomes de uma lista de atores (`atores.mudar`), separados por ponto e vírgula; "nenhum" quando está vazia. */
function nomesDeAtores(v: unknown): string {
  const nomes = Array.isArray(v) ? v.map((a) => texto(objeto(a).ator)).filter((n): n is string => n !== null && n !== '') : [];
  return nomes.length === 0 ? 'nenhum' : nomes.join('; ');
}

function nomeDoCodigo(id: string | null, livro: LivroPorId): string | null {
  if (id === null) return null;
  return livro.get(id)?.nome ?? id;
}

/** "de X para Y". */
const deParaDe = (antes: string, depois: string) => `de ${antes} para ${depois}`;

function rotuloDe<T extends string>(tabela: Record<T, string>, v: unknown, vazio = '—'): string {
  const t = texto(v);
  if (t === null || t === '') return vazio;
  return (tabela as Record<string, string>)[t] ?? t;
}

const RESPOSTA: Record<string, string> = { sim: 'sim', nao: 'não' };

/**
 * A frase de um evento. Para um evento de comentário (alvo `L:C0001`), a frase não repete o comentário: a linha do tempo
 * o mostra à parte, como botão que abre a Ficha. Tipo que o programa não conhece: "Mudança (<tipo>)".
 */
export function descreverEvento(e: EventoResumo, livro: LivroPorId): string {
  const antes = lerJson(e.antes);
  const depois = lerJson(e.depois);
  const a = objeto(antes);
  const d = objeto(depois);
  switch (e.tipo) {
    case 'projeto.criar':
      return 'Projeto criado';
    case 'projeto.migrar': {
      const de = numero(a.de);
      const para = numero(d.para);
      return de !== null && para !== null ? `Banco atualizado da versão ${de} para a ${para}` : 'Banco atualizado';
    }
    case 'esquema.propor': {
      const nome = texto(d.nome);
      return nome ? `Esquema proposto: ${nome}` : 'Esquema proposto';
    }
    case 'codigo.adicionar':
    case 'codigo.remover': {
      // o inverso gravado por um desfazer troca antes e depois e mantém o tipo: quem lê vê o que de fato aconteceu
      const inverso = e.tipo === 'codigo.adicionar' ? depois === null && eObjeto(antes) : antes === null && eObjeto(depois);
      const adicionou = (e.tipo === 'codigo.adicionar') !== inverso;
      const v = adicionou ? d : a;
      const nome = nomeDoCodigo(texto(v.codigo) ?? texto((adicionou ? a : d).codigo), livro);
      const citacao = texto(v.citacao);
      const base = `Código${nome ? ` “${nome}”` : ''} ${adicionou ? 'adicionado' : 'removido'}`;
      return citacao ? `${base}, citação ${entre(citacao)}` : base;
    }
    case 'posicao.mudar':
      return `Posição ${deParaDe(rotuloDe(ROTULO_POSICAO, antes), rotuloDe(ROTULO_POSICAO, depois))}`;
    case 'ironia.mudar':
      return `Ironia ${deParaDe(texto(antes) || 'nenhuma', texto(depois) || 'nenhuma')}`;
    case 'estado.mudar':
      return `Estado ${deParaDe(rotuloDe(ROTULO_ESTADO, antes), rotuloDe(ROTULO_ESTADO, depois))}`;
    case 'origem.mudar':
      return `Origem declarada ${deParaDe(texto(antes) ? entre(texto(antes)!) : 'vazia', texto(depois) ? entre(texto(depois)!) : 'vazia')}`;
    case 'comentario_rapido.mudar':
      return `Comentário rápido ${deParaDe(texto(antes) ? entre(texto(antes)!) : 'vazio', texto(depois) ? entre(texto(depois)!) : 'vazio')}`;
    case 'atores.mudar':
      return `Atores ${deParaDe(nomesDeAtores(antes), nomesDeAtores(depois))}`;
    case 'anotacao.criar':
    case 'anotacao.editar':
    case 'anotacao.remover': {
      const inverso = (e.tipo === 'anotacao.criar' && depois === null && eObjeto(antes)) || (e.tipo === 'anotacao.remover' && antes === null && eObjeto(depois));
      const tipo = inverso ? (e.tipo === 'anotacao.criar' ? 'anotacao.remover' : 'anotacao.criar') : e.tipo;
      const verbo = tipo === 'anotacao.criar' ? 'criada' : tipo === 'anotacao.editar' ? 'editada' : 'removida';
      const t = texto(tipo === 'anotacao.remover' ? a.texto ?? d.texto : d.texto ?? a.texto);
      return t ? `Anotação ${verbo}: ${entre(t)}` : `Anotação ${verbo}`;
    }
    case 'codigo.criar': {
      const tirou = depois === null && eObjeto(antes); // o inverso, gravado por um desfazer
      const v = tirou ? a : d;
      const nome = texto(v.nome);
      const id = texto(v.id) ?? depoisDe(e.alvo, 'codigo');
      const verbo = tirou ? 'tirado do livro' : 'criado';
      return nome ? `Código ${verbo}: ${nome} (${id})` : `Código ${verbo}: ${id}`;
    }
    case 'categoria.renomear': {
      const de = texto(antes);
      const para = texto(depois);
      return de !== null && para !== null ? `Código renomeado ${deParaDe(`“${de}”`, `“${para}”`)}` : 'Código renomeado';
    }
    case 'esquema.ativar': {
      if (depois === null) return 'Esquema desativado';
      const nome = texto(d.nome);
      return nome ? `Esquema ativado: ${nome}` : 'Esquema ativado';
    }
    case 'ator.classificar': {
      const ator = depoisDe(e.alvo, 'ator');
      if (depois === null) return `Classificação do ator ${ator} apagada`;
      const pais = texto(d.pais);
      const tipo = rotuloDe(ROTULO_TIPO_ATOR, d.tipo, ROTULO_TIPO_ATOR['']);
      return `Ator ${ator} classificado: ${pais ? pais : 'sem país'}, ${tipo}`;
    }
    case 'verificar.responder':
      return `Grupo ${depoisDe(e.alvo, 'grupo')}: resposta ${deParaDe(rotuloDe(RESPOSTA, antes, 'nenhuma'), rotuloDe(RESPOSTA, depois, 'nenhuma'))}`;
    case 'qdpx.guid': {
      const tipo = e.alvo.split(':')[1];
      const sufixo = tipo ? ` (${tipo})` : '';
      return `Vínculo com o ATLAS.ti ${depois === null ? 'apagado' : 'gravado'}${sufixo}`;
    }
    case 'importacao.aplicar': {
      const arquivo = texto(d.arquivo);
      const formato = texto(d.formato);
      const resumo = objeto(d.resumo);
      const itens = numero(resumo.itens);
      const operacoes = numero(resumo.operacoes);
      if (!arquivo || itens === null || operacoes === null) return 'Importação aplicada';
      return `Importação do arquivo ${arquivo}${formato ? ` (${formato})` : ''}: ${plural(itens, 'item', 'itens')}, ${plural(operacoes, 'operação', 'operações')}`;
    }
    case 'ponto.criar': {
      const nome = texto(d.nome);
      return nome ? `Ponto de salvamento criado: ${nome}` : 'Ponto de salvamento criado';
    }
    case 'ponto.restaurar': {
      const evento = numero(d.eventoDoPonto);
      return evento !== null ? `Ponto de salvamento restaurado (volta ao evento ${evento})` : 'Ponto de salvamento restaurado';
    }
    default:
      return `Mudança (${e.tipo})`;
  }
}
