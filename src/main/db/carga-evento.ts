// A carga (`antes` e `depois`, em JSON) de cada tipo de evento de dados (contrato 3.2), na forma que o motor grava. Vale
// para a cópia que não é de confiança (o banco trazido num pacote; revisão dos Steps 4 a 6, Fable M4): `aplicarEvento`
// liga os campos da carga direto em instruções do SQLite, e um objeto no lugar de um texto vira parâmetros nomeados no
// node:sqlite (o UPDATE não muda nada, em silêncio), um texto no lugar de um inteiro entra como texto. Os dois lados de
// cada evento são conferidos, porque o inverso (desfazer, a composição da resposta de Verificar) aplica o `antes`.
// Campos a mais são aceitos (o motor não os lê); os que ele lê têm o tipo exato.
import { z } from 'zod';
import { EsquemaZ } from '../../compartilhado/esquema';
import { MAXIMO_ATORES } from '../../compartilhado/operacoes';
import type { EventoGravado } from './aplicar';

const Inteiro = z.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
const Texto = z.string();

const Aplicacao = z.object({ aplicacaoId: Inteiro, codigo: Texto, citacao: Texto, fonte: Texto, regra: Texto, trecho_video: Texto, camada: Texto });
const Anotacao = z.object({ anotacaoId: Inteiro, autor: Texto, criada_em: Texto, texto: Texto });
const Codigo = z.object({ id: Texto, nome: Texto, supercategoria: Texto, ordem: Inteiro, definicao: Texto });
const Atores = z.array(z.object({ ator: Texto, regra: Texto })).max(MAXIMO_ATORES);
const Ator = z.object({ pais: Texto, tipo: z.enum(['', 'pessoa', 'partido', 'governo', 'instituicao', 'outro']), fonte: z.enum(['sugestao', 'pesquisador']) });

/** A forma de cada lado (`antes` e `depois`) por tipo de evento de dados. */
const CARGA: Readonly<Record<string, z.ZodType>> = {
  'posicao.mudar': Texto,
  'ironia.mudar': Texto,
  'estado.mudar': Texto,
  'origem.mudar': Texto,
  'comentario_rapido.mudar': Texto,
  'codigo.adicionar': Aplicacao.nullable(),
  'codigo.remover': Aplicacao.nullable(),
  'atores.mudar': Atores,
  'anotacao.criar': Anotacao.nullable(),
  'anotacao.editar': Anotacao.nullable(),
  'anotacao.remover': Anotacao.nullable(),
  'codigo.criar': Codigo.nullable(),
  'categoria.renomear': Texto,
  'verificar.responder': z.enum(['sim', 'nao']).nullable(),
  'esquema.ativar': EsquemaZ.nullable(),
  'ator.classificar': Ator.nullable(),
  'qdpx.guid': z.string().min(1).nullable(),
};

function lado(forma: z.ZodType, json: string): boolean {
  let v: unknown;
  try {
    v = JSON.parse(json);
  } catch {
    return false;
  }
  return forma.safeParse(v).success;
}

/** A carga do evento de dados tem a forma que o motor grava (tipo desconhecido: não). */
export function cargaConfere(ev: Pick<EventoGravado, 'tipo' | 'antes' | 'depois'>): boolean {
  const forma = Object.hasOwn(CARGA, ev.tipo) ? CARGA[ev.tipo] : undefined;
  return !!forma && lado(forma, ev.antes) && lado(forma, ev.depois);
}

/** Os tipos de dados com a forma conferida (os testes conferem que cobrem os da tabela de pares). */
export const TIPOS_COM_CARGA: readonly string[] = Object.keys(CARGA);
