// Projeto sintético grande (Tarefa 3b): um pacote totalmente fictício com 4.335 comentários elegíveis (2.227 do vídeo L e
// 2.108 do E), para medir desempenho e exercitar os gráficos (Painel, bolhas, coocorrência, atores, linhas do tempo).
// Determinístico (semente fixa, sem Math.random). Nenhum texto real: os comentários são frases-modelo em português e
// espanhol montadas com palavras inventadas; os atores são "Pessoa Fictícia 001", "Partido Fictício A" etc.
//
// Os arquivos de origem são gerados nos formatos reais (corpus CSV, mestre.jsonl, mestre.csv, livro de códigos com os
// 33 ids reais mais SEM, divergências) e passam pela mesma preparação e pelo mesmo empacotamento do pacote real
// (`prepararProjeto` e `empacotarProjeto`), então o resultado é válido por construção. Mapa dos vídeos e transcrições
// vêm do projeto fictício pequeno; o vídeo, de `tests/fixtures/midia/teste-20s.mp4` (usado para L e E).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { empacotarProjeto } from '../../scripts/empacotar-projeto';
import { ORDEM_CODIGOS } from '../../src/origem/codigos';
import { prepararProjeto } from '../../src/origem/preparar';
import { lerTranscricao } from '../../src/origem/transcricao';
import { ID_YOUTUBE, type Segmento, type VideoId } from '../../src/origem/tipos';
import { fixture, RAIZ_FICTICIO, VIDEO_TESTE } from '../unit/origem/fixture';

export const TOTAL_GRANDE = { L: 2227, E: 2108 } as const;
const EXCLUIDOS = { L: 4, E: 3 } as const;
const SEMENTE = 0x5157ea3;
const DIAS = 60;
const PROPORCAO_RESPOSTAS = 0.3;
const PROPORCAO_MOMENTO_0_20 = 0.17;

