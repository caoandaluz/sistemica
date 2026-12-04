import { z } from 'zod';

const LIMITE_TEXTO = 10_000;

export const AlvoZ = z.object({
  video: z.enum(['L', 'E']),
  id: z.string().regex(/^C\d{4}(\.R\d{2})?$/),
}).strict();

const Texto = z.string().max(LIMITE_TEXTO);

/** Teto da lista de atores de `atores.mudar` (contrato 4): a origem real tem no máximo 29 atores num comentário. */
export const MAXIMO_ATORES = 200;

/** União discriminada espelhando a seção 4 de docs/contratos.md. */
export const OperacaoZ = z.discriminatedUnion('tipo', [
  z.object({
    tipo: z.literal('codigo.adicionar'),
    alvo: AlvoZ,
    codigo: Texto,
    citacao: Texto,
    fonte: z.literal('especialista'),
    camada: z.literal('literal'),
  }).strict(),
  z.object({ tipo: z.literal('codigo.remover'), alvo: AlvoZ, aplicacaoId: z.number().int() }).strict(),
  z.object({ tipo: z.literal('codigo.reativar'), alvo: AlvoZ, aplicacaoId: z.number().int() }).strict(),
  z.object({ tipo: z.literal('posicao.mudar'), alvo: AlvoZ, valor: z.enum(['A', 'C', 'I']) }).strict(),
  z.object({ tipo: z.literal('ironia.mudar'), alvo: AlvoZ, valor: z.enum(['', 'a favor', 'contra']) }).strict(),
  z.object({
    tipo: z.literal('estado.mudar'),
    alvo: AlvoZ,
    valor: z.enum(['nao_revisado', 'analisar', 'nao_confiavel', 'confiavel', 'analisado']),
  }).strict(),
  z.object({ tipo: z.literal('origem.mudar'), alvo: AlvoZ, valor: Texto }).strict(),
  z.object({ tipo: z.literal('comentario_rapido.mudar'), alvo: AlvoZ, valor: Texto }).strict(),
  z.object({
    tipo: z.literal('atores.mudar'),
    alvo: AlvoZ,
    valor: z.array(z.object({ ator: Texto, regra: Texto }).strict()).max(MAXIMO_ATORES),
  }).strict(),
  z.object({ tipo: z.literal('anotacao.criar'), alvo: AlvoZ, texto: Texto }).strict(),
  z.object({ tipo: z.literal('anotacao.editar'), alvo: AlvoZ, anotacaoId: z.number().int(), texto: Texto.optional() }).strict(),
  z.object({ tipo: z.literal('anotacao.remover'), alvo: AlvoZ, anotacaoId: z.number().int(), texto: Texto.optional() }).strict(),
  z.object({ tipo: z.literal('codigo.criar'), id: Texto, nome: Texto, supercategoria: Texto }).strict(),
  z.object({ tipo: z.literal('categoria.renomear'), codigo: Texto, nome: Texto }).strict(),
]);

export type Operacao = z.infer<typeof OperacaoZ>;

export const EntradaLoteZ = z.object({
  descricao: z.string().min(1).max(300),
  operacoes: z.array(OperacaoZ).min(1).max(5000),
}).strict();

export type EntradaLote = z.infer<typeof EntradaLoteZ>;
