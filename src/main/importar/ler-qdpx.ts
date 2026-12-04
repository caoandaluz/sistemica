// Leitor do QDPX devolvido pelo ATLAS.ti (contrato 2.10, v1.9; Q1, Q2, I13, I14; Tarefa 9). No app, roda num processo
// isolado (contrato 4.3, revisão da Tarefa 7: uma falta de memória fatal ao ler um arquivo hostil só derruba esse
// processo), que grava o resultado na pasta do trabalho; a thread da análise o lê (`lerResultadoQdpx`) e compara. O
// arquivo é entrada não confiável:
// 1. o zip é lido por `lerZip` (lista conferida inteira, bytes reais contados, nenhum XML com DTD; caminhos sem
//    diferenciar maiúsculas); só o `project.qde` e os `.txt` de `sources/` são descompactados (o `.docx` e os outros
//    binários nem isso), com os tetos do contrato: 20.000 entradas, `project.qde` até 64 MiB, cada `.txt` até 1 MiB e
//    512 MiB no total;
// 2. o `project.qde` (UTF-8) passa pelo `saxes` em pedaços de 1 MiB, com tetos de leitura (elementos, profundidade,
//    documentos, códigos, seleções, codificações, usuários, notas, conjuntos, texto em linha) que recusam no primeiro
//    passado; só a estrutura é guardada: o `name` e a `Description` de uma seleção (o ATLAS.ti põe ali o trecho) nunca
//    são lidos [I14];
// 3. o texto de cada documento (o `.txt` de `plainTextPath`, resolvido pelo nome em `sources/`, ou o `PlainTextContent`)
//    vira só um resumo SHA-256 (e o resumo sem a quebra final que o ATLAS.ti acrescenta): o resultado nunca leva texto
//    de comentário, e a thread confere o texto comparando resumos;
// 4. a marca (contrato 2.10) vem da nota "Sistemica" (como `.txt` ou em linha), da descrição do conjunto de códigos
//    "Sistemica" ou da `Description` do `Project`, nessa ordem; marca sem `v` vale 1; outro `v` → recusa; a marca de
//    outro projeto é recusada aqui mesmo;
// 5. o nome de cada usuário do ATLAS.ti sai limpo (sem caracteres de controle) e cortado em 80 grafemas: é o que vai
//    para o `motivo` e para a chave `usuario` de `qdpx_guid`; os usuários vão numa tabela, e cada codificação leva só o
//    índice (o resultado não repete o nome).
// Recusa (teto, zip ou XML hostil, sem marca) volta como dado (`{ recusa }`, em português, sem conteúdo do arquivo); XML
// que não se lê é `ErroLeituraXml` e zip que não se lê é `ErroZip`, com mensagens fixas.
import { createHash } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { SaxesParser, type SaxesTagPlain } from 'saxes';
import type { MarcaExportacao } from '../../compartilhado/tipos';
import { ehGuid, guidCalculado, normalizarGuid } from '../../exportar/guid';
import type { CtxIsolado } from '../trabalho/isolado-servir';
import { EntradaLerQdpxZ, MENSAGEM_OUTRO_PROJETO } from './analisar-entrada';
import { lerArquivoDoDisco, TETO_RESULTADO } from './ler-arquivo';
import { ErroLeituraXml } from './ler-xlsx';
import { conferirUtf8, lerZip, rotuloBytes } from './zip-seguro';

const KiB = 1024;
const MiB = 1024 * KiB;

