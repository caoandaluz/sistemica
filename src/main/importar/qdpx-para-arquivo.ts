// O QDPX devolvido pelo ATLAS.ti como `EstadoArquivo` (contrato 2.10 "Volta", v1.9; I1, I13, I14; Tarefa 9), na thread
// da análise. Pura: recebe o que o leitor achou (`QdpxLido`), o plano da ida refeito no estado da marca (`planejarQdpx`:
// o que foi exportado e com que GUID), a base, o atual e os GUIDs guardados no atual; devolve as linhas que a comparação
// em três vias (`compararTresVias`) transforma em itens, e as contagens do casamento. Só acréscimo e retirada de código,
// renomeação e código novo:
// - documentos casam pelo GUID e, sem casar, pelo rótulo (`Laje C0001`, por uma tabela congelada aqui, não pelo rótulo da
//   interface); o texto confere pelo resumo (o do comentário por `paraLF`, aceita a quebra final do ATLAS.ti); o texto
//   que não confere é classificado só por contagens (quebras de linha, NFC, outro);
// - códigos casam pelo GUID da ida, pelo GUID guardado de um código ativo que não estava na ida (um `ATLAS-<n>` de outra
//   importação), pelo nome da ida e pelo nome de um código ativo que não estava na ida, nessa ordem; pelo nome, um código
//   codificável só casa com um código nosso ou uma variante R17, e um não codificável só com um código-pai;
// - codificações casam pelo GUID da `Coding` da ida (no mesmo documento, com o mesmo código; ou com qualquer código quando a
//   volta a descarta: código que não se resolve, código-pai, código novo que não se cria, posições; assim, a codificação
//   descartada nunca vira retirada), depois por (documento,
//   código, trecho) e, por fim, com a retirada pendente do mesmo código no mesmo documento cujo texto é o mesmo (a
//   codificação passada para outra ocorrência do texto: nada muda, aviso). Só o que não casa vira acréscimo (a citação é
//   o trecho exato no texto original) ou retirada (cada aplicação ativa da exportação naquele trecho);
// - retirada só em documento presente, com o texto que confere, e com o código e (na camada R17) o código-pai e o conjunto
//   R17 no arquivo; senão, só aviso. Com o pai de supercategoria fora do arquivo (apagado, ou pasta esvaziada), a retirada
//   vem desmarcada. Num documento com uma codificação de código que não se
//   resolve ou de código-pai, as retiradas vêm desmarcadas (com o aviso); retiradas demais (acima de 20 e de 10% das
//   codificações exportadas nos documentos que conferem) vêm todas desmarcadas;
// - código novo vira `ATLAS-<n>` (reaproveita o desativado que case pelo GUID guardado ou pelo nome; senão, o primeiro
//   `n` livre), na supercategoria do pai nosso mais próximo, senão em "Novos do ATLAS.ti";
// - posições além do nosso texto: até 0 a mais quando o texto é igual, até 2 quando confere sem a quebra final (limitadas
//   ao texto); além disso, ou seleção vazia ou invertida, erro do item;
// - acréscimos acima de 50.000, ou citações que somam mais de 32 Mi caracteres, recusam a análise (a saída não é limitada
//   pelo tamanho do arquivo: as citações saem do nosso texto).
// Avisos e erros citam só o rótulo do comentário, o id de um código do projeto, o nome de uma supercategoria ou variante
// nossa e a posição de um objeto no arquivo ("documento 3 do arquivo"), nunca um nome vindo do arquivo nem texto [I14]. O
// nome do usuário do ATLAS.ti vai só no `motivo` e na chave `usuario` dos GUIDs.
import { createHash } from 'node:crypto';
import { chaveNome } from '../../compartilhado/esquema';
import { chaveAlvo, type Alvo, type VideoId } from '../../compartilhado/tipos';
import { chaveGuardavel, ehGuid, normalizarGuid } from '../../exportar/guid';
import { indiceDosPontos, NOME_MARCA_QDPX, NOME_PAI_R17, paraLF, pontosAte, trechoDaCitacao, type PlanoQdpx } from '../../exportar/qdpx';
import { rotuloDoAlvo, type Aviso, type CodigoNovoArquivo, type EstadoArquivo, type GuidImportado, type LinhaCodigoArquivo, type RenomearArquivo } from './comparar';
import type { EstadoComparavel } from './estado';
import type { QdpxLido } from './ler-qdpx';
import { normalizarTexto } from './normalizar';

/** A supercategoria de um código novo cujo pai não é nosso (contrato 2.10). */
export const SUPERCATEGORIA_NOVOS = 'Novos do ATLAS.ti';

