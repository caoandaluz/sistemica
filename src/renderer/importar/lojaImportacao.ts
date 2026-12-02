// A importação na interface (contrato 2.9, 2.10 e 4, v1.9; Tarefa 11): pedir a análise (descarregando antes as edições
// pendentes, porque `eventoAtual` e `hashAtual` vêm da cópia instantânea de que a análise parte), escolher os itens na tela
// de diferenças e aplicar os escolhidos num lote só, ou descartar a análise. A escolha é sempre fechada pelas dependências
// [I2]: marcar um item marca junto aquilo de que ele depende (a aplicação de um código novo marca o `codigo.criar`), e
// desmarcar um item desmarca junto quem depende dele. Os conflitos começam desmarcados. Nada daqui vai para registro: os
// valores dos itens só voltam à tela, como nós de texto.
import { ROTULOS_TRABALHO } from '../../compartilhado/rotulos-trabalho';
import type { Alvo, AnaliseImportacao, ItemImportacao, PilhaEstado } from '../../compartilhado/tipos';
import { api } from '../api';
import { descarregarAoFechar } from '../casca/descargaAoFechar';
import { aoAbrirProjeto, lojaApp, MENSAGEM_SEM_PROJETO } from '../estado/app';
import { chaveDaPilha } from '../estado/historico';
import { comProgresso } from '../estado/historicoTarefa';
import { criarLoja } from '../estado/loja';
import { aplicarImportacao } from '../estado/lotes';
import { cortarEmGrafemas } from './grafemas';

/** No máximo 5.000 operações por aplicação (contrato 2.9 [I4]); cada item da análise é uma operação. */
export const TETO_OPERACOES = 5_000;
export const MENSAGEM_TETO = 'Escolha no máximo 5.000 mudanças por vez.';

export type FiltroDiferencas = 'todos' | 'conflitos' | 'erros';
export type FaseImportacao = 'nenhuma' | 'analisando' | 'pronta' | 'aplicando' | 'aplicada';

export type EstadoImportacao = {
  /** A análise guardada no principal (a mesma `idAnalise`), ou `null`. */
  analise: AnaliseImportacao | null;
  /** Os ids dos itens escolhidos: sempre fechados pelas dependências. */
  escolhidos: Set<string>;
  filtro: FiltroDiferencas;
  /** A lista agrupada por comentário (com um cabeçalho por comentário) ou corrida. */
  agrupada: boolean;
  fase: FaseImportacao;
  /** Recusa, falha ou cancelamento da análise ou da aplicação, para a tela mostrar. */
  mensagem: string | null;
  /** O que a última aplicação gravou (`lote: 0`: nada mudou) e os avisos dela. */
  resultado: { lote: number; avisos: string[]; arquivo: string } | null;
  /** A pilha quando a análise foi pedida: gravar depois dela faz o principal recusar a aplicação. */
  pilhaDaAnalise: string | null;
};

function inicial(): EstadoImportacao {
  return { analise: null, escolhidos: new Set(), filtro: 'todos', agrupada: true, fase: 'nenhuma', mensagem: null, resultado: null, pilhaDaAnalise: null };
}

export const lojaImportacao = criarLoja<EstadoImportacao>(inicial());

// a análise é de um projeto: abrir outro (ou o mesmo de novo) começa do zero; o principal já a apagou ao fechar
aoAbrirProjeto(() => lojaImportacao.definir(inicial()));

// ---- escolha (funções puras) ----

function porId(itens: readonly ItemImportacao[]): Map<string, ItemImportacao> {
  return new Map(itens.map((i) => [i.id, i]));
}

/** O item e tudo de que ele depende, encadeado. */
function comDependencias(mapa: Map<string, ItemImportacao>, id: string, junto = new Set<string>()): Set<string> {
  if (junto.has(id) || !mapa.has(id)) return junto;
  junto.add(id);
  for (const d of mapa.get(id)!.dependeDe) comDependencias(mapa, d, junto);
  return junto;
}

/** O item e todos os que dependem dele, encadeado. */
function comDependentes(itens: readonly ItemImportacao[], id: string): Set<string> {
  const junto = new Set([id]);
  for (let mudou = true; mudou; ) {
    mudou = false;
    for (const i of itens) {
      if (!junto.has(i.id) && i.dependeDe.some((d) => junto.has(d))) {
        junto.add(i.id);
        mudou = true;
      }
    }
  }
  return junto;
}

