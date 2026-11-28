// Descarga ao fechar a janela: o principal avisa antes de fechar e espera até 3 s. Registrada uma vez, na partida do
// app, vale para qualquer tela: o campo em edição (comentário rápido na tabela, origem e atores na ficha, anotação)
// confirma pelo próprio "sair do campo", e a resposta ao principal só vai depois que essas gravações terminam.
import { api } from '../api';
import { aguardarAcoes } from '../estado/app';
import { anotacoes } from '../ficha/acoes';

/** Espera pelos lotes em andamento, dentro dos 3 s do principal (a anotação ainda tem o resto do prazo). */
const ESPERA_LOTES_MS = 2000;

/** Tira o foco do campo em edição (os campos gravam ao sair), espera os lotes e grava as anotações pendentes. */
export async function descarregarAoFechar(): Promise<void> {
  const ativo = typeof document === 'undefined' ? null : document.activeElement;
  if (typeof HTMLElement !== 'undefined' && ativo instanceof HTMLElement && ativo !== document.body) ativo.blur();
  await aguardarAcoes(ESPERA_LOTES_MS);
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