/** PRNG pequeno (mulberry32): mesma semente, mesma sequência. */
function mulberry32(semente: number): () => number {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Códigos: os 33 ids reais (sem SEM) e uma supercategoria fictícia para cada um.

const IDS_CODIGOS = ORDEM_CODIGOS.filter((c) => c !== 'SEM');
const SUPERCATEGORIAS = [
  'Supercategoria Fictícia 1', 'Supercategoria Fictícia 2', 'Supercategoria Fictícia 3', 'Supercategoria Fictícia 4',
  'Supercategoria Fictícia 5', 'Supercategoria Fictícia 6', 'Supercategoria Fictícia 7', 'Supercategoria Fictícia 8',
];

function livroDeCodigos(): string {
  const porSuper = new Map<string, string[]>();
  IDS_CODIGOS.forEach((id, i) => {
    const s = SUPERCATEGORIAS[i % SUPERCATEGORIAS.length]!;
    porSuper.set(s, [...(porSuper.get(s) ?? []), `| ${id} — Código fictício ${id} | definição inventada para teste. | exemplo inventado. | não inclui nada real. |`]);
  });
  porSuper.set('Sem tema fictício', ['| SEM — Sem tema | o comentário não trata do tema. | — | — |']);
  const partes = ['# Livro de códigos (projeto sintético grande)', '', 'Tudo inventado para teste de desempenho.', '', '## Supercategorias', ''];
  let n = 1;
  for (const [s, linhas] of porSuper) {
    partes.push(`### ${n++}. ${s}`, '', '| Código | Definição | Inclui | Não inclui |', '|---|---|---|---|', ...linhas, '');
  }
  return partes.join('\n');
}

// ---------------------------------------------------------------------------------------------------------------------
// Atores fictícios (200).

const ATORES: string[] = [
  ...Array.from({ length: 150 }, (_, i) => `Pessoa Fictícia ${String(i + 1).padStart(3, '0')}`),
  ...Array.from({ length: 26 }, (_, i) => `Partido Fictício ${String.fromCharCode(65 + i)}`),
  ...Array.from({ length: 24 }, (_, i) => `Instituição Fictícia ${String(i + 1).padStart(2, '0')}`),
];

// ---------------------------------------------------------------------------------------------------------------------
// Texto: palavras inventadas em português e espanhol.

const PALAVRAS_PT = 'lorem ipsa fictícia vero obra ponte bairro tempo custo prazo debate dados fonte plano gente rua voto ideia caso ponto modo parte nome lado força sentido regra marca roda pista nota chave'.split(' ');
const PALAVRAS_ES = 'lorem ipsa ficticia vero obra puente barrio tiempo costo plazo debate datos fuente plan gente calle voto idea caso punto modo parte nombre lado fuerza sentido regla marca rueda pista nota llave'.split(' ');
const LIGACOES_PT = ['e', 'mas', 'porque', 'então', 'também', 'pois', 'quando', 'se', 'que'];
const LIGACOES_ES = ['y', 'pero', 'porque', 'entonces', 'también', 'pues', 'cuando', 'si', 'que'];
const EMOJIS = ['😀', '😂', '👍', '👍🏽', '❤️', '🙏', '😡', '🤔', '🔥', '👏', '🇧🇷', '🇵🇹', '🇦🇷', '🇺🇸', '🇪🇸', '🇨🇱'];
const ABERTURAS_ESPECIAIS = ['=Q1 ', '+1 ', '@fictício ', '-- ', '"', '#tema '];

export type Gerador = ReturnType<typeof criarGerador>;

function criarGerador(semente: number) {
  const r = mulberry32(semente);
  const inteiro = (n: number) => Math.floor(r() * n);
  const escolher = <T>(xs: readonly T[]): T => xs[inteiro(xs.length)]!;
  const chance = (p: number) => r() < p;
  /** Sorteio por pesos (devolve o índice). */
  const ponderado = (pesos: readonly number[]): number => {
    const total = pesos.reduce((a, b) => a + b, 0);
    let x = r() * total;
    for (let i = 0; i < pesos.length; i++) {
      x -= pesos[i]!;
      if (x < 0) return i;
    }
    return pesos.length - 1;
  };
  return { r, inteiro, escolher, chance, ponderado };
}

function frase(g: Gerador, es: boolean, palavras: number): string {
  const base = es ? PALAVRAS_ES : PALAVRAS_PT;
  const lig = es ? LIGACOES_ES : LIGACOES_PT;
  const saida: string[] = [];
  for (let i = 0; i < palavras; i++) saida.push(i > 0 && i % 6 === 5 ? g.escolher(lig) : g.escolher(base));
  const s = saida.join(' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function textoDoComentario(g: Gerador, es: boolean): string {
  const sorte = g.r();
  const nFrases = sorte < 0.012 ? 18 + g.inteiro(12) : sorte < 0.08 ? 4 + g.inteiro(4) : 1 + g.inteiro(3); // alguns bem longos
  const partes: string[] = [];
  for (let i = 0; i < nFrases; i++) partes.push(`${frase(g, es, 5 + g.inteiro(10))}${g.escolher(['.', '.', '.', '!', '?', '...'])}`);
  let t = partes.join(' ');
  if (g.chance(0.35)) t += ` ${g.escolher(EMOJIS)}`;
  if (g.chance(0.06)) t = `${g.escolher(EMOJIS)} ${t} ${g.escolher(EMOJIS)}${g.escolher(EMOJIS)}`;
  if (g.chance(0.02)) t = g.escolher(ABERTURAS_ESPECIAIS) + t;
  if (g.chance(0.01)) t = t.replace('. ', '.\n'); // quebra de linha dentro do campo
  if (g.chance(0.02)) t += ', "aspas" e vírgula';
  return t;
}

const contarPalavras = (t: string) => t.split(/\s+/).filter(Boolean).length;
/** Um trecho do texto (3 a 6 palavras), para a citação da aplicação. */
function trecho(g: Gerador, texto: string): string {
  const p = texto.replace(/\s+/g, ' ').split(' ');
  const n = Math.min(p.length, 3 + g.inteiro(4));
  const i = g.inteiro(p.length - n + 1);
  return p.slice(i, i + n).join(' ').replace(/"/g, "'");
}

// ---------------------------------------------------------------------------------------------------------------------
// Origem declarada.

const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const LIVRES = ['Cidade Fictícia', 'Interior Fictício', 'Terra Fictícia do Sul', 'Vila Fictícia, Brasil', 'Município Fictício, SP', 'Barrio Ficticio', 'Aldeia Fictícia'];

function origemDeclarada(g: Gerador): string {
  const k = g.ponderado([58, 13, 5, 3, 14, 7]);
  if (k === 0) return '';
  if (k === 1) return 'BR (bandeira)';
  if (k === 2) return 'Portugal (declarado)';
  if (k === 3) return g.escolher(['AR (bandeira)', 'US (bandeira)', 'ES (bandeira)', 'BR (bandeira); PT (bandeira)']);
  if (k === 4) return g.escolher(UFS);
  return g.escolher(LIVRES);
}

// ---------------------------------------------------------------------------------------------------------------------

const hms = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const tempoDe = (a: Segmento, b: Segmento) => `[${hms(a.inicio)}–${hms(b.fim)}]`;

type Linha = { video: VideoId; id: string; tipo: 'comentario' | 'resposta'; texto: string; excluido: string };

const csvCampo = (v: string, sep: string) => (/["\n\r]/.test(v) || v.includes(sep) ? `"${v.replace(/"/g, '""')}"` : v);
const csvLinha = (campos: string[], sep: string) => campos.map((c) => csvCampo(c, sep)).join(sep);

type Registro = Record<string, unknown> & { video: VideoId; id: string };

/** Gera os registros (corpus e mestre) de um vídeo. */
function gerarVideo(g: Gerador, video: VideoId, total: number, excluidos: number, segmentos: Segmento[]) {
  const es = video === 'L'; // L em espanhol, E em português (como no projeto fictício pequeno)
  const nRespostas = Math.round(total * PROPORCAO_RESPOSTAS);
  const nPais = total - nRespostas;
  const respostasDoPai = new Array<number>(nPais).fill(0);
  for (let i = 0; i < nRespostas; i++) respostasDoPai[g.inteiro(nPais)]!++;

  const ids: { id: string; tipo: 'comentario' | 'resposta' }[] = [];
  for (let p = 0; p < nPais; p++) {
    const id = `C${String(p + 1).padStart(4, '0')}`;
    ids.push({ id, tipo: 'comentario' });
    for (let k = 1; k <= respostasDoPai[p]!; k++) ids.push({ id: `${id}.R${String(k).padStart(2, '0')}`, tipo: 'resposta' });
  }

  const pesosCodigos = IDS_CODIGOS.map((_, i) => 1 / Math.pow(i + 1, 0.9));
  // a ordem dos ids por frequência é embaralhada para que a frequência não siga a ordem do livro
  const ordemFreq = IDS_CODIGOS.map((_, i) => i);
  for (let i = ordemFreq.length - 1; i > 0; i--) {
    const j = g.inteiro(i + 1);
    [ordemFreq[i], ordemFreq[j]] = [ordemFreq[j]!, ordemFreq[i]!];
  }
  const pesosAtores = ATORES.map((_, i) => 1 / Math.pow(i + 1, 0.6));
  const segsAte20 = segmentos.filter((s) => s.fim <= 20);
  const segsDepois = segmentos.filter((s) => s.inicio > 20);

  const corpus: { linha: Linha; autor: string; data: string; curtidas: number; coordenada: boolean }[] = [];
  const mestre: Registro[] = [];
  const csvMestre: string[][] = [];

  const dataAleatoria = () => {
    const ms = Date.UTC(2026, 2, 1, 6) + g.inteiro(DIAS) * 86_400_000 + g.inteiro(16 * 60) * 60_000;
    return new Date(ms).toISOString().replace('.000Z', 'Z');
  };

  for (const { id, tipo } of ids) {
    const texto = textoDoComentario(g, es);
    const autor = `ficticio_${String(1 + g.inteiro(3000)).padStart(4, '0')}`;
    corpus.push({
      linha: { video, id, tipo, texto, excluido: '' },
      autor,
      data: dataAleatoria(),
      curtidas: g.chance(0.4) ? 0 : Math.floor(Math.pow(g.r(), 3) * 900),
      coordenada: g.chance(0.01),
    });

    // códigos: 0 a 8 literais (distintos); sem nenhum, SEM
    const nLit = [0, 1, 2, 3, 4, 5, 6, 7, 8][g.ponderado([12, 25, 25, 17, 10, 5, 3, 2, 1])]!;
    const usados = new Set<string>();
    while (usados.size < nLit) usados.add(IDS_CODIGOS[ordemFreq[g.ponderado(pesosCodigos)]!]!);
    const codigos: Record<string, string>[] = [...usados].map((c) => ({
      codigo: c, citacao: trecho(g, texto), fonte: 'comentário', regra: '', trecho_video: '',
    }));
    // aplicações de fonte vídeo: R17 (cerca de 7% dos comentários) e algumas sem regra
    const doVideo = (regra: string) => {
      const a = g.escolher(segmentos);
      const c = IDS_CODIGOS[ordemFreq[g.ponderado(pesosCodigos)]!]!;
      if (codigos.length >= 8 || (regra === 'R17' && usados.has(c) && g.chance(0.5))) return;
      codigos.push({ codigo: c, citacao: g.chance(0.5) ? trecho(g, texto) : '', fonte: 'vídeo', regra, trecho_video: `${tempoDe(a, a)} ${a.texto}` });
    };
    if (g.chance(0.07)) {
      doVideo('R17');
      if (g.chance(0.4)) doVideo('R17');
    }
    if (g.chance(0.02)) doVideo('');
    if (codigos.length === 0) codigos.push({ codigo: 'SEM', citacao: '', fonte: 'comentário', regra: '', trecho_video: '' });

    // atores
    const nAtores = [0, 1, 2, 3][g.ponderado([60, 30, 8, 2])]!;
    const atores = new Set<string>();
    while (atores.size < nAtores) atores.add(ATORES[g.ponderado(pesosAtores)]!);

    // momentos: ~17% dentro de 0–20 s (cabem no vídeo de teste), outros fora dessa janela
    const momentos: { tempo: string; texto: string; base: string }[] = [];
    const sorteio = g.r();
    if (sorteio < PROPORCAO_MOMENTO_0_20 && segsAte20.length > 0) {
      const i = g.inteiro(segsAte20.length);
      const j = Math.min(segsAte20.length - 1, i + g.inteiro(2));
      momentos.push({ tempo: tempoDe(segsAte20[i]!, segsAte20[j]!), texto: segsAte20.slice(i, j + 1).map((s) => s.texto).join(' '), base: 'retoma uma fala' });
    } else if (sorteio < PROPORCAO_MOMENTO_0_20 + 0.2 && segsDepois.length > 0) {
      const s = g.escolher(segsDepois);
      momentos.push({ tempo: tempoDe(s, s), texto: s.texto, base: 'retoma uma fala' });
    }

    const posicao = ['A', 'C', 'I'][g.ponderado([35, 30, 35])]!;
    const ironia = ['', 'contra', 'a favor'][g.ponderado([88, 9, 3])]!;
    const origem = origemDeclarada(g);
    mestre.push({
      video, id, codigos, atores: [...atores], posicao, ironia, origem,
      regra_posicao: posicao === 'I' ? '' : 'R9', trecho_video_posicao: '', nota: 'registro sintético para teste',
      momento_video: momentos, duvida: g.chance(0.03) ? 'Dúvida sintética.' : '', historico: [], origem_registro: `sintetico/lote-${video}-001.jsonl`,
    });
    const lit = codigos.filter((c) => c.fonte === 'comentário').map((c) => c.codigo);
    const r17 = codigos.filter((c) => c.regra === 'R17').map((c) => c.codigo);
    csvMestre.push([
      video, id, tipo, autor, corpus[corpus.length - 1]!.data, String(corpus[corpus.length - 1]!.curtidas), texto,
      codigos.map((c) => c.codigo).join('|'), lit.join('|'), r17.join('|'), '', [...atores].join('|'), posicao, ironia, origem,
      posicao === 'I' ? '' : 'R9', '', 'registro sintético para teste', '', g.chance(0.03) ? `${g.inteiro(3)}:${String(g.inteiro(60)).padStart(2, '0')}` : '',
      momentos.map((m) => m.tempo).join('|'), `sintetico/lote-${video}-001.jsonl`, '0',
    ]);
  }

  // excluídos: no corpus, fora do mestre
  const motivos = ['sem palavras', 'cumprimento sem conteudo', 'fora do tema'];
  for (let k = 0; k < excluidos; k++) {
    corpus.push({
      linha: { video, id: `C${String(9000 + k)}`, tipo: 'comentario', texto: frase(g, es, 2), excluido: motivos[k % motivos.length]! },
      autor: `ficticio_${String(1 + g.inteiro(3000)).padStart(4, '0')}`, data: dataAleatoria(), curtidas: 0, coordenada: false,
    });
  }
  return { corpus, mestre, csvMestre };
}

const CABECALHO_MESTRE_CSV = [
  'video', 'id', 'tipo', 'autor', 'data', 'curtidas', 'texto', 'codigos', 'codigos_literais', 'codigos_do_video_R17', 'evidencias', 'atores',
  'posicao', 'ironia', 'origem', 'regras_usadas', 'duvida', 'nota', 'possivel_acao_coordenada', 'tempo_escrito_no_comentario', 'momento_video',
  'origem_registro', 'n_correcoes',
];

/** Escreve os arquivos de origem (formatos reais) em `pasta` e devolve os caminhos para a preparação. */
function escreverOrigem(pasta: string) {
  const g = criarGerador(SEMENTE);
  const transcricao = { L: lerTranscricao(fixture('transcricoes/L.md'), 'L'), E: lerTranscricao(fixture('transcricoes/E.md'), 'E') };
  const porVideo = {
    L: gerarVideo(g, 'L', TOTAL_GRANDE.L, EXCLUIDOS.L, transcricao.L),
    E: gerarVideo(g, 'E', TOTAL_GRANDE.E, EXCLUIDOS.E, transcricao.E),
  };

  const cabCorpus = ['video', 'id', 'tipo', 'autor', 'data', 'curtidas', 'respostas', 'parte', 'arquivo', 'n_palavras', 'exclusao', 'possivel_acao_coordenada', 'autores_mesmo_texto', 'amostra', 'texto'];
  const linhasCorpus = [csvLinha(cabCorpus, ',')];
  const linhasMestre: string[] = [];
  const linhasCsv = [csvLinha(CABECALHO_MESTRE_CSV, ';')];
  const divergencias: { video: VideoId; id: string }[] = [];
  for (const v of ['L', 'E'] as const) {
    for (const c of porVideo[v].corpus)
      linhasCorpus.push(csvLinha([
        ID_YOUTUBE[v], c.linha.id, c.linha.tipo, c.autor, c.data, String(c.curtidas), '0', '1', `sintetico-comentarios-${v}-parte-1-de-1.docx`,
        String(contarPalavras(c.linha.texto)), c.linha.excluido, c.coordenada ? 'sim' : '', '', '', c.linha.texto,
      ], ','));
    for (const m of porVideo[v].mestre) linhasMestre.push(JSON.stringify(m));
    for (const l of porVideo[v].csvMestre) linhasCsv.push(csvLinha(l, ';'));
    for (let i = 0; i < 8; i++) divergencias.push({ video: v, id: porVideo[v].mestre[i * 97]!.id });
  }

  const arq = (nome: string) => join(pasta, nome);
  writeFileSync(arq('corpus.csv'), '﻿' + linhasCorpus.join('\r\n') + '\r\n', 'utf8');
  writeFileSync(arq('mestre.jsonl'), linhasMestre.join('\n') + '\n', 'utf8');
  writeFileSync(arq('mestre.csv'), '﻿' + linhasCsv.join('\r\n') + '\r\n', 'utf8');
  writeFileSync(arq('livro.md'), livroDeCodigos(), 'utf8');
  writeFileSync(arq('divergencias.json'), JSON.stringify(divergencias, null, 2), 'utf8');
  return {
    corpus: arq('corpus.csv'),
    mestre: arq('mestre.jsonl'),
    mapa: fixture('mapa-dos-videos.json'),
    mestreCsv: arq('mestre.csv'),
    livro: arq('livro.md'),
    divergencias: arq('divergencias.json'),
    transcricao: { L: fixture('transcricoes/L.md'), E: fixture('transcricoes/E.md') },
    video: { L: VIDEO_TESTE, E: VIDEO_TESTE },
  };
}

/**
 * Gera o pacote sintético grande (zip do contrato 1.5) em `destinoZip`, que precisa ficar fora do repositório.
 * Devolve o total de comentários elegíveis e a divisão por vídeo.
 */
export async function gerarPacoteGrande(destinoZip: string): Promise<{ comentarios: number; porVideo: { L: number; E: number } }> {
  const base = mkdtempSync(join(tmpdir(), 'sis-grande-'));
  try {
    const origem = join(base, 'origem-bruta');
    mkdirSync(origem, { recursive: true });
    const caminhos = escreverOrigem(origem);
    const projeto = join(base, 'projeto');
    const relatorio = prepararProjeto({ pesquisa: RAIZ_FICTICIO, caminhos }, projeto);
    await empacotarProjeto(projeto, destinoZip);
    return { comentarios: relatorio.comentarios, porVideo: { L: TOTAL_GRANDE.L, E: TOTAL_GRANDE.E } };
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}
