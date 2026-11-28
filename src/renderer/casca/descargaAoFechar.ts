// Descarga ao fechar a janela: o principal avisa antes de fechar e espera até 3 s. Registrada uma vez, na partida do
// app, vale para qualquer tela: o campo em edição (comentário rápido na tabela, origem e atores na ficha, anotação)
// confirma pelo próprio "sair do campo", e a resposta ao principal só vai depois que essas gravações terminam.
import { api } from '../api';
import { aguardarAcoes } from '../estado/app';
import { anotacoes } from '../ficha/acoes';

/** Espera pelos lotes em andamento, dentro dos 3 s do principal (a anotação ainda tem o resto do prazo). */
const ESPERA_LOTES_MS = 2000;

const descargasDeTela = new Set<() => Promise<void>>();

/**
 * Uma tela com trabalho que não grava ao sair do campo (o rascunho da Revisão rápida) registra aqui como gravá-lo; a
 * descarga ao fechar chama cada uma depois dos lotes em andamento. Devolve a função que tira o registro.
 */
export function aoDescarregar(fn: () => Promise<void>): () => void {
  descargasDeTela.add(fn);
  return () => {
    descargasDeTela.delete(fn);
  };
}

/**
 * Tira o foco do campo em edição (os campos gravam ao sair), espera os lotes, grava o que as telas registraram
 * (`aoDescarregar`) e as anotações pendentes.
 */
export async function descarregarAoFechar(): Promise<void> {
  const ativo = typeof document === 'undefined' ? null : document.activeElement;
  if (typeof HTMLElement !== 'undefined' && ativo instanceof HTMLElement && ativo !== document.body) ativo.blur();
  await aguardarAcoes(ESPERA_LOTES_MS);
  for (const f of [...descargasDeTela]) {
    try {
      await f();
    } catch {
      /* uma tela que falha não impede as outras nem as anotações */
    }
  }
  await anotacoes.descarregar();
}

let registrada = false;

/** Registra a descarga uma vez (só o preload real tem `aoAntesDeFechar`). */
export function registrarDescargaAoFechar(): void {
  if (registrada) return;
  const a = api();
  if (typeof a?.aoAntesDeFechar !== 'function') return;
  registrada = true;
  a.aoAntesDeFechar(descarregarAoFechar);
}
