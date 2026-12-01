// Aplicar uma importação (contrato 2.9, 3.1, 3.2 e 3.5, v1.9), no principal. Os itens escolhidos viram um lote só do motor
// (`comporLote`), desfazível num passo: o evento de registro `importacao.aplicar` primeiro, depois as operações em ordem
// (`codigo.criar`, `categoria.renomear` e o resto), a regra do SEM e, por último, os `qdpx.guid` dos itens cujas operações
// geraram evento (a codificação nova leva o id da aplicação que o `codigo.adicionar` criou). Cada evento das operações de
// um item leva o `motivo` dele (`ATLAS.ti: <nome>`).
// Antes de gravar, nesta ordem, cada uma recusando com nada gravado (`{ recusa }`, sem texto de comentário):
// - modo administrador;
// - a análise vinda da thread é conferida de novo (zod): o cabeçalho e cada item escolhido, com cada operação pelo
//   `OperacaoZ`, só dos tipos que uma importação propõe, do tipo e do alvo do item [I4];
// - escolhidos que existem, ao menos um; um escolhido que depende de um não escolhido recusa, com os rótulos (o principal
//   não marca a dependência sozinho; a tela marca junto) [I2];
// - no máximo 5.000 operações [I4];
// - o backup `antes-importacao` (falha recusa) e o projeto ainda aberto depois dele [I4];
// - dentro da transação, o número e o hash do último evento iguais aos da cópia de que a análise partiu [I4].
// Sem evento de dados (tudo já estava como o arquivo pede), nada é gravado (`lote: 0`), nem o registro, e o backup fica
// [I3]. Quem chama põe o lote na pilha e apaga a análise.
import { z } from 'zod';
import { AlvoZ, OperacaoZ, type Operacao } from '../../compartilhado/operacoes';
import type { Alvo, Mudou, TipoItemImportacao } from '../../compartilhado/tipos';
import type { Banco } from '../db/abrir';
import { instrucao } from '../db/aplicar';
import { comporLote, ErroOperacao, ErroPermissao, type Contexto, type Emissor } from '../db/motor';
import { MENSAGEM_ADMIN_CANAL } from '../permissoes';
import { agregarAvisos, listaDeRotulos, rotuloDoAlvo, type AnaliseGuardada, type Aviso, type ItemComOperacoes } from './comparar';

/** Operações de uma importação aplicadas de uma vez, no máximo (contrato 2.9) [I4]. */
export const MAXIMO_OPERACOES = 5_000;

export const MENSAGENS_APLICAR = {
  admin: MENSAGEM_ADMIN_CANAL['importar.aplicar'] ?? 'Ligue o modo administrador em Configurações para importar.',
  invalida: 'A análise guardada não está num formato válido. Analise o arquivo de novo.',
  desconhecido: 'Uma das mudanças escolhidas não está na análise. Analise o arquivo de novo.',
  nenhum: 'Nenhuma mudança foi escolhida.',
  dependencia: (rotulos: readonly string[]) => `Escolha também as mudanças de que estas dependem: ${listaDeRotulos(rotulos)}.`,
  teto: 'Escolha no máximo 5.000 mudanças por vez.',
  backup: 'Não foi possível fazer a cópia de segurança antes de importar; nada foi importado.',
  fechado: 'O projeto foi fechado durante a cópia de segurança; nada foi importado.',
  mudou: 'O projeto mudou depois da análise; nada foi importado. Analise o arquivo de novo.',
  naoAplicou: (motivo: string) => `Não foi possível aplicar a importação: ${motivo}.`,
  /** O aviso agregado dos itens escolhidos cujas operações não geraram evento. */
  jaEstavam: 'Mudanças que já estavam como o arquivo pede',
  /** GUID que já está gravado para outro (tipo, chave): não vai para um segundo objeto [Fable I-2]. */
  guidEmOutroObjeto: 'Identificadores do ATLAS.ti que já estavam gravados para outro objeto; não foram gravados de novo',
  /** (tipo, chave) que já tem outro GUID: o que estava fica (nunca é sobrescrito) [Fable I-2]. */
  guidOutroNoObjeto: 'Objetos que já tinham outro identificador do ATLAS.ti; o que estava ficou',
};

