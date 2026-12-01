// Reconstruir (contrato 4 e 4.3, v1.9): "Conferir com a origem" monta o banco pela origem e pelos eventos, fora da janela, e
// compara com o atual; "Substituir pelo reconstruído" (modo administrador) troca o banco pelo reconstruído conferido,
// guardando o de antes como backup. As diferenças só voltam à tela (podem citar trechos); nada daqui vai para registro.
import type { PilhaEstado } from '../../compartilhado/tipos';
import type { RespostaReconstruir } from '../../preload/api';
import { descarregarAoFechar } from '../casca/descargaAoFechar';
import { apiReal } from '../ficha/acoes';
import { aoAbrirProjeto, lojaApp, mostrarAviso, MENSAGEM_SEM_PROJETO, recarregarTudo, retomarAposRestauracao, seguirRecusaDeRestauracao } from './app';
import { chaveDaPilha } from './historico';
import { comProgresso } from './historicoTarefa';
import { criarLoja } from './loja';
import { comDescarga, garantirSalvamentos } from './salvamentos';

export const ROTULO_CONFERIR = 'Conferindo com a origem';

export type FaseReconstruir = 'nenhuma' | 'conferindo' | 'pronta' | 'cancelada' | 'falhou';

export type EstadoReconstruir = {
  fase: FaseReconstruir;
  /** A resposta da última conferência concluída (`pronta`). */
  resposta: RespostaReconstruir | null;
  /** A mensagem de uma conferência que falhou. */
  erro: string | null;
  /** A pilha quando a conferência terminou: gravar depois dela a deixa desatualizada. */
  pilhaDaConferencia: string | null;
};

function inicial(): EstadoReconstruir {
  return { fase: 'nenhuma', resposta: null, erro: null, pilhaDaConferencia: null };
}

export const lojaReconstruir = criarLoja<EstadoReconstruir>(inicial());

// uma conferência não vale para outro projeto
aoAbrirProjeto(() => lojaReconstruir.definir(inicial()));

const FALHA_CONFERIR = 'Não foi possível conferir com a origem. Tente de novo.';
const FALHA_SUBSTITUIR = 'Não foi possível substituir pelo reconstruído. Tente de novo.';

/** Gravou algo (lote, desfazer, refazer) depois da conferência? Então o principal recusaria o `idConferencia`. */
export function conferenciaDesatualizada(e: EstadoReconstruir, pilha: PilhaEstado): boolean {
  return e.fase === 'pronta' && e.pilhaDaConferencia !== null && e.pilhaDaConferencia !== chaveDaPilha(pilha);
}

/** "Conferir com a origem": o trabalho roda fora da janela, com progresso e "Cancelar". */
export async function conferirComAOrigem(): Promise<void> {
  const a = apiReal();
  if (lojaReconstruir.obter().fase === 'conferindo') return;
  if (!a?.reconstruir?.conferir) {
    lojaReconstruir.definir({ fase: 'falhou', resposta: null, erro: FALHA_CONFERIR });
    return;
  }
  const conferir = a.reconstruir.conferir;
  lojaReconstruir.definir({ fase: 'conferindo', resposta: null, erro: null, pilhaDaConferencia: null });
  try {
    await descarregarAoFechar(); // a edição que acabou de sair do campo entra na cópia
    const pilhaAntes = chaveDaPilha(lojaApp.obter().pilha); // gravar daqui em diante deixa a conferência velha
    const r = await comProgresso(ROTULO_CONFERIR, () => conferir());
    if ('igual' in r) {
      lojaReconstruir.definir({ fase: 'pronta', resposta: r, erro: null, pilhaDaConferencia: pilhaAntes });
    } else if (r.erro === 'cancelado') {
      lojaReconstruir.definir({ fase: 'cancelada', resposta: null, erro: null, pilhaDaConferencia: null });
    } else {
      lojaReconstruir.definir({ fase: 'falhou', resposta: null, erro: r.erro === 'sem-projeto' ? MENSAGEM_SEM_PROJETO : r.erro, pilhaDaConferencia: null });
    }
  } catch {
    lojaReconstruir.definir({ fase: 'falhou', resposta: null, erro: FALHA_CONFERIR, pilhaDaConferencia: null });
  }
}

/**
 * "Substituir pelo reconstruído" (modo administrador; o principal confere tudo de novo). Descarrega as edições pendentes,
 * segura a trava dos lotes e, no fim, recarrega tudo como numa restauração de backup. `true` se substituiu.
 */
export async function substituirPeloReconstruido(): Promise<boolean> {
  const a = apiReal();
  const id = lojaReconstruir.obter().resposta?.idConferencia;
  if (!id || !a?.reconstruir?.substituir) return false;
  const substituir = a.reconstruir.substituir;
  try {
    const feito = await comDescarga(() => substituir({ idConferencia: id }));
    if (!feito) return false;
    const r = feito.valor;
    if ('recusado' in r) {
      // recusa antes de fechar nada (modo, conferência vencida, projeto mudado): relê tudo e pede nova conferência
      lojaReconstruir.definir(inicial());
      await seguirRecusaDeRestauracao(r);
      await garantirSalvamentos();
      return false;
    }
    lojaReconstruir.definir(inicial());
    // a reabertura que falha (ou sem projeto) leva ao Início com a mensagem, como na restauração de backup
    const aberto = await retomarAposRestauracao(r);
    if (!aberto) return false;
    await garantirSalvamentos();
    mostrarAviso({ texto: 'O banco foi substituído pelo reconstruído. Os backups guardam o banco de antes.' });
    return true;
  } catch {
    mostrarAviso({ texto: FALHA_SUBSTITUIR });
    return false;
  }
}
