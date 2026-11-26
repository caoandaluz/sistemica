export type ProvaBanco = { motor: 'node:sqlite'; versaoSqlite: string; pragmas: Record<string, unknown>; ok: boolean; erro?: string };

export interface ApiSistemica {
  versao(): Promise<string>;
  /** Canal de prova da Etapa 0 e do --fumaca. */
  provaBanco(): Promise<ProvaBanco>;
}

declare global {
  interface Window {
    sistemica: ApiSistemica;
  }
}