/** As frases dos avisos do QDPX, na ordem em que aparecem (agregados: "<frase> (N): <rótulos>."). */
export const AVISOS_QDPX = {
  documentoFalta: 'Documentos que não estão no arquivo; nada foi retirado deles',
  documentoDesconhecido: 'Documentos que não são comentários do projeto; ignorados',
  textoDiferente: 'Documentos com o texto diferente do comentário; nada deles foi importado',
  codigoApagado: 'Códigos do projeto que não estão no arquivo (apagados no ATLAS.ti?); nada foi retirado deles',
  paiApagado: 'Supercategorias que não estão no arquivo (apagadas no ATLAS.ti, ou esvaziadas porque os códigos mudaram de pasta); as retiradas nos códigos delas vêm desmarcadas',
  r17Apagado: 'O código-pai ou o conjunto "Temas do vídeo (R17)" não está no arquivo; nada foi retirado da camada R17',
  paiRenomeado: 'Códigos-pai e variantes R17 renomeados no ATLAS.ti; o nome não muda',
  renomeForaDaIda: 'Códigos renomeados no ATLAS.ti que não estavam na exportação; o nome não muda',
  codigoNovoR17: 'Códigos novos dentro de "Temas do vídeo (R17)"; não são criados',
  codigoNovoPai: 'Códigos-pai novos do ATLAS.ti; não são criados (os códigos dentro deles vão para "Novos do ATLAS.ti")',
  codificacaoEmPai: 'Codificações num código-pai (supercategoria ou "Temas do vídeo (R17)"); não são importadas, e as retiradas desses comentários vêm desmarcadas',
  codificacaoR17: 'Codificações novas num código R17; a camada R17 só se retira',
  codigoSemCodigo: 'Codificações com um código que não está no arquivo; ignoradas, e as retiradas desses comentários vêm desmarcadas',
  redimensionada: 'Codificações com a citação redimensionada no ATLAS.ti; nada muda',
  mesmoTextoMovido: 'Codificações com o mesmo texto em outro trecho do comentário (outra ocorrência, ou só espaços a mais ou a menos); nada muda',
  jaNesseTexto: 'O código já está nesse texto neste comentário; nada muda',
  primeiraOcorrencia: 'Citações novas cujo texto aparece antes no mesmo comentário; na próxima ida ao ATLAS.ti elas marcam a primeira ocorrência',
  segundaVolta: 'Codificações que já vieram numa importação anterior deste projeto do ATLAS.ti; o que já foi importado não muda',
  retiradasDemais: 'Retiradas demais para uma volta do ATLAS.ti (mais de 20 e de 10% das codificações exportadas nos documentos que conferem); todas vêm desmarcadas: confira antes de aplicar',
  memos: 'Memos do ATLAS.ti; não são importados',
} as const;

/** Os motivos dos erros do item do QDPX ("<onde>: <motivo>."). */
export const ERROS_QDPX = {
  foraDoTexto: 'a seleção fica fora do texto do documento (ou é vazia); a codificação não foi importada',
  faixaInvalida: 'a seleção não tem posições válidas; a codificação não foi importada',
  nomeLongo: 'o nome do código passa de 80 caracteres',
  codigoNaoCriado: 'a codificação é de um código novo que não pôde ser criado',
} as const;

/** Tetos da saída da volta (Fable I2): as citações saem do nosso texto, então a saída não é limitada pelo arquivo. */
export const TETOS_VOLTA = { acrescimos: 50_000, caracteres: 32 * 1024 * 1024 } as const;
/** As recusas da volta. */
export const MENSAGENS_VOLTA = {
  demais: 'O arquivo traz codificações novas demais para uma importação (mais de 50.000, ou citações que somam mais de 32 milhões de caracteres). Nada foi importado.',
};

/** Contagens do casamento (só números), para o relatório e o gancho dos arquivos reais. */
export type CasamentosQdpx = {
  documentos: { porGuid: number; porRotulo: number; desconhecidos: number; faltam: number };
  /** Por que o texto não confere: as quebras de linha, a forma NFC, ou outra coisa. */
  textoDiferente: { quebras: number; nfc: number; outro: number };
  codigos: { porGuidIda: number; porGuidGuardado: number; porNomeIda: number; porNomeAtual: number; novos: number };
  codificacoes: { porGuid: number; porTrecho: number; mesmoTexto: number; novas: number; retiradas: number };
};
export type ResultadoQdpxArquivo = { arquivo: EstadoArquivo; casamentos: CasamentosQdpx } | { recusa: string };

/** Os rótulos de documento da ida (contrato 2.10), congelados aqui: o rótulo da interface pode mudar, este não. */
const VIDEO_DO_ROTULO: Readonly<Record<string, VideoId>> = Object.freeze({ Laje: 'L', Eduardo: 'E' });
const ROTULO_DOCUMENTO = /^(Laje|Eduardo) (C\d{4}(?:\.R\d{2})?)$/;

const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const ehPai = (chave: string) => chave.startsWith('super:') || chave === 'pai-r17';

/** Um documento da ida: o comentário, o texto (do documento e o original), o total de pontos e o mapa de volta. */
type DocIda = { alvo: Alvo; chave: string; guid: string; textoLF: string; original: string; total: number; mapa: (posLF: number) => number };
/** Uma codificação da ida: o documento, a chave do código no QDPX, o trecho e todas as aplicações dele. */
type CodificacaoIda = { doc: string; codigo: string; ini: number; fim: number; aplicacoes: number[]; mantida: boolean };
/** Como um código da volta casou: com um da ida (pela chave), com um nosso fora da ida (pelo id), ou é novo. */
type Casamento = { tipo: 'ida'; chave: string } | { tipo: 'atual'; id: string } | { tipo: 'novo'; id: string | null; r17: boolean; pai: boolean };
/** Uma codificação da volta, já resolvida. */
type CodificacaoVolta = { doc: string; codigo: string; ini: number; fim: number; guid: string | null; selecao: string | null; usuario: number | null; casada: boolean };

