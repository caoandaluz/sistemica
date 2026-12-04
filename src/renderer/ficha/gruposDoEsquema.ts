// O grupo do esquema ativo de cada código, para a Ficha (A14): a mesma leitura do Agrupar e da análise, que é o
// `esquemaVigente` (códigos que saíram do livro somem, grupo vazio some, nome igual ao de uma supercategoria ganha o
// sufixo " (grupo)"). Sem esquema ativo, nenhum código tem grupo. A simulação nunca entra aqui: quem chama passa o
// esquema ativo.
import { esquemaVigente, type CodigoLivro, type Esquema } from '../../compartilhado/esquema';

export type GrupoDoCodigo = { nome: string; modo: 'agrupar' | 'fundir' };

export function gruposDosCodigos(esquemaAtivo: Esquema | null, livro: readonly CodigoLivro[]): Map<string, GrupoDoCodigo> {
  const porCodigo = new Map<string, GrupoDoCodigo>();
  if (!esquemaAtivo) return porCodigo;
  for (const g of esquemaVigente(esquemaAtivo, livro).esquema.grupos) {
    for (const c of g.codigos) if (!porCodigo.has(c)) porCodigo.set(c, { nome: g.nome, modo: g.modo });
  }
  return porCodigo;
}
