// A análise da importação guardada no principal (contrato 2.9 e 4, v1.9): uma por projeto (uma nova substitui a
// anterior, já ao começar), apagada ao fechar o projeto, por `importar.descartar` e depois de aplicar. Um contador de
// geração impede guardar a análise que terminou depois de outra começar ou depois de o projeto fechar (como a conferência
// guardada da reconstrução). A interface recebe a análise sem as operações, os GUIDs e os motivos, que só o principal
// usa ao aplicar (e confere de novo, `aplicarImportacao`).
import { randomUUID } from 'node:crypto';
import type { AnaliseImportacao } from '../../compartilhado/tipos';
import type { AnaliseGuardada } from './comparar';

/** A análise como a interface a vê: com o `idAnalise` e sem o que só o principal usa. */
export function paraInterface(idAnalise: string, a: AnaliseGuardada): AnaliseImportacao {
  return {
    idAnalise, formato: a.formato, arquivo: a.arquivo, sha256: a.sha256,
    marca: { idProjeto: a.marca.idProjeto, ultimoEvento: a.marca.ultimoEvento, hashUltimoEvento: a.marca.hashUltimoEvento },
    eventoAtual: a.eventoAtual, hashAtual: a.hashAtual,
    itens: a.itens.map((i) => ({
      id: i.id, alvo: i.alvo ? { video: i.alvo.video, id: i.alvo.id } : null, codigo: i.codigo, tipo: i.tipo, situacao: i.situacao, base: i.base,
      arquivo: i.arquivo, atual: i.atual, marcado: i.marcado, dependeDe: [...i.dependeDe],
    })),
    avisos: [...a.avisos], erros: [...a.erros],
  };
}

export class SessaoImportacao {
  private geracao = 0;
  private guardada: { dono: object; idAnalise: string; analise: AnaliseGuardada } | null = null;

  /** Uma análise começa: a anterior sai. Devolve a geração, que `guardar` confere. */
  comecar(): number {
    this.guardada = null;
    return ++this.geracao;
  }

  /**
   * Guarda a análise que terminou, se nenhuma outra começou e o projeto não fechou desde `comecar` (senão, `null`, e
   * nada é guardado). Devolve a análise para a interface.
   */
  guardar(geracao: number, dono: object, analise: AnaliseGuardada, idAnalise: string = randomUUID()): AnaliseImportacao | null {
    if (geracao !== this.geracao) return null;
    this.guardada = { dono, idAnalise, analise };
    return paraInterface(idAnalise, analise);
  }

  /** A análise guardada com esse id, do projeto `dono`; senão, `null`. */
  obter(dono: object, idAnalise: string): AnaliseGuardada | null {
    const g = this.guardada;
    return g && g.dono === dono && g.idAnalise === idAnalise ? g.analise : null;
  }

  /** Apaga a análise com esse id (`importar.descartar` e depois de aplicar); id desconhecido não faz nada. */
  descartar(idAnalise: string): void {
    if (this.guardada?.idAnalise === idAnalise) this.guardada = null;
  }

  /** Ao fechar o projeto: apaga a análise, e a que estiver em andamento não é mais guardada. */
  fechar(): void {
    this.guardada = null;
    this.geracao++;
  }
}
