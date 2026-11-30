// O recorte escolhido na interface (vídeo, com ou sem R17, esquema em simulação) e a descrição dele que vai no título e
// no rodapé de todo arquivo exportado (plano da Etapa 3, Global Constraints; contrato 4, `exportar.*`). O esquema ativo
// não mora aqui: vem do principal (`esquema.ativo`, em `useAnalise`); a simulação, quando há, vale no lugar dele.
import type { Esquema } from '../../compartilhado/esquema';
import { ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { VideoId } from '../../compartilhado/tipos';
import { api } from '../api';
import { aoAbrirProjeto } from '../estado/app';
import { criarLoja } from '../estado/loja';
import { cortarEmUnidades } from '../graficos/texto';
import { RECORTE_PADRAO, type Recorte } from './recorte';

export type EstadoRecorte = {
  video: VideoId | 'ambos';
  comR17: boolean;
  /** Esquema em simulação (Agrupar): todas as telas o usam no lugar do ativo, sem gravar nada. */
  simulacao: Esquema | null;
};

function inicial(): EstadoRecorte {
  return { video: RECORTE_PADRAO.video, comR17: RECORTE_PADRAO.comR17, simulacao: null };
}

export const lojaRecorte = criarLoja<EstadoRecorte>(inicial());

export function reiniciarRecorte(): void {
  lojaRecorte.definir(inicial());
}

// o recorte é do projeto aberto: um projeto aberto de novo começa no padrão, sem simulação
aoAbrirProjeto(reiniciarRecorte);

// valor igual não cria estado novo: o recorte continua o mesmo objeto e ninguém redesenha
export function mudarVideo(video: VideoId | 'ambos'): void {
  if (lojaRecorte.obter().video !== video) lojaRecorte.definir({ video });
}

export function mudarR17(comR17: boolean): void {
  if (lojaRecorte.obter().comR17 !== comR17) lojaRecorte.definir({ comR17 });
}

/**
 * Liga (ou, com `null`, para) a simulação de um esquema: todas as telas de análise contam com ele no lugar do ativo, e
 * todo arquivo exportado leva "simulação: <nome>" no título e no rodapé. Nada é gravado. Na janela Agrupar, a simulação
 * é a do rascunho e segue as edições dele (`lojaAgrupar`); a faixa do topo (`FaixaSimulacao`) e a barra do recorte
 * oferecem "Parar simulação" em qualquer tela.
 */
export function simular(esquema: Esquema | null): void {
  if (lojaRecorte.obter().simulacao !== esquema) lojaRecorte.definir({ simulacao: esquema });
}

export function pararSimulacao(): void {
  simular(null);
}

let ultimo: { estado: EstadoRecorte; ativo: Esquema | null; recorte: Recorte } | null = null;

/**
 * O recorte das contas: a simulação, se houver, senão o esquema ativo. O mesmo estado e o mesmo ativo devolvem o mesmo
 * objeto, para o índice não ser refeito à toa.
 */
export function recorteDe(estado: EstadoRecorte, ativo: Esquema | null): Recorte {
  if (ultimo && ultimo.estado === estado && ultimo.ativo === ativo) return ultimo.recorte;
  const recorte: Recorte = {
    video: estado.video,
    comR17: estado.comR17,
    esquema: estado.simulacao ?? ativo,
    simulacao: estado.simulacao !== null,
  };
  ultimo = { estado, ativo, recorte };
  return recorte;
}

const dois = (n: number) => String(n).padStart(2, '0');

/** Data local `dd/mm/aaaa`. */
export function dataBr(d: Date): string {
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** `os dois vídeos, com R17, ativo: Proposta, evento 3, 29/11/2026` (o esquema: "ativo", "simulação" ou "sem esquema"). */
export function descreverRecorte(recorte: Recorte, ultimoEvento: number | null, data: Date): string {
  const video = recorte.video === 'ambos' ? 'os dois vídeos' : ROTULO_VIDEO[recorte.video];
  const r17 = recorte.comR17 ? 'com R17' : 'sem R17';
  const esquema = recorte.esquema ? `${recorte.simulacao ? 'simulação' : 'ativo'}: ${recorte.esquema.nome}` : 'sem esquema';
  const evento = ultimoEvento === null ? 'evento desconhecido' : `evento ${ultimoEvento}`;
  return `${video}, ${r17}, ${esquema}, ${evento}, ${dataBr(data)}`;
}

/** Número do último evento do registro (o primeiro da página 0 do histórico), ou `null` se não deu para ler. */
export async function ultimoEvento(): Promise<number | null> {
  const consultar = api()?.historico?.consultar;
  if (!consultar) return null;
  try {
    const r = await consultar({ pagina: 0 });
    return Array.isArray(r) && r[0] ? r[0].n : null;
  } catch {
    return null;
  }
}

/** `titulo` e `rodape` dos canais de exportar têm até 300 caracteres (contrato 4). */
export const LIMITE_MOLDURA = 300;

/**
 * Título (`<titulo do quadro> — <recorte>`) e rodapé (`Recorte: <recorte>`) de um arquivo exportado. Passando de 300
 * caracteres, o que se corta (por grafema) é o título do quadro: o recorte fica sempre inteiro. `nota` (a janela Datas:
 * o fuso do computador) vai no rodapé depois do recorte; passando de 300, é ela que se corta.
 */
export async function molduraDaExportacao(titulo: string, recorte: Recorte, data = new Date(), nota?: string): Promise<{ titulo: string; rodape: string }> {
  const descricao = descreverRecorte(recorte, await ultimoEvento(), data);
  const sufixo = ` — ${descricao}`;
  const base = `Recorte: ${descricao}`;
  const resto = LIMITE_MOLDURA - base.length;
  return {
    titulo: cortarEmUnidades(titulo, Math.max(1, LIMITE_MOLDURA - sufixo.length)) + sufixo,
    rodape: nota && resto > 2 ? base + cortarEmUnidades(`. ${nota}`, resto) : cortarEmUnidades(base, LIMITE_MOLDURA),
  };
}
