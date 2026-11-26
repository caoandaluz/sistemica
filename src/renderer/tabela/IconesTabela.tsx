import type { ReactNode } from 'react';

function Pequeno({ children }: { children: ReactNode }) {
  return (
    <svg className="icone" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export const IconeFunil = () => (
  <Pequeno>
    <path d="M3 5h18l-7 8v6l-4 2v-8z" />
  </Pequeno>
);
export const IconeOlho = () => (
  <Pequeno>
    <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </Pequeno>
);
export const IconeFicha = () => (
  <Pequeno>
    <path d="M6 3h9l4 4v14H6z" />
    <path d="M9 12h7M9 16h7" />
  </Pequeno>
);
