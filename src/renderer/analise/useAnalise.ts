// A análise na interface: as linhas e o livro da Tabela mestre (uma cópia só, `lojaTabela`, carregada por
// `carregarTabela` se ainda não estiver), o esquema ativo e os atores lidos do principal, o recorte escolhido
// (`lojaRecorte`) e o índice do recorte, calculado uma vez e compartilhado por todos os quadros que estão na tela.
// Esquema ativo e atores são relidos quando um lote, desfazer ou refazer traz `mudou` (só o que ele lista) e, sempre os
// dois, depois de `recarregarTudo` (contrato 3.2, `mudou`).
import { useCallback, useEffect } from 'react';
import type { CodigoLivro, Esquema } from '../../compartilhado/esquema';
import type { AtorInfo, CodigoInfo, LinhaTabela, Mudou } from '../../compartilhado/tipos';
import { api } from '../api';
import { aoAbrirProjeto, aoMudar, lojaApp, lojaAtualizacao } from '../estado/app';
import { criarLoja, useLoja } from '../estado/loja';
import { carregarTabela, lojaTabela } from '../tabela/lojaTabela';
import { indexar, type Indice } from './indice';
import { lojaRecorte, recorteDe, type EstadoRecorte } from './lojaRecorte';
import type { Recorte } from './recorte';

export type EstadoAnalise = {
  /** Projeto de que esquema ativo e atores foram lidos (`null`: nada lido ainda). */
  projeto: string | null;
  esquemaAtivo: Esquema | null;
  atores: AtorInfo[];
  carregando: boolean;
  falhou: boolean;
  /**
   * Projeto de que o esquema ativo foi pedido (pela análise ou só pela Ficha, `carregarEsquemaAtivo`) e se a última
   * leitura dele falhou: com falha, `esquemaAtivo` pode estar velho e quem só mostra o esquema (a Ficha) não o mostra.
   */
  esquemaProjeto: string | null;
  esquemaFalhou: boolean;
};

function inicial(): EstadoAnalise {
  return { projeto: null, esquemaAtivo: null, atores: [], carregando: false, falhou: false, esquemaProjeto: null, esquemaFalhou: false };
}

export const lojaAnalise = criarLoja<EstadoAnalise>(inicial());

// cada leitura (e cada carga inteira) leva um número; uma resposta mais velha que a última pedida é ignorada
const geracao = { esquema: 0, atores: 0, carga: 0 };

export function reiniciarAnalise(): void {
  geracao.esquema++;
  geracao.atores++;
  geracao.carga++;
  lojaAnalise.definir(inicial());
}

aoAbrirProjeto(reiniciarAnalise);

/** Lê o esquema ativo. `false` se não deu (sem ligação, sem projeto, erro do canal). */
async function lerEsquemaAtivo(): Promise<boolean> {
  const n = ++geracao.esquema;
  const falha = (): false => {
    if (n === geracao.esquema) lojaAnalise.definir({ esquemaFalhou: true });
    return false;
  };
  const ativo = api()?.esquema?.ativo;
  if (!ativo) return falha();
  try {
    const r = await ativo();
    if (n !== geracao.esquema) return true;
    if (r !== null && 'erro' in r) return falha();
    lojaAnalise.definir({ esquemaAtivo: r, esquemaFalhou: false });
    return true;
  } catch {
    return falha();
  }
}

async function lerAtores(): Promise<boolean> {
  const n = ++geracao.atores;
  const listar = api()?.atores?.listar;
  if (!listar) return false;
  try {
    const r = await listar();
    if (n !== geracao.atores) return true;
    if (!Array.isArray(r)) return false;
    lojaAnalise.definir({ atores: r });
    return true;
  } catch {
    return false;
  }
}

/** Lê o que `mudou` lista; uma falha deixa a análise em "falhou" (a tela oferece tentar de novo). */
async function reler(mudou: readonly Mudou[]): Promise<void> {
  const leituras: Promise<boolean>[] = [];
  if (mudou.includes('esquema')) leituras.push(lerEsquemaAtivo());
  if (mudou.includes('atores') && lojaAnalise.obter().projeto !== null) leituras.push(lerAtores());
  if (leituras.length === 0) return;
  const ok = (await Promise.all(leituras)).every(Boolean);
  if (!ok && lojaAnalise.obter().projeto !== null) lojaAnalise.definir({ falhou: true });
}