/** Tetos do QDPX importado (contrato 2.10) e da leitura dele (defesa em profundidade, como os da Tarefa 7). */
export const TETOS_QDPX = {
  /** O arquivo no disco (interpretação da Tarefa 9: o ATLAS.ti leva um `.docx` por documento, que não é lido). */
  arquivo: 256 * MiB,
  /** As entradas lidas (o `project.qde` e os `.txt` de `sources/`; revisão da Tarefa 9, Fable M4). */
  entradas: 20_000,
  /** Todas as entradas do zip (com os `.docx`, que não são lidos). */
  entradasNoZip: 60_000,
  qde: 64 * MiB,
  txt: 1 * MiB,
  total: 512 * MiB,
  /** Todo elemento aberto no `project.qde`. */
  elementos: 5_000_000,
  /** Elementos abertos uns dentro dos outros. */
  profundidade: 64,
  documentos: 20_000,
  codigos: 10_000,
  selecoes: 200_000,
  codificacoes: 400_000,
  usuarios: 10_000,
  notas: 20_000,
  conjuntos: 10_000,
  /** O texto de um documento dentro do `project.qde` (`PlainTextContent`), em unidades UTF-16. */
  textoEmLinha: 1 * MiB,
  /** O texto de um lugar da marca (o resto é ignorado: a marca é um JSON pequeno). */
  marca: 64 * KiB,
  /** O nome de um código guardado (acima disto, o nome vale como longo demais: erro do item). */
  nomeCodigo: 1_000,
  /** Os outros nomes guardados (documentos, conjuntos, notas): o resto é cortado. */
  nome: 200,
  /** O nome limpo de um usuário, em unidades UTF-16, além dos 80 grafemas (o `motivo` vai até 1.000). */
  nomeUsuario: 900,
} as const;

const milhar = (n: number) => n.toLocaleString('pt-BR');

/** As recusas da leitura (contrato 2.10): em português, sem conteúdo do arquivo. */
export const MENSAGENS_QDPX = {
  arquivoGrande: `O arquivo passa de ${rotuloBytes(TETOS_QDPX.arquivo)}; só o projeto QDPX exportado pelo Sistemica e devolvido pelo ATLAS.ti pode ser importado.`,
  semProjeto: 'O arquivo não tem o project.qde: não é um projeto QDPX.',
  entradasLidas: `O arquivo tem mais de ${milhar(TETOS_QDPX.entradas)} entradas lidas (o project.qde e os .txt de sources/).`,
  semMarca:
    'O arquivo não tem a marca da exportação do Sistemica (a nota "Sistemica", a descrição do conjunto de códigos "Sistemica" ou a descrição do projeto). Só o QDPX exportado pelo Sistemica pode ser importado.',
  versao: 'O arquivo foi exportado por uma versão do Sistemica que este programa não conhece. Atualize o programa e importe de novo.',
  elementos: `O project.qde tem mais de ${milhar(TETOS_QDPX.elementos)} elementos de XML.`,
  fundo: `O project.qde tem elementos aninhados uns dentro dos outros mais de ${TETOS_QDPX.profundidade} vezes.`,
  textoGrande: `Um documento do project.qde tem texto com mais de ${milhar(TETOS_QDPX.textoEmLinha)} caracteres.`,
  demais: (o: string, teto: number) => `O project.qde tem mais de ${milhar(teto)} ${o}.`,
  resultado: 'O arquivo tem conteúdo demais para ser lido com segurança.',
};

/** Um usuário do ATLAS.ti: o GUID (normalizado) e o nome limpo e cortado (`limparNomeUsuario`). */
export type UsuarioLido = { guid: string | null; nome: string };
/**
 * O resumo do texto de um documento, só números e resumos SHA-256 (o texto nunca sai do processo isolado): o do texto
 * (UTF-8, sem o BOM) e o do texto sem a quebra final (LF, CR ou CRLF), quando há, para conferir; e, para dizer por que
 * um texto não confere (revisão da Tarefa 9, Opus M6 e Fable M2), o do texto com CRLF e CR trocados por LF e sem a quebra
 * final (`hashLF`), o dele em NFC (`hashNFC`), os pontos de código e as unidades UTF-16.
 */
