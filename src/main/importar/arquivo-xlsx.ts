// O que a planilha lida diz, para a comparação em três vias (contrato 2.9, v1.9) [C3] [I6]: das células normalizadas
// (`ler-xlsx.ts`) e do modelo exportado da base (`lerModelo` no banco do evento da marca) sai o `EstadoArquivo`. Fica aqui
// o que é só do xlsx (a Tarefa 6 deixou para a Tarefa 7):
// - as colunas achadas pelo cabeçalho (linha 1): importável ausente só deixa de importar aquele campo, com aviso;
//   cabeçalho repetido vale a primeira coluna, com aviso; cabeçalho que não é da exportação, com aviso;
// - célula preenchida à direita da última coluna com cabeçalho: ignorada, com aviso (a linha importa);
// - erros de célula das colunas importadas (data, fórmula, booleano, erro; rótulo de Posição ou de Estado desconhecido;
//   Retirar que não é x, X ou vazio; Vídeo que não é Laje nem Eduardo; ID vazio; ID da aplicação que não é inteiro);
// - as colunas só conferidas (os metadados, as colunas 0/1, os grupos do esquema ativo e, em Códigos, Nome,
//   Supercategoria, Fonte, Regra, Trecho do vídeo e Camada): diferença do modelo da base → aviso com aba, linha e coluna;
// - linhas da exportação que não estão no arquivo (apagadas): aviso com a contagem; nunca retiram nada.
// Mensagens só com aba, linha, coluna, rótulo do comentário e id de aplicação: nunca o que a célula traz [I14]. Pura.
import { normalizarCelula } from './normalizar';
import { ROTULO_VIDEO } from '../../compartilhado/rotulos';
import type { Alvo, VideoId } from '../../compartilhado/tipos';
import { formaNaPlanilha, letraDaColuna, type Aba, type Celula as CelulaModelo } from '../../exportar/modelo';
import type { Aviso, ComentarioArquivo, EstadoArquivo, LinhaCodigoArquivo } from './comparar';
import { ABAS, type AbaLida, type CelulaLida, type Faixa, type LinhaLida, type PlanilhaLida } from './ler-xlsx';
import { lerEstado, lerPosicao, normalizarTexto } from './normalizar';

/** As frases dos avisos do leitor do xlsx (agregadas com os da comparação: "<frase> (N): <rótulos>."). */
export const AVISOS_XLSX = {
  marcaDaReserva: 'A aba _sistemica não está no arquivo (ou não confere); a marca da exportação veio da Leia primeiro',
  abaAusente: 'Abas da exportação que não estão no arquivo; nada delas é importado',
  semChave: 'Abas sem as colunas que identificam as linhas; nada delas é importado',
  colunaAusente: 'Colunas da exportação que não estão no arquivo; não são importadas nem conferidas',
  colunaDesconhecida: 'Colunas com um cabeçalho que não é da exportação; não são importadas',
  cabecalhoRepetido: 'Cabeçalhos repetidos; vale a primeira coluna com o nome',
  aDireita: 'Células preenchidas à direita da última coluna com cabeçalho; ignoradas',
  conferidaMudada: 'Células que só se conferem mudaram; não são importadas',
  conferidaTipo: 'Células que só se conferem com fórmula, data, booleano ou erro; não são importadas',
  comentarioApagado: 'Linhas da aba Comentários que não estão no arquivo; nada muda',
  codigoApagado: 'Linhas da aba Códigos que não estão no arquivo; nada é retirado',
  arquivoAberto: 'O arquivo parece estar aberto em outro programa; mudanças ainda não salvas nele não entram',
  mesclada: 'Células mescladas nas colunas importadas; só a primeira célula de cada mescla é lida, as outras não mudam nada',
} as const;

/** A forma do ID de um comentário (a do `AlvoZ`): outra coisa na coluna ID não é citada nas mensagens. */
const ID_COMENTARIO = /^C\d{4}(\.R\d{2})?$/;

