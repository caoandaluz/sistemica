import { createHash } from 'node:crypto';
import type { Mudou } from '../../compartilhado/tipos';
import type { Banco } from './abrir';

/** Campos de um evento que entram no hash (contrato 3.1), na ordem fixa. */
export type CamposEvento = {
  n: number;
  lote: number;
  autor: string; // autor do lote
  criado_em: string; // do lote
  desfaz_lote: number | null; // do lote
  classe: 'dados' | 'registro';
  tipo: string;
  versao: number;
  alvo: string;
  antes: string; // JSON já serializado, como guardado
  depois: string;
  motivo: string;
};

export const HASH_INICIAL = '0'.repeat(64);

const ORDEM: (keyof CamposEvento)[] = ['n', 'lote', 'autor', 'criado_em', 'desfaz_lote', 'classe', 'tipo', 'versao', 'alvo', 'antes', 'depois', 'motivo'];

/**
 * `sha256(hash_anterior ‖ campos)`: cada campo vira seus bytes UTF-8 guardados, precedidos do tamanho
 * em bytes (decimal) e `:`; nulo entra como `0:`. Números em decimal. Nada é serializado de novo.
 */
export function hashEvento(anterior: string, campos: CamposEvento): string {
  if (!/^[0-9a-f]{64}$/.test(anterior)) throw new Error('hash anterior inválido');
  const h = createHash('sha256');
  h.update(anterior, 'ascii');
  for (const k of ORDEM) {
    const v = campos[k];
    if (v === null) {
      h.update('0:', 'ascii');
      continue;
    }
    if (typeof v === 'number' && !Number.isSafeInteger(v)) throw new Error(`campo ${k} não é inteiro`);
    const bytes = Buffer.from(String(v), 'utf8');
    h.update(`${bytes.length}:`, 'ascii');
    h.update(bytes);
  }
  return h.digest('hex');
}

export type CabecalhoLote = { autor: string; criadoEm: string; descricao: string; desfazivel: boolean; desfazLote: number | null };
export type EventoNovo = { classe: 'dados' | 'registro'; tipo: string; alvo: string; antes: string; depois: string; motivo?: string };

/**
 * Grava um lote e seus eventos (contrato 3.1): `n` do lote e dos eventos seguem os últimos gravados, e cada
 * evento encadeia o hash do anterior (o primeiro de todos usa `HASH_INICIAL`). Só grava; quem chama aplica
 * os eventos às tabelas de estado na mesma transação.
 */
export function gravarLote(banco: Banco, cab: CabecalhoLote, eventos: EventoNovo[]): { lote: number; primeiroEvento: number } {
  if (eventos.length === 0) throw new Error('lote sem eventos');
  return banco.transacao(() => {
    const ultimoLote = banco.prepare('SELECT max(n) AS n FROM lote').get() as { n: number | null };
    const ultimo = banco.prepare('SELECT n, hash FROM evento ORDER BY n DESC LIMIT 1').get() as { n: number; hash: string } | undefined;
    const lote = (ultimoLote.n ?? 0) + 1;
    const primeiroEvento = (ultimo?.n ?? 0) + 1;
    banco
      .prepare('INSERT INTO lote (n,autor,criado_em,descricao,desfazivel,desfaz_lote) VALUES (?,?,?,?,?,?)')
      .run(lote, cab.autor, cab.criadoEm, cab.descricao, cab.desfazivel ? 1 : 0, cab.desfazLote);
    const ins = banco.prepare(
      'INSERT INTO evento (n,lote,classe,tipo,versao,alvo,antes,depois,motivo,hash_anterior,hash) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    );
    let anterior = ultimo?.hash ?? HASH_INICIAL;
    eventos.forEach((e, i) => {
      const campos: CamposEvento = {
        n: primeiroEvento + i, lote, autor: cab.autor, criado_em: cab.criadoEm, desfaz_lote: cab.desfazLote,
        classe: e.classe, tipo: e.tipo, versao: 1, alvo: e.alvo, antes: e.antes, depois: e.depois, motivo: e.motivo ?? '',
      };
      const hash = hashEvento(anterior, campos);
      ins.run(campos.n, lote, campos.classe, campos.tipo, campos.versao, campos.alvo, campos.antes, campos.depois, campos.motivo, anterior, hash);
      anterior = hash;
    });
    return { lote, primeiroEvento };
  });
}

/**
 * `mudou` (contrato 3.2, v1.8) dos tipos de evento de um lote gravado: `'esquema'` com algum `esquema.ativar`;
 * `'atores'` com algum `ator.classificar` ou `atores.mudar`; (v1.9) `'livro'` com algum `categoria.renomear` ou
 * `codigo.criar`. Sempre nessa ordem.
 */
export function mudouDosTipos(tipos: Iterable<string>): Mudou[] {
  const s = new Set(tipos);
  const r: Mudou[] = [];
  if (s.has('esquema.ativar')) r.push('esquema');
  if (s.has('ator.classificar') || s.has('atores.mudar')) r.push('atores');
  if (s.has('categoria.renomear') || s.has('codigo.criar')) r.push('livro');
  return r;
}

/** `mudou` dos lotes gravados (desfazer, refazer, restaurar ponto). */
export function mudouDosLotes(banco: Banco, lotes: readonly number[]): Mudou[] {
  const tipos: string[] = [];
  const q = banco.prepare('SELECT DISTINCT tipo FROM evento WHERE lote = ?');
  for (const n of lotes) for (const l of q.all(n) as { tipo: string }[]) tipos.push(l.tipo);
  return mudouDosTipos(tipos);
}