export type ResumoTexto = { hash: string; hashSemQuebra: string | null; hashLF: string; hashNFC: string; pontos: number; unidades: number };
/** Um documento de texto (`TextSource`): o GUID, o nome (cortado) e o resumo do texto; `null` quando falta ou não é UTF-8. */
export type DocumentoLido = { guid: string | null; nome: string; texto: ResumoTexto | null };
/** Um código: o GUID, o nome, o pai (índice em `codigos`) e se é codificável. `nomeLongo`: o nome passou do teto. */
export type CodigoLido = { guid: string | null; nome: string; pai: number | null; codificavel: boolean; nomeLongo?: true };
/** Uma codificação: o GUID, o do código (`CodeRef`) e o usuário (índice em `usuarios`). */
export type CodificacaoLida = { guid: string | null; codigo: string | null; usuario: number | null };
/**
 * Uma seleção (`PlainTextSelection`, ou `Coding` direto no documento, que vale o documento inteiro): o GUID, o documento
 * (índice em `documentos`), a faixa em pontos de código (`fim` exclusivo) e as codificações. Nunca o `name` [I14].
 */
export type SelecaoLida = { guid: string | null; documento: number; faixa: { ini: number; fim: number } | 'inteiro' | 'invalida'; codificacoes: CodificacaoLida[] };
/** Um conjunto (`Set`): o GUID, o nome (cortado) e quantos códigos ele tem. */
export type ConjuntoLido = { guid: string | null; nome: string; codigos: number };
/** Uma nota (memo): o GUID e o nome (cortado). */
export type NotaLida = { guid: string | null; nome: string };
/** O que o leitor devolve (contrato 2.10). */
export type QdpxLido = {
  marca: MarcaExportacao;
  usuarios: UsuarioLido[];
  documentos: DocumentoLido[];
  /** Documentos que não são de texto (PDF, imagem, áudio, vídeo): contados e ignorados. */
  outrosDocumentos: number;
  codigos: CodigoLido[];
  selecoes: SelecaoLida[];
  conjuntos: ConjuntoLido[];
  notas: NotaLida[];
};

const segmentador = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
/**
 * O nome de um usuário do ATLAS.ti como vai para o `motivo` (`ATLAS.ti: <nome>`) e para a chave `usuario` de
 * `qdpx_guid` (contrato 2.10): sem caracteres de controle, sem espaços nas pontas, cortado em 80 grafemas (sem passar
 * de `TETOS_QDPX.nomeUsuario` unidades UTF-16 e sem partir grafema); vazio vira "sem nome".
 */
export function limparNomeUsuario(nome: string): string {
  // os controles (Cc) e os de formato (Cf: direção do texto, U+200E/F, U+202A–202E, U+2066–2069, largura zero...)
  const limpo = nome.replace(/[\p{Cc}\p{Cf}]/gu, '').trim();
  let s = '';
  let n = 0;
  for (const { segment } of segmentador.segment(limpo)) {
    if (n === 80 || s.length + segment.length > TETOS_QDPX.nomeUsuario) break;
    s += segment;
    n++;
  }
  s = s.trim();
  return s === '' ? 'sem nome' : s;
}

/** O que a leitura recusa: vira `{ recusa }`. */
class RecusaQdpx extends Error {}
const recusar = (m: string): never => {
  throw new RecusaQdpx(m);
};

const nomeLocal = (n: string) => n.slice(n.indexOf(':') + 1);
const guidDe = (s: string | undefined): string | null => (s !== undefined && ehGuid(s.trim()) ? normalizarGuid(s.trim()) : null);
const cortar = (s: string | undefined, teto: number): string => {
  const t = s ?? '';
  return t.length > teto ? t.slice(0, teto) : t;
};
const POSICAO = /^\s*\d{1,15}\s*$/;

/** Passa o XML pelo `saxes` em pedaços de 1 MiB; um manipulador pode lançar `RecusaQdpx`; XML mal formado vira `ErroLeituraXml`. */
function percorrer(xml: Buffer, h: { abre(no: SaxesTagPlain): void; texto(t: string): void; fecha(nome: string): void }): void {
  const p = new SaxesParser({ xmlns: false, position: false });
  p.on('opentag', (no) => h.abre(no as SaxesTagPlain));
  p.on('text', (t) => h.texto(t));
  p.on('cdata', (t) => h.texto(t));
  p.on('closetag', (no) => h.fecha(no.name));
  const dec = new TextDecoder('utf-8');
  const PEDACO = 1 << 20;
  let inicio = xml[0] === 0xef && xml[1] === 0xbb && xml[2] === 0xbf ? 3 : 0;
  try {
    for (; inicio < xml.length; inicio += PEDACO) p.write(dec.decode(xml.subarray(inicio, inicio + PEDACO), { stream: true }));
    p.write(dec.decode());
    p.close();
  } catch (e) {
    if (e instanceof RecusaQdpx) throw e;
    throw new ErroLeituraXml();
  }
}