/** O que o erro de uma célula diz (contrato 2.9: "fórmula não é importada"). */
const MOTIVO_DO_ERRO: Record<'data' | 'formula' | 'tipo', string> = {
  data: 'data não é importada',
  formula: 'fórmula não é importada',
  tipo: 'valor que não é texto (VERDADEIRO/FALSO ou erro) não é importado',
};

/** Colunas de Comentários que se importam ou identificam a linha; as outras do modelo só se conferem. */
const COM_CHAVE = ['Vídeo', 'ID'];
const COM_IMPORTADAS = new Set([...COM_CHAVE, 'Texto original', 'Posição', 'Estado de revisão', 'Comentário rápido', 'Anotações']);
/** Colunas de Códigos que se importam ou identificam a linha; as outras do modelo só se conferem. */
const COD_CHAVE = ['Vídeo', 'ID', 'Código', 'Citação literal', 'ID da aplicação'];
const COD_IMPORTADAS = new Set([...COD_CHAVE, 'Retirar']);

/** Um valor do modelo exportado como a planilha o mostra, normalizado (o que a célula lida tem de igualar). */
function valorDoModelo(c: CelulaModelo | undefined): string {
  if (c === null || c === undefined) return '';
  if (typeof c === 'string') return normalizarTexto(formaNaPlanilha(c, 'xlsx'));
  if (typeof c === 'number') {
    const v = normalizarCelula(c);
    return 'valor' in v ? v.valor : '';
  }
  return '';
}

type LinhaModelo = string[];
/** O modelo exportado da base, só o que a importação confere (as linhas pela chave, os valores normalizados). */
export type ModeloBase = {
  comentarios: { cabecalho: string[]; linhas: Map<string, LinhaModelo> };
  codigos: { cabecalho: string[]; linhas: Map<number, { chave: string; valores: LinhaModelo }> };
};

const VIDEO_POR_ROTULO = new Map<string, VideoId>(Object.entries(ROTULO_VIDEO).map(([v, r]) => [chaveSemAcento(r), v as VideoId]));
function chaveSemAcento(s: string): string {
  return normalizarTexto(s).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
}

/** As abas Comentários e Códigos do modelo (`lerModelo` no banco da base), indexadas (contrato 2.8). */
export function modeloBase(abas: readonly Aba[]): ModeloBase {
  const aba = (nome: string) => abas.find((a) => a.nome === nome)?.linhas ?? [];
  const [cabCom = [], ...linhasCom] = aba(ABAS.comentarios);
  const [cabCod = [], ...linhasCod] = aba(ABAS.codigos);
  const comentarios = new Map<string, LinhaModelo>();
  for (const l of linhasCom) {
    const video = VIDEO_POR_ROTULO.get(chaveSemAcento(String(l[0] ?? '')));
    if (video) comentarios.set(`${video}:${String(l[1] ?? '')}`, l.map(valorDoModelo));
  }
  const iApl = cabCod.indexOf('ID da aplicação');
  const codigos = new Map<number, { chave: string; valores: LinhaModelo }>();
  for (const l of linhasCod) {
    const video = VIDEO_POR_ROTULO.get(chaveSemAcento(String(l[0] ?? '')));
    const id = l[iApl];
    if (video && typeof id === 'number') codigos.set(id, { chave: `${video}:${String(l[1] ?? '')}`, valores: l.map(valorDoModelo) });
  }
  return {
    comentarios: { cabecalho: cabCom.map((c) => String(c ?? '')), linhas: comentarios },
    codigos: { cabecalho: cabCod.map((c) => String(c ?? '')), linhas: codigos },
  };
}

type Cabecalho = { col: Map<string, number>; ultima: number };

/**
 * As colunas da aba pelo cabeçalho (linha 1; contrato 2.9): a primeira com cada nome; repetido e desconhecido dão aviso;
 * as da exportação que faltam dão aviso. `ultima`: a última coluna com cabeçalho.
 */
