import type { ReactNode } from 'react';

function Icone({ children }: { children: ReactNode }) {
  return (
    <svg className="icone" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export const IconeBolhas = () => (
  <Icone>
    <circle cx="8" cy="15" r="4" />
    <circle cx="16" cy="7" r="3" />
    <circle cx="17" cy="16" r="2" />
  </Icone>
);
export const IconeAgrupar = () => (
  <Icone>
    <circle cx="6" cy="6" r="2" />
    <circle cx="18" cy="6" r="2" />
    <circle cx="6" cy="18" r="2" />
    <circle cx="18" cy="18" r="2" />
    <path d="M8 6h8M6 8v8M18 8v8M8 18h8M8 8l8 8" />
  </Icone>
);
export const IconeLxE = () => (
  <Icone>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M12 5v14" />
  </Icone>
);
export const IconeVideo = () => (
  <Icone>
    <path d="M3 17l5-6 4 4 4-7 5 8" />
  </Icone>
);
export const IconeJuntos = () => (
  <Icone>
    <circle cx="6" cy="6" r="2" />
    <circle cx="18" cy="6" r="2" />
    <circle cx="12" cy="18" r="2" />
    <path d="M8 6h8M7 8l4 8M17 8l-4 8" />
  </Icone>
);
export const IconeAtores = () => (
  <Icone>
    <circle cx="9" cy="8" r="3" />
    <path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6" />
    <path d="M16 5a3 3 0 010 6M18 14c2 .8 3 2.8 3 5" />
  </Icone>
);
export const IconeOrigem = () => (
  <Icone>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />
  </Icone>
);
export const IconePosicao = () => (
  <Icone>
    <path d="M12 4v16M6 20h12M5 8h14" />
    <path d="M5 8l-2 6h4zM19 8l-2 6h4z" />
  </Icone>
);
export const IconeDatas = () => (
  <Icone>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <path d="M4 10h16M9 3v4M15 3v4" />
  </Icone>
);
export const IconeConfiguracoes = () => (
  <Icone>
    <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="8" cy="17" r="2" />
  </Icone>
);
export const IconeDesfazer = () => (
  <Icone>
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h10a6 6 0 010 12h-3" />
  </Icone>
);
export const IconeRefazer = () => (
  <Icone>
    <path d="M15 14l5-5-5-5" />
    <path d="M20 9H10a6 6 0 000 12h3" />
  </Icone>
);
export const IconeAtualizar = () => (
  <Icone>
    <path d="M20 12a8 8 0 10-2.5 5.8" />
    <path d="M20 5v5h-5" />
  </Icone>
);
export const IconeSalvar = () => (
  <Icone>
    <path d="M5 4h11l3 3v13H5z" />
    <path d="M8 4v5h7V4M8 20v-6h8v6" />
  </Icone>
);
export const IconeSeta = () => (
  <Icone>
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </Icone>
);
export const IconeFechar = () => (
  <Icone>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icone>
);