/** Tira da escolha quem depende de algo que não está nela (até não sobrar nenhum). */
function fecharPelasDependencias(itens: readonly ItemImportacao[], escolhidos: Set<string>): Set<string> {
  const r = new Set(escolhidos);
  for (let mudou = true; mudou; ) {
    mudou = false;
    for (const i of itens) {
      if (r.has(i.id) && i.dependeDe.some((d) => !r.has(d))) {
        r.delete(i.id);
        mudou = true;
      }
    }
  }
  return r;
}

/** A escolha inicial: os itens marcados pelo principal (`muda`), sem os que dependem de um conflito. */
export function escolhidosIniciais(itens: readonly ItemImportacao[]): Set<string> {
  return fecharPelasDependencias(itens, new Set(itens.filter((i) => i.marcado && i.situacao === 'muda').map((i) => i.id)));
}

/** Marca o item com as dependências dele, ou desmarca o item com os que dependem dele [I2]. */
export function alternarEm(itens: readonly ItemImportacao[], escolhidos: ReadonlySet<string>, id: string): Set<string> {
  const mapa = porId(itens);
  const r = new Set(escolhidos);
  if (!mapa.has(id)) return r;
  if (r.has(id)) for (const x of comDependentes(itens, id)) r.delete(x);
  else for (const x of comDependencias(mapa, id)) r.add(x);
  return r;
}

/**
 * Uma mudança sem conflito que o principal mandou desmarcada de propósito (xlsx sem a coluna `Texto original`, retiradas
 * demais num QDPX, retirada num código cuja supercategoria saiu do arquivo…): só entra marcada uma a uma.
 */
export function veioDesmarcada(i: ItemImportacao): boolean {
  return i.situacao === 'muda' && !i.marcado;
}

/**
 * "Marcar todos os sem conflito": cada mudança sem conflito entra, com as dependências; os conflitos e as mudanças que o
 * principal mandou desmarcadas ficam como estão (o botão não desmarca nada).
 */
export function marcarSemConflitoEm(itens: readonly ItemImportacao[], escolhidos: ReadonlySet<string>): Set<string> {
  const mapa = porId(itens);
  const r = new Set(escolhidos);
  const entraSozinha = (x: ItemImportacao) => x.situacao === 'muda' && x.marcado;
  for (const i of itens) {
    if (!entraSozinha(i)) continue;
    const junto = comDependencias(mapa, i.id);
    // uma mudança que só vale com um conflito (ou uma mudança que veio desmarcada) ainda não escolhido fica de fora:
    // marcá-lo é decisão de quem lê
    if ([...junto].every((x) => entraSozinha(mapa.get(x)!) || r.has(x))) for (const x of junto) r.add(x);
  }
  return r;
}

/** A frase de um aviso agregado do principal ("<frase> (N): <rótulos>."), sem a contagem e os rótulos. */
function fraseDoAviso(aviso: string): string {
  const m = /^(.*?) \(\d+\): /s.exec(aviso);
  return m ? m[1]! : aviso.replace(/\.$/, '');
}

/**
 * Por que o item veio desmarcado, pelos avisos do principal que dizem "desmarcad" (a análise não leva o motivo item a
 * item): as retiradas (`codigo.remover`) pelos avisos que falam de retiradas; o resto, pelos outros. Só as frases, sem os
 * rótulos; `null` se o item não veio desmarcado ou nenhum aviso explica.
 */
export function motivoDaDesmarcacao(i: ItemImportacao, avisos: readonly string[]): string | null {
  if (!veioDesmarcada(i)) return null;
  const retirada = i.tipo === 'codigo.remover';
  const frases = avisos.map(fraseDoAviso).filter((f) => /desmarcad/i.test(f) && /retirada/i.test(f) === retirada);
  return frases.length > 0 ? frases.map((f) => `${f}.`).join(' ') : null;
}

export type ResumoAnalise = {
  itens: number; muda: number; conflitos: number; comentarios: number; codigos: number; escolhidos: number; avisos: number; erros: number; passaDoTeto: boolean;
};

export function resumoDaAnalise(a: AnaliseImportacao, escolhidos: ReadonlySet<string>): ResumoAnalise {
  const comentarios = new Set(a.itens.filter((i) => i.alvo).map((i) => `${i.alvo!.video}:${i.alvo!.id}`));
  const n = a.itens.filter((i) => escolhidos.has(i.id)).length;
  return {
    itens: a.itens.length,
    muda: a.itens.filter((i) => i.situacao === 'muda').length,
    conflitos: a.itens.filter((i) => i.situacao === 'conflito').length,
    comentarios: comentarios.size,
    codigos: a.itens.filter((i) => !i.alvo).length,
    escolhidos: n,
    avisos: a.avisos.length,
    erros: a.erros.length,
    // um item = uma operação hoje (o principal soma as operações em `aplicar.ts`, na recusa do teto)
    passaDoTeto: n > TETO_OPERACOES,
  };
}

