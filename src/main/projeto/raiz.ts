// Raiz dos projetos instalados (contrato 1 e 1.5). Sem import de Electron: quem chama passa `app.getPath('appData')`
// (macOS) e o gancho de teste já resolvido (contrato 4.1), para o módulo rodar nos testes em Node.
import path from 'node:path';

export type OpcoesRaiz = {
  plataforma?: NodeJS.Platform;
  /** Windows: %LOCALAPPDATA% (padrão: a variável de ambiente). */
  localAppData?: string;
  /** macOS (e outros): `app.getPath('appData')`. */
  appData?: string;
  /** Resultado de `dadosAppDeTeste`: quando definido, troca a raiz. */
  dadosAppTeste?: string;
};

export function raizProjetos(o: OpcoesRaiz = {}): string {
  if (o.dadosAppTeste) return path.join(o.dadosAppTeste, 'projetos');
  const plataforma = o.plataforma ?? process.platform;
  if (plataforma === 'win32') {
    const base = o.localAppData ?? process.env.LOCALAPPDATA;
    if (!base || !path.win32.isAbsolute(base)) throw new Error('%LOCALAPPDATA% ausente ou relativo: não há onde instalar os projetos.');
    return path.win32.join(base, 'Sistemica', 'projetos');
  }
  if (!o.appData || !path.posix.isAbsolute(o.appData)) throw new Error("Falta a pasta appData (app.getPath('appData')).");
  return path.posix.join(o.appData, 'Sistemica', 'projetos');
}

/**
 * Gancho `SISTEMICA_DADOS_APP` (contrato 4.1): vale só com `SISTEMICA_TESTE=1` e fora do instalador
 * (`empacotado` = `app.isPackaged`). Troca `userData` e a raiz dos projetos; precisa ser caminho absoluto.
 */
export function dadosAppDeTeste(env: Record<string, string | undefined>, empacotado: boolean): string | undefined {
  if (empacotado || env.SISTEMICA_TESTE !== '1') return undefined;
  const dados = env.SISTEMICA_DADOS_APP;
  if (!dados) return undefined;
  if (!path.isAbsolute(dados)) throw new Error('SISTEMICA_DADOS_APP precisa ser um caminho absoluto.');
  return dados;
}
