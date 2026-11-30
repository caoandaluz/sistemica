// Origem declarada dos comentaristas (janela Origem e tabela "origem por vídeo"). O texto da origem tem partes
// separadas por ";", cada uma "<lugar> (bandeira)" ou "<lugar> (declarado[: ...])"; o lugar é o que vem antes do
// primeiro "(" (com ou sem espaço) e pode ser uma lista de códigos ("BR, US"). Códigos de duas letras, em qualquer
// caixa, viram o nome do país em português (`Intl.DisplayNames`); nomes de país são reconhecidos sem acento e sem
// caixa (em português, espanhol e inglês). As 27 siglas de UF viram "Brasil" antes do código ISO igual (decisão do
// coordenador em docs/decisoes/revisao-etapa3.md: MG é Minas Gerais, não Madagascar), exceto na bandeira: emoji de
// bandeira é sempre código ISO de país (PE na bandeira é Peru). "Cidade, País" e "Cidade, UF" contam no país. O que
// não é reconhecido fica como está e vai para o grupo "Outros (como escrito)"; comentário sem origem vai para "Sem
// origem". Um comentário conta uma vez em cada país (união das partes).
import type { LinhaTabela } from '../../compartilhado/tipos';
import { normalizar } from '../tabela/colunas';
import { linhasDe, type Indice } from './indice';

export const OUTROS_ORIGEM = 'Outros (como escrito)';
export const SEM_ORIGEM = 'Sem origem';

export type LugarOrigem = { pais: string; reconhecido: boolean };

/** Códigos que `Intl.DisplayNames` conhece mas não são país. */
const NAO_PAISES = new Set(['EU', 'EZ', 'QO', 'UN', 'XA', 'XB', 'ZZ']);
/** Siglas das 27 UFs: fora da bandeira, valem "Brasil" antes do código ISO igual (MG, MS, PE, ES...). */
const UFS = new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));
const APELIDOS: Record<string, string> = { eua: 'US', usa: 'US', 'estados unidos da america': 'US', 'reino unido': 'GB' };

const chave = (s: string) => normalizar(s.trim().replace(/\s+/g, ' '));

let tabelas: { porCodigo: Map<string, string>; porNome: Map<string, string> } | null = null;

/** Nome em português de cada código de região, e cada nome (pt, es, en; sem acento nem caixa) para o nome em português. */
function nomes() {
  if (tabelas) return tabelas;
  const pt = new Intl.DisplayNames('pt-BR', { type: 'region', fallback: 'none' });
  const outros = ['es', 'en'].map((l) => new Intl.DisplayNames(l, { type: 'region', fallback: 'none' }));
  const porCodigo = new Map<string, string>();
  const porNome = new Map<string, string>();
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const codigo = String.fromCharCode(a, b);
      if (NAO_PAISES.has(codigo)) continue;
      const nome = pt.of(codigo);
      if (!nome) continue;
      porCodigo.set(codigo, nome);
      for (const n of [nome, ...outros.map((d) => d.of(codigo))]) if (n && !porNome.has(chave(n))) porNome.set(chave(n), nome);
    }
  }
  for (const [apelido, codigo] of Object.entries(APELIDOS)) porNome.set(apelido, porCodigo.get(codigo)!);
  tabelas = { porCodigo, porNome };
  return tabelas;
}

/** Um pedaço do lugar como país (nome em português), ou `null`. */
function pais(pedaco: string, bandeira: boolean): string | null {
  const t = pedaco.trim();
  if (/^[A-Za-z]{2}$/.test(t)) {
    const codigo = t.toUpperCase();
    if (!bandeira && UFS.has(codigo)) return nomes().porCodigo.get('BR')!;
    return nomes().porCodigo.get(codigo) ?? null;
  }
  return nomes().porNome.get(chave(t)) ?? null;
}

