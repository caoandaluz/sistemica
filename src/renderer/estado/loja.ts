import { useSyncExternalStore } from 'react';

export type Loja<T> = {
  obter(): T;
  definir(p: Partial<T> | ((s: T) => Partial<T>)): void;
  assinar(fn: () => void): () => void;
};

/** Loja mínima, sem biblioteca. `obter` devolve sempre o mesmo objeto até haver mudança. */
export function criarLoja<T extends object>(inicial: T): Loja<T> {
  let estado = inicial;
  const ouvintes = new Set<() => void>();
  return {
    obter: () => estado,
    definir(p) {
      const parte = typeof p === 'function' ? p(estado) : p;
      estado = { ...estado, ...parte };
      for (const f of [...ouvintes]) f();
    },
    assinar(fn) {
      ouvintes.add(fn);
      return () => {
        ouvintes.delete(fn);
      };
    },
  };
}

export function useLoja<T extends object, R>(loja: Loja<T>, seletor: (s: T) => R): R {
  return useSyncExternalStore(loja.assinar, () => seletor(loja.obter()));
}
