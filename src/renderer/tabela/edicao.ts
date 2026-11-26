// Edição da Tabela mestre: funções puras que transformam a intenção do usuário em operações do contrato 4.
// Quem chama monta um lote só com o resultado (uma ação do usuário = um lote = um passo de desfazer).
import type { Operacao } from '../../compartilhado/operacoes';
import { ROTULO_ESTADO, ROTULO_POSICAO } from '../../compartilhado/rotulos';
import { chaveAlvo, type Alvo, type EstadoRevisao, type LinhaTabela, type Posicao } from '../../compartilhado/tipos';

/** O principal recusa operação direta sobre SEM (regra B2): a interface nunca a monta. */
const SEM = 'SEM';
const LIMITE_DESCRICAO = 300;

const alvoDe = (l: Alvo): Alvo => ({ video: l.video, id: l.id });

function adicionar(alvo: Alvo, codigo: string): Operacao {
  return { tipo: 'codigo.adicionar', alvo: alvoDe(alvo), codigo, citacao: '', fonte: 'especialista', camada: 'literal' };
}

/**
 * Diferença entre os códigos marcados e os da linha. Só mexe na camada literal: aplicações R17 (do vídeo) e o SEM
 * ficam como estão. Um código com duas aplicações literais desmarcado sai nas duas.
 */
export function operacoesDeCodigos(linha: LinhaTabela, marcados: Set<string>): Operacao[] {
  const literais = linha.codigos.filter((c) => c.camada === 'literal' && c.codigo !== SEM);
  const tem = new Set(literais.map((c) => c.codigo));
  const ops: Operacao[] = [];
  for (const id of marcados) if (id !== SEM && !tem.has(id)) ops.push(adicionar(linha, id));
  for (const c of literais) if (!marcados.has(c.codigo)) ops.push({ tipo: 'codigo.remover', alvo: alvoDe(linha), aplicacaoId: c.aplicacaoId });
  return ops;
}

export type AcaoEmSelecao =
  | { tipo: 'estado'; valor: EstadoRevisao }
  | { tipo: 'adicionarCodigo'; codigo: string }
  | { tipo: 'removerCodigo'; codigo: string }
  | { tipo: 'anotar'; texto: string };

/**
 * Uma operação por alvo (estado e anotação; o principal pula e avisa quem já está no estado final). Código: pula quem
 * já tem a aplicação literal, e a remoção leva todas as aplicações literais daquele código.
 */
export function operacoesEmSelecao(alvos: Alvo[], acao: AcaoEmSelecao, linhas: Map<string, LinhaTabela>): Operacao[] {
  const ops: Operacao[] = [];
  for (const alvo of alvos) {
    const linha = linhas.get(chaveAlvo(alvo));
    switch (acao.tipo) {
      case 'estado':
        ops.push({ tipo: 'estado.mudar', alvo: alvoDe(alvo), valor: acao.valor });
        break;
      case 'anotar':
        ops.push({ tipo: 'anotacao.criar', alvo: alvoDe(alvo), texto: acao.texto });
        break;
      case 'adicionarCodigo':
        if (acao.codigo === SEM) break;
        if (!linha?.codigos.some((c) => c.camada === 'literal' && c.codigo === acao.codigo)) ops.push(adicionar(alvo, acao.codigo));
        break;
      case 'removerCodigo':
        if (acao.codigo === SEM || !linha) break;
        for (const c of linha.codigos) if (c.camada === 'literal' && c.codigo === acao.codigo) ops.push({ tipo: 'codigo.remover', alvo: alvoDe(alvo), aplicacaoId: c.aplicacaoId });
        break;
    }
  }
  return ops;
}

/** Troca literal, com diferença entre maiúscula e minúscula; devolve o texto novo e quantas vezes trocou. */
function trocar(texto: string, de: string, para: string): { texto: string; n: number } {
  const partes = texto.split(de);
  return { texto: partes.join(para), n: partes.length - 1 };
}

/**
 * Localizar e substituir só no comentário rápido e nas anotações (nunca no texto do comentário nem em códigos).
 * `anotacoes` traz, por alvo (`chaveAlvo`), as anotações já lidas. Só gera operação para o que muda de fato.
 */
export function substituirEm(
  linhas: LinhaTabela[],
  anotacoes: Map<string, { anotacaoId: number; texto: string }[]>,
  de: string,
  para: string,
  onde: { comentarioRapido: boolean; anotacoes: boolean },
): { operacoes: Operacao[]; ocorrencias: number } {
  const operacoes: Operacao[] = [];
  let ocorrencias = 0;
  if (de === '' || de === para) return { operacoes, ocorrencias };
  for (const l of linhas) {
    if (onde.comentarioRapido) {
      const r = trocar(l.comentarioRapido, de, para);
      if (r.n > 0) {
        ocorrencias += r.n;
        operacoes.push({ tipo: 'comentario_rapido.mudar', alvo: alvoDe(l), valor: r.texto });
      }
    }
    if (onde.anotacoes) {
      for (const a of anotacoes.get(chaveAlvo(l)) ?? []) {
        const r = trocar(a.texto, de, para);
        if (r.n > 0) {
          ocorrencias += r.n;
          operacoes.push({ tipo: 'anotacao.editar', alvo: alvoDe(l), anotacaoId: a.anotacaoId, texto: r.texto });
        }
      }
    }
  }
  return { operacoes, ocorrencias };
}

export type AcaoDescrita =
  | { tipo: 'estado'; valor: EstadoRevisao }
  | { tipo: 'posicao'; valor: Posicao }
  | { tipo: 'codigos' }
  | { tipo: 'adicionarCodigo'; nome: string }
  | { tipo: 'removerCodigo'; nome: string }
  | { tipo: 'anotar' }
  | { tipo: 'comentarioRapido' }
  | { tipo: 'substituir'; de: string; para: string; ocorrencias: number };

/** Texto do lote na pilha de desfazer e no histórico: "Estado de L C0474: confiável", "Estado de 12 comentários: analisar". */
export function descricaoDoLote(acao: AcaoDescrita, alvos: Alvo[]): string {
  const quem = alvos.length === 1 ? `${alvos[0]!.video} ${alvos[0]!.id}` : `${alvos.length} comentários`;
  let texto: string;
  switch (acao.tipo) {
    case 'estado':
      texto = `Estado de ${quem}: ${ROTULO_ESTADO[acao.valor].toLowerCase()}`;
      break;
    case 'posicao':
      texto = `Posição de ${quem}: ${ROTULO_POSICAO[acao.valor]}`;
      break;
    case 'codigos':
      texto = `Códigos de ${quem}`;
      break;
    case 'adicionarCodigo':
      texto = `Códigos de ${quem}: adicionar ${acao.nome}`;
      break;
    case 'removerCodigo':
      texto = `Códigos de ${quem}: remover ${acao.nome}`;
      break;
    case 'anotar':
      texto = `Anotação em ${quem}`;
      break;
    case 'comentarioRapido':
      texto = `Comentário rápido de ${quem}`;
      break;
    case 'substituir':
      texto = `Substituir "${acao.de}" por "${acao.para}" (${acao.ocorrencias} ${acao.ocorrencias === 1 ? 'ocorrência' : 'ocorrências'})`;
      break;
  }
  return texto.length > LIMITE_DESCRICAO ? `${texto.slice(0, LIMITE_DESCRICAO - 1)}…` : texto;
}