/** Um lugar de onde a marca pode vir: o texto em linha ou o caminho de um `.txt`. */
type FonteMarca = { texto: string | null; caminho: string | null };
/** Um documento enquanto o XML é lido: o texto em linha (se houver) e o caminho do `.txt`. */
type DocumentoEmLeitura = { lido: DocumentoLido; emLinha: string | null; caminho: string | null };

/** A estrutura do `project.qde`, antes de resolver os textos e a marca. */
type Estrutura = {
  usuarios: UsuarioLido[];
  documentos: DocumentoEmLeitura[];
  outrosDocumentos: number;
  codigos: CodigoLido[];
  selecoes: SelecaoLida[];
  conjuntos: ConjuntoLido[];
  notas: NotaLida[];
  /** A marca: da nota, da descrição do conjunto "Sistemica" e da do `Project`, nessa ordem. */
  marcas: { nota: FonteMarca | null; conjunto: string | null; projeto: string | null };
};

/** Os GUIDs da ida que nomeiam a marca (contrato 2.10), para achá-la também com outro nome. */
function guidsDaMarca(idProjeto: string | undefined): { nota: string | null; conjunto: string | null } {
  if (!idProjeto) return { nota: null, conjunto: null };
  return { nota: guidCalculado(idProjeto, 'nota', 'sistemica').toUpperCase(), conjunto: guidCalculado(idProjeto, 'conjunto', 'codigos:sistemica').toUpperCase() };
}

const NOME_MARCA = 'Sistemica';
const OUTRAS_FONTES = new Set(['PictureSource', 'PDFSource', 'AudioSource', 'VideoSource']);