function cabecalhoDa(aba: AbaLida, nome: string, esperado: readonly string[], avisar: (tipo: string, rotulo: string) => void): Cabecalho {
  const col = new Map<string, number>();
  let ultima = 0;
  const conhecidos = new Set(esperado);
  const primeira = aba.linhas.find((l) => l.numero === 1);
  for (const [c, v] of [...(primeira?.celulas ?? [])].sort((a, b) => a[0] - b[0])) {
    if (!('valor' in v)) continue;
    ultima = Math.max(ultima, c);
    if (col.has(v.valor)) {
      avisar(AVISOS_XLSX.cabecalhoRepetido, `${nome}, coluna ${letraDaColuna(c)}`);
      continue;
    }
    col.set(v.valor, c);
    if (!conhecidos.has(v.valor)) avisar(AVISOS_XLSX.colunaDesconhecida, `${nome}, coluna ${letraDaColuna(c)}`);
  }
  for (const h of esperado) if (!col.has(h)) avisar(AVISOS_XLSX.colunaAusente, `${nome}, coluna ${h}`);
  return { col, ultima };
}

/**
 * O `EstadoArquivo` da planilha lida (contrato 2.9), com os avisos e os erros do leitor; `modelo` é o da base (o evento
 * da marca), pelo qual se conferem as colunas que não se importam e se acham as linhas apagadas.
 */
