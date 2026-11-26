import type { RegistroMestre } from './tipos';

/**
 * Numera as aplicações de origem (contrato 2.1): ids 1..N na ordem do mestre.jsonl,
 * registro a registro e, dentro do registro, na ordem de `codigos`. Devolve, para cada
 * registro, a lista de ids das suas aplicações. Usada pelos grupos de Verificar (Tarefa 7b)
 * e pela criação do banco (Tarefa 4b), para que os ids coincidam.
 */
export function numerarAplicacoes(registros: Pick<RegistroMestre, 'codigos'>[]): number[][] {
  let proximo = 1;
  return registros.map((r) => r.codigos.map(() => proximo++));
}