/** Lê a estrutura do `project.qde` (contrato 2.10), com os tetos de leitura. */
function lerEstrutura(xml: Buffer, idProjeto: string | undefined): Estrutura {
  const e: Estrutura = { usuarios: [], documentos: [], outrosDocumentos: 0, codigos: [], selecoes: [], conjuntos: [], notas: [], marcas: { nota: null, conjunto: null, projeto: null } };
  const marca = guidsDaMarca(idProjeto);
  const usuarioPorGuid = new Map<string, number>();
  const pilha: string[] = [];
  const codigosAbertos: number[] = [];
  let elementos = 0;
  let codificacoes = 0;
  let documento: number | null = null; // o TextSource aberto
  let outraFonte = false; // dentro de uma fonte que não é de texto
  let selecao: SelecaoLida | null = null;
  let usuarioDaSelecao: number | null = null;
  let codificacao: CodificacaoLida | null = null;
  let conjunto: { c: ConjuntoLido; marca: boolean } | null = null;
  let nota: { marca: boolean; fonte: FonteMarca } | null = null;
  // o texto que está sendo juntado: de qual elemento (a profundidade), para onde e até quanto
  let juntar: { nivel: number; partes: string[]; tamanho: number; teto: number; longo: 'recusa' | 'ignora'; fim(t: string | null): void } | null = null;

  const usuarioDe = (g: string | undefined): number | null => {
    const k = guidDe(g);
    return k === null ? null : (usuarioPorGuid.get(k) ?? null);
  };
  const contar = (lista: unknown[], teto: number, o: string) => {
    if (lista.length >= teto) recusar(MENSAGENS_QDPX.demais(o, teto));
  };
  const comecarTexto = (teto: number, longo: 'recusa' | 'ignora', fim: (t: string | null) => void) => {
    juntar = { nivel: pilha.length, partes: [], tamanho: 0, teto, longo, fim };
  };

  percorrer(xml, {
    abre(no) {
      if (++elementos > TETOS_QDPX.elementos) recusar(MENSAGENS_QDPX.elementos);
      const nome = nomeLocal(no.name);
      const pai = pilha.length ? pilha[pilha.length - 1]! : '';
      pilha.push(nome);
      if (pilha.length > TETOS_QDPX.profundidade) recusar(MENSAGENS_QDPX.fundo);
      const a = no.attributes as Record<string, string>;
      if (outraFonte) return;
      switch (nome) {
        case 'User':
          if (pai !== 'Users') return;
          contar(e.usuarios, TETOS_QDPX.usuarios, 'usuários');
          e.usuarios.push({ guid: guidDe(a.guid), nome: limparNomeUsuario(a.name ?? '') });
          if (e.usuarios[e.usuarios.length - 1]!.guid !== null) usuarioPorGuid.set(e.usuarios[e.usuarios.length - 1]!.guid!, e.usuarios.length - 1);
          return;
        case 'Code': {
          if (pai !== 'Codes' && !(pai === 'Code' && codigosAbertos.length)) return;
          contar(e.codigos, TETOS_QDPX.codigos, 'códigos');
          const nomeCodigo = a.name ?? '';
          const c: CodigoLido = {
            guid: guidDe(a.guid), nome: cortar(nomeCodigo, TETOS_QDPX.nomeCodigo), pai: pai === 'Code' ? codigosAbertos[codigosAbertos.length - 1]! : null,
            codificavel: (a.isCodable ?? 'true').trim() !== 'false',
          };
          if (nomeCodigo.length > TETOS_QDPX.nomeCodigo) c.nomeLongo = true;
          e.codigos.push(c);
          codigosAbertos.push(e.codigos.length - 1);
          return;
        }
        case 'PlainTextContent':
          if (pai === 'TextSource' && documento !== null) {
            const d = e.documentos[documento]!;
            comecarTexto(TETOS_QDPX.textoEmLinha, 'recusa', (t) => (d.emLinha = t));
          } else if (pai === 'Note' && nota?.marca) {
            const f = nota.fonte;
            comecarTexto(TETOS_QDPX.marca, 'ignora', (t) => (f.texto = t));
          }
          return;
        case 'TextSource':
          if (pai !== 'Sources') return;
          contar(e.documentos, TETOS_QDPX.documentos, 'documentos');
          e.documentos.push({ lido: { guid: guidDe(a.guid), nome: cortar(a.name, TETOS_QDPX.nome), texto: null }, emLinha: null, caminho: a.plainTextPath ?? null });
          documento = e.documentos.length - 1;
          return;
        case 'PlainTextSelection': {
          if (pai !== 'TextSource' || documento === null) return;
          contar(e.selecoes, TETOS_QDPX.selecoes, 'seleções');
          const ini = a.startPosition ?? '';
          const fim = a.endPosition ?? '';
          selecao = {
            guid: guidDe(a.guid), documento,
            faixa: POSICAO.test(ini) && POSICAO.test(fim) ? { ini: Number(ini), fim: Number(fim) } : 'invalida',
            codificacoes: [],
          };
          e.selecoes.push(selecao);
          // o usuário da seleção vale para a codificação que não diz o dela
          usuarioDaSelecao = usuarioDe(a.creatingUser);
          return;
        }
        case 'Coding': {
          let alvo: SelecaoLida | null = null;
          if (pai === 'PlainTextSelection' && selecao) alvo = selecao;
          else if (pai === 'TextSource' && documento !== null) {
            // codificação direto no documento: o documento inteiro
            contar(e.selecoes, TETOS_QDPX.selecoes, 'seleções');
            alvo = { guid: null, documento, faixa: 'inteiro', codificacoes: [] };
            e.selecoes.push(alvo);
          }
          if (!alvo) return;
          if (++codificacoes > TETOS_QDPX.codificacoes) recusar(MENSAGENS_QDPX.demais('codificações', TETOS_QDPX.codificacoes));
          codificacao = { guid: guidDe(a.guid), codigo: null, usuario: usuarioDe(a.creatingUser) ?? (alvo === selecao ? usuarioDaSelecao : null) };
          alvo.codificacoes.push(codificacao);
          return;
        }
        case 'CodeRef':
          if (pai === 'Coding' && codificacao) codificacao.codigo = guidDe(a.targetGUID);
          return;
        case 'Note': {
          if (pai !== 'Notes') return;
          contar(e.notas, TETOS_QDPX.notas, 'notas');
          const n: NotaLida = { guid: guidDe(a.guid), nome: cortar(a.name, TETOS_QDPX.nome) };
          e.notas.push(n);
          const ehMarca = e.marcas.nota === null && ((marca.nota !== null && n.guid === marca.nota) || (a.name ?? '').trim() === NOME_MARCA);
          nota = { marca: ehMarca, fonte: { texto: null, caminho: a.plainTextPath ?? null } };
          if (ehMarca) e.marcas.nota = nota.fonte;
          return;
        }
        case 'Set': {
          if (pai !== 'Sets') return;
          contar(e.conjuntos, TETOS_QDPX.conjuntos, 'conjuntos');
          const c: ConjuntoLido = { guid: guidDe(a.guid), nome: cortar(a.name, TETOS_QDPX.nome), codigos: 0 };
          e.conjuntos.push(c);
          conjunto = { c, marca: (marca.conjunto !== null && c.guid === marca.conjunto) || (a.name ?? '').trim() === NOME_MARCA };
          return;
        }
        case 'MemberCode':
          if (pai === 'Set' && conjunto) conjunto.c.codigos++;
          return;
        case 'Description':
          if (pai === 'Set' && conjunto?.marca && e.marcas.conjunto === null) comecarTexto(TETOS_QDPX.marca, 'ignora', (t) => (e.marcas.conjunto = t));
          else if (pai === 'Project' && pilha.length === 2) comecarTexto(TETOS_QDPX.marca, 'ignora', (t) => (e.marcas.projeto = t));
          return;
        default:
          if (pai === 'Sources' && OUTRAS_FONTES.has(nome)) {
            e.outrosDocumentos++;
            outraFonte = true;
          }
          return;
      }
    },
    texto(t) {
      if (!juntar || pilha.length !== juntar.nivel) return;
      juntar.tamanho += t.length;
      if (juntar.tamanho > juntar.teto) {
        if (juntar.longo === 'recusa') recusar(MENSAGENS_QDPX.textoGrande);
        juntar.partes = [];
        return;
      }
      juntar.partes.push(t);
    },
    fecha(nomeBruto) {
      const nome = nomeLocal(nomeBruto);
      const nivel = pilha.length;
      pilha.pop();
      if (juntar && nivel === juntar.nivel) {
        juntar.fim(juntar.tamanho > juntar.teto ? null : juntar.partes.join(''));
        juntar = null;
      }
      if (outraFonte) {
        if (pilha.length === 2 && pilha[1] === 'Sources' && OUTRAS_FONTES.has(nome)) outraFonte = false;
        return;
      }
      switch (nome) {
        case 'Code':
          if (codigosAbertos.length && (pilha[pilha.length - 1] === 'Codes' || pilha[pilha.length - 1] === 'Code')) codigosAbertos.pop();
          return;
        case 'TextSource':
          documento = null;
          return;
        case 'PlainTextSelection':
          selecao = null;
          usuarioDaSelecao = null;
          return;
        case 'Coding':
          codificacao = null;
          return;
        case 'Note':
          nota = null;
          return;
        case 'Set':
          conjunto = null;
          return;
        default:
          return;
      }
    },
  });
  return e;
}

