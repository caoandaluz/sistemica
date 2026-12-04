// Grupos de Verificar cujas respostas em bloco o pesquisador conferiu (contrato 1.3, v1.6; decisão do pesquisador de
// 28/11/2026). Cada par é grupo → SHA-256 dos bytes UTF-8 do JSON de `grupo_verificar.respostas`, exatamente como
// guardado no banco. Só ids de grupo e hashes: nenhum dado da pesquisa. Os pares abaixo são os aprovados pelo
// pesquisador (a planilha inteira, Etapa 5); o hash de cada grupo sai de `scripts/relatorio-respostas.ts` e só entra
// aqui depois que o pesquisador aprova a planilha.
import { createHash } from 'node:crypto';

export const RESPOSTAS_CONFERIDAS: ReadonlyMap<string, string> = new Map<string, string>([
  ['r10-h4', '4a970f8a10c65cdecaffd61681de4094014629a318886f7d620008f1fa1d1515'],
  ['r13-h3', '453bb03a39ba9c7d47cff39554f916a6dfd3ceb232f9312bf02043df1731aed9'],
]);

const GRUPO = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SHA256 = /^[0-9a-f]{64}$/;

/** SHA-256 (hex) dos bytes UTF-8 do JSON de respostas como guardado. */
export function sha256Respostas(json: string): string {
  return createHash('sha256').update(json, 'utf8').digest('hex');
}

/** As respostas guardadas (`json`) do grupo estão na lista de conferidas? */
export function respostasConferidas(grupo: string, json: string, lista: ReadonlyMap<string, string> = RESPOSTAS_CONFERIDAS): boolean {
  const esperado = lista.get(grupo);
  return esperado !== undefined && esperado === sha256Respostas(json);
}

/**
 * Gancho de teste `SISTEMICA_CONFERIDAS` (contrato 4.1): `grupo=sha256,grupo=sha256`, ou `*` para todos os grupos com
 * respostas do pacote (`'todos'`). Par fora do formato lança erro (a mensagem só tem o par, que é id e hash).
 */
export function lerGanchoConferidas(valor: string): ReadonlyMap<string, string> | 'todos' {
  if (valor.trim() === '*') return 'todos';
  const lista = new Map<string, string>();
  for (const par of valor.split(',').map((p) => p.trim()).filter(Boolean)) {
    const i = par.indexOf('=');
    const grupo = i > 0 ? par.slice(0, i).trim() : '';
    const hash = i > 0 ? par.slice(i + 1).trim().toLowerCase() : '';
    if (!GRUPO.test(grupo) || !SHA256.test(hash)) throw new Error(`SISTEMICA_CONFERIDAS: par fora do formato grupo=sha256: ${par.slice(0, 80)}`);
    lista.set(grupo, hash);
  }
  return lista;
}
