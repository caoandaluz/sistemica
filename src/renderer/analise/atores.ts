// Atores citados (janela Atores e "Atores mais citados" do Painel): comentários distintos do recorte por ator, por país
// (união dos atores do país) e os temas ligados a cada ator. País e tipo vêm de `atores.listar` (contrato 2.7); países
// iguais sem diferença de maiúsculas, acentos e espaços nas pontas ficam juntos; ator sem país vai para "Sem país".
import { chaveNome } from '../../compartilhado/esquema';
import type { AtorInfo, LinhaTabela, TipoAtor } from '../../compartilhado/tipos';
import { linhasDe, type Indice } from './indice';

export const SEM_PAIS = 'Sem país';

export type AtorContado = {
  ator: string;
  tipo: TipoAtor;
  fonte: AtorInfo['fonte'];
  L: number;
  E: number;
  total: number;
  /** Categorias do recorte nos comentários que citam o ator, da mais frequente para a menos. */
  temas: { id: string; nome: string; n: number }[];
};
export type PaisContado = { pais: string; semPais: boolean; L: number; E: number; total: number; atores: AtorContado[] };

const comparar = (a: string, b: string) => a.localeCompare(b, 'pt-BR');

/** Comentários do recorte de cada ator (posições), cada comentário uma vez por ator. */
function linhasPorAtor(ix: Indice): Map<string, number[]> {
  const m = new Map<string, number[]>();
  for (const i of ix.doRecorte) {
    const atores = ix.linhas[i]!.atores;
    for (let k = 0; k < atores.length; k++) {
      const a = atores[k]!;
      if (atores.indexOf(a) !== k) continue; // repetido no mesmo comentário
      let lista = m.get(a);
      if (!lista) m.set(a, (lista = []));
      lista.push(i);
    }
  }
  return m;
}

export function atoresMaisCitados(ix: Indice, limite: number): { ator: string; n: number }[] {
  return [...linhasPorAtor(ix)]
    .map(([ator, l]) => ({ ator, n: l.length }))
    .sort((a, b) => b.n - a.n || comparar(a.ator, b.ator))
    .slice(0, Math.max(0, limite));
}

export function atoresPorPais(ix: Indice, info: readonly AtorInfo[]): PaisContado[] {
  const infoDe = new Map(info.map((i) => [i.ator, i]));
  const paises = new Map<string, { pais: string; semPais: boolean; linhas: Set<number>; atores: AtorContado[] }>();
  for (const [ator, posicoes] of linhasPorAtor(ix)) {
    const i = infoDe.get(ator);
    const nomePais = i?.pais.trim() ?? '';
    const chave = nomePais === '' ? '' : chaveNome(nomePais);
    let p = paises.get(chave);
    if (!p) paises.set(chave, (p = { pais: nomePais === '' ? SEM_PAIS : nomePais, semPais: nomePais === '', linhas: new Set(), atores: [] }));

    let L = 0;
    const temas = new Int32Array(ix.categorias.length);
    for (const k of posicoes) {
      p.linhas.add(k);
      if (ix.videoDaLinha[k] === 0) L++;
      for (const c of ix.catsDaLinha[k]!) temas[c]!++;
    }
    const ligados: AtorContado['temas'] = [];
    temas.forEach((n, c) => {
      if (n > 0) ligados.push({ id: ix.categorias[c]!.id, nome: ix.categorias[c]!.nome, n });
    });
    ligados.sort((a, b) => b.n - a.n); // estável: empate fica na ordem do livro
    p.atores.push({ ator, tipo: i?.tipo ?? '', fonte: i?.fonte ?? 'nenhuma', L, E: posicoes.length - L, total: posicoes.length, temas: ligados });
  }

  // o nome exibido do país é o da primeira ocorrência na lista de `info`
  const exibido = new Map<string, string>();
  for (const i of info) {
    const t = i.pais.trim();
    if (t !== '' && !exibido.has(chaveNome(t))) exibido.set(chaveNome(t), t);
  }
  return [...paises]
    .map(([chave, p]) => {
      let L = 0;
      for (const k of p.linhas) if (ix.videoDaLinha[k] === 0) L++;
      p.atores.sort((a, b) => b.total - a.total || comparar(a.ator, b.ator));
      return { pais: p.semPais ? SEM_PAIS : (exibido.get(chave) ?? p.pais), semPais: p.semPais, L, E: p.linhas.size - L, total: p.linhas.size, atores: p.atores };
    })
    .sort((a, b) => Number(a.semPais) - Number(b.semPais) || b.total - a.total || comparar(a.pais, b.pais));
}

/** Comentários do recorte que citam o ator. */
export function linhasDoAtor(ix: Indice, ator: string): LinhaTabela[] {
  return linhasDe(ix, linhasPorAtor(ix).get(ator) ?? []);
}

/**
 * Comentários do recorte de um país: a união dos comentários dos atores dele, cada um uma vez, na ordem das linhas.
 * `pais` segue a mesma regra de `atoresPorPais` (sem diferença de caixa, acento nem espaços nas pontas); texto vazio é
 * "Sem país".
 */
export function linhasDoPais(ix: Indice, info: readonly AtorInfo[], pais: string): LinhaTabela[] {
  const infoDe = new Map(info.map((i) => [i.ator, i]));
  const alvo = pais.trim() === '' ? '' : chaveNome(pais.trim());
  const escolhidas = new Set<number>();
  for (const [ator, posicoes] of linhasPorAtor(ix)) {
    const p = infoDe.get(ator)?.pais.trim() ?? '';
    if ((p === '' ? '' : chaveNome(p)) !== alvo) continue;
    for (const k of posicoes) escolhidas.add(k);
  }
  return linhasDe(ix, [...escolhidas].sort((a, b) => a - b));
}