/** Uma linha da lista de diferenças: o cabeçalho de um comentário (ou dos códigos, `alvo: null`) ou um item. */
export type LinhaLista = { tipo: 'grupo'; chave: string; alvo: Alvo | null; n: number } | { tipo: 'item'; item: ItemImportacao };

const chaveDoItem = (i: ItemImportacao) => (i.alvo ? `${i.alvo.video}:${i.alvo.id}` : 'codigos');

/**
 * As linhas da lista, pelo filtro: agrupada, os itens de código (do livro) primeiro e depois um grupo por comentário, na
 * ordem em que o comentário aparece na análise. O filtro "erros" não lista itens: os erros aparecem à parte.
 */
export function linhasDaLista(a: AnaliseImportacao, filtro: FiltroDiferencas, agrupada: boolean): LinhaLista[] {
  if (filtro === 'erros') return [];
  const itens = filtro === 'conflitos' ? a.itens.filter((i) => i.situacao === 'conflito') : a.itens;
  if (!agrupada) return itens.map((item) => ({ tipo: 'item', item }));
  const grupos = new Map<string, ItemImportacao[]>();
  const codigos = itens.filter((i) => !i.alvo);
  if (codigos.length > 0) grupos.set('codigos', codigos);
  for (const i of itens) {
    if (!i.alvo) continue;
    const k = chaveDoItem(i);
    const g = grupos.get(k);
    if (g) g.push(i);
    else grupos.set(k, [i]);
  }
  const linhas: LinhaLista[] = [];
  for (const [chave, g] of grupos) {
    linhas.push({ tipo: 'grupo', chave, alvo: g[0]!.alvo, n: g.length });
    for (const item of g) linhas.push({ tipo: 'item', item });
  }
  return linhas;
}

/** Até quantos grafemas cada valor entra na descrição acessível (o valor inteiro está na tela). */
const MAXIMO_VALOR_DESCRITO = 300;

/**
 * O que a caixa de um item anuncia além do nome (`aria-describedby`): o conflito, se houver, e os três valores, com o
 * vazio dito como "vazio". Sem isto, o leitor de tela diria só "Estado de revisão, Laje C0002, caixa não marcada".
 */
export function descricaoDoItem(i: ItemImportacao): string {
  const v = (s: string) => (s === '' ? 'vazio' : cortarEmGrafemas(s, MAXIMO_VALOR_DESCRITO));
  const valores = `Na exportação: ${v(i.base)}. No arquivo: ${v(i.arquivo)}. Agora: ${v(i.atual)}.`;
  return i.situacao === 'conflito' ? `Conflito: o projeto também mudou. ${valores}` : valores;
}

/** Gravou algo (lote, desfazer, refazer) depois da análise? Então o principal recusaria aplicar. */
export function analiseDesatualizada(e: EstadoImportacao, pilha: PilhaEstado): boolean {
  return e.analise !== null && e.pilhaDaAnalise !== null && e.pilhaDaAnalise !== chaveDaPilha(pilha);
}

// ---- ações da tela ----

/** A escolha só muda com a análise pronta: enquanto aplica, o que foi enviado ao principal é o que vale. */
const escolhaAberta = () => lojaImportacao.obter().fase === 'pronta' && lojaImportacao.obter().analise !== null;

export function alternar(id: string): void {
  if (!escolhaAberta()) return;
  const { analise, escolhidos } = lojaImportacao.obter();
  lojaImportacao.definir({ escolhidos: alternarEm(analise!.itens, escolhidos, id) });
}

export function marcarSemConflito(): void {
  if (!escolhaAberta()) return;
  const { analise, escolhidos } = lojaImportacao.obter();
  lojaImportacao.definir({ escolhidos: marcarSemConflitoEm(analise!.itens, escolhidos) });
}

export function desmarcarTodos(): void {
  if (!escolhaAberta()) return;
  lojaImportacao.definir({ escolhidos: new Set() });
}

export function mudarFiltro(filtro: FiltroDiferencas): void {
  lojaImportacao.definir({ filtro });
}

export function mudarAgrupada(agrupada: boolean): void {
  lojaImportacao.definir({ agrupada });
}

const SEM_LIGACAO = 'Sem ligação com o programa.';
const FALHA_ANALISAR = 'Não foi possível analisar o arquivo. Tente de novo.';