export function estadoDoArquivo(lida: PlanilhaLida, modelo: ModeloBase): EstadoArquivo {
  const avisos: Aviso[] = [];
  const erros: string[] = [];
  const avisar = (tipo: string, rotulo: string) => void avisos.push({ tipo, rotulo });
  const erroCelula = (onde: string, col: number, motivo: string) => void erros.push(`${onde}, coluna ${letraDaColuna(col)}: ${motivo}.`);
  const colunas: NonNullable<EstadoArquivo['colunas']> = {};
  if (lida.daReserva) avisar(AVISOS_XLSX.marcaDaReserva, ABAS.leia);

  /** As células da linha até a última coluna com cabeçalho; as de depois só dão aviso. */
  const daFaixa = (l: LinhaLida, nome: string, ultima: number): Map<number, CelulaLida> => {
    const m = new Map<number, CelulaLida>();
    for (const [c, v] of l.celulas) {
      if (c <= ultima) m.set(c, v);
      else avisar(AVISOS_XLSX.aDireita, `${nome}, linha ${l.numero}, coluna ${letraDaColuna(c)}`);
    }
    return m;
  };
  /** Vídeo e ID da linha (a chave); `null` com o erro do item já registrado (linha desalinhada). */
  const chaveDa = (cel: Map<number, CelulaLida>, cab: Cabecalho, onde: string): Alvo | null => {
    const cv = cab.col.get('Vídeo')!;
    const ci = cab.col.get('ID')!;
    const v = cel.get(cv);
    const video = v && 'valor' in v ? VIDEO_POR_ROTULO.get(chaveSemAcento(v.valor)) : undefined;
    if (!video) {
      erroCelula(onde, cv, 'o vídeo não é Laje nem Eduardo (linha desalinhada); nada da linha foi importado');
      return null;
    }
    const i = cel.get(ci);
    if (!i || !('valor' in i)) {
      erroCelula(onde, ci, i ? `${MOTIVO_DO_ERRO[i.erro]} (linha desalinhada); nada da linha foi importado` : 'o ID está vazio (linha desalinhada); nada da linha foi importado');
      return null;
    }
    // só a forma de um ID de comentário (revisão da Tarefa 7): outra coisa (um texto colado fora do lugar) não é citada
    if (!ID_COMENTARIO.test(i.valor)) {
      erroCelula(onde, ci, 'o ID não é de um comentário (linha desalinhada); nada da linha foi importado');
      return null;
    }
    return { video, id: i.valor };
  };
  /**
   * A célula está numa mescla e não é a primeira dela (revisão da Tarefa 7, Fable I3): o programa a mostra com o valor da
   * primeira, mas o arquivo a guarda vazia. Numa coluna importada, ela não é lida (e dá aviso).
   */
  const mesclada = (mesclas: readonly Faixa[], linha: number, col: number): boolean =>
    mesclas.some((m) => linha >= m.de.linha && linha <= m.ate.linha && col >= m.de.col && col <= m.ate.col && !(linha === m.de.linha && col === m.de.col));
  /** As colunas que só se conferem, contra a linha do modelo da base: diferença ou célula que não é valor → aviso. */
  const conferir = (nome: string, onde: string, cel: Map<number, CelulaLida>, cab: Cabecalho, cabBase: readonly string[], base: LinhaModelo, importadas: ReadonlySet<string>) => {
    cabBase.forEach((h, k) => {
      if (importadas.has(h)) return;
      const c = cab.col.get(h);
      if (c === undefined) return;
      const v = cel.get(c);
      const rotulo = `${onde}, coluna ${letraDaColuna(c)}`;
      if (v && 'erro' in v) avisar(AVISOS_XLSX.conferidaTipo, rotulo);
      else if ((v?.valor ?? '') !== (base[k] ?? '')) avisar(AVISOS_XLSX.conferidaMudada, rotulo);
    });
  };

  // ---- Comentários
  const comentarios: ComentarioArquivo[] = [];
  let semTextoOriginal = false;
  const vistosCom = new Set<string>();
  if (!lida.comentarios) avisar(AVISOS_XLSX.abaAusente, ABAS.comentarios);
  else {
    const nome = ABAS.comentarios;
    const cab = cabecalhoDa(lida.comentarios, nome, modelo.comentarios.cabecalho, avisar);
    if (!COM_CHAVE.every((h) => cab.col.has(h))) avisar(AVISOS_XLSX.semChave, `${nome} (Vídeo e ID)`);
    else {
      const c = (h: string) => cab.col.get(h);
      const letra = (h: string) => (c(h) === undefined ? undefined : letraDaColuna(c(h)!));
      Object.assign(colunas, {
        idComentario: letra('ID'), texto: letra('Texto original'), posicao: letra('Posição'), estado: letra('Estado de revisão'),
        comentarioRapido: letra('Comentário rápido'), anotacoes: letra('Anotações'),
      });
      semTextoOriginal = c('Texto original') === undefined;
      for (const l of lida.comentarios.linhas) {
        if (l.numero === 1) continue;
        const cel = daFaixa(l, nome, cab.ultima);
        if (cel.size === 0) continue;
        const onde = `${nome}, linha ${l.numero}`;
        const alvo = chaveDa(cel, cab, onde);
        if (!alvo) continue;
        const chave = `${alvo.video}:${alvo.id}`;
        vistosCom.add(chave);
        const mesclas = lida.comentarios.mesclas;
        const valor = (h: string): { col: number; v: CelulaLida | undefined } | undefined => (c(h) === undefined ? undefined : { col: c(h)!, v: cel.get(c(h)!) });
        /** Um campo importado: a célula mesclada (não a primeira da mescla) não é lida, com aviso. */
        const importado = (h: string): { col: number; v: CelulaLida | undefined } | undefined => {
          const x = valor(h);
          if (x && mesclas.length > 0 && mesclada(mesclas, l.numero, x.col)) {
            avisar(AVISOS_XLSX.mesclada, `${onde}, coluna ${letraDaColuna(x.col)}`);
            return undefined;
          }
          return x;
        };
        const t = valor('Texto original');
        const linha: ComentarioArquivo = { alvo, onde, texto: !t ? '' : !t.v ? '' : 'valor' in t.v ? t.v.valor : null };
        const pos = importado('Posição');
        if (pos) {
          if (pos.v && 'erro' in pos.v) erroCelula(onde, pos.col, MOTIVO_DO_ERRO[pos.v.erro]);
          else {
            const p = lerPosicao(pos.v?.valor ?? '');
            if (p) linha.posicao = p;
            else erroCelula(onde, pos.col, 'rótulo de Posição desconhecido');
          }
        }
        const est = importado('Estado de revisão');
        if (est) {
          if (est.v && 'erro' in est.v) erroCelula(onde, est.col, MOTIVO_DO_ERRO[est.v.erro]);
          else {
            const e = lerEstado(est.v?.valor ?? '');
            if (e) linha.estado = e;
            else erroCelula(onde, est.col, 'rótulo de Estado de revisão desconhecido');
          }
        }
        for (const [h, campo] of [['Comentário rápido', 'comentarioRapido'], ['Anotações', 'anotacoes']] as const) {
          const x = importado(h);
          if (!x) continue;
          if (x.v && 'erro' in x.v) erroCelula(onde, x.col, MOTIVO_DO_ERRO[x.v.erro]);
          else linha[campo] = x.v?.valor ?? '';
        }
        comentarios.push(linha);
        // as que só se conferem: só na linha alinhada (o texto confere com o da base)
        const base = modelo.comentarios.linhas.get(chave);
        const iTexto = modelo.comentarios.cabecalho.indexOf('Texto original');
        if (base && (semTextoOriginal || linha.texto === base[iTexto])) conferir(nome, onde, cel, cab, modelo.comentarios.cabecalho, base, COM_IMPORTADAS);
      }
      // linhas apagadas: só na exportação inteira (a vista não diz quais comentários tinha)
      if (!lida.vista) for (const k of modelo.comentarios.linhas.keys()) if (!vistosCom.has(k)) avisar(AVISOS_XLSX.comentarioApagado, rotuloDaChave(k));
    }
  }

  // ---- Códigos
  const codigos: LinhaCodigoArquivo[] = [];
  if (!lida.codigos) avisar(AVISOS_XLSX.abaAusente, ABAS.codigos);
  else {
    const nome = ABAS.codigos;
    const cab = cabecalhoDa(lida.codigos, nome, modelo.codigos.cabecalho, avisar);
    if (!COD_CHAVE.every((h) => cab.col.has(h))) avisar(AVISOS_XLSX.semChave, `${nome} (Vídeo, ID, Código, Citação literal e ID da aplicação)`);
    else {
      const c = (h: string) => cab.col.get(h);
      Object.assign(colunas, {
        id: letraDaColuna(c('ID')!), video: letraDaColuna(c('Vídeo')!), codigo: letraDaColuna(c('Código')!), citacao: letraDaColuna(c('Citação literal')!),
        aplicacaoId: letraDaColuna(c('ID da aplicação')!), ...(c('Retirar') !== undefined ? { retirar: letraDaColuna(c('Retirar')!) } : {}),
      });
      const vistosIds = new Set<number>();
      const comIds = new Set<string>();
      for (const l of lida.codigos.linhas) {
        if (l.numero === 1) continue;
        const cel = daFaixa(l, nome, cab.ultima);
        if (cel.size === 0) continue;
        const onde = `${nome}, linha ${l.numero}`;
        // ID da aplicação: vazio → linha nova; inteiro → a aplicação; outra coisa → linha desalinhada. Lido antes da
        // chave: a linha com a aplicação está no arquivo, mesmo com um erro adiante, e não é linha apagada (Opus M1)
        const cId = c('ID da aplicação')!;
        const vId = cel.get(cId);
        let aplicacaoId: number | null = null;
        if (vId && 'valor' in vId && /^[0-9]{1,15}$/.test(vId.valor)) {
          aplicacaoId = Number(vId.valor);
          vistosIds.add(aplicacaoId);
        }
        const alvo = chaveDa(cel, cab, onde);
        if (!alvo) continue;
        if (vId && aplicacaoId === null) {
          erroCelula(onde, cId, 'o ID da aplicação não é um número inteiro (linha desalinhada); nada da linha foi importado');
          continue;
        }
        if (aplicacaoId !== null) comIds.add(`${alvo.video}:${alvo.id}`);
        const cCod = c('Código')!;
        const vCod = cel.get(cCod);
        if (vCod && 'erro' in vCod) {
          erroCelula(onde, cCod, MOTIVO_DO_ERRO[vCod.erro]);
          continue;
        }
        const baseApl = aplicacaoId === null ? undefined : modelo.codigos.linhas.get(aplicacaoId);
        // a citação: numa linha com ID só se confere (a célula que não é valor vale como mudada, e a comparação avisa);
        // numa linha nova, se importa (a célula que não é valor é erro do item)
        const cCit = c('Citação literal')!;
        const vCit = cel.get(cCit);
        let citacao = vCit && 'valor' in vCit ? vCit.valor : '';
        if (vCit && 'erro' in vCit) {
          if (aplicacaoId === null) {
            erroCelula(onde, cCit, MOTIVO_DO_ERRO[vCit.erro]);
            continue;
          }
          avisar(AVISOS_XLSX.conferidaTipo, `${onde}, coluna ${letraDaColuna(cCit)}`);
          citacao = baseApl?.valores[modelo.codigos.cabecalho.indexOf('Citação literal')] ?? '';
        }
        let retirar = false;
        let cRet = c('Retirar');
        if (cRet !== undefined && lida.codigos.mesclas.length > 0 && mesclada(lida.codigos.mesclas, l.numero, cRet)) {
          avisar(AVISOS_XLSX.mesclada, `${onde}, coluna ${letraDaColuna(cRet)}`);
          cRet = undefined;
        }
        const vRet = cRet === undefined ? undefined : cel.get(cRet);
        if (cRet !== undefined && vRet) {
          if ('erro' in vRet) {
            erroCelula(onde, cRet, MOTIVO_DO_ERRO[vRet.erro]);
            continue;
          }
          if (vRet.valor !== 'x' && vRet.valor !== 'X') {
            erroCelula(onde, cRet, 'Retirar só aceita x (ou a célula vazia)');
            continue;
          }
          retirar = true;
        }
        const codigo = vCod?.valor ?? '';
        codigos.push({ onde, alvo, codigo, citacao, aplicacaoId, retirar });
        if (aplicacaoId !== null) {
          // as que só se conferem: só na linha alinhada (o comentário e o código são os da aplicação)
          const iCod = modelo.codigos.cabecalho.indexOf('Código');
          if (baseApl && baseApl.chave === `${alvo.video}:${alvo.id}` && baseApl.valores[iCod] === codigo)
            conferir(nome, onde, cel, cab, modelo.codigos.cabecalho, baseApl.valores, COD_IMPORTADAS);
        }
      }
      // linhas apagadas: na vista, só as dos comentários que estão no arquivo (Comentários ou uma linha com ID)
      for (const [id, { chave }] of modelo.codigos.linhas) {
        if (vistosIds.has(id)) continue;
        if (lida.vista && !vistosCom.has(chave) && !comIds.has(chave)) continue;
        avisar(AVISOS_XLSX.codigoApagado, `${rotuloDaChave(chave)} (aplicação ${id})`);
      }
    }
  }

  return {
    comentarios, codigos, criar: [], renomear: [], vista: lida.vista, colunas, avisos, erros,
    ...(semTextoOriginal && lida.comentarios ? { semTextoOriginal: true as const } : {}),
  };
}

/** `L:C0001` → `Laje C0001`. */
function rotuloDaChave(chave: string): string {
  const i = chave.indexOf(':');
  return `${(ROTULO_VIDEO as Record<string, string>)[chave.slice(0, i)] ?? chave.slice(0, i)} ${chave.slice(i + 1)}`;
}