/** O caminho `internal://<arquivo>` resolvido pelo nome em `sources/` (contrato 2.10; o mapa tem as chaves em minúsculas). */
function caminhoInterno(caminho: string | null): string | null {
  if (!caminho) return null;
  const m = /^internal:\/\/(.+)$/i.exec(caminho.trim());
  if (!m) return null;
  const nome = m[1]!.split(/[\\/]/).pop()!;
  return nome ? `sources/${nome.toLowerCase()}` : null;
}

/** O texto de um `.txt` (UTF-8, sem o BOM do começo), ou `null` se não é UTF-8. */
function textoDoTxt(b: Buffer): string | null {
  try {
    const t = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(b);
    return t.charCodeAt(0) === 0xfeff ? t.slice(1) : t;
  } catch {
    return null;
  }
}

const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
/** O resumo de um texto (`ResumoTexto`). */
function resumo(t: string): ResumoTexto {
  const sem = t.endsWith('\r\n') ? t.slice(0, -2) : t.endsWith('\n') || t.endsWith('\r') ? t.slice(0, -1) : null;
  let lf = t.includes('\r') ? t.replace(/\r\n?/g, '\n') : t;
  if (lf.endsWith('\n')) lf = lf.slice(0, -1);
  let pontos = 0;
  for (const _ of t) pontos++;
  return { hash: sha256(t), hashSemQuebra: sem === null ? null : sha256(sem), hashLF: sha256(lf), hashNFC: sha256(lf.normalize('NFC')), pontos, unidades: t.length };
}