const HEX64 = /^[0-9a-f]{64}$/;
const SEM_CONTROLE = /^[^\u0000-\u001F\u007F]*$/;
const GUID = z.string().regex(/^\{?[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\}?$/);
const TIPOS_ITEM = [
  'codigo.adicionar', 'codigo.remover', 'posicao.mudar', 'estado.mudar', 'comentario_rapido.mudar', 'anotacao.criar', 'codigo.criar', 'categoria.renomear',
] as const satisfies readonly TipoItemImportacao[];
const SEM_ALVO: ReadonlySet<string> = new Set(['codigo.criar', 'categoria.renomear']);

/** O cabeçalho da análise vinda da thread (o que vai para o evento `importacao.aplicar` e a reconferência). */
const CabecalhoZ = z
  .object({
    formato: z.enum(['xlsx', 'qdpx']),
    arquivo: z.string().min(1).max(1_000).regex(SEM_CONTROLE).refine((s) => !/[\\/]/.test(s), 'só o nome, sem pasta'),
    sha256: z.string().regex(HEX64),
    marca: z
      .object({ idProjeto: z.string().min(1).max(200), ultimoEvento: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER), hashUltimoEvento: z.string().regex(HEX64) })
      .strict(),
    eventoAtual: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    hashAtual: z.string().regex(HEX64),
  })
  .strict();

const GuidImportadoZ = z.union([
  z.object({ tipo: z.enum(['documento', 'codigo', 'selecao', 'usuario']), chave: z.string().min(1).max(1_000), guid: GUID }).strict(),
  z.object({ tipo: z.literal('selecao'), codificacaoNova: z.literal(true), guid: GUID }).strict(),
]);

/** Um item escolhido, como o principal o confere de novo antes de aplicar [I4]. */
export const ItemComOperacoesZ = z
  .object({
    id: z.string().min(1).max(200),
    alvo: AlvoZ.nullable(),
    codigo: z.string().max(200).nullable(),
    tipo: z.enum(TIPOS_ITEM),
    situacao: z.enum(['muda', 'conflito']),
    base: z.string().max(100_000),
    arquivo: z.string().max(100_000),
    atual: z.string().max(100_000),
    marcado: z.boolean(),
    dependeDe: z.array(z.string().min(1).max(200)).max(MAXIMO_OPERACOES),
    operacoes: z.array(OperacaoZ).min(1).max(MAXIMO_OPERACOES),
    guids: z.array(GuidImportadoZ).max(100),
    motivo: z.string().max(1_000).regex(SEM_CONTROLE).optional(),
  })
  .strict()
  .superRefine((it, ctx) => {
    const problema = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (SEM_ALVO.has(it.tipo) !== (it.alvo === null)) problema('alvo do item');
    for (const op of it.operacoes) {
      if (op.tipo !== it.tipo) problema('operação de outro tipo');
      else if ('alvo' in op && (it.alvo === null || op.alvo.video !== it.alvo.video || op.alvo.id !== it.alvo.id)) problema('operação de outro comentário');
      // a operação de código é do código do item (Opus M4); o acréscimo é sempre do especialista, na camada literal
      else if (op.tipo === 'codigo.criar' && op.id !== it.codigo) problema('código novo de outro código');
      else if (op.tipo === 'categoria.renomear' && op.codigo !== it.codigo) problema('renomeação de outro código');
      else if (op.tipo === 'codigo.adicionar' && (op.codigo !== it.codigo || op.fonte !== 'especialista' || op.camada !== 'literal'))
        problema('acréscimo de outro código, fonte ou camada');
    }
  });

/** O GUID na forma gravada: minúsculas, sem chaves (um ponto só para toda a importação) [Fable I-2]. */
export const guidCanonico = (guid: string): string => guid.replace(/^\{|\}$/g, '').toLowerCase();

/**
 * A entrada de `importar.aplicar` (contrato 4): a análise e os ids escolhidos, sem repetição. Não há teto de ids aqui:
 * mais de 5.000 operações é recusa de `aplicarImportacao`, com a frase dela.
 */
export const EntradaAplicarZ = z
  .object({
    idAnalise: z.string().min(1).max(200),
    escolhidos: z
      .array(z.string().min(1).max(200))
      .max(1_000_000)
      .refine((ids) => new Set(ids).size === ids.length, 'ids repetidos'),
  })
  .strict();

export type OpcoesAplicar = {
  /** O backup `antes-importacao` (contrato 3.5): lança se não deu. */
  criarBackup(): Promise<void>;
  /** O projeto continua aberto (pode ter fechado enquanto o backup esperava na fila). */
  projetoAberto(): boolean;
};
export type ResultadoImportacao = { lote: number; avisos: string[]; alvos: Alvo[]; mudou: Mudou[]; descricao: string };

