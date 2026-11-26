// Ações sorteadas entre todos os tipos da Etapa 1, mais desfazer e refazer, com gerador próprio (mulberry32).
import type { Operacao } from '../../../src/compartilhado/operacoes';
import type { Alvo, VideoId } from '../../../src/compartilhado/tipos';
import type { Banco } from '../../../src/main/db/abrir';
import { aplicarLote, ErroOperacao, type Contexto } from '../../../src/main/db/motor';
import type { Pilha } from '../../../src/main/db/pilha';

export function mulberry32(semente: number): () => number {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Contagem = { lotes: number; pulados: number; erros: number; desfeitos: number; refeitos: number; recusados: number; tipos: Record<string, number> };

export function acoesAleatorias(b: Banco, pilha: Pilha, ctx: Contexto, quantas: number, semente: number): Contagem {
  const r = mulberry32(semente);
  const escolher = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const alvos = (b.prepare('SELECT video, id FROM comentario_estado ORDER BY video, id').all() as { video: VideoId; id: string }[]).map((a) => ({ video: a.video, id: a.id }));
  const c: Contagem = { lotes: 0, pulados: 0, erros: 0, desfeitos: 0, refeitos: 0, recusados: 0, tipos: {} };
  let seq = 0;

  const aplicacoes = (a: Alvo, ativa: number) =>
    b.prepare("SELECT a.id FROM aplicacao a JOIN codigo c ON c.id = a.codigo WHERE a.video = ? AND a.comentario = ? AND a.ativa = ? AND a.codigo <> 'SEM' AND c.ativo = 1").all(a.video, a.id, ativa) as { id: number }[];
  const anotacoes = (a: Alvo) => b.prepare('SELECT id FROM anotacao WHERE video = ? AND comentario = ? AND ativa = 1').all(a.video, a.id) as { id: number }[];
  const codigos = () => (b.prepare("SELECT id FROM codigo WHERE ativo = 1 AND id <> 'SEM'").all() as { id: string }[]).map((x) => x.id);

  const sortearOperacao = (): Operacao => {
    seq++;
    const alvo = escolher(alvos);
    const tipo = escolher([
      'codigo.adicionar', 'codigo.adicionar', 'codigo.remover', 'codigo.remover', 'codigo.reativar', 'posicao.mudar', 'ironia.mudar', 'estado.mudar',
      'estado.mudar', 'origem.mudar', 'comentario_rapido.mudar', 'atores.mudar', 'anotacao.criar', 'anotacao.editar', 'anotacao.remover',
      'codigo.criar', 'categoria.renomear',
    ] as const);
    switch (tipo) {
      case 'codigo.adicionar':
        return { tipo, alvo, codigo: escolher(codigos()), citacao: `citação ${seq % 7}`, fonte: 'especialista', camada: 'literal' };
      case 'codigo.remover':
      case 'codigo.reativar': {
        const xs = aplicacoes(alvo, tipo === 'codigo.remover' ? 1 : 0);
        if (xs.length) return { tipo, alvo, aplicacaoId: escolher(xs).id };
        return { tipo: 'estado.mudar', alvo, valor: 'analisar' };
      }
      case 'posicao.mudar':
        return { tipo, alvo, valor: escolher(['A', 'C', 'I'] as const) };
      case 'ironia.mudar':
        return { tipo, alvo, valor: escolher(['', 'a favor', 'contra'] as const) };
      case 'estado.mudar':
        return { tipo, alvo, valor: escolher(['nao_revisado', 'analisar', 'nao_confiavel', 'confiavel', 'analisado'] as const) };
      case 'origem.mudar':
        return { tipo, alvo, valor: escolher(['', 'BR', 'AR', 'origem 🇧🇷']) };
      case 'comentario_rapido.mudar':
        return { tipo, alvo, valor: escolher(['', 'rever', `nota ${seq}`]) };
      case 'atores.mudar': {
        const n = Math.floor(r() * 4);
        return { tipo, alvo, valor: Array.from({ length: n }, () => ({ ator: escolher(['Ana', 'Bruno', 'Vereadora', 'Prefeito']), regra: escolher(['', 'R10-H4']) })) };
      }
      case 'anotacao.criar':
        return { tipo, alvo, texto: `anotação ${seq}` };
      case 'anotacao.editar':
      case 'anotacao.remover': {
        const xs = anotacoes(alvo);
        if (!xs.length) return { tipo: 'anotacao.criar', alvo, texto: `anotação ${seq}` };
        return tipo === 'anotacao.editar' ? { tipo, alvo, anotacaoId: escolher(xs).id, texto: `editada ${seq}` } : { tipo, alvo, anotacaoId: escolher(xs).id };
      }
      case 'codigo.criar':
        return { tipo, id: `NOVO-${semente}-${seq}`, nome: `Código ${seq}`, supercategoria: 'Novos' };
      case 'categoria.renomear':
        return { tipo, codigo: escolher(codigos()), nome: `Nome ${seq % 5}` };
    }
  };

  let desfezAntes = false;
  for (let i = 0; i < quantas; i++) {
    const x = r();
    // depois de um desfazer, o refazer é mais provável (senão a ação nova esvazia a pilha de refazer quase sempre)
    if (x < 0.15) {
      if ('recusado' in pilha.desfazer(b, ctx)) c.recusados++;
      else c.desfeitos++;
      desfezAntes = true;
      continue;
    }
    if (x < (desfezAntes ? 0.6 : 0.2)) {
      if ('recusado' in pilha.refazer(b, ctx)) c.recusados++;
      else c.refeitos++;
      desfezAntes = false;
      continue;
    }
    desfezAntes = false;
    const operacoes = Array.from({ length: 1 + Math.floor(r() * (r() < 0.2 ? 6 : 2)) }, sortearOperacao);
    for (const op of operacoes) c.tipos[op.tipo] = (c.tipos[op.tipo] ?? 0) + 1;
    try {
      const descricao = `ação ${i}`;
      const res = aplicarLote(b, { descricao, operacoes }, ctx);
      pilha.registrar(res.lote, descricao);
      if (res.lote) c.lotes++;
      else c.pulados++;
    } catch (e) {
      if (!(e instanceof ErroOperacao)) throw e;
      c.erros++;
    }
  }
  return c;
}