const HEX64 = /^[0-9a-f]{64}$/;
/** A marca de um texto: o JSON de `{` ao último `}`; `null` se não tem a forma; `{ versao }` se é de outra versão. */
function marcaDoTexto(texto: string | null): MarcaExportacao | { versao: unknown } | null {
  if (!texto) return null;
  const i = texto.indexOf('{');
  const j = texto.lastIndexOf('}');
  if (i < 0 || j < i) return null;
  let o: unknown;
  try {
    o = JSON.parse(texto.slice(i, j + 1));
  } catch {
    return null;
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const m = o as Record<string, unknown>;
  if (typeof m.idProjeto !== 'string' || m.idProjeto.length < 1 || m.idProjeto.length > 200) return null;
  if (typeof m.ultimoEvento !== 'number' || !Number.isSafeInteger(m.ultimoEvento) || m.ultimoEvento < 1) return null;
  if (typeof m.hashUltimoEvento !== 'string' || !HEX64.test(m.hashUltimoEvento)) return null;
  if (m.v !== undefined && m.v !== 1) return { versao: m.v };
  return { idProjeto: m.idProjeto, ultimoEvento: m.ultimoEvento, hashUltimoEvento: m.hashUltimoEvento };
}

export type OpcoesLerQdpx = {
  /** O projeto aberto: a marca de outro projeto é recusada aqui; e acha a nota e o conjunto da marca pelo GUID. */
  idProjeto?: string;
  /** Chamado depois de cada fase (o zip, o XML, os textos). */
  avancar?: () => void;
};

/**
 * Lê o QDPX (contrato 2.10). Devolve a estrutura (`QdpxLido`) ou `{ recusa }`; lança `ErroZip` ou `ErroLeituraXml` para
 * o arquivo que não se lê.
 */
export async function lerQdpx(bytes: Uint8Array, o: OpcoesLerQdpx = {}): Promise<QdpxLido | { recusa: string }> {
  try {
    const QDE = 'project.qde';
    const lido = (nome: string) => nome.toLowerCase() === QDE || /^sources\/[^/]+\.txt$/i.test(nome);
    const zip = await lerZip(bytes, {
      entradas: TETOS_QDPX.entradasNoZip, porArquivo: TETOS_QDPX.qde, total: TETOS_QDPX.total, lidas: { teto: TETOS_QDPX.entradas, mensagem: MENSAGENS_QDPX.entradasLidas },
      porNome: (n) => (n.toLowerCase().endsWith('.txt') ? TETOS_QDPX.txt : TETOS_QDPX.qde),
      ignorar: (n) => !lido(n), ignoradasForaDosTetos: true, caixa: 'minusculas', utf8: false,
    });
    o.avancar?.();
    const qde = zip.get(QDE);
    if (!qde) return { recusa: MENSAGENS_QDPX.semProjeto };
    conferirUtf8(QDE, qde);
    const e = lerEstrutura(qde, o.idProjeto);
    o.avancar?.();

    // os textos: o resumo de cada .txt uma vez só (vários documentos podem apontar para o mesmo)
    const resumos = new Map<string, DocumentoLido['texto']>();
    const doTxt = (chave: string | null): DocumentoLido['texto'] => {
      if (chave === null) return null;
      if (resumos.has(chave)) return resumos.get(chave)!;
      const b = zip.get(chave);
      const t = b ? textoDoTxt(b) : null;
      const r = t === null ? null : resumo(t);
      resumos.set(chave, r);
      return r;
    };
    for (const d of e.documentos) d.lido.texto = d.emLinha !== null ? resumo(d.emLinha) : doTxt(caminhoInterno(d.caminho));

    // a marca: da nota (em linha ou no .txt), da descrição do conjunto "Sistemica", da do Project
    const textoDaNota = (f: FonteMarca | null): string | null => {
      if (!f) return null;
      if (f.texto !== null) return f.texto;
      const chave = caminhoInterno(f.caminho);
      const b = chave ? zip.get(chave) : undefined;
      return b && b.length <= TETOS_QDPX.marca ? textoDoTxt(b) : null;
    };
    let marca: MarcaExportacao | null = null;
    for (const t of [textoDaNota(e.marcas.nota), e.marcas.conjunto, e.marcas.projeto]) {
      const m = marcaDoTexto(t);
      if (!m) continue;
      if ('versao' in m) return { recusa: MENSAGENS_QDPX.versao };
      marca = m;
      break;
    }
    if (!marca) return { recusa: MENSAGENS_QDPX.semMarca };
    if (o.idProjeto !== undefined && marca.idProjeto !== o.idProjeto) return { recusa: MENSAGEM_OUTRO_PROJETO };
    o.avancar?.();
    return {
      marca, usuarios: e.usuarios, documentos: e.documentos.map((d) => d.lido), outrosDocumentos: e.outrosDocumentos, codigos: e.codigos,
      selecoes: e.selecoes, conjuntos: e.conjuntos, notas: e.notas,
    };
  } catch (erro) {
    if (erro instanceof RecusaQdpx) return { recusa: erro.message };
    if (erro instanceof Error && erro.name === 'RecusaZip') return { recusa: erro.message };
    throw erro;
  }
}

/** O que a leitura isolada grava: o QDPX lido (com o SHA-256 do arquivo) ou a recusa. */
export type ResultadoLeituraQdpx = { recusa: string } | { sha256: string; lido: QdpxLido };

/** A tarefa isolada: lê o arquivo (até `TETOS_QDPX.arquivo`) e grava o resultado em `destino`. */
export async function lerQdpxIsolado(entrada: unknown, ctx: CtxIsolado): Promise<{ ok: true }> {
  const e = EntradaLerQdpxZ.parse(entrada);
  const FASES = 4;
  let passo = 0;
  ctx.progresso(0, FASES);
  const bytes = await lerArquivoDoDisco(e.caminhoArquivo, TETOS_QDPX.arquivo, MENSAGENS_QDPX.arquivoGrande);
  ctx.progresso(++passo, FASES);
  let saida: ResultadoLeituraQdpx;
  if (!Buffer.isBuffer(bytes)) saida = bytes;
  else {
    const hash = createHash('sha256').update(bytes).digest('hex');
    const r = await lerQdpx(bytes, { idProjeto: e.idProjeto, avancar: () => ctx.progresso(Math.min(++passo, FASES), FASES) });
    saida = 'recusa' in r ? r : { sha256: hash, lido: r };
  }
  writeFileSync(e.destino, serialize(saida));
  return { ok: true };
}

/** O resultado gravado pela leitura isolada (na thread da análise); acima de `TETO_RESULTADO`, recusa sem desserializar. */
export function lerResultadoQdpx(caminho: string): ResultadoLeituraQdpx {
  if (statSync(caminho).size > TETO_RESULTADO) return { recusa: MENSAGENS_QDPX.resultado };
  return deserialize(readFileSync(caminho)) as ResultadoLeituraQdpx;
}