const ORDEM: Readonly<Record<string, number>> = { 'codigo.criar': 0, 'categoria.renomear': 1 };
const ordem = (tipo: string) => ORDEM[tipo] ?? 2;
const rotuloDoItem = (i: ItemComOperacoes): string => (i.alvo ? rotuloDoAlvo(i.alvo) : `código ${i.codigo ?? ''}`);

const segmentador = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
/** O nome do arquivo na descrição do lote: até 120 grafemas. */
function nomeCurto(nome: string): string {
  let s = '';
  let n = 0;
  for (const { segment } of segmentador.segment(nome)) {
    if (++n > 120) return `${s}…`;
    s += segment;
  }
  return s;
}

class ProjetoMudou extends Error {}

/**
 * Aplica os itens escolhidos de uma análise (contrato 2.9). Devolve o resultado do lote (`lote: 0` quando tudo já estava
 * como o arquivo pede) ou `{ recusa }`. Erro de disco ou do banco sobe como está.
 */
export async function aplicarImportacao(
  banco: Banco,
  analise: AnaliseGuardada,
  escolhidos: ReadonlySet<string>,
  ctx: Contexto,
  o: OpcoesAplicar,
): Promise<ResultadoImportacao | { recusa: string }> {
  if (!ctx.admin) return { recusa: MENSAGENS_APLICAR.admin };
  const cab = CabecalhoZ.safeParse({
    formato: analise.formato, arquivo: analise.arquivo, sha256: analise.sha256, marca: analise.marca, eventoAtual: analise.eventoAtual, hashAtual: analise.hashAtual,
  });
  if (!cab.success || !Array.isArray(analise.itens)) return { recusa: MENSAGENS_APLICAR.invalida };
  const porId = new Map<string, ItemComOperacoes>();
  for (const it of analise.itens) porId.set(it.id, it);
  if (porId.size !== analise.itens.length) return { recusa: MENSAGENS_APLICAR.invalida };
  for (const id of escolhidos) if (!porId.has(id)) return { recusa: MENSAGENS_APLICAR.desconhecido };
  if (escolhidos.size === 0) return { recusa: MENSAGENS_APLICAR.nenhum };

  // cada item escolhido, conferido de novo [I4]
  const itens: ItemComOperacoes[] = [];
  for (const it of analise.itens) {
    if (!escolhidos.has(it.id)) continue;
    const r = ItemComOperacoesZ.safeParse(it);
    if (!r.success) return { recusa: MENSAGENS_APLICAR.invalida };
    itens.push(r.data as ItemComOperacoes);
  }
  // dependência não escolhida [I2]
  const faltam: string[] = [];
  for (const it of itens)
    for (const d of it.dependeDe) {
      const dep = porId.get(d);
      if (!dep) return { recusa: MENSAGENS_APLICAR.invalida };
      if (!escolhidos.has(d)) faltam.push(`${rotuloDoItem(it)} (${rotuloDoItem(dep)})`);
    }
  if (faltam.length > 0) return { recusa: MENSAGENS_APLICAR.dependencia(faltam) };
  if (itens.reduce((s, it) => s + it.operacoes.length, 0) > MAXIMO_OPERACOES) return { recusa: MENSAGENS_APLICAR.teto };

  // codigo.criar, categoria.renomear e o resto, cada grupo na ordem da análise [I2]
  const ordenados = itens.map((it, k) => ({ it, k })).sort((a, b) => ordem(a.it.tipo) - ordem(b.it.tipo) || a.k - b.k).map((x) => x.it);
  const operacoes: Operacao[] = [];
  const donoDe: number[] = [];
  const operacoesDe: number[][] = ordenados.map((it, k) =>
    it.operacoes.map((op) => {
      donoDe.push(k);
      return operacoes.push(op) - 1;
    }),
  );

  try {
    await o.criarBackup();
  } catch {
    return { recusa: MENSAGENS_APLICAR.backup };
  }
  if (!o.projetoAberto()) return { recusa: MENSAGENS_APLICAR.fechado };

  const { formato, arquivo, sha256, marca } = cab.data;
  const descricao = `${formato === 'xlsx' ? 'Importação da planilha' : 'Importação do QDPX'} (${nomeCurto(arquivo)})`;
  let comEvento: ReadonlySet<number> = new Set();
  const avisosGuid: Aviso[] = [];
  let r: ReturnType<typeof comporLote>;
  try {
    r = banco.transacao(() => {
      // o projeto continua no evento de que a análise partiu (nada gravado depois da cópia instantânea) [I4]
      const ultimo = instrucao(banco, 'SELECT n, hash FROM evento ORDER BY n DESC LIMIT 1').get() as { n: number; hash: string } | undefined;
      if (!ultimo || Number(ultimo.n) !== cab.data.eventoAtual || ultimo.hash !== cab.data.hashAtual) throw new ProjetoMudou();
      return comporLote(banco, { descricao, operacoes }, ctx, {
        admin: 'exigir',
        registro: (emitir) =>
          emitir('importacao.aplicar', `arquivo:${sha256}`, {}, {
            formato, arquivo, linhaDeBase: { idProjeto: marca.idProjeto, ultimoEvento: marca.ultimoEvento, hashUltimoEvento: marca.hashUltimoEvento },
            resumo: { itens: itens.length, operacoes: operacoes.length },
          }),
        motivoDe: (i) => ordenados[donoDe[i]!]!.motivo ?? '',
        depois: (emitir, novas, com) => {
          comEvento = com;
          emitirGuids(banco, ordenados, operacoesDe, novas, com, emitir, avisosGuid);
        },
      });
    });
  } catch (e) {
    if (e instanceof ProjetoMudou) return { recusa: MENSAGENS_APLICAR.mudou };
    if (e instanceof ErroOperacao || e instanceof ErroPermissao) return { recusa: MENSAGENS_APLICAR.naoAplicou(e.message) };
    throw e;
  }
  const pulados = ordenados.filter((_, k) => !operacoesDe[k]!.some((i) => comEvento.has(i))).map((it) => ({ tipo: MENSAGENS_APLICAR.jaEstavam, rotulo: rotuloDoItem(it) }));
  return { lote: r.lote, avisos: agregarAvisos([...pulados, ...avisosGuid]), alvos: r.lote > 0 ? r.alvos : [], mudou: r.mudou, descricao };
}

