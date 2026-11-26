import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirBanco, copiaInstantanea, type Banco } from '../main/db/abrir';

/**
 * Modelo neutro da planilha, lido do banco: as abas da v1.4 (mais as colunas e a aba oculta do Sistemica).
 * Cada gravador (xlsx, ods, csv) só traduz este modelo; nenhum lê o banco por conta própria.
 */
export type Celula = string | number | null | { formula: string; valor: number };

export type Aba = {
  nome: string;
  linhas: Celula[][];
  larguras: number[];
  estilo: 'leia' | 'tabela' | 'contagens';
  oculta?: boolean;
  /** Linhas congeladas no alto (a v1.4 congela só o cabeçalho; Contagens congela duas). */
  congelar: number;
  /** Intervalo do filtro automático (`A1:BH4336`). */
  filtro?: string;
  /** Linhas (1-based) de nota de rodapé: Arial 9 itálico. */
  notas?: number[];
  /** Colunas (1-based) com formato 0,0% e a faixa de linhas (1-based, inclusive). */
  percentual?: { colunas: number[]; de: number; ate: number };
};

export type Marca = { idProjeto: string; ultimoEvento: number; hashUltimoEvento: string };

const NOME_VIDEO: Record<string, string> = { L: 'Laje', E: 'Eduardo' };
const POSICAO: Record<string, string> = { A: 'alinhado', C: 'contrário', I: 'indeterminado' };
/** Fonte da aplicação: sem acento no banco, com acento na v1.4. */
const FONTE: Record<string, string> = { comentario: 'comentário', video: 'vídeo', pai: 'pai', especialista: 'especialista', programa: 'programa' };
const ESTADO: Record<string, string> = {
  nao_revisado: 'Não revisado', analisar: 'Analisar', nao_confiavel: 'Não confiável', confiavel: 'Confiável', analisado: 'Analisado',
};

export const CABECALHO_COMENTARIOS = [
  'Vídeo', 'ID', 'Tipo', 'Autor (anonimizado)', 'Data', 'Curtidas', 'Texto original', 'Comentário-pai (respostas)', 'Códigos (literais)',
  'Temas do vídeo (R17)', 'Supercategorias', 'Posição', 'Ironia', 'Atores', 'Origem declarada', 'Regras usadas', 'Momento do vídeo',
  'Tempo escrito no comentário', 'Dúvida do codificador', 'Nota', 'Possível ação coordenada', 'Amostra', 'Origem do registro', 'Nº de correções',
];
const COLUNAS_NOVAS = ['Estado de revisão', 'Comentário rápido', 'Anotações'];
const LARGURAS_COMENTARIOS = [9, 11, 11, 13, 11, 9, 60, 40, 40, 24, 30, 13, 9, 30, 16, 16, 40, 14, 40, 40, 10, 14, 26, 9];

