// Identidades do QDPX (contrato 2.10, v1.9; D1). Todo GUID da ida é um UUID v5 com `NAMESPACE_SISTEMICA` e o nome
// `<idProjeto>|<tipo>|<chave>`, com o par (tipo, chave) da tabela de identidades do contrato: o mesmo objeto do mesmo
// projeto tem sempre o mesmo GUID, e duas exportações do mesmo estado dão o mesmo `project.qde`. Um GUID gravado em
// `qdpx_guid` (só os vindos do ATLAS.ti, pelos eventos `qdpx.guid` da importação) vence o calculado, mas só para os
// pares que a tabela marca como guardados (seleção, codificação, código do livro e usuário), só com a forma de GUID e
// só se nenhum outro objeto da exportação o usa; senão vale o calculado, e a troca é contada. Dois objetos com o mesmo
// GUID calculado recusam a exportação (`ErroQdpx`). Os ids de código `super:…`, `r17:…` e `pai-r17` são reservados:
// teriam a chave do pai de uma supercategoria, de uma variante R17 ou do pai "Temas do vídeo (R17)".
import { createHash } from 'node:crypto';
import type { Banco } from '../main/db/abrir';

/** O namespace fixo do Sistemica (contrato 2.10). */
export const NAMESPACE_SISTEMICA = 'd78f3964-ae58-4812-9af0-dff0e1f73bd6';

/** Os tipos de identidade da tabela do contrato 2.10. */
export type TipoGuid = 'documento' | 'codigo' | 'selecao' | 'usuario' | 'conjunto' | 'nota';

/**
 * A exportação QDPX recusada (contrato 2.10): a mensagem, em português, sem texto de comentário, é a que a interface
 * mostra; nenhum arquivo é gravado.
 */
export class ErroQdpx extends Error {
  override name = 'ErroQdpx';
  readonly code = 'EQDPX';
}

const FORMA_UUID = /^\{?([0-9a-fA-F]{8})-([0-9a-fA-F]{4})-([0-9a-fA-F]{4})-([0-9a-fA-F]{4})-([0-9a-fA-F]{12})\}?$/;

/** Tem a forma de um GUID (`8-4-4-4-12` em hexadecimal, maiúsculas ou minúsculas, com ou sem chaves)? */
export function ehGuid(s: string): boolean {
  return FORMA_UUID.test(s) && s.startsWith('{') === s.endsWith('}');
}

/** O GUID como sai no arquivo e como se compara: sem chaves, em maiúsculas. */
export function normalizarGuid(s: string): string {
  return s.replace(/[{}]/g, '').toUpperCase();
}

/** Os 16 bytes de um UUID escrito na forma `8-4-4-4-12` (maiúsculas ou minúsculas, com ou sem chaves). */
function bytesDoUuid(uuid: string): Buffer {
  const m = FORMA_UUID.exec(uuid);
  if (!m) throw new Error('namespace fora da forma de UUID');
  return Buffer.from(m.slice(1).join(''), 'hex');
}

/**
 * UUID versão 5 (RFC 4122/9562): SHA-1 do namespace (16 bytes) seguido do nome em UTF-8; os 16 primeiros bytes, com a
 * versão 5 e a variante do RFC. Sai na forma canônica, em minúsculas.
 */