/**
 * O que o QDPX diz, como `EstadoArquivo` (contrato 2.10), com as contagens do casamento; ou `{ recusa }` acima dos tetos
 * da saída. `gravados`: os GUIDs guardados no atual (`lerGuidsGravados`, "<tipo>|<chave>" → GUID).
 */
export function qdpxParaEstadoArquivo(l: QdpxLido, ida: PlanoQdpx, base: EstadoComparavel, atual: EstadoComparavel, gravados: ReadonlyMap<string, string>): ResultadoQdpxArquivo {
  const baldes = new Map<string, string[]>(Object.values(AVISOS_QDPX).map((t) => [t, []]));
  const avisar = (tipo: string, rotulo: string) => baldes.get(tipo)!.push(rotulo);
  const erros: string[] = [];
  const erro = (onde: string, motivo: string) => void erros.push(`${onde}: ${motivo}.`);
  const usados = ida.guids.usados;
  const novoGuid = (g: string | null): g is string => g !== null && !usados.has(g);
  const casamentos: CasamentosQdpx = {
    documentos: { porGuid: 0, porRotulo: 0, desconhecidos: 0, faltam: 0 },
    textoDiferente: { quebras: 0, nfc: 0, outro: 0 },
    codigos: { porGuidIda: 0, porGuidGuardado: 0, porNomeIda: 0, porNomeAtual: 0, novos: 0 },
    codificacoes: { porGuid: 0, porTrecho: 0, mesmoTexto: 0, novas: 0, retiradas: 0 },
  };

  // ---- a ida: documentos, códigos (com o pai) e codificações (com todas as aplicações de cada uma)
  const docsIda = new Map<string, DocIda>();
  const docPorGuid = new Map<string, string>();
  for (const d of ida.documentos) {
    const alvo: Alvo = { video: d.c.video, id: d.c.id };
    const chave = chaveAlvo(alvo);
    const guid = ida.guids.de('documento', chave);
    const { mapa } = paraLF(String(d.c.texto));
    docsIda.set(chave, { alvo, chave, guid, textoLF: d.texto, original: String(d.c.texto), total: pontosAte(d.texto, d.texto.length), mapa });
    docPorGuid.set(guid, chave);
  }
  const codigosIda = new Map<string, { nome: string; pai: string | null }>();
  const codigoIdaPorGuid = new Map<string, string>();
  // pelo nome, cada um só com os da mesma natureza (Opus M2): os codificáveis e os pais
  const codavelIdaPorNome = new Map<string, string>();
  const paiIdaPorNome = new Map<string, string>();
  const visitar = (c: PlanoQdpx['raizes'][number], pai: string | null) => {
    codigosIda.set(c.chave, { nome: c.nome, pai });
    codigoIdaPorGuid.set(ida.guids.de('codigo', c.chave), c.chave);
    const porNome = c.codificavel ? codavelIdaPorNome : paiIdaPorNome;
    if (!porNome.has(chaveNome(c.nome))) porNome.set(chaveNome(c.nome), c.chave);
    for (const f of c.filhos) visitar(f, c.chave);
  };
  for (const r of ida.raizes) visitar(r, null);
  /** O rótulo de um código da ida (Fable M3): o id do nosso, o nome da supercategoria ou da variante, "Temas do vídeo (R17)". */
  const rotuloCodigo = (chave: string): string => {
    if (chave.startsWith('super:')) return `supercategoria ${chave.slice('super:'.length)}`;
    if (chave === 'pai-r17') return NOME_PAI_R17;
    if (chave.startsWith('r17:')) return `variante ${codigosIda.get(chave)?.nome ?? chave.slice('r17:'.length)}`;
    return `código ${chave}`;
  };
  const codificacoesIda = new Map<string, CodificacaoIda>();
  const codificacaoIdaPorGuid = new Map<string, string>();
  const chaveCodificacao = (doc: string, codigo: string, ini: number, fim: number) => `${doc}|${codigo}|${ini}-${fim}`;
  for (const d of ida.documentos) {
    const doc = `${d.c.video}:${d.c.id}`;
    for (const s of d.selecoes)
      for (const [codigo, aplicacoes] of s.todas) {
        const k = chaveCodificacao(doc, codigo, s.ini, s.fim);
        codificacoesIda.set(k, { doc, codigo, ini: s.ini, fim: s.fim, aplicacoes, mantida: false });
        codificacaoIdaPorGuid.set(ida.guids.de('selecao', `codificacao:${s.codigos.get(codigo)!}`), k);
      }
  }

  // ---- documentos: pelo GUID, depois pelo rótulo; o texto pelo resumo
  const docDaVolta: (string | null)[] = l.documentos.map(() => null);
  const casados = new Set<string>();
  l.documentos.forEach((d, i) => {
    const k = d.guid !== null ? docPorGuid.get(d.guid) : undefined;
    if (k !== undefined && !casados.has(k)) {
      docDaVolta[i] = k;
      casados.add(k);
      casamentos.documentos.porGuid++;
    }
  });
  l.documentos.forEach((d, i) => {
    if (docDaVolta[i] !== null) return;
    const m = ROTULO_DOCUMENTO.exec(d.nome.trim());
    const k = m ? `${VIDEO_DO_ROTULO[m[1]!]}:${m[2]}` : undefined;
    if (k !== undefined && docsIda.has(k) && !casados.has(k)) {
      docDaVolta[i] = k;
      casados.add(k);
      casamentos.documentos.porRotulo++;
    }
  });
  // o texto confere: igual (folga 0 nas posições) ou igual sem a quebra final que o ATLAS.ti acrescenta (folga 2)
  const situacaoDoc = new Map<string, { ok: boolean; folga: number }>();
  const semQuebraFinal = (t: string) => (t.endsWith('\n') ? t.slice(0, -1) : t);
  l.documentos.forEach((d, i) => {
    const k = docDaVolta[i];
    if (k === null || k === undefined) return;
    const lf = docsIda.get(k)!.textoLF;
    const h = sha256(lf);
    const t = d.texto;
    if (t !== null && t.hash === h) return void situacaoDoc.set(k, { ok: true, folga: 0 });
    if (t !== null && t.hashSemQuebra === h) return void situacaoDoc.set(k, { ok: true, folga: 2 });
    situacaoDoc.set(k, { ok: false, folga: 0 });
    // só contagens: por que não confere (Opus M6, Fable M2)
    const nosso = semQuebraFinal(lf);
    if (t !== null && t.hashLF === sha256(nosso)) casamentos.textoDiferente.quebras++;
    else if (t !== null && t.hashNFC === sha256(nosso.normalize('NFC'))) casamentos.textoDiferente.nfc++;
    else casamentos.textoDiferente.outro++;
  });
  const docOk = (k: string) => situacaoDoc.get(k)?.ok === true;
  for (const [k, d] of docsIda)
    if (!casados.has(k)) {
      avisar(AVISOS_QDPX.documentoFalta, rotuloDoAlvo(d.alvo));
      casamentos.documentos.faltam++;
    }
  l.documentos.forEach((_, i) => {
    if (docDaVolta[i] !== null) return;
    avisar(AVISOS_QDPX.documentoDesconhecido, `documento ${i + 1} do arquivo`);
    casamentos.documentos.desconhecidos++;
  });
  for (const [k, d] of docsIda) if (situacaoDoc.get(k)?.ok === false) avisar(AVISOS_QDPX.textoDiferente, rotuloDoAlvo(d.alvo));

  // ---- códigos: GUID da ida, GUID guardado de um código ativo fora da ida, nome da ida, nome de um ativo fora da ida
  const foraDaIda = [...atual.codigos.values()].filter((c) => c.ativo && c.id !== 'SEM' && !codigosIda.has(c.id));
  const atualPorGuid = new Map<string, string>();
  for (const c of foraDaIda) {
    const g = gravados.get(`codigo|${c.id}`);
    if (g !== undefined && chaveGuardavel('codigo', c.id) && ehGuid(g)) atualPorGuid.set(normalizarGuid(g), c.id);
  }
  const atualPorNome = new Map<string, string>();
  for (const c of foraDaIda) if (!atualPorNome.has(chaveNome(c.nome))) atualPorNome.set(chaveNome(c.nome), c.id);
  const casamento: (Casamento | null)[] = l.codigos.map(() => null);
  const tomados = new Set<string>();
  const tomar = (i: number, c: Casamento, k: string, contar: keyof CasamentosQdpx['codigos']) => {
    if (casamento[i] !== null || tomados.has(k)) return;
    casamento[i] = c;
    tomados.add(k);
    casamentos.codigos[contar]++;
  };
  l.codigos.forEach((c, i) => {
    const k = c.guid !== null ? codigoIdaPorGuid.get(c.guid) : undefined;
    if (k !== undefined) tomar(i, { tipo: 'ida', chave: k }, `ida|${k}`, 'porGuidIda');
  });
  l.codigos.forEach((c, i) => {
    const id = c.guid !== null ? atualPorGuid.get(c.guid) : undefined;
    if (id !== undefined) tomar(i, { tipo: 'atual', id }, `atual|${id}`, 'porGuidGuardado');
  });
  const temNome = (i: number) => !l.codigos[i]!.nomeLongo && l.codigos[i]!.nome.trim() !== '';
  l.codigos.forEach((c, i) => {
    const k = temNome(i) ? (c.codificavel ? codavelIdaPorNome : paiIdaPorNome).get(chaveNome(c.nome)) : undefined;
    if (k !== undefined) tomar(i, { tipo: 'ida', chave: k }, `ida|${k}`, 'porNomeIda');
  });
  l.codigos.forEach((c, i) => {
    const id = temNome(i) && c.codificavel ? atualPorNome.get(chaveNome(c.nome)) : undefined;
    if (id !== undefined) tomar(i, { tipo: 'atual', id }, `atual|${id}`, 'porNomeAtual');
  });

  // o que a ida tinha e a volta não tem: código apagado, pai de supercategoria apagado, R17 sem o pai ou o conjunto
  const presente = (chave: string) => tomados.has(`ida|${chave}`);
  const temR17 = ida.variantes.length > 0;
  const guidConjuntoR17 = temR17 ? ida.guids.de('conjunto', 'codigos:r17') : null;
  const conjuntoR17 = !temR17 || l.conjuntos.some((s) => (guidConjuntoR17 !== null && s.guid === guidConjuntoR17) || s.nome.trim() === NOME_PAI_R17);
  const r17Inteira = temR17 && presente('pai-r17') && conjuntoR17;
  if (temR17 && !r17Inteira) avisar(AVISOS_QDPX.r17Apagado, NOME_PAI_R17);
  for (const [chave] of codigosIda) {
    if (presente(chave)) continue;
    if (chave.startsWith('super:')) avisar(AVISOS_QDPX.paiApagado, rotuloCodigo(chave));
    else if (chave !== 'pai-r17') avisar(AVISOS_QDPX.codigoApagado, rotuloCodigo(chave));
  }

  // renomeações
  const renomear: RenomearArquivo[] = [];
  l.codigos.forEach((c, i) => {
    const m = casamento[i];
    if (!m || m.tipo === 'novo') return;
    const antes = m.tipo === 'ida' ? codigosIda.get(m.chave)!.nome : atual.codigos.get(m.id)!.nome;
    if (!c.nomeLongo && normalizarTexto(c.nome) === normalizarTexto(antes)) return;
    const chave = m.tipo === 'ida' ? m.chave : m.id;
    if (m.tipo === 'atual') return avisar(AVISOS_QDPX.renomeForaDaIda, rotuloCodigo(chave));
    if (ehPai(chave) || chave.startsWith('r17:')) return avisar(AVISOS_QDPX.paiRenomeado, rotuloCodigo(chave));
    if (c.nomeLongo) return erro(rotuloCodigo(chave), ERROS_QDPX.nomeLongo);
    renomear.push({ onde: rotuloCodigo(chave), codigo: chave, nome: c.nome });
  });

  // ---- códigos novos: ATLAS-<n>, na supercategoria do pai nosso mais próximo
  const porGuidVolta = new Map<string, number>();
  l.codigos.forEach((c, i) => c.guid !== null && !porGuidVolta.has(c.guid) && porGuidVolta.set(c.guid, i));
  // o primeiro usuário que codificou com cada código (o motivo do codigo.criar)
  const usuarioDoCodigo = new Map<number, number>();
  for (const s of l.selecoes)
    for (const cd of s.codificacoes) {
      const i = cd.codigo !== null ? porGuidVolta.get(cd.codigo) : undefined;
      if (i !== undefined && cd.usuario !== null && !usuarioDoCodigo.has(i)) usuarioDoCodigo.set(i, cd.usuario);
    }
  const motivoDe = (u: number | null) => `ATLAS.ti: ${u !== null ? l.usuarios[u]!.nome : 'sem nome'}`;
  const inativosAtlas = [...atual.codigos.values()].filter((c) => !c.ativo && /^ATLAS-\d+$/.test(c.id));
  const idsNovos = new Set<string>();
  let proximo = 1;
  const idLivre = (): string => {
    while (atual.codigos.has(`ATLAS-${proximo}`) || idsNovos.has(`ATLAS-${proximo}`)) proximo++;
    return `ATLAS-${proximo}`;
  };
  const criar: CodigoNovoArquivo[] = [];
  l.codigos.forEach((c, i) => {
    if (casamento[i] !== null) return;
    // o pai nosso mais próximo: a supercategoria; dentro da camada R17: não é criado
    let supercategoria = SUPERCATEGORIA_NOVOS;
    let r17 = false;
    for (let p = c.pai; p !== null; p = l.codigos[p]!.pai) {
      const m = casamento[p];
      if (!m || m.tipo === 'novo') continue;
      const chave = m.tipo === 'ida' ? m.chave : m.id;
      if (chave === 'pai-r17' || chave.startsWith('r17:')) r17 = true;
      else if (chave.startsWith('super:')) supercategoria = chave.slice('super:'.length);
      // dentro de um código nosso: a supercategoria dele (um código da raiz não tem: "Novos do ATLAS.ti")
      else supercategoria = (atual.codigos.get(chave)?.supercategoria ?? base.codigos.get(chave)?.supercategoria ?? '') || SUPERCATEGORIA_NOVOS;
      break;
    }
    const rotulo = `código novo ${i + 1} do arquivo`;
    if (r17) {
      casamento[i] = { tipo: 'novo', id: null, r17: true, pai: false };
      return avisar(AVISOS_QDPX.codigoNovoR17, rotulo);
    }
    if (!c.codificavel) {
      casamento[i] = { tipo: 'novo', id: null, r17: false, pai: true };
      return avisar(AVISOS_QDPX.codigoNovoPai, rotulo);
    }
    if (c.nomeLongo || c.nome.trim() === '') {
      casamento[i] = { tipo: 'novo', id: null, r17: false, pai: false };
      return erro(rotulo, ERROS_QDPX.nomeLongo);
    }
    // reaproveita o ATLAS-<n> desativado que casa pelo GUID guardado (mesmo com outro nome) ou pelo nome
    const porGuid = c.guid !== null ? inativosAtlas.find((x) => !idsNovos.has(x.id) && normalizarGuid(gravados.get(`codigo|${x.id}`) ?? '') === c.guid) : undefined;
    const porNome = porGuid ? undefined : inativosAtlas.find((x) => !idsNovos.has(x.id) && chaveNome(x.nome) === chaveNome(c.nome));
    const id = porGuid?.id ?? porNome?.id ?? idLivre();
    idsNovos.add(id);
    casamento[i] = { tipo: 'novo', id, r17: false, pai: false };
    casamentos.codigos.novos++;
    const novo: CodigoNovoArquivo = { onde: `código ${id}`, id, nome: c.nome, supercategoria };
    // o motivo: o usuário da primeira codificação com o código (o `Code` do REFI-QDA não diz quem o criou)
    const u = usuarioDoCodigo.get(i);
    if (u !== undefined) novo.motivo = motivoDe(u);
    if (porGuid) novo.reaproveita = true;
    if (novoGuid(c.guid)) novo.guids = [{ tipo: 'codigo', chave: id, guid: c.guid }];
    criar.push(novo);
  });

  // ---- codificações da volta, resolvidas (documento, código, trecho). Antes de descartar uma (código que não se resolve,
  // código-pai, posições), a codificação da ida com o mesmo GUID no mesmo documento fica (Opus I1): sem isso, a ida
  // a daria como apagada (retirada)
  const volta: CodificacaoVolta[] = [];
  // documentos com codificação de código que não se resolve ou de código-pai: as retiradas deles vêm desmarcadas (Opus)
  const semRetirada = new Set<string>();
  const guidsJaImportados = new Set([...gravados].filter(([k]) => k.startsWith('selecao|codificacao:')).map(([, g]) => normalizarGuid(g)));
  const segundaVolta = new Set<string>();
  for (const s of l.selecoes) {
    const doc = docDaVolta[s.documento] ?? null;
    if (doc === null || !docOk(doc)) continue; // documento desconhecido ou de texto diferente: já avisados
    const d = docsIda.get(doc)!;
    const folga = situacaoDoc.get(doc)!.folga;
    const rotulo = rotuloDoAlvo(d.alvo);
    let faixa: { ini: number; fim: number } | null = null;
    if (s.faixa === 'inteiro') faixa = { ini: 0, fim: d.total };
    // até a folga além do texto (a quebra final), limitado a ele; além dela, fora do texto
    else if (s.faixa !== 'invalida' && s.faixa.ini <= d.total + folga && s.faixa.fim <= d.total + folga)
      faixa = { ini: Math.min(s.faixa.ini, d.total), fim: Math.min(s.faixa.fim, d.total) };
    for (const cd of s.codificacoes) {
      const i = cd.codigo !== null ? porGuidVolta.get(cd.codigo) : undefined;
      const m = i !== undefined ? casamento[i] : undefined;
      // a chave do código, ou por que não há: 'sem' (não se resolve), 'pai', 'r17' (novo na camada R17), 'naoCriado'
      let codigo: string | 'sem' | 'pai' | 'r17' | 'naoCriado';
      if (!m) codigo = 'sem';
      else if (m.tipo === 'novo') codigo = m.r17 ? 'r17' : m.pai ? 'pai' : m.id === null ? 'naoCriado' : m.id;
      else codigo = m.tipo === 'ida' ? m.chave : m.id;
      if (codigo !== 'sem' && codigo !== 'r17' && codigo !== 'naoCriado' && ehPai(codigo)) codigo = 'pai';
      // a codificação da ida com este GUID, no mesmo documento: fica se esta é descartada (código que não se resolve, pai,
      // código novo que não se cria, posições; qualquer que seja o código, Opus re-check) ou se o código é o mesmo
      const kIda = cd.guid !== null ? codificacaoIdaPorGuid.get(cd.guid) : undefined;
      const cIda = kIda !== undefined ? codificacoesIda.get(kIda)! : undefined;
      const descartada = codigo === 'sem' || codigo === 'pai' || codigo === 'r17' || codigo === 'naoCriado' || !faixa || faixa.ini >= faixa.fim;
      if (cIda && cIda.doc === doc && (descartada || codigo === cIda.codigo)) cIda.mantida = true;
      if (cd.guid !== null && !cIda && guidsJaImportados.has(cd.guid)) segundaVolta.add(doc);
      if (codigo === 'sem') {
        semRetirada.add(doc);
        avisar(AVISOS_QDPX.codigoSemCodigo, rotulo);
        continue;
      }
      if (codigo === 'pai') {
        semRetirada.add(doc);
        avisar(AVISOS_QDPX.codificacaoEmPai, rotulo);
        continue;
      }
      if (codigo === 'r17') {
        avisar(AVISOS_QDPX.codificacaoR17, rotulo);
        continue;
      }
      if (codigo === 'naoCriado') {
        erro(rotulo, ERROS_QDPX.codigoNaoCriado);
        continue;
      }
      if (s.faixa === 'invalida') {
        erro(rotulo, ERROS_QDPX.faixaInvalida);
        continue;
      }
      if (!faixa || faixa.ini >= faixa.fim) {
        erro(rotulo, ERROS_QDPX.foraDoTexto);
        continue;
      }
      volta.push({ doc, codigo, ini: faixa.ini, fim: faixa.fim, guid: cd.guid, selecao: s.guid, usuario: cd.usuario, casada: false });
    }
  }
  for (const k of segundaVolta) avisar(AVISOS_QDPX.segundaVolta, rotuloDoAlvo(docsIda.get(k)!.alvo));

  // ---- casamento das codificações: pelo GUID da ida (mesmo documento e código), depois por (documento, código, trecho)
  for (const v of volta) {
    const k = v.guid !== null ? codificacaoIdaPorGuid.get(v.guid) : undefined;
    const c = k !== undefined ? codificacoesIda.get(k)! : undefined;
    if (!c || c.doc !== v.doc || c.codigo !== v.codigo) continue;
    c.mantida = true;
    v.casada = true;
    casamentos.codificacoes.porGuid++;
    if (c.ini !== v.ini || c.fim !== v.fim) avisar(AVISOS_QDPX.redimensionada, rotuloDoAlvo(docsIda.get(v.doc)!.alvo));
  }
  for (const v of volta) {
    if (v.casada) continue;
    const c = codificacoesIda.get(chaveCodificacao(v.doc, v.codigo, v.ini, v.fim));
    if (!c) continue;
    c.mantida = true;
    v.casada = true;
    casamentos.codificacoes.porTrecho++;
  }
  // ---- teto da saída (Fable I2), antes do casamento pelo texto e dos acréscimos (cada um percorre o texto)
  let candidatos = 0;
  let caracteres = 0;
  for (const v of volta) {
    if (v.casada) continue;
    candidatos++;
    caracteres += v.fim - v.ini;
    if (candidatos > TETOS_VOLTA.acrescimos || caracteres > TETOS_VOLTA.caracteres) return { recusa: MENSAGENS_VOLTA.demais };
  }

  // o mesmo texto em outro trecho (Opus, Fable): a codificação da volta que sobra casa com a retirada pendente do mesmo
  // código no mesmo documento cujo texto, depois do normalizador, é o mesmo (outra ocorrência, ou o trecho redimensionado
  // só em espaços); nada muda. Sem isso, a retirada iria e o acréscimo seria tirado como "igual a uma ativa"
  const textoDe = (d: DocIda, ini: number, fim: number) => normalizarTexto(d.textoLF.slice(indiceDosPontos(d.textoLF, ini), indiceDosPontos(d.textoLF, fim)));
  const pendentes = new Map<string, { c: CodificacaoIda; texto: string }[]>();
  for (const c of codificacoesIda.values()) {
    if (c.mantida || !docOk(c.doc)) continue;
    const k = `${c.doc}|${c.codigo}`;
    const x = { c, texto: textoDe(docsIda.get(c.doc)!, c.ini, c.fim) };
    const lista = pendentes.get(k);
    if (lista) lista.push(x);
    else pendentes.set(k, [x]);
  }
  for (const v of volta) {
    if (v.casada) continue;
    const lista = pendentes.get(`${v.doc}|${v.codigo}`);
    if (!lista?.length) continue;
    const d = docsIda.get(v.doc)!;
    const t = textoDe(d, v.ini, v.fim);
    const x = lista.find((y) => !y.c.mantida && y.texto === t);
    if (!x) continue;
    x.c.mantida = true;
    v.casada = true;
    casamentos.codificacoes.mesmoTexto++;
    avisar(AVISOS_QDPX.mesmoTextoMovido, rotuloDoAlvo(d.alvo));
  }

  // ---- as linhas, por documento (na ordem da ida): as retiradas, depois os acréscimos (pela posição)
  const porDoc = new Map<string, { retiradas: LinhaCodigoArquivo[]; acrescimos: (LinhaCodigoArquivo & { ini: number; fim: number })[] }>();
  const linhasDo = (doc: string) => {
    let x = porDoc.get(doc);
    if (!x) porDoc.set(doc, (x = { retiradas: [], acrescimos: [] }));
    return x;
  };
  // retiradas: só em documento presente com o texto que confere, com o código (e o pai, e a camada R17 inteira) no arquivo;
  // desmarcadas num documento com codificação de código que não se resolve ou de código-pai
  let exportadas = 0;
  let retiradas = 0;
  const retiradasIds = new Set<number>(); // as aplicações que este arquivo retira (não contam como "já está" para um acréscimo)
  for (const c of codificacoesIda.values()) {
    if (!docOk(c.doc)) continue;
    exportadas++;
    if (c.mantida) continue;
    const r17 = c.codigo.startsWith('r17:');
    if (!presente(c.codigo)) continue;
    if (r17 && !r17Inteira) continue;
    // pai de supercategoria fora do arquivo com o código presente: apagado com os filhos movidos, ou só esvaziado (o
    // ATLAS.ti não exporta pasta vazia: mover o único código dela a some). A retirada vem, desmarcada (com o aviso).
    const pai = codigosIda.get(c.codigo)?.pai ?? null;
    const paiFora = pai !== null && !presente(pai);
    const d = docsIda.get(c.doc)!;
    const codigo = r17 ? c.codigo.slice('r17:'.length) : c.codigo;
    retiradas++;
    for (const id of c.aplicacoes) {
      retiradasIds.add(id);
      const ba = base.aplicacoes.get(id);
      const linha: LinhaCodigoArquivo = { onde: rotuloDoAlvo(d.alvo), alvo: d.alvo, codigo, citacao: ba?.citacao ?? '', aplicacaoId: id, retirar: true };
      if (semRetirada.has(c.doc) || paiFora) linha.desmarcada = true;
      linhasDo(c.doc).retiradas.push(linha);
    }
  }
  casamentos.codificacoes.retiradas = retiradas;
  // retiradas demais (Fable I6): todas vêm desmarcadas
  const retiradasDesmarcadas = retiradas > Math.max(20, exportadas / 10);
  if (retiradasDesmarcadas) avisar(AVISOS_QDPX.retiradasDemais, `${retiradas} de ${exportadas} codificações`);

  // acréscimos: o trecho exato no texto original; o que já está no atual não volta: o mesmo trecho (em silêncio) ou o
  // mesmo texto noutro lugar (aviso)
  const jaVistos = new Set<string>();
  const doAtual = new Map<string, { trechos: Set<string>; textos: Set<string> }>(); // "<doc>|<código>" → aplicações literais ativas
  const noAtual = (d: DocIda, codigo: string) => {
    const k = `${d.chave}|${codigo}`;
    let x = doAtual.get(k);
    if (x) return x;
    x = { trechos: new Set(), textos: new Set() };
    for (const a of atual.comentarios.get(d.chave)?.aplicacoes ?? [])
      if (a.ativa && a.camada === 'literal' && a.codigo === codigo && !retiradasIds.has(a.id)) {
        const t = trechoDaCitacao(d.textoLF, a.citacao, d.total);
        x.trechos.add(`${t.ini}-${t.fim}`);
        x.textos.add(normalizarTexto(a.citacao));
      }
    doAtual.set(k, x);
    return x;
  };
  for (const v of volta) {
    if (v.casada) continue;
    const d = docsIda.get(v.doc)!;
    const rotulo = rotuloDoAlvo(d.alvo);
    if (v.codigo.startsWith('r17:')) {
      avisar(AVISOS_QDPX.codificacaoR17, rotulo);
      continue;
    }
    const k = chaveCodificacao(v.doc, v.codigo, v.ini, v.fim);
    if (jaVistos.has(k)) continue;
    jaVistos.add(k);
    const x = noAtual(d, v.codigo);
    if (x.trechos.has(`${v.ini}-${v.fim}`)) continue;
    const iLF = indiceDosPontos(d.textoLF, v.ini);
    const fLF = indiceDosPontos(d.textoLF, v.fim);
    const citacao = d.original.slice(d.mapa(iLF), d.mapa(fLF));
    if (x.textos.has(normalizarTexto(citacao))) {
      avisar(AVISOS_QDPX.jaNesseTexto, rotulo);
      continue;
    }
    // a próxima ida acha a primeira ocorrência da citação: outra, antes, desloca o trecho
    const t = trechoDaCitacao(d.textoLF, citacao, d.total);
    if (t.ini !== v.ini || t.fim !== v.fim) avisar(AVISOS_QDPX.primeiraOcorrencia, rotulo);
    const guids: GuidImportado[] = [];
    if (novoGuid(v.guid)) guids.push({ tipo: 'selecao', codificacaoNova: true, guid: v.guid });
    if (novoGuid(v.selecao)) guids.push({ tipo: 'selecao', chave: `trecho:${v.doc}:${v.ini}-${v.fim}`, guid: v.selecao });
    const u = v.usuario !== null ? l.usuarios[v.usuario]! : null;
    if (u && novoGuid(u.guid)) guids.push({ tipo: 'usuario', chave: u.nome, guid: u.guid });
    linhasDo(v.doc).acrescimos.push({ onde: rotulo, alvo: d.alvo, codigo: v.codigo, citacao, aplicacaoId: null, retirar: false, motivo: motivoDe(v.usuario), guids, ini: v.ini, fim: v.fim });
    casamentos.codificacoes.novas++;
  }
  const codigos: LinhaCodigoArquivo[] = [];
  for (const k of docsIda.keys()) {
    const x = porDoc.get(k);
    if (!x) continue;
    codigos.push(...x.retiradas);
    for (const { ini: _i, fim: _f, ...linha } of x.acrescimos.sort((a, b) => a.ini - b.ini || a.fim - b.fim)) codigos.push(linha);
  }

  // ---- memos (as notas que não são a da marca)
  const notaDaMarca = ida.guids.de('nota', 'sistemica');
  let memo = 0;
  for (const n of l.notas) if (n.guid !== notaDaMarca && n.nome.trim() !== NOME_MARCA_QDPX) avisar(AVISOS_QDPX.memos, `memo ${++memo} do arquivo`);

  const avisos: Aviso[] = [];
  for (const [tipo, rotulos] of baldes) for (const rotulo of rotulos) avisos.push({ tipo, rotulo });
  const arquivo: EstadoArquivo = { comentarios: [], codigos, criar, renomear, vista: null, avisos, erros };
  if (retiradasDesmarcadas) arquivo.retiradasDesmarcadas = true;
  return { arquivo, casamentos };
}
