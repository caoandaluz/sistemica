export interface ApiSistemica {
  versao(): Promise<string>;
}

declare global {
  interface Window {
    sistemica: ApiSistemica;
  }
}