export function uuidV5(nome: string, namespace: string): string {
  const h = createHash('sha1').update(bytesDoUuid(namespace)).update(Buffer.from(nome, 'utf8')).digest();
  h[6] = (h[6]! & 0x0f) | 0x50;
  h[8] = (h[8]! & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

/** O GUID calculado de (tipo, chave) no projeto: `uuidV5("<idProjeto>|<tipo>|<chave>", NAMESPACE_SISTEMICA)`. */
export function guidCalculado(idProjeto: string, tipo: TipoGuid, chave: string): string {
  return uuidV5(`${idProjeto}|${tipo}|${chave}`, NAMESPACE_SISTEMICA);
}

/**
 * Id de código reservado pelas chaves do QDPX (`super:<nome>`, `r17:<id>`, `pai-r17`): `codigo.criar` o recusa, e a
 * exportação também.
 */
export function idDeCodigoReservado(id: string): boolean {
  return id === 'pai-r17' || id.startsWith('super:') || id.startsWith('r17:');
}

/**
 * O par (tipo, chave) pode ter um GUID guardado em `qdpx_guid` (a coluna "Em qdpx_guid?" da tabela do contrato 2.10)?
 * Só a seleção (`trecho:…`), a codificação (`codificacao:…`), o código do livro (o id, nunca as chaves reservadas) e o
 * usuário.
 */
export function chaveGuardavel(tipo: TipoGuid, chave: string): boolean {
  if (tipo === 'usuario') return true;
  if (tipo === 'codigo') return !idDeCodigoReservado(chave);
  if (tipo === 'selecao') return chave.startsWith('trecho:') || chave.startsWith('codificacao:');
  return false;
}

/** Todas as linhas de `qdpx_guid`, num mapa `"<tipo>|<chave>"` → GUID gravado. */
export function lerGuidsGravados(b: Banco): Map<string, string> {
  const linhas = b.prepare('SELECT tipo, chave, guid FROM qdpx_guid').all() as { tipo: string; chave: string; guid: string }[];
  return new Map(linhas.map((l) => [`${l.tipo}|${l.chave}`, l.guid]));
}

/** O GUID de (tipo, chave) no projeto: o de `qdpx_guid`, se o par é guardado e tem linha, senão o calculado. */
export function guidDe(b: Banco, idProjeto: string, tipo: TipoGuid, chave: string): string {
  if (chaveGuardavel(tipo, chave)) {
    const l = b.prepare('SELECT guid FROM qdpx_guid WHERE tipo = ? AND chave = ?').get(tipo, chave) as { guid: string } | undefined;
    if (l) return l.guid;
  }
  return guidCalculado(idProjeto, tipo, chave);
}

/**
 * Os GUIDs de uma exportação, já resolvidos (normalizados) e únicos, e quantos guardados foram trocados pelo calculado.
 * `usados` (Tarefa 9): todo GUID da ida, normalizado (os resolvidos e os calculados, também os que um guardado trocou);
 * a importação nunca grava um deles em `qdpx_guid` (contrato 2.10).
 */
export type GuidsResolvidos = { de(tipo: TipoGuid, chave: string): string; ignorados: number; usados: ReadonlySet<string> };

/**
 * Resolve os GUIDs de todos os objetos (`chaves`) de uma exportação. Primeiro os calculados: dois objetos com o mesmo
 * GUID calculado → `ErroQdpx`. Depois os guardados (`gravados`, de `lerGuidsGravados`): valem só para os pares
 * guardáveis, com a forma de GUID, diferentes do calculado de qualquer outro objeto e de outro guardado já aceito; senão
 * fica o calculado e `ignorados` conta a troca. `calcular` só muda nos testes.
 */
export function resolverGuids(
  idProjeto: string,
  chaves: readonly { tipo: TipoGuid; chave: string }[],
  gravados: ReadonlyMap<string, string>,
  calcular: (idProjeto: string, tipo: TipoGuid, chave: string) => string = guidCalculado,
): GuidsResolvidos {
  const k = (tipo: TipoGuid, chave: string) => `${tipo}|${chave}`;
  const unicas = new Map(chaves.map((c) => [k(c.tipo, c.chave), c]));
  const calculados = new Map<string, string>();
  const donos = new Map<string, string>();
  for (const [chave, c] of unicas) {
    const g = normalizarGuid(calcular(idProjeto, c.tipo, c.chave));
    const outro = donos.get(g);
    if (outro !== undefined) throw new ErroQdpx(`Dois objetos do QDPX teriam o mesmo identificador (${outro} e ${chave}). Nada foi exportado.`);
    donos.set(g, chave);
    calculados.set(chave, g);
  }
  // os calculados de todos ficam reservados: um guardado igual ao calculado de outro objeto não vale
  const reservados = new Map(donos);
  const resolvidos = new Map(calculados);
  const aceitos = new Set<string>();
  let ignorados = 0;
  for (const [chave, c] of unicas) {
    const gravado = chaveGuardavel(c.tipo, c.chave) ? gravados.get(chave) : undefined;
    if (gravado === undefined) continue;
    const g = ehGuid(gravado) ? normalizarGuid(gravado) : null;
    const dono = g === null ? undefined : reservados.get(g);
    if (g !== null && (dono === undefined || dono === chave) && !aceitos.has(g)) {
      aceitos.add(g);
      resolvidos.set(chave, g);
    } else {
      ignorados++;
    }
  }
  return {
    de(tipo, chave) {
      const g = resolvidos.get(k(tipo, chave));
      if (g === undefined) throw new Error(`GUID não resolvido: ${tipo}`);
      return g;
    },
    ignorados,
    usados: new Set([...calculados.values(), ...resolvidos.values()]),
  };
}