/**
 * Os `qdpx.guid` (contrato 2.9 e 2.10): só dos itens com alguma operação que gerou evento; a codificação nova, só com a
 * aplicação que o item criou (`codificacao:<aplicacaoId novo>`). O GUID é gravado na forma canônica (minúsculas, sem
 * chaves); o que já está gravado igual não gera evento. Nunca grava um GUID que já está noutro (tipo, chave), nem
 * sobrescreve um (tipo, chave) que já tem outro GUID: os dois casos são pulados, com aviso agregado [Fable I-2].
 */
function emitirGuids(
  banco: Banco,
  itens: readonly ItemComOperacoes[],
  operacoesDe: readonly (readonly number[])[],
  novas: ReadonlyMap<number, number>,
  comEvento: ReadonlySet<number>,
  emitir: Emissor,
  avisos: Aviso[],
): void {
  const ler = instrucao(banco, 'SELECT guid FROM qdpx_guid WHERE tipo = ? AND chave = ?');
  const dono = instrucao(banco, 'SELECT tipo, chave FROM qdpx_guid WHERE guid = ? LIMIT 1');
  itens.forEach((it, k) => {
    const ops = operacoesDe[k]!;
    if (!ops.some((i) => comEvento.has(i))) return;
    for (const g of it.guids) {
      let tipo: string;
      let chave: string;
      if ('codificacaoNova' in g) {
        const i = ops.find((x) => novas.has(x));
        if (i === undefined) continue;
        tipo = 'selecao';
        chave = `codificacao:${novas.get(i)!}`;
      } else {
        tipo = g.tipo;
        chave = g.chave;
      }
      const guid = guidCanonico(g.guid);
      const atual = (ler.get(tipo, chave) as { guid: string } | undefined)?.guid ?? null;
      if (atual === guid) continue;
      if (atual !== null) {
        avisos.push({ tipo: MENSAGENS_APLICAR.guidOutroNoObjeto, rotulo: rotuloDoItem(it) });
        continue;
      }
      if (dono.get(guid)) {
        avisos.push({ tipo: MENSAGENS_APLICAR.guidEmOutroObjeto, rotulo: rotuloDoItem(it) });
        continue;
      }
      emitir('qdpx.guid', `qdpx:${tipo}:${chave}`, null, guid, it.motivo ?? '');
    }
  });
}