/**
 * Pede a análise do arquivo (o principal abre o diálogo; modo administrador). Antes, descarrega as edições pendentes (o
 * campo em edição, o rascunho da Revisão rápida, as anotações), como antes de restaurar: a análise parte de uma cópia
 * instantânea e o último evento dela é reconferido ao aplicar. Uma análise que já estava na tela é descartada antes.
 */
export async function analisar(formato: 'xlsx' | 'qdpx'): Promise<void> {
  const e = lojaImportacao.obter();
  if (e.fase === 'analisando' || e.fase === 'aplicando') return;
  const importar = api()?.importar;
  if (!importar) {
    lojaImportacao.definir({ mensagem: SEM_LIGACAO });
    return;
  }
  if (e.analise) void importar.descartar({ idAnalise: e.analise.idAnalise }).catch(() => undefined);
  lojaImportacao.definir({ ...inicial(), agrupada: e.agrupada, fase: 'analisando' });
  try {
    await descarregarAoFechar();
    const pilhaAntes = chaveDaPilha(lojaApp.obter().pilha);
    const r = await comProgresso((x) => x.startsWith('Analisando'), () => importar.analisar({ formato }), formato === 'xlsx' ? ROTULOS_TRABALHO.analisar : 'Analisando o QDPX');
    if ('itens' in r) {
      lojaImportacao.definir({ analise: r, escolhidos: escolhidosIniciais(r.itens), filtro: 'todos', fase: 'pronta', mensagem: null, pilhaDaAnalise: pilhaAntes });
    } else if ('recusado' in r) {
      lojaApp.definir({ pilha: r.pilha });
      lojaImportacao.definir({ fase: 'nenhuma', mensagem: r.motivo });
    } else if (r.erro === 'cancelado') {
      lojaImportacao.definir({ fase: 'nenhuma', mensagem: 'Análise cancelada. Nada foi importado.' });
    } else {
      lojaImportacao.definir({ fase: 'nenhuma', mensagem: MENSAGEM_SEM_PROJETO });
    }
  } catch {
    lojaImportacao.definir({ fase: 'nenhuma', mensagem: FALHA_ANALISAR });
  }
}

/**
 * Aplica os escolhidos (na ordem da análise) num lote só, um passo de desfazer, com o backup antes (o principal o faz).
 * Gravado (ou nada a gravar, `lote: 0`), a análise sai: o principal já a apagou. Recusado, a tela de diferenças fica,
 * com o motivo (o projeto mudou depois da análise, a análise não está mais guardada…).
 */
export async function aplicarEscolhidos(): Promise<void> {
  const e = lojaImportacao.obter();
  if (!e.analise || e.fase !== 'pronta') return;
  const escolhidos = e.analise.itens.filter((i) => e.escolhidos.has(i.id)).map((i) => i.id);
  if (escolhidos.length === 0) return;
  // hoje um item é exatamente uma operação (`comparar.ts`; o principal soma as operações em `aplicar.ts`, na recusa do
  // teto): contar os itens é contar as operações. Se um item passar a ter mais de uma, esta conta tem de mudar.
  if (escolhidos.length > TETO_OPERACOES) {

    lojaImportacao.definir({ mensagem: MENSAGEM_TETO });
    return;
  }
  const { idAnalise, arquivo } = e.analise;
  lojaImportacao.definir({ fase: 'aplicando', mensagem: null });
  const d = await aplicarImportacao(idAnalise, escolhidos);
  if (d.resultado === 'falhou') {
    lojaImportacao.definir({ fase: 'pronta', mensagem: d.motivo ?? 'Não foi possível aplicar a importação. Tente de novo.' });
    return;
  }
  lojaImportacao.definir({
    analise: null, escolhidos: new Set(), fase: 'aplicada', mensagem: null, pilhaDaAnalise: null,
    resultado: { lote: d.lote ?? 0, avisos: d.avisos, arquivo },
  });
}

/** "Descartar": apaga a análise no principal (id desconhecido também dá `ok`) e na tela. */
export async function descartarAnalise(): Promise<void> {
  const { analise, agrupada } = lojaImportacao.obter();
  lojaImportacao.definir({ ...inicial(), agrupada });
  if (!analise) return;
  try {
    await api()?.importar?.descartar({ idAnalise: analise.idAnalise });
  } catch {
    // a análise some do principal ao fechar o projeto de qualquer jeito
  }
}

/** Fecha o resultado de uma aplicação (volta à tela de exportar e importar). */
export function fecharResultado(): void {
  lojaImportacao.definir({ resultado: null, fase: 'nenhuma' });
}