// só relê o que já foi lido: sem projeto carregado na análise (nem o esquema pedido pela Ficha), nada na tela depende do
// esquema nem dos atores
aoMudar(async (mudou) => {
  const s = lojaAnalise.obter();
  if (s.projeto === null && s.esquemaProjeto === null) return;
  await reler(mudou);
});

/**
 * Só o esquema ativo, para a Ficha (que não precisa dos atores: não atrasa a abertura): uma vez por projeto, e de novo
 * se a leitura anterior falhou. Depois, o `mudou` de cada lote o mantém em dia.
 */
export async function carregarEsquemaAtivo(idProjeto: string): Promise<void> {
  const s = lojaAnalise.obter();
  if (s.esquemaProjeto === idProjeto && !s.esquemaFalhou) return;
  lojaAnalise.definir({ esquemaProjeto: idProjeto });
  await lerEsquemaAtivo();
}

/**
 * Lê esquema ativo e atores do projeto, uma vez (de novo só se o projeto mudou ou a leitura anterior falhou; depois,
 * quem mantém em dia é o `mudou`).
 */
export async function carregarAnalise(idProjeto: string): Promise<void> {
  const s = lojaAnalise.obter();
  if (s.projeto === idProjeto && (s.carregando || !s.falhou)) return;
  const n = ++geracao.carga;
  lojaAnalise.definir({ projeto: idProjeto, esquemaProjeto: idProjeto, carregando: true, falhou: false });
  const [esquemaOk, atoresOk] = await Promise.all([lerEsquemaAtivo(), lerAtores()]);
  // outra carga começou no meio (outro projeto, ou o mesmo aberto de novo): quem fecha o estado é ela
  if (n !== geracao.carga) return;
  lojaAnalise.definir({ carregando: false, falhou: !(esquemaOk && atoresOk) });
}

const livros = new WeakMap<Map<string, CodigoInfo>, CodigoLivro[]>();

function livroDe(codigos: Map<string, CodigoInfo>): CodigoLivro[] {
  let livro = livros.get(codigos);
  if (!livro) {
    livro = [...codigos.values()];
    livros.set(codigos, livro);
  }
  return livro;
}

/** Índices guardados por recorte, para as mesmas linhas e o mesmo livro (os mais antigos saem depois de 8). */
export const MAXIMO_INDICES = 8;
const indices = new WeakMap<readonly LinhaTabela[], WeakMap<Map<string, CodigoInfo>, Map<string, Indice>>>();

/** Chave estável de um recorte: o mesmo conteúdo dá a mesma chave, seja qual for o objeto. */
export function chaveDoRecorte(r: Recorte): string {
  return `${r.video}|${r.comR17 ? 'r17' : 'sem-r17'}|${r.simulacao ? 'sim' : 'ativo'}|${r.esquema ? JSON.stringify(r.esquema) : '-'}`;
}

/**
 * O índice do recorte, guardado por linhas e livro (pela identidade) e pelo conteúdo do recorte. Os quadros da tela
 * recebem o mesmo índice, calculado uma vez; uma tela que precisa de dois recortes (o do usuário e o dos dois vídeos,
 * para "temas nas duas audiências") não faz um apagar o outro.
 */
export function indiceDe(linhas: readonly LinhaTabela[], codigos: Map<string, CodigoInfo>, recorte: Recorte): Indice {
  let porLivro = indices.get(linhas);
  if (!porLivro) {
    porLivro = new WeakMap();
    indices.set(linhas, porLivro);
  }
  let porRecorte = porLivro.get(codigos);
  if (!porRecorte) {
    porRecorte = new Map();
    porLivro.set(codigos, porRecorte);
  }
  const chave = chaveDoRecorte(recorte);
  const guardado = porRecorte.get(chave);
  if (guardado) {
    // o mais usado vai para o fim (sai por último)
    porRecorte.delete(chave);
    porRecorte.set(chave, guardado);
    return guardado;
  }
  const indice = indexar(linhas, livroDe(codigos), recorte);
  porRecorte.set(chave, indice);
  while (porRecorte.size > MAXIMO_INDICES) porRecorte.delete(porRecorte.keys().next().value!);
  return indice;
}

