// Gravações da abertura para escrita (contrato 1.8, v1.8), depois da migração e antes do backup de abertura, nesta
// ordem: o lote da sugestão de atores e o esquema proposto (contrato 2.7), ambos do programa. Uma falha em qualquer um
// vai para `diario/erros.log` (só a classe e o código do erro), não impede o outro nem a abertura para escrita, e a
// próxima abertura tenta de novo (as duas gravações só fazem o que falta).
import type { Esquema } from '../../compartilhado/esquema';
import { classeECodigo, registrarNoDiario } from '../diario';
import type { Banco } from './abrir';
import { gravarSugestaoAtores, type MapaSugestao } from './atores';
import { criarEsquemaProposto, MAXIMO_ESQUEMAS } from './esquemas';

export type OpcoesAbertura = {
  sugestao: MapaSugestao;
  proposto: Esquema;
  /** Versão do programa, na descrição do lote da sugestão. */
  versao: string;
  agora?: () => string;
};

export function gravarNaAbertura(banco: Banco, pastaProjeto: string, idProjeto: string, o: OpcoesAbertura): void {
  const agora = o.agora ?? (() => new Date().toISOString());
  try {
    gravarSugestaoAtores(banco, o.sugestao, { versao: o.versao, agora });
  } catch (e) {
    console.error(`[projeto.abrir] o lote da sugestão de atores não foi gravado: ${classeECodigo(e)}`);
    registrarNoDiario(pastaProjeto, 'sugestão de atores', e);
  }
  try {
    const r = criarEsquemaProposto(banco, idProjeto, o.proposto, agora());
    if (r && !r.criado) registrarNoDiario(pastaProjeto, 'esquema proposto', `já há ${MAXIMO_ESQUEMAS} esquemas salvos; o esquema proposto não foi criado`);
  } catch (e) {
    console.error(`[projeto.abrir] o esquema proposto não foi criado: ${classeECodigo(e)}`);
    registrarNoDiario(pastaProjeto, 'esquema proposto', e);
  }
}
