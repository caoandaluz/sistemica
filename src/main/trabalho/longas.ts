// Operações longas em andamento no principal (contrato 4, v1.9; contrato 3.5, v1.7): os backups, a abertura e a
// restauração em série, os trabalhos fora da janela e as gravações de arquivo (`gravarComParcial`). Sair do programa
// espera todas por até 10 s e então cancela as que podem ser canceladas (os trabalhos, e as gravações que têm um
// trabalho dentro); depois espera, por um prazo curto, tudo o que ainda estiver em andamento (as canceladas, a
// limpeza dos `.parcial` que elas deixam e as gravações que não se cancelam), para que nada fique pela metade no disco.
// Um trabalho cuja thread ficou presa numa chamada nativa responde 1 s depois do `terminate()`, sem esperar a thread sair
// (`fila.ts`), e cabe nesse prazo curto; sobrando thread presa no fim, a saída sai à força (`index.ts`, revisão final do
// Fable, I2).
type Longa = { nome: string; p: Promise<unknown>; cancelar: (() => void) | undefined };

const longas = new Set<Longa>();

/** Quanto `esperarLongas` espera, depois de cancelar, pelo fim das canceladas (2 s de prazo da thread mais a limpeza). */
export const ESPERA_APOS_CANCELAR_MS = 3000;

/** Anota a operação `p` até ela terminar (bem ou mal) e devolve a mesma promessa. */
export function registrarLonga<T>(nome: string, p: Promise<T>, cancelar?: () => void): Promise<T> {
  const l: Longa = { nome, p, cancelar };
  longas.add(l);
  const sair = () => {
    longas.delete(l);
  };
  p.then(sair, sair);
  return p;
}

/** Nomes das operações em andamento (para o registro da saída). */
export function longasEmAndamento(): string[] {
  return [...longas].map((l) => l.nome);
}

const tudo = (ls: readonly Longa[]) => Promise.allSettled(ls.map((l) => l.p));

/** Resolve com `true` quando `p` termina, ou com `false` depois de `ms` (nunca rejeita). */
function comPrazo(p: Promise<unknown>, ms: number): Promise<boolean> {
  return new Promise((pronto) => {
    const relogio = setTimeout(() => pronto(false), ms);
    void p.then(() => {
      clearTimeout(relogio);
      pronto(true);
    });
  });
}

/**
 * Pede o fim às que podem ser canceladas (também às que entrarem enquanto espera) e espera tudo o que ainda está em
 * andamento, por até `ESPERA_APOS_CANCELAR_MS`.
 */
async function cancelarEEsperar(): Promise<void> {
  const pedidas = new Set<Longa>();
  const limite = Date.now() + ESPERA_APOS_CANCELAR_MS;
  for (;;) {
    for (const l of longas) {
      if (!l.cancelar || pedidas.has(l)) continue;
      pedidas.add(l);
      try {
        l.cancelar();
      } catch {
        /* cancelar nunca impede a saída */
      }
    }
    const resta = limite - Date.now();
    if (longas.size === 0 || resta <= 0 || !(await comPrazo(tudo([...longas]), resta))) return;
  }
}

/**
 * Espera as operações em andamento (e as que entrarem enquanto espera) por até `prazoMs` (`null`: sem prazo).
 * `terminaram`: todas acabaram no prazo. `canceladas`: o prazo passou; as que podem ser canceladas recebem o pedido e
 * a espera continua por até `ESPERA_APOS_CANCELAR_MS` por **tudo** o que ainda está em andamento (as canceladas, as
 * gravações que dependem delas e as que não se cancelam; o que passar disso fica como está).
 */
export async function esperarLongas(prazoMs: number | null): Promise<'terminaram' | 'canceladas'> {
  const limite = prazoMs === null ? null : Date.now() + prazoMs;
  while (longas.size > 0) {
    const agora = [...longas];
    if (limite === null) {
      await tudo(agora);
      continue;
    }
    const resta = limite - Date.now();
    if (resta <= 0 || !(await comPrazo(tudo(agora), resta))) {
      await cancelarEEsperar();
      return 'canceladas';
    }
  }
  return 'terminaram';
}