export function letraDaColuna(n: number): string {
  let s = '';
  for (let i = n; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}

const dois = (n: number) => String(n).padStart(2, '0');
const hms = (s: number) => `${dois(Math.floor(s / 3600))}:${dois(Math.floor((s % 3600) / 60))}:${dois(Math.floor(s % 60))}`;
/** Momento no formato da origem: `[00:12:30–00:12:45]` (travessão). */
export const rotuloMomento = (inicio: number, fim: number): string => `[${hms(inicio)}–${hms(fim)}]`;

type Linha = Record<string, string | number | null>;

/**
 * Cria uma cópia instantânea do banco (`VACUUM INTO ?`) numa pasta temporária, abre a cópia só para leitura,
 * entrega-a a `fn` e apaga tudo no fim. A exportação nunca lê da conexão viva.
 */
export function comCopia<T>(banco: Banco, fn: (copia: Banco) => T): T {
  const pasta = mkdtempSync(join(tmpdir(), 'sis-exportacao-'));
  let copia: Banco | undefined;
  try {
    copiaInstantanea(banco, join(pasta, 'copia.sqlite'));
    copia = abrirBanco(join(pasta, 'copia.sqlite'), { somenteLeitura: true });
    return fn(copia);
  } finally {
    copia?.fechar();
    rmSync(pasta, { recursive: true, force: true });
  }
}

/** idProjeto (alvo do evento 1), número e hash do último evento. */
export function lerMarca(b: Banco): Marca {
  const primeiro = b.prepare('SELECT alvo FROM evento WHERE n = 1').get() as { alvo: string } | undefined;
  const ultimo = b.prepare('SELECT n, hash FROM evento ORDER BY n DESC LIMIT 1').get() as { n: number; hash: string } | undefined;
  if (!primeiro || !ultimo) throw new Error('banco sem eventos');
  return { idProjeto: primeiro.alvo, ultimoEvento: Number(ultimo.n), hashUltimoEvento: ultimo.hash };
}

export function lerModelo(b: Banco, marca: Marca): Aba[] {
  const todos = (sql: string) => b.prepare(sql).all() as Linha[];

  const codigos = todos('SELECT id, nome, supercategoria FROM codigo ORDER BY ordem, id') as { id: string; nome: string; supercategoria: string }[];
  const nomeDe = new Map(codigos.map((c) => [c.id, c.nome]));
  const supDe = new Map(codigos.map((c) => [c.id, c.supercategoria]));
  const colunasCodigo = codigos.filter((c) => c.id !== 'SEM');

  const comentarios = todos(
    `SELECT c.video, c.id, c.tipo, c.pai, c.autor, c.data, c.curtidas, c.texto, c.coordenada, c.amostra,
            e.posicao, e.ironia, e.origem_declarada, e.regra_posicao, e.duvida, e.nota_codificador, e.origem_registro,
            e.n_correcoes_origem, e.tempo_escrito, e.estado, e.comentario_rapido
       FROM comentario_estado e JOIN comentario c ON c.video = e.video AND c.id = e.id
      ORDER BY (c.video <> 'L'), c.id`,
  );
  const textoDe = new Map((todos('SELECT video, id, texto FROM comentario') as { video: string; id: string; texto: string }[]).map((r) => [`${r.video}:${r.id}`, r.texto]));

  const agrupar = <T extends { video: string }>(linhas: T[], chave: (l: T) => string): Map<string, T[]> => {
    const m = new Map<string, T[]>();
    for (const l of linhas) {
      const k = chave(l);
      const a = m.get(k);
      if (a) a.push(l);
      else m.set(k, [l]);
    }
    return m;
  };
  type Aplic = { id: number; video: string; comentario: string; codigo: string; citacao: string; fonte: string; regra: string; trecho_video: string; camada: string };
  const aplicacoes = agrupar(
    todos('SELECT id, video, comentario, codigo, citacao, fonte, regra, trecho_video, camada FROM aplicacao WHERE ativa = 1 ORDER BY id') as unknown as Aplic[],
    (a) => `${a.video}:${a.comentario}`,
  );
  const atores = agrupar(todos('SELECT video, id, ator FROM ator_comentario ORDER BY video, id, ordem') as { video: string; id: string; ator: string }[], (a) => `${a.video}:${a.id}`);
  const momentos = agrupar(
    todos('SELECT video, id, inicio, fim, texto FROM momento ORDER BY video, id, ordem') as { video: string; id: string; inicio: number; fim: number; texto: string }[],
    (m) => `${m.video}:${m.id}`,
  );
  const anotacoes = agrupar(
    todos('SELECT video, comentario, autor, criada_em, texto FROM anotacao WHERE ativa = 1 ORDER BY id') as { video: string; comentario: string; autor: string; criada_em: string; texto: string }[],
    (a) => `${a.video}:${a.comentario}`,
  );

  // ---- Comentários
  const cabecalho: string[] = [...CABECALHO_COMENTARIOS, ...colunasCodigo.map((c) => c.id), ...COLUNAS_NOVAS];
  const linhasCom: Celula[][] = [cabecalho];
  const linhasCod: Celula[][] = [['Vídeo', 'ID', 'Código', 'Nome', 'Supercategoria', 'Citação literal', 'Fonte', 'Regra', 'Trecho do vídeo', 'Camada', 'ID da aplicação']];
  const nVideo = { L: 0, E: 0 };
  const porEstado = new Map<string, number>();
  const contagem = new Map<string, number>();
  for (const c of comentarios) {
    const video = String(c.video);
    const chave = `${video}:${c.id}`;
    const apls = aplicacoes.get(chave) ?? [];
    const ehR17 = (a: Aplic) => a.camada === 'r17';
    const lit = apls.filter((a) => !ehR17(a));
    const r17 = apls.filter(ehR17);
    const pai = c.tipo === 'resposta' && c.pai ? (textoDe.get(`${video}:${c.pai}`) ?? '') : '';
    const regras = [...new Set([...apls.map((a) => a.regra), String(c.regra_posicao ?? '')].filter((r) => r !== ''))].sort();
    const sups = [...new Set(lit.filter((a) => a.codigo !== 'SEM').map((a) => supDe.get(a.codigo)).filter((s): s is string => !!s))].sort();
    const mv = (momentos.get(chave) ?? []).map((m) => `${rotuloMomento(m.inicio, m.fim)} ${m.texto}`).join(' | ');
    const notas = (anotacoes.get(chave) ?? []).map((a) => `${a.autor} (${a.criada_em.slice(0, 10)}): ${a.texto}`).join('\n');
    const literais = new Set(lit.map((a) => a.codigo));
    const estado = String(c.estado);
    porEstado.set(estado, (porEstado.get(estado) ?? 0) + 1);
    if (video === 'L' || video === 'E') {
      nVideo[video]++;
      for (const k of literais) contagem.set(`${video}:${k}`, (contagem.get(`${video}:${k}`) ?? 0) + 1);
    }
    linhasCom.push([
      NOME_VIDEO[video] ?? video, String(c.id), String(c.tipo), String(c.autor), String(c.data).slice(0, 10), Number(c.curtidas), String(c.texto), pai,
      lit.map((a) => nomeDe.get(a.codigo) ?? a.codigo).join(' | '), r17.map((a) => nomeDe.get(a.codigo) ?? a.codigo).join(' | '), sups.join(' | '),
      POSICAO[String(c.posicao)] ?? String(c.posicao), String(c.ironia), (atores.get(chave) ?? []).map((a) => a.ator).join(' | '), String(c.origem_declarada),
      regras.join(' '), mv, String(c.tempo_escrito).replaceAll('|', ' '), String(c.duvida), String(c.nota_codificador), c.coordenada ? 'sim' : '', String(c.amostra),
      String(c.origem_registro), Number(c.n_correcoes_origem),
      ...colunasCodigo.map((k) => (literais.has(k.id) ? 1 : 0)),
      ESTADO[estado] ?? estado, String(c.comentario_rapido), notas,
    ]);
    for (const a of apls) {
      if (a.codigo === 'SEM') continue;
      linhasCod.push([
        NOME_VIDEO[video] ?? video, String(c.id), a.codigo, nomeDe.get(a.codigo) ?? a.codigo, supDe.get(a.codigo) ?? '', a.citacao, FONTE[a.fonte] ?? a.fonte, a.regra,
        a.trecho_video, ehR17(a) ? 'temas do vídeo (R17)' : 'literal', a.id,
      ]);
    }
  }
  const nCom = comentarios.length + 1; // última linha de dados em Comentários
  const colCom = new Map(colunasCodigo.map((k, i) => [k.id, letraDaColuna(CABECALHO_COMENTARIOS.length + 1 + i)]));
  const larguras = [...LARGURAS_COMENTARIOS, ...colunasCodigo.map(() => 6), 16, 40, 60];

  // ---- Contagens (fórmulas, com o resultado já calculado para quem não recalcula)
  const contar = (video: 'L' | 'E', cod: string) => contagem.get(`${video}:${cod}`) ?? 0;
  const lajeTotal = nVideo.L, eduTotal = nVideo.E;
  const linhasCnt: Celula[][] = [
    ['Código', 'Nome', 'Supercategoria', 'Laje (nº)', 'Eduardo (nº)', 'Total (nº)', 'Laje (% dos comentários)', 'Eduardo (% dos comentários)'],
    [
      '', 'Total de comentários', '', { formula: `COUNTIF(Comentários!$A$2:$A$${nCom},"Laje")`, valor: lajeTotal },
      { formula: `COUNTIF(Comentários!$A$2:$A$${nCom},"Eduardo")`, valor: eduTotal }, { formula: 'D2+E2', valor: lajeTotal + eduTotal }, '', '',
    ],
  ];
  colunasCodigo.forEach((k, i) => {
    const r = i + 3;
    const col = colCom.get(k.id)!;
    const l = contar('L', k.id), e = contar('E', k.id);
    linhasCnt.push([
      k.id, k.nome, k.supercategoria,
      { formula: `COUNTIFS(Comentários!$A$2:$A$${nCom},"Laje",Comentários!$${col}$2:$${col}$${nCom},1)`, valor: l },
      { formula: `COUNTIFS(Comentários!$A$2:$A$${nCom},"Eduardo",Comentários!$${col}$2:$${col}$${nCom},1)`, valor: e },
      { formula: `D${r}+E${r}`, valor: l + e },
      { formula: `IF($D$2=0,0,D${r}/$D$2)`, valor: lajeTotal === 0 ? 0 : l / lajeTotal },
      { formula: `IF($E$2=0,0,E${r}/$E$2)`, valor: eduTotal === 0 ? 0 : e / eduTotal },
    ]);
  });
  const ultimaCodigo = linhasCnt.length;
  while (linhasCnt.length < codigos.length + 3) linhasCnt.push([]);
  linhasCnt.push(['Nota: contam só a camada literal (sem os temas do vídeo da R17). Um comentário com vários códigos conta em cada um.']);

  // ---- Livro de códigos
  const linhasLivro: Celula[][] = [['Código', 'Nome', 'Supercategoria'], ...codigos.map((c) => [c.id, c.nome, c.supercategoria])];
  const fimLivro = linhasLivro.length;
  linhasLivro.push([], ['Definições, exclusões e regras completas: arquivo de contexto (markdown), apêndice A.']);

  // ---- Excluídos
  const linhasExc: Celula[][] = [['Vídeo', 'ID', 'Motivo', 'Texto original']];
  for (const r of todos("SELECT video, id, exclusao, texto FROM comentario WHERE exclusao <> '' ORDER BY (video <> 'L'), id"))
    linhasExc.push([NOME_VIDEO[String(r.video)] ?? String(r.video), String(r.id), String(r.exclusao), String(r.texto)]);

  // ---- Leia primeiro
  const estados = Object.entries(ESTADO).map(([k, rotulo]) => `${rotulo}: ${porEstado.get(k) ?? 0}`).join('; ');
  const leia: Celula[][] = [
    [`Planilha da análise temática dos comentários (exportada do Sistemica, último evento ${marca.ultimoEvento})`],
    [''],
    ['Comentários', `Um comentário por linha: ${comentarios.length} comentários elegíveis (Laje ${lajeTotal}, Eduardo ${eduTotal}). Texto original, sem tradução. As colunas depois de "Nº de correções" (uma por código) têm 1 quando o comentário recebeu o código pelas palavras do próprio comentário (camada literal). Depois delas vêm "Estado de revisão", "Comentário rápido" e "Anotações".`],
    ['Códigos', 'Uma linha por código aplicado, com a citação literal que o sustenta, a fonte (comentário, vídeo ou comentário-pai), a regra usada e o trecho do vídeo quando a fonte é o vídeo. A última coluna é o identificador da aplicação no Sistemica.'],
    ['Contagens', 'Número e percentual de comentários por código e por vídeo. São fórmulas sobre a aba Comentários: mudam se a aba for editada.'],
    ['Livro de códigos', 'Código, nome, supercategoria.'],
    ['Excluídos', 'Comentários que ficaram fora da análise e o motivo (sem palavras, cumprimento sem conteúdo, resposta do próprio produtor).'],
    [''],
    ['Camadas', "Temas do vídeo (regra R17) estão na coluna 'Temas do vídeo (R17)' e NÃO entram nas colunas 0/1 nem nas contagens: são uma camada interpretativa, contada à parte."],
    ['Etiquetas', 'R10-H4 = identificação por apelido da lista ampliada; R13-H3 = Integridade eleitoral pela regra ampliada.'],
    ['Posição', 'alinhado, contrário ou indeterminado em relação ao campo político do vídeo.'],
    ['Situação', `Estado de revisão dos comentários no momento da exportação. ${estados}.`],
    ['Explicação completa', "Arquivo 'Contexto da analise - para conversar com o Claude.md', nesta mesma pasta."],
    [''],
    ['Projeto', marca.idProjeto],
    ['Último evento', String(marca.ultimoEvento)],
    ['Hash do último evento', marca.hashUltimoEvento],
  ];

  const ref = (colunas: number, linhas: number) => `A1:${letraDaColuna(colunas)}${linhas}`;
  return [
    { nome: 'Leia primeiro', linhas: leia, larguras: [22, 120], estilo: 'leia', congelar: 0 },
    { nome: 'Comentários', linhas: linhasCom, larguras, estilo: 'tabela', congelar: 1, filtro: ref(cabecalho.length, linhasCom.length) },
    { nome: 'Códigos', linhas: linhasCod, larguras: [9, 11, 13, 32, 24, 60, 12, 9, 60, 20, 14], estilo: 'tabela', congelar: 1, filtro: ref(11, linhasCod.length) },
    {
      nome: 'Contagens', linhas: linhasCnt, larguras: [12, 34, 26, 11, 13, 11, 22, 24], estilo: 'contagens', congelar: 2, notas: [linhasCnt.length],
      percentual: { colunas: [7, 8], de: 3, ate: ultimaCodigo },
    },
    { nome: 'Livro de códigos', linhas: linhasLivro, larguras: [14, 40, 28], estilo: 'tabela', congelar: 1, filtro: ref(3, fimLivro), notas: [linhasLivro.length] },
    { nome: 'Excluídos', linhas: linhasExc, larguras: [9, 11, 24, 80], estilo: 'tabela', congelar: 1, filtro: ref(4, linhasExc.length) },
    {
      nome: '_sistemica', oculta: true, estilo: 'leia', congelar: 0, larguras: [20, 70],
      linhas: [['idProjeto', marca.idProjeto], ['ultimoEvento', marca.ultimoEvento], ['hashUltimoEvento', marca.hashUltimoEvento]],
    },
  ];
}