/** Os lugares de uma origem, na ordem, cada um uma vez; `[]` para origem vazia. */
export function normalizarOrigem(texto: string): LugarOrigem[] {
  const saida: LugarOrigem[] = [];
  const vistos = new Set<string>();
  const por = (l: LugarOrigem) => {
    const k = `${l.reconhecido ? 'p' : 'o'}:${l.pais}`;
    if (vistos.has(k)) return;
    vistos.add(k);
    saida.push(l);
  };
  for (const parte of texto.split(';')) {
    const p = parte.trim();
    if (p === '') continue;
    const abre = /\s*\(/.exec(p);
    const lugar = (abre ? p.slice(0, abre.index) : p).trim();
    if (lugar === '') continue;
    const bandeira = !!abre && p.slice(abre.index + abre[0].length).trimStart().toLowerCase().startsWith('bandeira');
    const pedacos = lugar.split(',').map((x) => x.trim()).filter((x) => x !== '');
    const paises = pedacos.map((x) => pais(x, bandeira));
    if (pedacos.length > 0 && paises.every((x) => x !== null)) for (const x of paises) por({ pais: x!, reconhecido: true });
    else if (pedacos.length > 1 && paises[paises.length - 1] !== null) por({ pais: paises[paises.length - 1]!, reconhecido: true }); // "Cidade, País"
    else por({ pais: lugar, reconhecido: false });
  }
  return saida;
}

type Conta = { L: number; E: number; total: number };
export type OrigemPorVideo = {
  /** Países reconhecidos, do mais frequente para o menos. */
  paises: ({ pais: string } & Conta)[];
  outros: { rotulo: string; escritos: ({ texto: string } & Conta)[] } & Conta;
  semOrigem: { rotulo: string } & Conta;
};

/** Os lugares de cada comentário do recorte, pela origem normalizada. */
function lugaresDoRecorte(ix: Indice): { i: number; lugares: LugarOrigem[] }[] {
  const cache = new Map<string, LugarOrigem[]>();
  return ix.doRecorte.map((i) => {
    const o = ix.linhas[i]!.origem;
    let lugares = cache.get(o);
    if (!lugares) cache.set(o, (lugares = normalizarOrigem(o)));
    return { i, lugares };
  });
}

export function origemPorVideo(ix: Indice): OrigemPorVideo {
  const paises = new Map<string, Conta>();
  const escritos = new Map<string, Conta>();
  const outros: Conta = { L: 0, E: 0, total: 0 };
  const semOrigem: Conta = { L: 0, E: 0, total: 0 };
  const soma = (c: Conta, video: number) => {
    if (video === 0) c.L++;
    else c.E++;
    c.total++;
  };
  const em = (m: Map<string, Conta>, k: string) => {
    let c = m.get(k);
    if (!c) m.set(k, (c = { L: 0, E: 0, total: 0 }));
    return c;
  };
  for (const { i, lugares } of lugaresDoRecorte(ix)) {
    const v = ix.videoDaLinha[i]!;
    if (lugares.length === 0) soma(semOrigem, v);
    let algumOutro = false;
    for (const l of lugares) {
      if (l.reconhecido) soma(em(paises, l.pais), v);
      else {
        soma(em(escritos, l.pais), v);
        algumOutro = true;
      }
    }
    if (algumOutro) soma(outros, v);
  }
  const ordenar = <T extends Conta>(xs: T[], nome: (x: T) => string) => xs.sort((a, b) => b.total - a.total || nome(a).localeCompare(nome(b), 'pt-BR'));
  return {
    paises: ordenar([...paises].map(([pais, c]) => ({ pais, ...c })), (x) => x.pais),
    outros: { rotulo: OUTROS_ORIGEM, ...outros, escritos: ordenar([...escritos].map(([texto, c]) => ({ texto, ...c })), (x) => x.texto) },
    semOrigem: { rotulo: SEM_ORIGEM, ...semOrigem },
  };
}

/** Comentários do recorte de um país, de "Outros (como escrito)" ou de "Sem origem". */
export function linhasDaOrigem(ix: Indice, alvo: string): LinhaTabela[] {
  const posicoes = lugaresDoRecorte(ix)
    .filter(({ lugares }) =>
      alvo === SEM_ORIGEM ? lugares.length === 0 : alvo === OUTROS_ORIGEM ? lugares.some((l) => !l.reconhecido) : lugares.some((l) => l.reconhecido && l.pais === alvo),
    )
    .map(({ i }) => i);
  return linhasDe(ix, posicoes);
}