/** O que a análise usa da Tabela mestre. */
export type EntradaTabela = {
  linhas: LinhaTabela[];
  codigos: Map<string, CodigoInfo>;
  carregado: boolean;
  falhou: boolean;
  cargaDe: string | null;
};

export type AnalisePronta = {
  estado: 'pronto';
  indice: Indice;
  recorte: Recorte;
  linhas: LinhaTabela[];
  codigos: Map<string, CodigoInfo>;
  livro: CodigoLivro[];
  esquemaAtivo: Esquema | null;
  atores: AtorInfo[];
};

export type Analise = { estado: 'carregando' } | { estado: 'falhou' } | AnalisePronta;

/** Projeto de uma chave de carga da tabela (`<idProjeto>:<versão de Atualizar>`). */
const projetoDaCarga = (cargaDe: string) => cargaDe.slice(0, cargaDe.lastIndexOf(':'));

/**
 * O estado da análise a partir da tabela, do esquema e dos atores e do recorte. Uma recarga da tabela ("Atualizar") do
 * mesmo projeto mantém os números de antes na tela até chegar a nova.
 */
export function estadoDaAnalise(idProjeto: string, tabela: EntradaTabela, analise: EstadoAnalise, recorte: EstadoRecorte): Analise {
  if (tabela.falhou || analise.falhou) return { estado: 'falhou' };
  if (tabela.cargaDe === null || projetoDaCarga(tabela.cargaDe) !== idProjeto) return { estado: 'carregando' };
  if (analise.projeto !== idProjeto || analise.carregando) return { estado: 'carregando' };
  const r = recorteDe(recorte, analise.esquemaAtivo);
  return {
    estado: 'pronto',
    indice: indiceDe(tabela.linhas, tabela.codigos, r),
    recorte: r,
    linhas: tabela.linhas,
    codigos: tabela.codigos,
    livro: livroDe(tabela.codigos),
    esquemaAtivo: analise.esquemaAtivo,
    atores: analise.atores,
  };
}

/**
 * A análise do projeto aberto, no recorte atual. Carrega a tabela (se ainda não está carregada para este projeto e esta
 * versão de "Atualizar"), o esquema ativo e os atores. `tentarDeNovo` relê o que falhou.
 */
export function useAnalise(): Analise & { tentarDeNovo: () => void } {
  const idProjeto = useLoja(lojaApp, (s) => s.projeto?.idProjeto ?? '');
  const versao = useLoja(lojaAtualizacao, (s) => s.versao);
  const linhas = useLoja(lojaTabela, (s) => s.linhas);
  const codigos = useLoja(lojaTabela, (s) => s.codigos);
  const carregado = useLoja(lojaTabela, (s) => s.carregado);
  const falhou = useLoja(lojaTabela, (s) => s.falhou);
  const cargaDe = useLoja(lojaTabela, (s) => s.cargaDe);
  const analise = useLoja(lojaAnalise, (s) => s);
  const recorte = useLoja(lojaRecorte, (s) => s);
  const chave = `${idProjeto}:${versao}`;

  useEffect(() => {
    if (!idProjeto) return;
    void carregarTabela(chave);
    void carregarAnalise(idProjeto);
  }, [chave, idProjeto]);

  const tentarDeNovo = useCallback(() => {
    if (!idProjeto) return;
    if (lojaTabela.obter().falhou) lojaTabela.definir({ falhou: false });
    void carregarTabela(chave);
    void carregarAnalise(idProjeto);
  }, [chave, idProjeto]);

  return { ...estadoDaAnalise(idProjeto, { linhas, codigos, carregado, falhou, cargaDe }, analise, recorte), tentarDeNovo };
}
